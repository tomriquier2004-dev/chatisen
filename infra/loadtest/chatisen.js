// Test de charge ChatISEN (issue #24) : lecture REST puis messagerie Socket.IO, avec montée en charge par paliers.
// Le générateur tourne HORS de l'hôte testé (voir infra/loadtest/README.md).
//   k6 run -e BASE_URL=https://dc-ops.isen.fedyna.fr -e USERS=40 infra/loadtest/chatisen.js
import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";
import { uuidv4 } from "https://jslib.k6.io/k6-utils/1.4.0/index.js";

const BASE = __ENV.BASE_URL || "https://dc-ops.isen.fedyna.fr";
const USERS = parseInt(__ENV.USERS || "40", 10);
const WS_URL = BASE.replace(/^http/, "ws") + "/socket.io/?EIO=4&transport=websocket";
const RUN = (__ENV.RUN_ID || String(Date.now()).slice(-6));
const PROFILE = __ENV.PROFILE || "full"; // smoke | full

const ackLatency = new Trend("chat_ack_latency_ms", true);
const sent = new Counter("chat_messages_sent");
const acked = new Counter("chat_messages_acked");
const delivered = new Counter("chat_messages_delivered");
const wsFailed = new Rate("chat_ws_failed");

const full = {
  rest_read: {
    executor: "ramping-arrival-rate", startRate: 5, timeUnit: "1s", preAllocatedVUs: 50, maxVUs: 500,
    stages: [
      { target: 20, duration: "45s" }, { target: 50, duration: "45s" }, { target: 100, duration: "45s" },
      { target: 150, duration: "45s" }, { target: 200, duration: "45s" }, { target: 300, duration: "45s" },
    ],
    exec: "restRead", startTime: "0s",
  },
  chat: {
    executor: "ramping-vus", startVUs: 0, exec: "chat", startTime: "5m",
    stages: [
      { target: 10, duration: "45s" }, { target: 30, duration: "45s" }, { target: 60, duration: "45s" },
      { target: 100, duration: "45s" }, { target: 150, duration: "45s" }, { target: 0, duration: "15s" },
    ],
  },
};
const smoke = {
  rest_read: { executor: "constant-arrival-rate", rate: 5, timeUnit: "1s", duration: "20s", preAllocatedVUs: 5, exec: "restRead" },
  chat: { executor: "constant-vus", vus: 4, duration: "25s", exec: "chat", startTime: "22s" },
};

export const options = {
  scenarios: PROFILE === "smoke" ? smoke : full,
  thresholds: {
    "http_req_failed{scenario:rest_read}": [{ threshold: "rate<0.01", abortOnFail: false }],
    "http_req_duration{scenario:rest_read}": [{ threshold: "p(95)<800", abortOnFail: false }],
    chat_ack_latency_ms: [{ threshold: "p(95)<1000", abortOnFail: false }],
    chat_ws_failed: [{ threshold: "rate<0.02", abortOnFail: false }],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const json = { headers: { "Content-Type": "application/json" } };

export function setup() {
  const users = [];
  for (let i = 0; i < USERS; i++) {
    const username = `k6u_${RUN}_${i}`;
    const password = `K6-${uuidv4()}-pw`;
    const r = http.post(`${BASE}/api/v1/auth/register`, JSON.stringify({ username, email: `${username}@example.invalid`, password, displayName: `k6 ${i}` }), json);
    if (r.status !== 201) throw new Error(`inscription ${i} : ${r.status} ${r.body}`);
    users.push({ id: r.json("user.id"), username, password });
  }
  // Rafraîchi à chaque itération : le jeton d'accès dure 15 minutes.
  for (let i = 0; i + 1 < USERS; i += 2) {
    const a = http.post(`${BASE}/api/v1/auth/login`, JSON.stringify({ username: users[i].username, password: users[i].password }), json);
    const c = http.post(`${BASE}/api/v1/conversations`, JSON.stringify({ type: "private", userId: users[i + 1].id }), { headers: { "Content-Type": "application/json", Authorization: `Bearer ${a.json("accessToken")}` } });
    if (c.status !== 200 && c.status !== 201) throw new Error(`conversation ${i} : ${c.status} ${c.body}`);
    users[i].conv = users[i + 1].conv = c.json("id");
  }
  return { users };
}

function token(u) {
  const r = http.post(`${BASE}/api/v1/auth/login`, JSON.stringify({ username: u.username, password: u.password }), json);
  return r.status === 200 ? r.json("accessToken") : null;
}

const tokens = {}; // un jeton par VU et par utilisateur, réutilisé tant qu'il est frais
function tokenFor(u, now) {
  const t = tokens[u.username];
  if (t && now - t.at < 10 * 60 * 1000) return t.v;
  const v = token(u);
  if (v) tokens[u.username] = { v, at: now };
  return v;
}

export function restRead(data) {
  const u = data.users[Math.floor(Math.random() * data.users.length)];
  const t = tokenFor(u, Date.now());
  if (!t) return;
  const h = { headers: { Authorization: `Bearer ${t}` } };
  const res = http.batch([
    ["GET", `${BASE}/api/v1/users/me`, null, h],
    ["GET", `${BASE}/api/v1/conversations`, null, h],
    ["GET", `${BASE}/api/v1/health/ready`, null, null],
  ]);
  check(res[0], { "users/me 200": (r) => r.status === 200 });
  check(res[1], { "conversations 200": (r) => r.status === 200 });
}

export function chat(data) {
  const idx = (__VU - 1) % data.users.length;
  const u = data.users[idx];
  if (!u.conv) { sleep(1); return; }
  const t = tokenFor(u, Date.now());
  if (!t) { wsFailed.add(1); sleep(1); return; }
  let opened = false, nextId = 1; const pending = {};
  const res = ws.connect(WS_URL, {}, (socket) => {
    socket.on("message", (m) => {
      if (m[0] === "0") { socket.send("40" + JSON.stringify({ token: t })); }
      else if (m === "2") { socket.send("3"); }
      else if (m.startsWith("40")) {
        opened = true;
        socket.setInterval(() => {
          const id = nextId++; pending[id] = Date.now(); sent.add(1);
          socket.send(`42${id}` + JSON.stringify(["message:send", { conversationId: u.conv, clientMsgId: uuidv4(), body: `charge ${RUN} ${id}` }]));
        }, 1000);
      } else if (m.startsWith("43")) {
        const mm = m.match(/^43(\d+)(.*)$/);
        if (mm && pending[mm[1]]) {
          const ok = mm[2].includes('"ok":true');
          if (ok) { acked.add(1); ackLatency.add(Date.now() - pending[mm[1]]); }
          delete pending[mm[1]];
        }
      } else if (m.startsWith('42["message:new"')) { delivered.add(1); }
      else if (m.startsWith("44")) { wsFailed.add(1); socket.close(); }
    });
    socket.on("error", () => wsFailed.add(1));
    socket.setTimeout(() => socket.close(), 30000);
  });
  wsFailed.add(!(res && res.status === 101) || !opened ? 1 : 0);
  sleep(1);
}

export function teardown() {}
