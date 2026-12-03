import type { TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { describe, expect, it } from "vitest";
import { AckSchema, CLIENT_EVENTS, MessageReadAck, SERVER_EVENTS } from "./realtime";

const ID = "6f1c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f";
const OTHER = "7a2b3c4d-5e6f-4a1b-9c2d-3e4f5a6b7c8d";

/** Un exemple valide de chaque payload : chaque événement du catalogue doit en avoir un. */
const VALID: Record<string, unknown> = {
  "message:send": { conversationId: ID, clientMsgId: OTHER, body: "Bonjour" },
  "conversation:sync": { conversationId: ID, afterSeq: 0 },
  "message:read": { conversationId: ID, seq: 3 },
  "call:invite": { conversationId: ID, media: "video" },
  "call:accept": { callId: ID },
  "call:reject": { callId: ID },
  "call:hangup": { callId: ID, reason: "failed" },
  "call:media-state": { callId: ID, to: OTHER, cameraEnabled: false },
  "rtc:offer": { callId: ID, to: OTHER, sdp: "v=0" },
  "rtc:answer": { callId: ID, to: OTHER, sdp: "v=0" },
  "rtc:ice-candidate": { callId: ID, to: OTHER, candidate: { candidate: "candidate:1 1 udp 1 10.0.0.1 9 typ host", sdpMid: "0", sdpMLineIndex: 0 } },
  "typing:set": { conversationId: ID, typing: true },
  "presence:query": { userIds: [OTHER] },
};
const VALID_SERVER: Record<string, unknown> = {
  "message:new": { id: ID, conversationId: ID, senderId: OTHER, seq: 1, clientMsgId: OTHER, body: "Bonjour", createdAt: "2026-12-03T08:00:00.000Z" },
  "conversation:member-added": { conversationId: ID, userId: OTHER, role: "member", by: ID },
  "conversation:member-removed": { conversationId: ID, userId: OTHER, by: ID, reason: "left" },
  "conversation:member-updated": { conversationId: ID, userId: OTHER, role: "admin", by: ID },
  "call:incoming": { callId: ID, conversationId: ID, from: OTHER, media: "audio" },
  "call:accepted": { callId: ID, userId: OTHER },
  "call:ended": { callId: ID, reason: "hangup" },
  "call:media-state": { callId: ID, from: OTHER, cameraEnabled: true },
  "rtc:offer": { callId: ID, from: OTHER, sdp: "v=0" },
  "rtc:answer": { callId: ID, from: OTHER, sdp: "v=0" },
  "rtc:ice-candidate": { callId: ID, from: OTHER, candidate: { candidate: "candidate:1 1 udp 1 10.0.0.1 9 typ host", sdpMid: "0", sdpMLineIndex: 0 } },
  "typing:update": { conversationId: ID, userId: OTHER, typing: false },
  "message:read-by": { conversationId: ID, userId: OTHER, lastReadSeq: 3 },
  "presence:update": { userId: OTHER, online: true },
};

const cases = (catalog: Record<string, { payload: TSchema }>, examples: Record<string, unknown>) =>
  Object.entries(catalog).map(([name, event]) => [name, event.payload, examples[name]] as const);

describe.each([
  ["client → serveur", CLIENT_EVENTS, VALID],
  ["serveur → client", SERVER_EVENTS, VALID_SERVER],
] as const)("catalogue Socket.IO %s", (_dir, catalog, examples) => {
  it("a un exemple pour chaque événement, et rien de plus", () => {
    expect(Object.keys(examples).sort()).toEqual(Object.keys(catalog).sort());
  });

  it.each(cases(catalog, examples))("%s accepte un payload valide", (_name, schema, example) => {
    expect(Value.Check(schema, example)).toBe(true);
  });

  it.each(cases(catalog, examples))("%s refuse un champ inconnu", (_name, schema, example) => {
    expect(Value.Check(schema, { ...(example as object), extra: 1 })).toBe(false);
  });

  it.each(cases(catalog, examples))("%s refuse un payload vide", (_name, schema) => {
    expect(Value.Check(schema, {})).toBe(false);
  });

  it("documente chaque événement par un résumé et au moins une exigence", () => {
    for (const event of Object.values(catalog)) {
      expect(event.summary.length).toBeGreaterThan(0);
      expect(event.requirements.length).toBeGreaterThan(0);
      for (const req of event.requirements) expect(req).toMatch(/^(FR|NFR|SEC)-\d{2}$/);
    }
  });
});

describe("AckSchema", () => {
  const ack = AckSchema(MessageReadAck);

  it("accepte un succès et une erreur au format unique", () => {
    expect(Value.Check(ack, { ok: true, data: { lastReadSeq: 4 } })).toBe(true);
    expect(Value.Check(ack, { ok: false, error: { code: "CONVERSATION_FORBIDDEN", message: "…", requestId: "r" } })).toBe(true);
  });

  it("refuse un code d'erreur inconnu ou un détail interne", () => {
    expect(Value.Check(ack, { ok: false, error: { code: "OOPS", message: "…", requestId: "r" } })).toBe(false);
    expect(Value.Check(ack, { ok: false, error: { code: "INTERNAL_ERROR", message: "…", requestId: "r", stack: "…" } })).toBe(false);
  });

  it("refuse un succès sans données conformes", () => {
    expect(Value.Check(ack, { ok: true, data: { lastReadSeq: -1 } })).toBe(false);
    expect(Value.Check(ack, { ok: true })).toBe(false);
  });
});
