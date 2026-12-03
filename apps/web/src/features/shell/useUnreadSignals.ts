import { useEffect, useRef } from "preact/hooks";
import type { ConversationView } from "@chatisen/shared";
import { realtime } from "../../app/services";
import { notificationBody, notificationSupport, unreadTitle } from "../../lib/notify";
import { titleOf } from "../conversations/model";

/**
 * Nouveaux messages vus hors de l'écran : nombre de non-lus dans le titre de l'onglet et, si
 * l'utilisateur l'a autorisé, une notification du navigateur quand l'onglet est caché.
 * Un clic sur la notification ramène à l'onglet et ouvre la conversation.
 */
export function useUnreadSignals(conversations: ConversationView[], meId: string, open: (id: string) => void): void {
  const total = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  useEffect(() => {
    document.title = unreadTitle(total);
  }, [total]);
  useEffect(() => () => void (document.title = unreadTitle(0)), []);

  const latest = useRef({ conversations, open });
  latest.current = { conversations, open };

  useEffect(
    () =>
      realtime.onMessage((message) => {
        if (message.senderId === meId || document.visibilityState === "visible") return;
        if (notificationSupport() !== "granted") return;
        const conversation = latest.current.conversations.find((c) => c.id === message.conversationId);
        if (!conversation) return;
        const author = conversation.members.find((m) => m.user.id === message.senderId)?.user.displayName ?? "Nouveau message";
        const title = conversation.type === "group" ? `${author} · ${titleOf(conversation, meId)}` : author;
        const notification = new Notification(title, {
          body: notificationBody(message.body),
          // Une seule notification par conversation : la suivante remplace la précédente.
          tag: message.conversationId,
          icon: "/favicon.svg",
        });
        notification.onclick = () => {
          window.focus();
          latest.current.open(message.conversationId);
          notification.close();
        };
      }),
    [meId],
  );
}
