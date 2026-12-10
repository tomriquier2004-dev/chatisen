import type { ConversationView } from "@chatisen/shared";
import type { Session } from "../../lib/api";
import { Avatar } from "../../ui/Avatar";
import { ChatIcon, PhoneIcon, PlusIcon, VideoIcon } from "../../ui/icons";
import { Logo } from "../../ui/Logo";
import { shortStamp } from "../chat/days";
import { previewOf, titleOf } from "../conversations/model";
import { firstName, greeting, summarize, unreadSentence } from "./summary";
import styles from "./Home.module.css";

const todayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export interface HomeProps {
  session: Session;
  conversations: ConversationView[];
  loading: boolean;
  isOnline(userId: string): boolean;
  /** Ouvre une conversation. */
  onOpen(conversationId: string): void;
  /** Bouton principal : la liste (téléphone) ou la conversation la plus récente (ordinateur). */
  onOpenMessaging(): void;
  onCreate(): void;
  class?: string;
}

/**
 * Page d'accueil de l'espace connecté : salutation, non-lus, conversations récentes, contacts en
 * ligne et rappel des appels. Construite à partir des données déjà chargées par la liste (aucune API).
 */
export function Home({ session, conversations, loading, isOnline, onOpen, onOpenMessaging, onCreate, class: className }: HomeProps) {
  const meId = session.user.id;
  const summary = summarize(conversations, meId, isOnline);
  const today = todayFormat.format(new Date());

  return (
    <section class={[styles.home, className ?? ""].join(" ")} aria-labelledby="home-title">
      <div class={styles.inner}>
        <header class={styles.hero}>
          <Logo size={56} class={styles.logo} />
          <div class={styles.heroText}>
            <p class={styles.date}>{today.charAt(0).toUpperCase() + today.slice(1)}</p>
            <h2 id="home-title" class={styles.title}>
              {greeting()} {firstName(session.user.displayName)}
            </h2>
            <p class={styles.lead}>
              {loading ? "Chargement de vos conversations…" : conversations.length === 0 ? "Bienvenue sur ChatISEN. Commencez par créer une conversation." : unreadSentence(summary)}
            </p>
          </div>
        </header>

        <div class={styles.actions}>
          <button type="button" class={styles.primary} onClick={onOpenMessaging}>
            <ChatIcon size={18} />
            Ouvrir la messagerie
          </button>
          <button type="button" class={styles.secondary} onClick={onCreate}>
            <PlusIcon size={18} />
            Nouvelle conversation
          </button>
        </div>

        <dl class={styles.stats}>
          <div class={styles.stat}>
            <dt>Non lus</dt>
            <dd class={summary.unreadTotal > 0 ? styles.statHot : undefined}>{summary.unreadTotal}</dd>
          </div>
          <div class={styles.stat}>
            <dt>Conversations</dt>
            <dd>{conversations.length}</dd>
          </div>
          <div class={styles.stat}>
            <dt>En ligne</dt>
            <dd>{summary.online.length}</dd>
          </div>
        </dl>

        <div class={styles.grid}>
          <section class={styles.card} aria-labelledby="home-recent">
            <h3 id="home-recent" class={styles.cardTitle}>
              Reprendre
            </h3>
            {summary.recent.length === 0 ? (
              <p class={styles.empty}>{loading ? "Chargement…" : "Aucune conversation pour l'instant."}</p>
            ) : (
              <ul class={styles.list}>
                {summary.recent.map((c) => {
                  const title = titleOf(c, meId);
                  const peerId = c.type === "private" ? c.members.find((m) => m.user.id !== meId)?.user.id : undefined;
                  return (
                    <li key={c.id}>
                      <button type="button" class={`${styles.row} ${c.unreadCount > 0 ? styles.unread : ""}`} onClick={() => onOpen(c.id)}>
                        <Avatar id={c.id} name={title} shape={c.type === "group" ? "square" : "round"} online={peerId !== undefined && isOnline(peerId)} />
                        <span class={styles.rowText}>
                          <span class={styles.rowTop}>
                            <span class={styles.rowTitle}>{title}</span>
                            {c.lastMessage && (
                              <time class={styles.stamp} dateTime={c.lastMessage.createdAt}>
                                {shortStamp(new Date(c.lastMessage.createdAt))}
                              </time>
                            )}
                          </span>
                          <span class={styles.rowBottom}>
                            <span class={styles.preview}>{previewOf(c, meId)}</span>
                            {c.unreadCount > 0 && (
                              <span class={styles.badge} aria-label={`${c.unreadCount} non lus`}>
                                {c.unreadCount}
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div class={styles.side}>
            <section class={styles.card} aria-labelledby="home-online">
              <h3 id="home-online" class={styles.cardTitle}>
                En ligne maintenant
              </h3>
              {summary.online.length === 0 ? (
                <p class={styles.empty}>Aucun de vos contacts n'est en ligne.</p>
              ) : (
                <ul class={styles.people}>
                  {summary.online.map((p) => {
                    const target = p.privateConversationId;
                    return (
                      <li key={p.id}>
                        {target ? (
                          <button type="button" class={styles.person} onClick={() => onOpen(target)} title={`Écrire à ${p.displayName}`}>
                            <Avatar id={p.id} name={p.displayName} size="sm" online />
                            <span class={styles.personName}>{p.displayName}</span>
                          </button>
                        ) : (
                          <span class={styles.person}>
                            <Avatar id={p.id} name={p.displayName} size="sm" online />
                            <span class={styles.personName}>{p.displayName}</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section class={`${styles.card} ${styles.tip}`} aria-labelledby="home-calls">
              <h3 id="home-calls" class={styles.cardTitle}>
                Appels audio et vidéo
              </h3>
              <p class={styles.tipText}>
                Ouvrez une conversation privée, puis choisissez
                <span class={styles.chip}>
                  <PhoneIcon size={14} /> Appel vocal
                </span>
                ou
                <span class={styles.chip}>
                  <VideoIcon size={14} /> Appel vidéo
                </span>
                en haut de l'écran.
              </p>
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
