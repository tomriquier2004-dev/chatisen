import { Avatar } from "../../ui/Avatar";
import { linkify } from "../../lib/linkify";
import type { ChatItem } from "./chatState";
import styles from "./Chat.module.css";

export { initials } from "../../ui/Avatar";

export interface MessageItemProps {
  item: ChatItem;
  /** Fixe la teinte de l'avatar ; à défaut, le nom affiché. */
  authorId?: string;
  authorName: string;
  isMine: boolean;
  /** Même auteur que le message précédent : en-tête masqué, espacement réduit (design system § 4). */
  grouped: boolean;
  /** Dernier de mes messages, lu par l'autre membre d'une conversation privée : « Vu ». */
  seen?: boolean;
  onRetry?: () => void;
}

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * Un message, présentation éditoriale sans bulle (design system § 5.3).
 * Le corps est rendu comme du **texte** : Preact échappe tout HTML, et aucun
 * `dangerouslySetInnerHTML` n'est utilisé (protection XSS, architecture § 9).
 */
export function MessageItem({ item, authorId, authorName, isMine, grouped, seen = false, onRetry }: MessageItemProps) {
  const body = item.status === "sent" ? item.message.body : item.body;
  const classes = [styles.message, grouped ? styles.grouped : "", isMine ? styles.mine : ""].join(" ");
  return (
    <li class={classes}>
      {grouped ? (
        <span class={styles.avatarSpacer} aria-hidden="true" />
      ) : (
        <Avatar id={authorId ?? authorName} name={authorName} />
      )}
      <div class={styles.content}>
        {!grouped && (
          <div class={styles.meta}>
            <span class={styles.author}>{isMine ? "Vous" : authorName}</span>
            {item.status === "sent" && (
              <time class={styles.time} dateTime={item.message.createdAt}>
                {timeFormat.format(new Date(item.message.createdAt))}
              </time>
            )}
          </div>
        )}
        <p class={styles.body}>
          {linkify(body).map((segment, i) =>
            segment.kind === "link" ? (
              <a key={i} class={styles.link} href={segment.href} target="_blank" rel="noopener noreferrer nofollow">
                {segment.text}
              </a>
            ) : (
              segment.text
            ),
          )}
        </p>
        {item.status === "pending" && <span class={styles.state}>Envoi…</span>}
        {seen && <span class={`${styles.state} ${styles.seen}`}>Vu</span>}
        {item.status === "failed" && (
          <span class={`${styles.state} ${styles.failed}`} role="alert">
            {item.error ?? "Non envoyé."}{" "}
            <button type="button" class={styles.retry} onClick={onRetry}>
              Réessayer
            </button>
          </span>
        )}
      </div>
    </li>
  );
}
