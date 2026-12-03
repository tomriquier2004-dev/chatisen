import { Fragment } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { MessageBody, MessageHistory, type CallMedia, type ConversationView } from "@chatisen/shared";
import { Value } from "@sinclair/typebox/value";
import { api, realtime, useLive } from "../../app/services";
import { typingLabel } from "../../lib/live";
import { ApiError } from "../../lib/errors";
import { addPending, firstSeqOf, keyOf, lastSeqOf, markFailed, mergeMessages, type ChatItem } from "./chatState";
import { MessageItem } from "./MessageItem";
import { dayKey, dayLabel } from "./days";
import { Avatar } from "../../ui/Avatar";
import { BackIcon, PhoneIcon, SendIcon, UsersIcon, VideoIcon } from "../../ui/icons";
import styles from "./Chat.module.css";

const PAGE = 50;

export interface ChatViewProps {
  conversation: ConversationView;
  meId: string;
  title: string;
  /** Appelé avec le dernier seq affiché quand la vue est visible : accusé de lecture. */
  onRead?: (seq: number) => void;
  /** Ouvre la gestion des membres (groupes seulement). */
  onShowMembers?: (() => void) | undefined;
  onStartCall?: (media: CallMedia) => void;
  /** Retour à la liste des conversations (petits écrans seulement). */
  onBack?: () => void;
}

/** Hauteur maximale de la zone de saisie avant défilement (environ 6 lignes). */
const COMPOSER_MAX_HEIGHT = 160;

/**
 * Vue de chat (issue #80) : historique paginé, envoi optimiste confirmé par le `seq` serveur,
 * réception en direct, rattrapage après coupure (géré par `Realtime`), erreurs lisibles (FR-18).
 */
export function ChatView({ conversation, meId, title, onRead, onShowMembers, onStartCall, onBack }: ChatViewProps) {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const olderRef = useRef<HTMLLIElement>(null);
  const loadingOlder = useRef(false);
  const stickToBottom = useRef(true);
  const conversationId = conversation.id;
  const live = useLive();

  // Fin de frappe en quittant la conversation.
  useEffect(() => () => live.stopTyping(conversationId), [conversationId]);

  // Historique récent, puis abonnement au temps réel pour cette conversation.
  useEffect(() => {
    let active = true;
    setItems([]);
    setError(null);
    setLoading(true);
    stickToBottom.current = true;
    const unsubscribe = realtime.onMessage((m) => {
      if (m.conversationId === conversationId) setItems((prev) => mergeMessages(prev, [m]));
    });
    api
      .request("GET", `/conversations/${conversationId}/messages?limit=${PAGE}`, MessageHistory)
      .then((page) => {
        if (!active) return;
        setItems((prev) => mergeMessages(prev, page));
        setHasOlder(page.length === PAGE);
        realtime.track(conversationId, page.at(-1)?.seq ?? 0);
      })
      .catch((err: unknown) => active && setError(messageOf(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      unsubscribe();
      realtime.untrack(conversationId);
    };
  }, [conversationId]);

  // Suit les nouveaux messages en bas de liste, sauf si l'utilisateur lit plus haut.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [items]);

  // La zone de saisie grandit avec le texte, jusqu'à COMPOSER_MAX_HEIGHT.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_HEIGHT)}px`;
  }, [draft]);

  async function loadOlder() {
    const before = firstSeqOf(items);
    if (before === undefined || loadingOlder.current) return;
    loadingOlder.current = true;
    const el = listRef.current;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    try {
      const page = await api.request(
        "GET",
        `/conversations/${conversationId}/messages?before=${before}&limit=${PAGE}`,
        MessageHistory,
      );
      stickToBottom.current = false;
      setItems((prev) => mergeMessages(prev, page));
      setHasOlder(page.length === PAGE);
      // Garde le même message sous les yeux après l'ajout au-dessus.
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - fromBottom;
      });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      loadingOlder.current = false;
    }
  }

  // Chargement des messages plus anciens quand le haut de la liste devient visible au défilement.
  const loadOlderRef = useRef(loadOlder);
  loadOlderRef.current = loadOlder;
  useEffect(() => {
    const target = olderRef.current;
    if (!target || !hasOlder || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !stickToBottom.current) void loadOlderRef.current();
      },
      { root: listRef.current },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasOlder]);

  async function send(clientMsgId: string, body: string) {
    stickToBottom.current = true;
    setItems((prev) => addPending(prev, clientMsgId, body, meId));
    try {
      const message = await realtime.send({ conversationId, clientMsgId, body });
      setItems((prev) => mergeMessages(prev, [message]));
    } catch (err) {
      // Le message reste affiché avec « Réessayer » : le renvoi réutilise le même clientMsgId,
      // l'idempotence du serveur évite tout doublon s'il avait en fait été enregistré.
      setItems((prev) => markFailed(prev, clientMsgId, messageOf(err)));
    }
  }

  function submit(e: Event) {
    e.preventDefault();
    const body = draft.trim();
    if (!Value.Check(MessageBody, body)) return;
    setDraft("");
    live.stopTyping(conversationId);
    void send(crypto.randomUUID(), body);
  }

  // Accusé de lecture : le dernier message affiché, quand l'onglet est visible.
  const sentSeq = lastSeqOf(items);
  useEffect(() => {
    if (sentSeq === 0 || !onRead) return;
    const report = () => {
      if (document.visibilityState === "visible") onRead(sentSeq);
    };
    report();
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, [sentSeq, onRead]);

  const names = new Map(conversation.members.map((m) => [m.user.id, m.user.displayName]));
  const sent = lastSeqOf(items);
  const peer = conversation.type === "private" ? conversation.members.find((m) => m.user.id !== meId) : undefined;
  const peerOnline = peer !== undefined && live.isOnline(peer.user.id);
  const typing = typingLabel(live.typingIn(conversationId).map((id) => names.get(id) ?? "Quelqu'un"));
  // « Vu » (conversation privée) : sous mon dernier message, s'il est lu par l'autre membre.
  const lastMine = items.findLast((item) => item.status === "sent" && item.message.senderId === meId);
  const seenSeq = lastMine?.status === "sent" && peer && peer.lastReadSeq >= lastMine.message.seq ? lastMine.message.seq : null;

  return (
    <section class={styles.chat} aria-labelledby="chat-title">
      <header class={styles.header}>
        {onBack && (
          <button type="button" class={`${styles.iconButton} ${styles.back}`} onClick={onBack} aria-label="Retour aux conversations">
            <BackIcon />
          </button>
        )}
        <Avatar id={conversation.id} name={title} shape={conversation.type === "group" ? "square" : "round"} size="lg" online={peerOnline} />
        <div class={styles.heading}>
          <h2 id="chat-title" class={styles.title}>
            {title}
          </h2>
          <span class={styles.subtitle}>
            {conversation.type === "group"
              ? `${conversation.members.length} membre${conversation.members.length > 1 ? "s" : ""}`
              : peerOnline
                ? "En ligne"
                : "Conversation privée"}
          </span>
        </div>
        {conversation.type === "private" && onStartCall && (
          <div class={styles.headerActions} aria-label="Actions d'appel">
            <button type="button" class={styles.secondary} onClick={() => onStartCall("audio")} aria-label="Appel vocal">
              <PhoneIcon />
              <span class={styles.actionLabel}>Appel vocal</span>
            </button>
            <button type="button" class={styles.secondary} onClick={() => onStartCall("video")} aria-label="Appel vidéo">
              <VideoIcon />
              <span class={styles.actionLabel}>Appel vidéo</span>
            </button>
          </div>
        )}
        {onShowMembers && (
          <div class={styles.headerActions}>
            <button type="button" class={styles.secondary} onClick={onShowMembers} aria-label="Membres">
              <UsersIcon />
              <span class={styles.actionLabel}>Membres</span>
            </button>
          </div>
        )}
      </header>

      <ol
        ref={listRef}
        class={styles.list}
        aria-label={`Messages de ${title}`}
        aria-live="polite"
        data-last-seq={sent}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {hasOlder && (
          <li class={styles.older} ref={olderRef}>
            <button type="button" class={styles.secondary} onClick={() => void loadOlder()}>
              Charger les messages plus anciens
            </button>
          </li>
        )}
        {loading && (
          <>
            <li class={styles.visuallyHidden} role="status">
              Chargement…
            </li>
            {[72, 48, 64].map((width) => (
              <li key={width} class={styles.skeleton} aria-hidden="true">
                <span class={styles.skeletonAvatar} />
                <span class={styles.skeletonLines}>
                  <span class={styles.skeletonLine} style={{ width: "120px" }} />
                  <span class={styles.skeletonLine} style={{ width: `${width}%` }} />
                </span>
              </li>
            ))}
          </>
        )}
        {!loading && items.length === 0 && !error && (
          <li class={`${styles.notice} ${styles.emptyThread}`}>Aucun message pour l'instant. Écrivez le premier !</li>
        )}
        {items.map((item, i) => {
          const author = item.status === "sent" ? item.message.senderId : item.senderId;
          const prev = items[i - 1];
          const prevAuthor = prev ? (prev.status === "sent" ? prev.message.senderId : prev.senderId) : null;
          // Un message en cours d'envoi appartient au jour présent.
          const date = item.status === "sent" ? new Date(item.message.createdAt) : new Date();
          const prevDate = prev ? (prev.status === "sent" ? new Date(prev.message.createdAt) : new Date()) : null;
          const newDay = !prevDate || dayKey(prevDate) !== dayKey(date);
          return (
            <Fragment key={keyOf(item)}>
              {newDay && (
                <li class={styles.day}>
                  <span>{dayLabel(date)}</span>
                </li>
              )}
              <MessageItem
                item={item}
                authorId={author}
                authorName={names.get(author) ?? "Ancien membre"}
                isMine={author === meId}
                grouped={prevAuthor === author && !newDay}
                seen={item.status === "sent" && item.message.seq === seenSeq}
                onRetry={item.status === "failed" ? () => void send(item.clientMsgId, item.body) : undefined}
              />
            </Fragment>
          );
        })}
      </ol>

      <p class={styles.typing} aria-live="polite">
        {typing}
      </p>

      {error && (
        <p class={styles.error} role="alert">
          {error}
        </p>
      )}

      <form class={styles.composer} onSubmit={submit}>
        <div class={styles.composerBox}>
          <label class={styles.visuallyHidden} for="composer">
            Votre message
          </label>
          <textarea
            ref={inputRef}
            id="composer"
            class={styles.input}
            rows={1}
            maxLength={4000}
            placeholder={`Écrire à ${title}`}
            value={draft}
            onInput={(e) => {
              const value = e.currentTarget.value;
              setDraft(value);
              if (value.trim()) live.keystroke(conversationId);
              else live.stopTyping(conversationId);
            }}
            onKeyDown={(e) => {
              // Entrée envoie, Maj+Entrée va à la ligne.
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button type="submit" class={styles.send} disabled={draft.trim().length === 0}>
            <SendIcon />
            <span>Envoyer</span>
          </button>
        </div>
        <p class={styles.composerHint} aria-hidden="true">
          <kbd>Entrée</kbd> pour envoyer · <kbd>Maj</kbd> + <kbd>Entrée</kbd> pour aller à la ligne
        </p>
      </form>
    </section>
  );
}

function messageOf(err: unknown): string {
  return err instanceof ApiError ? err.message : "Une erreur est survenue.";
}
