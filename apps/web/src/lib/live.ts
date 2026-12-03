import type { Ack, PresenceEvent, PresenceQueryAck, TypingEvent } from "@chatisen/shared";
import type { ChatSocket } from "./socket";

/** Sans nouveau signal pendant ce délai, l'indicateur de frappe d'un contact s'efface (perte de réseau, onglet fermé). */
export const TYPING_TTL_MS = 6_000;
/** Pendant la frappe, « typing: true » est renvoyé au plus une fois par intervalle (limite serveur : 30 / 10 s). */
export const TYPING_RESEND_MS = 3_000;
/** Sans touche frappée pendant ce délai, on annonce la fin de la frappe. */
export const TYPING_IDLE_MS = 4_000;

type Listener = () => void;

/**
 * Signaux éphémères du temps réel :
 * contacts en ligne et membres en train d'écrire. Rien n'est stocké côté serveur ;
 * l'état est reconstruit à chaque (re)connexion par `presence:query`.
 */
export class LiveSignals {
  private readonly online = new Set<string>();
  private watched: string[] = [];
  /** conversationId → (userId → minuterie d'expiration). */
  private readonly typing = new Map<string, Map<string, ReturnType<typeof setTimeout>>>();
  private readonly listeners = new Set<Listener>();
  /** Frappe locale : dernier envoi de « true » et minuterie d'inactivité, par conversation. */
  private readonly mine = new Map<string, { sentAt: number; idle: ReturnType<typeof setTimeout> }>();

  constructor(
    private readonly socket: ChatSocket,
    private readonly now: () => number = Date.now,
  ) {
    socket.on("connect", () => void this.query());
    socket.on("disconnect", () => {
      // Hors ligne nous-mêmes : on ne sait plus rien de la présence des autres.
      this.online.clear();
      for (const users of this.typing.values()) for (const t of users.values()) clearTimeout(t);
      this.typing.clear();
      this.notify();
    });
    socket.on("presence:update", (e: PresenceEvent) => {
      if (e.online) this.online.add(e.userId);
      else this.online.delete(e.userId);
      this.notify();
    });
    socket.on("typing:update", (e: TypingEvent) => this.onTyping(e));
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  isOnline(userId: string): boolean {
    return this.online.has(userId);
  }

  /** Membres (hors soi) en train d'écrire dans la conversation. */
  typingIn(conversationId: string): string[] {
    return [...(this.typing.get(conversationId)?.keys() ?? [])];
  }

  /** Contacts dont on veut la présence (membres de ses conversations) ; interrogés dès que connecté. */
  watch(userIds: string[]): void {
    const next = [...new Set(userIds)].sort();
    if (next.join() === this.watched.join()) return;
    this.watched = next;
    void this.query();
  }

  /** À appeler à chaque saisie dans la zone de texte. */
  keystroke(conversationId: string): void {
    const current = this.mine.get(conversationId);
    if (current) clearTimeout(current.idle);
    const idle = setTimeout(() => this.stopTyping(conversationId), TYPING_IDLE_MS);
    if (!current || this.now() - current.sentAt >= TYPING_RESEND_MS) {
      this.mine.set(conversationId, { sentAt: this.now(), idle });
      this.sendTyping(conversationId, true);
    } else {
      this.mine.set(conversationId, { sentAt: current.sentAt, idle });
    }
  }

  /** Fin de frappe : envoi du message, champ vidé, conversation quittée ou inactivité. */
  stopTyping(conversationId: string): void {
    const current = this.mine.get(conversationId);
    if (!current) return;
    clearTimeout(current.idle);
    this.mine.delete(conversationId);
    this.sendTyping(conversationId, false);
  }

  private sendTyping(conversationId: string, typing: boolean): void {
    if (!this.socket.connected) return;
    // Signal sans importance : ni attente ni nouvel essai en cas d'échec.
    this.socket.timeout(5_000).emitWithAck("typing:set", { conversationId, typing }).catch(() => undefined);
  }

  private onTyping(e: TypingEvent): void {
    let users = this.typing.get(e.conversationId);
    const previous = users?.get(e.userId);
    if (previous) clearTimeout(previous);
    if (e.typing) {
      if (!users) this.typing.set(e.conversationId, (users = new Map()));
      users.set(e.userId, setTimeout(() => this.onTyping({ ...e, typing: false }), TYPING_TTL_MS));
    } else if (users) {
      users.delete(e.userId);
      if (users.size === 0) this.typing.delete(e.conversationId);
    }
    this.notify();
  }

  private async query(): Promise<void> {
    if (!this.socket.connected || this.watched.length === 0) return;
    try {
      const res = (await this.socket
        .timeout(10_000)
        .emitWithAck("presence:query", { userIds: this.watched.slice(0, 200) })) as Ack<PresenceQueryAck>;
      if (!res.ok) return;
      this.online.clear();
      for (const id of res.data.online) this.online.add(id);
      this.notify();
    } catch {
      // Réessayé à la prochaine connexion ou au prochain changement de contacts.
    }
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }
}

/** « Bob est en train d'écrire… », « Bob et Alice… », « Plusieurs personnes… ». */
export function typingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} est en train d'écrire…`;
  if (names.length === 2) return `${names[0]} et ${names[1]} sont en train d'écrire…`;
  return "Plusieurs personnes sont en train d'écrire…";
}
