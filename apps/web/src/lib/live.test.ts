import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatSocket } from "./socket";
import { LiveSignals, TYPING_IDLE_MS, TYPING_RESEND_MS, TYPING_TTL_MS, typingLabel } from "./live";

const CONV = "22222222-2222-4222-8222-222222222222";
const BOB = "11111111-1111-4111-8111-111111111111";
const CLAIRE = "33333333-3333-4333-8333-333333333333";

function fakeSocket(acks: Record<string, (payload: unknown) => unknown> = {}) {
  const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
  const emitted: Array<[string, unknown]> = [];
  const socket = {
    connected: true,
    on(event: string, fn: (...args: unknown[]) => void) {
      handlers.set(event, [...(handlers.get(event) ?? []), fn]);
      return socket;
    },
    timeout: () => ({
      emitWithAck: async (event: string, payload: unknown) => {
        emitted.push([event, payload]);
        return acks[event]?.(payload) ?? { ok: true, data: {} };
      },
    }),
  };
  const fire = (event: string, ...args: unknown[]) => handlers.get(event)?.forEach((h) => h(...args));
  return { socket: socket as unknown as ChatSocket & { connected: boolean }, fire, emitted };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("LiveSignals : présence", () => {
  it("interroge la présence des contacts suivis à la connexion, puis suit les annonces", async () => {
    const { socket, fire, emitted } = fakeSocket({ "presence:query": () => ({ ok: true, data: { online: [BOB] } }) });
    const live = new LiveSignals(socket);
    live.watch([CLAIRE, BOB, BOB]);
    await vi.runAllTicks();
    await Promise.resolve();
    expect(emitted).toContainEqual(["presence:query", { userIds: [BOB, CLAIRE] }]);
    expect(live.isOnline(BOB)).toBe(true);

    fire("presence:update", { userId: CLAIRE, online: true });
    fire("presence:update", { userId: BOB, online: false });
    expect(live.isOnline(CLAIRE)).toBe(true);
    expect(live.isOnline(BOB)).toBe(false);
  });

  it("oublie toute la présence quand on perd soi-même la connexion", () => {
    const { socket, fire } = fakeSocket();
    const live = new LiveSignals(socket);
    fire("presence:update", { userId: BOB, online: true });
    fire("disconnect");
    expect(live.isOnline(BOB)).toBe(false);
  });
});

describe("LiveSignals : frappe", () => {
  it("affiche un membre qui écrit, et l'efface sans nouvelle au bout du délai", () => {
    const { socket, fire } = fakeSocket();
    const live = new LiveSignals(socket);
    const listener = vi.fn();
    live.subscribe(listener);
    fire("typing:update", { conversationId: CONV, userId: BOB, typing: true });
    expect(live.typingIn(CONV)).toEqual([BOB]);
    vi.advanceTimersByTime(TYPING_TTL_MS);
    expect(live.typingIn(CONV)).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("efface immédiatement à la fin de frappe annoncée", () => {
    const { socket, fire } = fakeSocket();
    const live = new LiveSignals(socket);
    fire("typing:update", { conversationId: CONV, userId: BOB, typing: true });
    fire("typing:update", { conversationId: CONV, userId: BOB, typing: false });
    expect(live.typingIn(CONV)).toEqual([]);
  });

  it("limite les envois pendant la frappe et annonce la fin après inactivité", () => {
    const { socket, emitted } = fakeSocket();
    const live = new LiveSignals(socket);
    const sent = () => emitted.filter(([e]) => e === "typing:set").map(([, p]) => (p as { typing: boolean }).typing);
    live.keystroke(CONV);
    vi.advanceTimersByTime(500);
    live.keystroke(CONV);
    expect(sent()).toEqual([true]);
    vi.advanceTimersByTime(TYPING_RESEND_MS);
    live.keystroke(CONV);
    expect(sent()).toEqual([true, true]);
    vi.advanceTimersByTime(TYPING_IDLE_MS);
    expect(sent()).toEqual([true, true, false]);
  });

  it("annonce la fin de frappe à l'envoi, une seule fois", () => {
    const { socket, emitted } = fakeSocket();
    const live = new LiveSignals(socket);
    live.keystroke(CONV);
    live.stopTyping(CONV);
    live.stopTyping(CONV);
    expect(emitted.filter(([e]) => e === "typing:set")).toHaveLength(2);
  });
});

describe("typingLabel", () => {
  it("accorde la phrase au nombre de personnes", () => {
    expect(typingLabel([])).toBeNull();
    expect(typingLabel(["Bob"])).toBe("Bob est en train d'écrire…");
    expect(typingLabel(["Bob", "Claire"])).toBe("Bob et Claire sont en train d'écrire…");
    expect(typingLabel(["Bob", "Claire", "Dan"])).toBe("Plusieurs personnes sont en train d'écrire…");
  });
});
