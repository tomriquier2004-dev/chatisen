/* global __ENV, __VU */
// Profil d'usage réaliste (issue #24) : une classe connectée en même temps.
// Chaque utilisateur garde une WebSocket ouverte, envoie un message toutes les 15 à 25 s, relit sa liste de
// conversations toutes les 5 s et son historique toutes les 30 s. Comptes à mots de passe déterministes :
// K6-<RUN_ID>-pw-<n>, pour réutiliser les comptes (test de connexion en rafale).
//   k6 run -e USERS=40 -e RUN_ID=real1 -e BASE_URL=https://dc-ops.isen.fedyna.fr infra/loadtest/realiste.js
import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";
import { uuidv4 } from "https://jslib.k6.io/k6-utils/1.4.0/index.js";

const BASE = __ENV.BASE_URL || "https://dc-ops.isen.fedyna.fr";
const USERS = parseInt(__ENV.USERS || "40", 10);
const RUN = __ENV.RUN_ID || "real1";
const DURATION = __ENV.DURATION || "240s";
const WS_URL = BASE.replace(/^http/, "ws") + "/socket.io/?EIO=4&transport=websocket";

const ack = new Trend("chat_ack_latency_ms", true);
const sent = new Counter("chat_messages_sent");
const acked = new Counter("chat_messages_acked");
const delivered = new Counter("chat_messages_delivered");
const wsFailed = new Rate("chat_ws_failed");
const listLatency = new Trend("rest_conversations_ms", true);
const histLatency = new Trend("rest_history_ms", true);

export const options = {
  setupTimeout: "300s",
  scenarios: { classe: { executor: "constant-vus", vus: USERS, duration: DURATION, exec: "session" } },
  thresholds: {
    rest_conversations_ms: ["p(95)<500"], rest_history_ms: ["p(95)<500"],
    chat_ack_latency_ms: ["p(95)<1000"], chat_ws_failed: ["rate<0.02"], http_req_failed: ["rate<0.01"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};
const json = { headers: { "Content-Type": "application/json" } };

export function setup() {
  const users = [];
  const reuse = __ENV.REUSE === "1"; // comptes déjà créés : connexion seule, espacée pour respecter la limite (20 par minute et par IP)
  for (let i = 0; i < USERS; i++) {
    const username = `k6r_${RUN}_${i}`, password = `K6-${RUN}-pw-${i}`;
    let id;
    if (!reuse) {
      const r = http.post(`${BASE}/api/v1/auth/register`, JSON.stringify({ username, email: `${username}@example.invalid`, password, displayName: `k6 ${i}` }), json);
      if (r.status !== 201) throw new Error(`inscription ${i} : ${r.status} ${r.body}`);
      id = r.json("user.id");
    }
    const l = http.post(`${BASE}/api/v1/auth/login`, JSON.stringify({ username, password }), json);
    if (l.status !== 200) throw new Error(`connexion ${i} : ${l.status} ${l.body}`);
    users.push({ id: id || l.json("user.id"), username, token: l.json("accessToken") });
    if (reuse) sleep(3.2);
  }
  for (let i = 0; i + 1 < USERS; i += 2) {
    const c = http.post(`${BASE}/api/v1/conversations`, JSON.stringify({ type: "private", userId: users[i + 1].id }), { headers: { "Content-Type": "application/json", Authorization: `Bearer ${users[i].token}` } });
    if (c.status !== 200 && c.status !== 201) throw new Error(`conversation ${i} : ${c.status} ${c.body}`);
    users[i].conv = users[i + 1].conv = c.json("id");
  }
  return { users };
}

export function session(data) {
  const u = data.users[(__VU - 1) % data.users.length];
  const auth = { headers: { Authorization: `Bearer ${u.token}` } };
  let nextId = 1; const pending = {}; let opened = false;
  const res = ws.connect(WS_URL, {}, (socket) => {
    const scheduleMessage = () => socket.setTimeout(() => {
      const id = nextId++; pending[id] = Date.now(); sent.add(1);
      socket.send(`42${id}` + JSON.stringify(["message:send", { conversationId: u.conv, clientMsgId: uuidv4(), body: `bonjour ${id}` }]));
      scheduleMessage();
    }, 15000 + Math.random() * 10000);
    socket.on("message", (m) => {
      if (m[0] === "0") socket.send("40" + JSON.stringify({ token: u.token }));
      else if (m === "2") socket.send("3");
      else if (m.startsWith("40")) {
        opened = true; scheduleMessage();
        socket.setInterval(() => { const r = http.get(`${BASE}/api/v1/conversations`, auth); listLatency.add(r.timings.duration); check(r, { "conversations 200": (x) => x.status === 200 }); }, 5000);
        socket.setInterval(() => { const r = http.get(`${BASE}/api/v1/conversations/${u.conv}/messages?limit=50`, auth); histLatency.add(r.timings.duration); check(r, { "historique 200": (x) => x.status === 200 }); }, 30000);
      } else if (m.startsWith("43")) {
        const mm = m.match(/^43(\d+)(.*)$/);
        if (mm && pending[mm[1]]) { if (mm[2].includes('"ok":true')) { acked.add(1); ack.add(Date.now() - pending[mm[1]]); } delete pending[mm[1]]; }
      } else if (m.startsWith('42["message:new"')) delivered.add(1);
      else if (m.startsWith("44")) { wsFailed.add(1); socket.close(); }
    });
    socket.on("error", () => wsFailed.add(1));
    socket.setTimeout(() => socket.close(), 60000);
  });
  wsFailed.add(!(res && res.status === 101) || !opened ? 1 : 0);
  sleep(1);
}
