/** Signaux de nouveaux messages hors de l'écran : titre d'onglet et notification du navigateur. */

export const APP_TITLE = "ChatISEN";

/** « (3) ChatISEN » quand il reste des non-lus, sinon « ChatISEN ». */
export function unreadTitle(total: number): string {
  if (total <= 0) return APP_TITLE;
  return `(${total > 99 ? "99+" : total}) ${APP_TITLE}`;
}

/** Texte d'une notification : une ligne, 120 caractères au plus. */
export function notificationBody(body: string): string {
  const text = body.replace(/\s+/g, " ").trim();
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

export type NotificationSupport = "unsupported" | "default" | "granted" | "denied";

export function notificationSupport(): NotificationSupport {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}
