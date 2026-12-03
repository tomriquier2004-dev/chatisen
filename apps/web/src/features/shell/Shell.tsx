import { useEffect, useState } from "preact/hooks";
import { calls, realtime, signOut } from "../../app/services";
import type { Session } from "../../lib/api";
import type { ConnectionState } from "../../lib/socket";
import { ChatView } from "../chat/ChatView";
import { CallOverlay } from "../calls/CallOverlay";
import { MembersDialog } from "../conversations/MembersDialog";
import { NewConversationDialog } from "../conversations/NewConversationDialog";
import { previewOf, titleOf } from "../conversations/model";
import { useConversations } from "../conversations/useConversations";
import { ThemeToggle } from "../theme/ThemeToggle";
import { shortStamp } from "../chat/days";
import { Avatar } from "../../ui/Avatar";
import { LogoutIcon, OfflineIcon } from "../../ui/icons";
import { Logo, Wordmark } from "../../ui/Logo";
import styles from "./Shell.module.css";

export { titleOf } from "../conversations/model";

const CONNECTION_LABEL: Partial<Record<ConnectionState, string>> = {
  connecting: "Connexion au serveur…",
  reconnecting: "Connexion perdue. Reconnexion en cours…",
  disconnected: "Hors ligne.",
};

/** Même seuil que les media queries des feuilles de style (design system § 4.1). */
function isSmallScreen(): boolean {
  return typeof matchMedia === "function" && matchMedia("(max-width: 767px)").matches;
}

/**
 * Espace connecté : liste des conversations (sections Privées et Groupes, aperçu, non-lus en direct),
 * création d'une conversation, gestion des membres et vue de chat (issues #79 et #80).
 */
export function Shell({ session }: { session: Session }) {
  const meId = session.user.id;
  const state = useConversations(meId, { autoSelect: !isSmallScreen() });
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [dialog, setDialog] = useState<"new" | "members" | null>(null);

  useEffect(() => realtime.onState(setConnection), []);

  const selected = state.conversations.find((c) => c.id === state.selectedId) ?? null;
  const banner = CONNECTION_LABEL[connection];

  return (
    // Sur petit écran, une seule colonne : la liste, ou la conversation ouverte (design system § 4.1).
    <div class={styles.shell} data-view={selected ? "chat" : "list"}>
      <aside class={styles.sidebar} aria-label="Conversations">
        <div class={styles.brand}>
          <Wordmark size={32} />
        </div>
        <button type="button" class={styles.create} onClick={() => setDialog("new")}>
          + Créer une conversation
        </button>
        {state.error && (
          <p class={styles.error} role="alert">
            {state.error}
          </p>
        )}
        {(["private", "group"] as const).map((type) => {
          const list = state.conversations.filter((c) => c.type === type);
          return (
            <nav key={type} aria-labelledby={`section-${type}`}>
              <h2 id={`section-${type}`} class={styles.section}>
                {type === "private" ? "Privées" : "Groupes"}
              </h2>
              {list.length === 0 ? (
                <p class={styles.empty}>Aucune conversation.</p>
              ) : (
                <ul class={styles.items}>
                  {list.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        class={[
                          styles.item,
                          c.id === state.selectedId ? styles.active : "",
                          c.unreadCount > 0 && c.id !== state.selectedId ? styles.unread : "",
                        ].join(" ")}
                        aria-current={c.id === state.selectedId ? "page" : undefined}
                        onClick={() => state.select(c.id)}
                      >
                        <Avatar id={c.id} name={titleOf(c, meId)} shape={type === "group" ? "square" : "round"} />
                        <span class={styles.itemText}>
                          <span class={styles.itemTop}>
                            <span class={styles.itemTitle}>{titleOf(c, meId)}</span>
                            {c.lastMessage && (
                              <time class={styles.stamp} dateTime={c.lastMessage.createdAt}>
                                {shortStamp(new Date(c.lastMessage.createdAt))}
                              </time>
                            )}
                          </span>
                          <span class={styles.itemBottom}>
                            <span class={styles.preview}>{previewOf(c, meId)}</span>
                            {c.unreadCount > 0 && c.id !== state.selectedId && (
                              <span class={styles.badge} aria-label={`${c.unreadCount} non lus`}>
                                {c.unreadCount}
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </nav>
          );
        })}
        <footer class={styles.footer}>
          <div class={styles.me}>
            <Avatar id={meId} name={session.user.displayName} size="sm" />
            <span class={styles.meText}>
              <span class={styles.meName}>{session.user.displayName}</span>
              <span class={styles.meHandle}>@{session.user.username}</span>
            </span>
            <button type="button" class={styles.signOut} onClick={() => void signOut()} title="Se déconnecter">
              <LogoutIcon />
              <span class={styles.visuallyHidden}>Se déconnecter</span>
            </button>
          </div>
          <ThemeToggle class={styles.theme} />
        </footer>
      </aside>

      <main class={styles.main}>
        {banner && (
          <p class={styles.banner} role="status">
            <OfflineIcon />
            {banner}
          </p>
        )}
        {state.notice && (
          <p class={styles.notice} role="status">
            {state.notice}
          </p>
        )}
        {selected ? (
          <ChatView
            key={selected.id}
            conversation={selected}
            meId={meId}
            title={titleOf(selected, meId)}
            onRead={(seq) => {
              if (seq > selected.lastReadSeq) state.read(selected.id, seq);
            }}
            onBack={() => state.select(null)}
            onShowMembers={selected.type === "group" ? () => setDialog("members") : undefined}
            onStartCall={selected.type === "private" ? (media) => {
              const peerId = selected.members.find((member) => member.user.id !== meId)?.user.id;
              if (peerId) void calls.start(selected.id, peerId, media).catch(() => undefined);
            } : undefined}
          />
        ) : (
          <div class={styles.placeholder}>
            <Logo size={72} class={styles.placeholderLogo} />
            <p class={styles.placeholderTitle}>Bonjour {session.user.displayName}</p>
            <p class={styles.placeholderText}>
              {state.conversations.length === 0
                ? "Aucune conversation pour l'instant. Créez-en une avec le bouton « + Créer une conversation »."
                : "Sélectionnez une conversation dans la liste, ou créez-en une nouvelle."}
            </p>
          </div>
        )}
      </main>

      {dialog === "new" && (
        <NewConversationDialog
          meId={meId}
          onClose={() => setDialog(null)}
          onCreated={(view) => {
            state.put(view);
            state.select(view.id);
            setDialog(null);
          }}
        />
      )}
      {dialog === "members" && selected && (
        <MembersDialog
          conversation={selected}
          meId={meId}
          onClose={() => setDialog(null)}
          onChanged={(view) => state.put(view)}
          onLeft={() => {
            setDialog(null);
            state.select(null);
          }}
        />
      )}
      <CallOverlay conversations={state.conversations} />
    </div>
  );
}
