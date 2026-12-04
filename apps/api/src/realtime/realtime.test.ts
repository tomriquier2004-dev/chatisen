import { randomBytes, randomUUID } from "node:crypto";
import { Value } from "@sinclair/typebox/value";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  Message,
  type Ack,
  type ConversationView,
  type CallAck,
  type CallInviteAck,
  type CallIncomingEvent,
  type CallAcceptedEvent,
  type CallEndedEvent,
  type RtcDescriptionEvent,
  type RtcIceCandidateEvent,
} from "@chatisen/shared";
import { loadConfig, type Config } from "../config";
import { createTestDb, type TestDb } from "../test/db";
import { registerUser, type RegisteredUser } from "../test/app";
import { connect, nextEvent, noEvent, startInstance, type ClientSocket, type Instance } from "../test/realtime";

let testDb: TestDb;
let config: Config;
// Deux instances d'API sur la même base et le même Redis : la configuration multi-instances du § 8.1.
let a: Instance;
let b: Instance;
const sockets: ClientSocket[] = [];

beforeAll(async () => {
  testDb = await createTestDb();
  config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent", RATE_LIMIT_ENABLED: "false", JWT_SECRET: randomBytes(48).toString("base64"), CALL_RING_TIMEOUT_SECONDS: "5", CALL_DISCONNECT_GRACE_SECONDS: "3" });
  a = await startInstance(config, { db: testDb.db });
  b = await startInstance(config, { db: testDb.db });
});

afterEach(() => {
  for (const s of sockets.splice(0)) s.close();
});

afterAll(async () => {
  await a.close();
  await b.close();
  await testDb.drop();
});

async function open(instance: Instance, user: RegisteredUser): Promise<ClientSocket> {
  const socket = await connect(instance.url, user.accessToken);
  sockets.push(socket);
  return socket;
}

function send(socket: ClientSocket, conversationId: string, body: string, clientMsgId = randomUUID()) {
  return socket.timeout(2000).emitWithAck("message:send", { conversationId, clientMsgId, body }) as Promise<Ack<Message>>;
}

async function privateOf(user: RegisteredUser, other: RegisteredUser): Promise<ConversationView> {
  const res = await a.app.inject({
    method: "POST",
    url: "/api/v1/conversations",
    headers: { authorization: `Bearer ${user.accessToken}` },
    payload: { type: "private", userId: other.user.id },
  });
  expect(res.statusCode).toBe(201);
  return res.json() as ConversationView;
}

async function groupOf(owner: RegisteredUser, members: RegisteredUser[]): Promise<ConversationView> {
  const res = await a.app.inject({
    method: "POST",
    url: "/api/v1/conversations",
    headers: { authorization: `Bearer ${owner.accessToken}` },
    payload: { type: "group", title: "Temps réel", memberIds: members.map((m) => m.user.id) },
  });
  return res.json() as ConversationView;
}

describe("handshake", () => {
  it("refuse une connexion sans token", async () => {
    await expect(connect(a.url, undefined)).rejects.toThrow("UNAUTHENTICATED");
  });

  it("refuse un token invalide", async () => {
    await expect(connect(a.url, "pas.un.jwt")).rejects.toThrow("UNAUTHENTICATED");
  });
});

describe("message:send → message:new", () => {
  it("attribue un seq croissant et diffuse aux membres", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(a, bob);

    const received = nextEvent(bobSocket, "message:new");
    const first = await send(aliceSocket, conv.id, "bonjour");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(Value.Check(Message, first.data)).toBe(true);
    expect(first.data).toMatchObject({ seq: 1, senderId: alice.user.id, body: "bonjour" });
    expect(await received).toEqual(first.data);

    const second = await send(aliceSocket, conv.id, "ça va ?");
    expect(second.ok && second.data.seq).toBe(2);
  });

  it("ne diffuse pas aux non-membres", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const outsider = await registerUser(a.app, "outsider");
    const conv = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    const outsiderSocket = await open(a, outsider);

    const silent = noEvent(outsiderSocket, "message:new");
    await send(aliceSocket, conv.id, "privé");
    expect(await silent).toBe(true);
  });

  it("refuse l'envoi à un non-membre (autorisation à chaque événement)", async () => {
    const alice = await registerUser(a.app, "alice");
    const outsider = await registerUser(a.app, "outsider");
    const conv = await groupOf(alice, []);
    const outsiderSocket = await open(a, outsider);
    const res = await send(outsiderSocket, conv.id, "intrus");
    expect(res).toMatchObject({ ok: false, error: { code: "CONVERSATION_FORBIDDEN" } });
  });

  it("est idempotent sur clientMsgId : pas de doublon ni de seconde diffusion", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(a, bob);
    const clientMsgId = randomUUID();

    const firstBroadcast = nextEvent(bobSocket, "message:new");
    const first = await send(aliceSocket, conv.id, "une fois", clientMsgId);
    await firstBroadcast;
    const silent = noEvent(bobSocket, "message:new");
    const retry = await send(aliceSocket, conv.id, "une fois", clientMsgId);

    expect(retry).toEqual(first);
    expect(await silent).toBe(true);
    const count = await testDb.db
      .selectFrom("messages")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("conversation_id", "=", conv.id)
      .executeTakeFirstOrThrow();
    expect(Number(count.n)).toBe(1);
  });

  it("refuse un clientMsgId déjà utilisé par un autre membre, sans rien diffuser (#74)", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(a, bob);
    const clientMsgId = randomUUID();

    const aliceBroadcast = nextEvent(bobSocket, "message:new");
    const first = await send(aliceSocket, conv.id, "message d'Alice", clientMsgId);
    expect(first.ok).toBe(true);
    await aliceBroadcast;

    const silent = noEvent(aliceSocket, "message:new");
    const collision = await send(bobSocket, conv.id, "message de Bob", clientMsgId);
    expect(collision).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    // Bob ne reçoit pas le message d'Alice dans son ack, et rien n'est diffusé.
    expect(JSON.stringify(collision)).not.toContain("message d'Alice");
    expect(await silent).toBe(true);
  });

  it("valide le payload", async () => {
    const alice = await registerUser(a.app, "alice");
    const aliceSocket = await open(a, alice);
    const res = (await aliceSocket
      .timeout(2000)
      .emitWithAck("message:send", { conversationId: "nope", clientMsgId: "x", body: "" } as never)) as Ack<Message>;
    expect(res).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  });
});

describe("plusieurs instances (adapter Redis)", () => {
  it("un message envoyé sur l'instance A arrive au membre connecté sur l'instance B", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await groupOf(alice, [bob]);
    const aliceOnA = await open(a, alice);
    const bobOnB = await open(b, bob);

    const received = nextEvent(bobOnB, "message:new");
    const sent = await send(aliceOnA, conv.id, "traverse les instances");
    expect(sent.ok).toBe(true);
    expect((await received).body).toBe("traverse les instances");
  });
});

describe("historique et rattrapage", () => {
  it("conversation:sync renvoie les messages manqués dans l'ordre", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    for (const body of ["un", "deux", "trois"]) await send(aliceSocket, conv.id, body);

    const bobSocket = await open(b, bob);
    const res = (await bobSocket.timeout(2000).emitWithAck("conversation:sync", { conversationId: conv.id, afterSeq: 1 })) as Ack<Message[]>;
    expect(res.ok && res.data.map((m) => [m.seq, m.body])).toEqual([
      [2, "deux"],
      [3, "trois"],
    ]);
  });

  it("GET /conversations/:id/messages pagine par seq et refuse les non-membres", async () => {
    const alice = await registerUser(a.app, "alice");
    const outsider = await registerUser(a.app, "outsider");
    const conv = await groupOf(alice, []);
    const aliceSocket = await open(a, alice);
    for (let i = 1; i <= 5; i++) await send(aliceSocket, conv.id, `m${i}`);

    const get = (user: RegisteredUser, qs: string) =>
      a.app.inject({
        method: "GET",
        url: `/api/v1/conversations/${conv.id}/messages${qs}`,
        headers: { authorization: `Bearer ${user.accessToken}` },
      });

    const latest = await get(alice, "?limit=2");
    expect(latest.json().map((m: Message) => m.seq)).toEqual([4, 5]);
    const older = await get(alice, "?before=4&limit=2");
    expect(older.json().map((m: Message) => m.seq)).toEqual([2, 3]);
    expect((await get(outsider, "")).statusCode).toBe(403);
  });
});

describe("aperçu, non-lus et accusés de lecture", () => {
  it("GET /conversations donne le dernier message et trie par activité ; message:read remet les non-lus à zéro", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const older = await groupOf(alice, [bob]);
    const newer = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(a, bob);
    await send(aliceSocket, newer.id, "dans la récente");
    await send(aliceSocket, older.id, "un");
    await send(aliceSocket, older.id, "deux");

    const list = async () =>
      (
        await a.app.inject({ method: "GET", url: "/api/v1/conversations", headers: { authorization: `Bearer ${bob.accessToken}` } })
      ).json() as ConversationView[];

    let convs = await list();
    // La conversation la plus récemment active passe en tête, avec son dernier message.
    expect(convs[0]?.id).toBe(older.id);
    expect(convs[0]?.lastMessage?.body).toBe("deux");
    expect(convs[0]?.unreadCount).toBe(2);

    const read = (await bobSocket.timeout(2000).emitWithAck("message:read", { conversationId: older.id, seq: 99 })) as Ack<{ lastReadSeq: number }>;
    // Borné au dernier message existant.
    expect(read).toEqual({ ok: true, data: { lastReadSeq: 2 } });
    // Ne recule jamais.
    const back = (await bobSocket.timeout(2000).emitWithAck("message:read", { conversationId: older.id, seq: 1 })) as Ack<{ lastReadSeq: number }>;
    expect(back).toEqual({ ok: true, data: { lastReadSeq: 2 } });

    convs = await list();
    expect(convs.find((c) => c.id === older.id)?.unreadCount).toBe(0);
    expect(convs.find((c) => c.id === newer.id)?.unreadCount).toBe(1);
  });

  it("refuse l'accusé de lecture d'un non-membre", async () => {
    const alice = await registerUser(a.app, "alice");
    const outsider = await registerUser(a.app, "outsider");
    const conv = await groupOf(alice, []);
    const socket = await open(a, outsider);
    const res = (await socket.timeout(2000).emitWithAck("message:read", { conversationId: conv.id, seq: 1 })) as Ack<unknown>;
    expect(res).toMatchObject({ ok: false, error: { code: "CONVERSATION_FORBIDDEN" } });
  });

  it("un changement de rôle est diffusé aux membres connectés", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await groupOf(alice, [bob]);
    const bobOnB = await open(b, bob);
    const updated = nextEvent(bobOnB, "conversation:member-updated");
    await a.app.inject({
      method: "PATCH",
      url: `/api/v1/conversations/${conv.id}/members/${bob.user.id}`,
      headers: { authorization: `Bearer ${alice.accessToken}` },
      payload: { role: "admin" },
    });
    expect(await updated).toEqual({ conversationId: conv.id, userId: bob.user.id, role: "admin", by: alice.user.id });
  });
});

describe("/health/ready", () => {
  it("rapporte Redis quand l'adapter est actif", async () => {
    const res = await a.app.inject({ method: "GET", url: "/api/v1/health/ready" });
    expect(res.json()).toEqual({ status: "ready", checks: { postgres: "up", redis: "up" } });
  });
});


describe("appels 1-1 et signalisation WebRTC", () => {
  it("établit un appel audio, relaie SDP/ICE uniquement entre participants et termine proprement", async () => {
    const alice = await registerUser(a.app, "call-alice");
    const bob = await registerUser(a.app, "call-bob");
    const conv = await privateOf(alice, bob);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(b, bob);

    const incoming = nextEvent(bobSocket, "call:incoming");
    const invite = (await aliceSocket.timeout(2000).emitWithAck("call:invite", { conversationId: conv.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;
    const callId = invite.data.callId;
    expect(await incoming).toMatchObject({ callId, conversationId: conv.id, from: alice.user.id, media: "audio" } satisfies Partial<CallIncomingEvent>);

    const accepted = nextEvent(aliceSocket, "call:accepted");
    const accept = (await bobSocket.timeout(2000).emitWithAck("call:accept", { callId })) as CallAck<{ callId: string }>;
    expect(accept).toEqual({ ok: true, data: { callId } });
    expect(await accepted).toEqual({ callId, userId: bob.user.id } satisfies CallAcceptedEvent);

    const cameraState = nextEvent(bobSocket, "call:media-state");
    const cameraAck = (await aliceSocket.timeout(2000).emitWithAck("call:media-state", {
      callId, to: bob.user.id, cameraEnabled: false,
    })) as CallAck<{ relayed: true }>;
    expect(cameraAck.ok).toBe(true);
    expect(await cameraState).toEqual({ callId, from: alice.user.id, cameraEnabled: false });

    const offer = nextEvent(bobSocket, "rtc:offer");
    const offerAck = (await aliceSocket.timeout(2000).emitWithAck("rtc:offer", { callId, to: bob.user.id, sdp: "v=0" })) as CallAck<{ relayed: true }>;
    expect(offerAck).toEqual({ ok: true, data: { relayed: true } });
    expect(await offer).toEqual({ callId, from: alice.user.id, sdp: "v=0" } satisfies RtcDescriptionEvent);

    const answer = nextEvent(aliceSocket, "rtc:answer");
    const answerAck = (await bobSocket.timeout(2000).emitWithAck("rtc:answer", { callId, to: alice.user.id, sdp: "v=0-answer" })) as CallAck<{ relayed: true }>;
    expect(answerAck.ok).toBe(true);
    expect(await answer).toEqual({ callId, from: bob.user.id, sdp: "v=0-answer" } satisfies RtcDescriptionEvent);

    const candidate = nextEvent(bobSocket, "rtc:ice-candidate");
    const candidateAck = (await aliceSocket.timeout(2000).emitWithAck("rtc:ice-candidate", {
      callId, to: bob.user.id, candidate: { candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 },
    })) as CallAck<{ relayed: true }>;
    expect(candidateAck.ok).toBe(true);
    expect(await candidate).toEqual({
      callId, from: alice.user.id, candidate: { candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 },
    } satisfies RtcIceCandidateEvent);

    const endedA = nextEvent(aliceSocket, "call:ended");
    const endedB = nextEvent(bobSocket, "call:ended");
    const hangup = (await bobSocket.timeout(2000).emitWithAck("call:hangup", { callId })) as CallAck<{ callId: string }>;
    expect(hangup.ok).toBe(true);
    expect(await endedA).toEqual({ callId, reason: "hangup" } satisfies CallEndedEvent);
    expect(await endedB).toEqual({ callId, reason: "hangup" } satisfies CallEndedEvent);

    const call = await testDb.db.selectFrom("calls").select(["ended_at", "end_reason"]).where("id", "=", callId).executeTakeFirstOrThrow();
    expect(call.ended_at).not.toBeNull();
    expect(call.end_reason).toBe("hangup");
    const participants = await testDb.db.selectFrom("call_participants").select(["user_id", "left_at"]).where("call_id", "=", callId).execute();
    expect(participants).toHaveLength(2);
    expect(participants.every((p) => p.left_at !== null)).toBe(true);
  });

  it("refuse un appel, termine avec rejected et empêche une seconde invitation pendant un appel actif", async () => {
    const alice = await registerUser(a.app, "call-alice");
    const bob = await registerUser(a.app, "call-bob");
    const carol = await registerUser(a.app, "call-carol");
    const ab = await privateOf(alice, bob);
    const bc = await privateOf(bob, carol);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(b, bob);
    const carolSocket = await open(b, carol);

    const incoming = nextEvent(bobSocket, "call:incoming");
    const invite = (await aliceSocket.timeout(2000).emitWithAck("call:invite", { conversationId: ab.id, media: "video" })) as CallAck<CallInviteAck>;
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;
    await incoming;
    const rejected = nextEvent(aliceSocket, "call:ended");
    const reject = (await bobSocket.timeout(2000).emitWithAck("call:reject", { callId: invite.data.callId })) as CallAck<{ callId: string }>;
    expect(reject.ok).toBe(true);
    expect(await rejected).toEqual({ callId: invite.data.callId, reason: "rejected" });

    const incomingCarol = nextEvent(carolSocket, "call:incoming");
    const bobInvite = (await bobSocket.timeout(2000).emitWithAck("call:invite", { conversationId: bc.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(bobInvite.ok).toBe(true);
    if (!bobInvite.ok) return;
    await incomingCarol;
    const bobAccepted = nextEvent(bobSocket, "call:accepted");
    await carolSocket.timeout(2000).emitWithAck("call:accept", { callId: bobInvite.data.callId });
    await bobAccepted;

    const noIncoming = noEvent(bobSocket, "call:incoming");
    const busyEnded = nextEvent(aliceSocket, "call:ended");
    const busy = (await aliceSocket.timeout(2000).emitWithAck("call:invite", { conversationId: ab.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(busy.ok).toBe(true);
    if (!busy.ok) return;
    expect(await busyEnded).toEqual({ callId: busy.data.callId, reason: "busy" });
    expect(await noIncoming).toBe(true);
  });

  it("expire une sonnerie sans réponse et refuse les relais vers un tiers", async () => {
    const alice = await registerUser(a.app, "call-alice");
    const bob = await registerUser(a.app, "call-bob");
    const outsider = await registerUser(a.app, "call-outsider");
    const conv = await privateOf(alice, bob);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(b, bob);
    const outsiderSocket = await open(b, outsider);

    const incoming = nextEvent(bobSocket, "call:incoming");
    const invite = (await aliceSocket.timeout(2000).emitWithAck("call:invite", { conversationId: conv.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;
    await incoming;
    const ended = await nextEvent(aliceSocket, "call:ended", 7000);
    expect(ended).toEqual({ callId: invite.data.callId, reason: "timeout" });

    const notMember = (await outsiderSocket.timeout(2000).emitWithAck("call:invite", { conversationId: conv.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(notMember).toMatchObject({ ok: false, error: { code: "CONVERSATION_FORBIDDEN" } });

    const incoming2 = nextEvent(bobSocket, "call:incoming");
    const invite2 = (await aliceSocket.timeout(2000).emitWithAck("call:invite", { conversationId: conv.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(invite2.ok).toBe(true);
    if (!invite2.ok) return;
    await incoming2;
    const accepted = nextEvent(aliceSocket, "call:accepted");
    await bobSocket.timeout(2000).emitWithAck("call:accept", { callId: invite2.data.callId });
    await accepted;
    const noOffer = noEvent(outsiderSocket, "rtc:offer");
    const forbiddenRelay = (await aliceSocket.timeout(2000).emitWithAck("rtc:offer", {
      callId: invite2.data.callId, to: outsider.user.id, sdp: "v=0",
    })) as CallAck<{ relayed: true }>;
    expect(forbiddenRelay).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await noOffer).toBe(true);
  }, 15_000);

  it("termine l'appel si un participant reste déconnecté au-delà du délai de grâce", async () => {
    const alice = await registerUser(a.app, "call-alice");
    const bob = await registerUser(a.app, "call-bob");
    const conv = await privateOf(alice, bob);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(b, bob);
    const incoming = nextEvent(bobSocket, "call:incoming");
    const invite = (await aliceSocket.timeout(2000).emitWithAck("call:invite", { conversationId: conv.id, media: "audio" })) as CallAck<CallInviteAck>;
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;
    await incoming;
    const accepted = nextEvent(aliceSocket, "call:accepted");
    await bobSocket.timeout(2000).emitWithAck("call:accept", { callId: invite.data.callId });
    await accepted;
    const ended = nextEvent(aliceSocket, "call:ended", 6000);
    bobSocket.close();
    expect(await ended).toEqual({ callId: invite.data.callId, reason: "disconnected" });
  });
});

describe("typing:set → typing:update", () => {
  it("relaie la frappe aux autres membres, sur une autre instance, et pas aux non-membres", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const outsider = await registerUser(a.app, "outsider");
    const conv = await groupOf(alice, [bob]);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(b, bob);
    const outsiderSocket = await open(a, outsider);

    const received = nextEvent(bobSocket, "typing:update");
    const silent = noEvent(outsiderSocket, "typing:update");
    const ack = await aliceSocket.timeout(2000).emitWithAck("typing:set", { conversationId: conv.id, typing: true });
    expect(ack).toEqual({ ok: true, data: { relayed: true } });
    expect(await received).toEqual({ conversationId: conv.id, userId: alice.user.id, typing: true });
    expect(await silent).toBe(true);
  });

  it("refuse un non-membre", async () => {
    const alice = await registerUser(a.app, "alice");
    const outsider = await registerUser(a.app, "outsider");
    const conv = await groupOf(alice, []);
    const outsiderSocket = await open(a, outsider);
    const ack = await outsiderSocket.timeout(2000).emitWithAck("typing:set", { conversationId: conv.id, typing: true });
    expect(ack).toMatchObject({ ok: false, error: { code: "CONVERSATION_FORBIDDEN" } });
  });
});

describe("message:read → message:read-by", () => {
  it("prévient les autres membres de la lecture, et la position est rendue par GET /conversations", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const conv = await privateOf(alice, bob);
    const aliceSocket = await open(a, alice);
    const bobSocket = await open(b, bob);
    await send(aliceSocket, conv.id, "tu as vu ?");

    const readBy = nextEvent(aliceSocket, "message:read-by");
    const ack = await bobSocket.timeout(2000).emitWithAck("message:read", { conversationId: conv.id, seq: 1 });
    expect(ack).toEqual({ ok: true, data: { lastReadSeq: 1 } });
    expect(await readBy).toEqual({ conversationId: conv.id, userId: bob.user.id, lastReadSeq: 1 });

    const res = await a.app.inject({ method: "GET", url: "/api/v1/conversations", headers: { authorization: `Bearer ${alice.accessToken}` } });
    const view = (res.json() as ConversationView[]).find((c) => c.id === conv.id);
    expect(view?.members.find((m) => m.user.id === bob.user.id)?.lastReadSeq).toBe(1);
  });
});

describe("présence", () => {
  it("annonce l'arrivée et le départ d'un contact, et répond aux requêtes limitées aux contacts", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    const stranger = await registerUser(a.app, "stranger");
    await privateOf(alice, bob);
    const aliceSocket = await open(a, alice);

    const online = nextEvent(aliceSocket, "presence:update");
    const bobSocket = await open(b, bob);
    expect(await online).toEqual({ userId: bob.user.id, online: true });

    // Un inconnu connecté n'est jamais révélé, même s'il est demandé explicitement.
    await open(a, stranger);
    const query = await aliceSocket.timeout(2000).emitWithAck("presence:query", { userIds: [bob.user.id, stranger.user.id] });
    expect(query).toEqual({ ok: true, data: { online: [bob.user.id] } });

    const offline = nextEvent(aliceSocket, "presence:update");
    bobSocket.close();
    expect(await offline).toEqual({ userId: bob.user.id, online: false });
  });

  it("reste « en ligne » tant qu'il reste une socket ouverte", async () => {
    const alice = await registerUser(a.app, "alice");
    const bob = await registerUser(a.app, "bob");
    await privateOf(alice, bob);
    const aliceSocket = await open(a, alice);
    const online = nextEvent(aliceSocket, "presence:update");
    const first = await open(a, bob);
    await online;
    await open(b, bob);
    // La deuxième socket ne réannonce pas « en ligne » (le calcul côté serveur est asynchrone :
    // on l'attend avant de fermer la première, sinon le test mesurerait une course).
    expect(await noEvent(aliceSocket, "presence:update", 400)).toBe(true);
    const silent = noEvent(aliceSocket, "presence:update", 600);
    first.close();
    expect(await silent).toBe(true);
  });
});

describe("reprise des appels après un redémarrage de l'API (T27)", () => {
  /** Un appel laissé actif en base par un processus précédent : ses minuteries (en mémoire) ont disparu avec lui. */
  async function leftActiveByPreviousProcess(participants: RegisteredUser[], opts: { startedMsAgo?: number; answered: boolean }) {
    const [initiator, other] = participants as [RegisteredUser, RegisteredUser];
    const conv = await privateOf(initiator, other);
    const call = await testDb.db
      .insertInto("calls")
      .values({
        conversation_id: conv.id,
        media: "audio",
        initiator_id: initiator.user.id,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    // `started_at` a une valeur par défaut que le typage des insertions ne laisse pas fixer : on la recule par SQL.
    await sql`update calls set started_at = now() - ${opts.startedMsAgo ?? 0} * interval '1 millisecond' where id = ${call.id}`.execute(testDb.db);
    const rows = opts.answered ? [initiator, other] : [initiator];
    await testDb.db.insertInto("call_participants").values(rows.map((u) => ({ call_id: call.id, user_id: u.user.id }))).execute();
    return call.id;
  }

  const stateOf = (callId: string) =>
    testDb.db.selectFrom("calls").select(["ended_at", "end_reason"]).where("id", "=", callId).executeTakeFirstOrThrow();

  async function waitUntilEnded(callId: string, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const state = await stateOf(callId);
      if (state.ended_at || Date.now() > deadline) return state;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  it("un appel resté en sonnerie reprend son délai et se termine (timeout) au lieu de bloquer ses participants", async () => {
    const alice = await registerUser(a.app, "rec-ring-alice");
    const bob = await registerUser(a.app, "rec-ring-bob");
    // Sonnerie de 5 s lancée il y a 4,5 s par le processus précédent : il reste 0,5 s.
    const callId = await leftActiveByPreviousProcess([alice, bob], { startedMsAgo: 4_500, answered: false });
    expect((await stateOf(callId)).ended_at).toBeNull();

    const restarted = await startInstance(config, { db: testDb.db }); // simule le redémarrage : la reprise a lieu au démarrage
    try {
      const state = await waitUntilEnded(callId, 3_000);
      expect(state.ended_at).not.toBeNull();
      expect(state.end_reason).toBe("timeout");
    } finally {
      await restarted.close();
    }
  }, 15_000);

  it("un appel dont les participants ne se reconnectent pas est terminé (disconnected) à la fin du délai de grâce", async () => {
    const alice = await registerUser(a.app, "rec-gone-alice");
    const bob = await registerUser(a.app, "rec-gone-bob");
    const callId = await leftActiveByPreviousProcess([alice, bob], { answered: true });

    const restarted = await startInstance(config, { db: testDb.db });
    try {
      expect((await stateOf(callId)).ended_at).toBeNull(); // pendant le délai de grâce, rien n'est terminé
      const state = await waitUntilEnded(callId, 7_000); // grâce de 3 s
      expect(state.ended_at).not.toBeNull();
      expect(state.end_reason).toBe("disconnected");
    } finally {
      await restarted.close();
    }
  }, 20_000);

  it("un appel en cours dont les deux participants se reconnectent à temps survit au redémarrage", async () => {
    const alice = await registerUser(a.app, "rec-live-alice");
    const bob = await registerUser(a.app, "rec-live-bob");
    const callId = await leftActiveByPreviousProcess([alice, bob], { answered: true });

    const restarted = await startInstance(config, { db: testDb.db });
    try {
      // Les clients se reconnectent comme après une coupure : chaque connexion annule sa minuterie de grâce.
      const aliceSocket = await connect(restarted.url, alice.accessToken);
      const bobSocket = await connect(restarted.url, bob.accessToken);
      sockets.push(aliceSocket, bobSocket);
      await new Promise((resolve) => setTimeout(resolve, 4_500)); // plus que le délai de grâce (3 s)
      const state = await stateOf(callId);
      expect(state.ended_at).toBeNull();
      expect(state.end_reason).toBeNull();
    } finally {
      for (const socket of sockets.splice(0)) socket.close(); // avant l'instance : sa fermeture attend ses clients
      await restarted.close();
    }
  }, 20_000);
});
