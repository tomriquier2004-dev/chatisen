import { describe, expect, it } from "vitest";
import type { ConversationView } from "@chatisen/shared";
import { firstName, greeting, summarize, unreadSentence } from "./summary";

const ME = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const ZOE = "33333333-3333-4333-8333-333333333333";
const member = (id: string, displayName: string) => ({
  user: { id, username: displayName.toLowerCase(), displayName },
  role: "member" as const,
  lastReadSeq: 0,
});

const conv = (id: string, type: "private" | "group", others: Array<[string, string]>, unreadCount = 0): ConversationView => ({
  id,
  type,
  title: type === "group" ? id : null,
  members: [member(ME, "Moi"), ...others.map(([uid, name]) => member(uid, name))],
  lastSeq: unreadCount,
  lastReadSeq: 0,
  unreadCount,
  lastMessage: null,
  createdAt: "2026-12-10T08:00:00Z",
});

describe("résumé de l'accueil", () => {
  const list = [
    conv("g1", "group", [[BOB, "Bob"], [ZOE, "Zoé"]], 3),
    conv("p1", "private", [[BOB, "Bob"]], 1),
    conv("p2", "private", [[ZOE, "Zoé"]]),
    conv("g2", "group", [[ZOE, "Zoé"]]),
    conv("g3", "group", [[BOB, "Bob"]]),
  ];

  it("compte les non-lus et les conversations concernées", () => {
    const s = summarize(list, ME, () => false);
    expect(s.unreadTotal).toBe(4);
    expect(s.unreadConversations).toBe(2);
  });

  it("garde les conversations les plus récentes, dans l'ordre de la liste", () => {
    expect(summarize(list, ME, () => false).recent.map((c) => c.id)).toEqual(["g1", "p1", "p2", "g2"]);
  });

  it("liste chaque contact en ligne une fois, avec sa conversation privée, sans soi-même", () => {
    const s = summarize(list, ME, (id) => id !== ZOE);
    expect(s.online).toEqual([{ id: BOB, displayName: "Bob", privateConversationId: "p1" }]);
  });

  it("un contact en ligne sans conversation privée n'a pas de lien direct", () => {
    const s = summarize([conv("g1", "group", [[BOB, "Bob"]])], ME, () => true);
    expect(s.online).toEqual([{ id: BOB, displayName: "Bob", privateConversationId: null }]);
  });

  it("liste vide : rien à résumer", () => {
    expect(summarize([], ME, () => true)).toEqual({ unreadTotal: 0, unreadConversations: 0, recent: [], online: [] });
  });
});

describe("textes de l'accueil", () => {
  it("salue selon l'heure locale", () => {
    expect(greeting(new Date(2026, 11, 10, 9))).toBe("Bonjour");
    expect(greeting(new Date(2026, 11, 10, 19))).toBe("Bonsoir");
  });

  it("prend le premier mot du nom affiché", () => {
    expect(firstName("Camille Martin")).toBe("Camille");
    expect(firstName("  Zoé ")).toBe("Zoé");
  });

  it("accorde la phrase des non-lus", () => {
    expect(unreadSentence({ unreadTotal: 0, unreadConversations: 0 })).toBe("Vous êtes à jour : aucun message non lu.");
    expect(unreadSentence({ unreadTotal: 1, unreadConversations: 1 })).toBe("Vous avez 1 message non lu dans 1 conversation.");
    expect(unreadSentence({ unreadTotal: 5, unreadConversations: 2 })).toBe("Vous avez 5 messages non lus dans 2 conversations.");
  });
});
