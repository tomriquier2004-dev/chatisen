import type { ConversationView } from "@chatisen/shared";

/** Contact en ligne affiché sur l'accueil, avec sa conversation privée si elle existe. */
export interface OnlineContact {
  id: string;
  displayName: string;
  privateConversationId: string | null;
}

/** Ce que la page d'accueil résume, calculé à partir de la liste déjà chargée (aucun appel API). */
export interface HomeSummary {
  unreadTotal: number;
  unreadConversations: number;
  /** Conversations les plus récentes, dans l'ordre de la liste (activité décroissante). */
  recent: ConversationView[];
  online: OnlineContact[];
}

export const RECENT_LIMIT = 4;

export function summarize(conversations: ConversationView[], meId: string, isOnline: (userId: string) => boolean): HomeSummary {
  const unread = conversations.filter((c) => c.unreadCount > 0);
  const contacts = new Map<string, OnlineContact>();
  for (const c of conversations) {
    for (const { user } of c.members) {
      if (user.id === meId || !isOnline(user.id)) continue;
      const known = contacts.get(user.id);
      const privateId = c.type === "private" ? c.id : null;
      if (!known) contacts.set(user.id, { id: user.id, displayName: user.displayName, privateConversationId: privateId });
      else if (privateId && !known.privateConversationId) known.privateConversationId = privateId;
    }
  }
  return {
    unreadTotal: unread.reduce((sum, c) => sum + c.unreadCount, 0),
    unreadConversations: unread.length,
    recent: conversations.slice(0, RECENT_LIMIT),
    online: [...contacts.values()].sort((a, b) => a.displayName.localeCompare(b.displayName, "fr")),
  };
}

/** « Bonjour » le jour, « Bonsoir » à partir de 18 h (heure locale du navigateur). */
export function greeting(now: Date = new Date()): string {
  return now.getHours() >= 18 || now.getHours() < 5 ? "Bonsoir" : "Bonjour";
}

/** Prénom pour la salutation : premier mot du nom affiché. */
export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] || displayName;
}

/** Phrase d'état sous la salutation. */
export function unreadSentence({ unreadTotal, unreadConversations }: Pick<HomeSummary, "unreadTotal" | "unreadConversations">): string {
  if (unreadTotal === 0) return "Vous êtes à jour : aucun message non lu.";
  const messages = unreadTotal === 1 ? "1 message non lu" : `${unreadTotal} messages non lus`;
  const where = unreadConversations === 1 ? "dans 1 conversation" : `dans ${unreadConversations} conversations`;
  return `Vous avez ${messages} ${where}.`;
}
