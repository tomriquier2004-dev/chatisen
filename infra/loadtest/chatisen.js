/* global __ENV, __VU */
// Test de charge ChatISEN (issue #24) : lectures REST par paliers, connexions (Argon2id) à part, puis messagerie Socket.IO.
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
const PROFILE = __ENV.PROFILE || "full"; // smoke | rest (lectures par paliers seules) | full

const ackLatency = new Trend("chat_ack_latency_ms", true);
const sent = new Counter("chat_messages_sent");
const acked = new Counter("chat_messages_acked");
const delivered = new Counter("chat_messages_delivered");
const wsFailed = new Rate("chat_ws_failed");

const STEPS = [20, 50, 100, 150, 200, 300]; // itérations par seconde, 3 requêtes chacune
const full = {};
STEPS.forEach((rate, k) => {
  full[`r${rate}`] = {
    executor: "constant-arrival-rate", rate, timeUnit: "1s", duration: "40s", preAllocatedVUs: 60, maxVUs: 400,
    exec: "restRead", startTime: `${k * 40}s`, tags: { step: String(rate) },
  };
});
const rest = { ...full }; // copie prise avant d'ajouter connexions et messagerie
// Connexions (Argon2id) mesurées à part, après les lectures.
full.login = { executor: "ramping-arrival-rate", startRate: 2, timeUnit: "1s", preAllocatedVUs: 30, maxVUs: 200, startTime: "270s", exec: "login",
  stages: [{ target: 10, duration: "30s" }, { target: 20, duration: "30s" }, { target: 40, duration: "30s" }] };
// Messagerie : 100 clients, une fois les files vidées.
full.chat = { executor: "constant-vus", vus: 100, duration: "60s", exec: "chat", startTime: "400s" };
const smoke = {
  rest_read: { executor: "constant-arrival-rate", rate: 5, timeUnit: "1s", duration: "20s", preAllocatedVUs: 5, exec: "restRead" },
  chat: { executor: "constant-vus", vus: 4, duration: "25s", exec: "chat", startTime: "22s" },
};

export const options = {
  scenarios: PROFILE === "smoke" ? smoke : PROFILE === "rest" ? rest : full,
  thresholds: Object.assign({
    chat_ack_latency_ms: [{ threshold: "p(95)<1000", abortOnFail: false }],
    chat_ws_failed: [{ threshold: "rate<0.02", abortOnFail: false }],
    "http_req_duration{scenario:login}": ["p(95)<2000"],
    "http_req_failed{scenario:login}": ["rate<0.01"],
  }, ...(PROFILE === "smoke" ? [] : STEPS.map((r) => ({ [`http_req_duration{scenario:r${r}}`]: ["p(95)<800"], [`http_req_failed{scenario:r${r}}`]: ["rate<0.01"] })))),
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
    const l = http.post(`${BASE}/api/v1/auth/login`, JSON.stringify({ username, password }), json);
    users.push({ id: r.json("user.id"), username, password, token: l.json("accessToken") });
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

export function login(data) {
  const u = data.users[Math.floor(Math.random() * data.users.length)];
  const r = http.post(`${BASE}/api/v1/auth/login`, JSON.stringify({ username: u.username, password: u.password }), json);
  check(r, { "login 200": (x) => x.status === 200 });
}

export function restRead(data) {
  const u = data.users[Math.floor(Math.random() * data.users.length)];
  const h = { headers: { Authorization: `Bearer ${u.token}` } };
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
  const t = u.token;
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
