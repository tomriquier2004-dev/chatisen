import { useEffect, useState } from "preact/hooks";
import { calls, realtime, signOut, useLive } from "../../app/services";
import type { Session } from "../../lib/api";
import type { ConnectionState } from "../../lib/socket";
import { ChatView } from "../chat/ChatView";
import { Home } from "../home/Home";
import { CallOverlay } from "../calls/CallOverlay";
import { MembersDialog } from "../conversations/MembersDialog";
import { NewConversationDialog } from "../conversations/NewConversationDialog";
import { matchesQuery, previewOf, titleOf } from "../conversations/model";
import { useConversations } from "../conversations/useConversations";
import { ThemeToggle } from "../theme/ThemeToggle";
import { shortStamp } from "../chat/days";
import { Avatar } from "../../ui/Avatar";
import { BellIcon, HomeIcon, LogoutIcon, OfflineIcon, PlusIcon, SearchIcon, SidebarIcon } from "../../ui/icons";
import { notificationSupport, type NotificationSupport } from "../../lib/notify";
import { useUnreadSignals } from "./useUnreadSignals";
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

/** Préférence « barre latérale réduite », mémorisée dans le navigateur (confort, non critique). */
const COLLAPSE_KEY = "chatisen.sidebar";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "collapsed";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(COLLAPSE_KEY, "collapsed");
    else localStorage.removeItem(COLLAPSE_KEY);
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour la session.
  }
}

/**
 * Espace connecté : page d'accueil à l'arrivée, liste des conversations (sections Privées et Groupes,
 * aperçu, non-lus en direct), création d'une conversation, gestion des membres et vue de chat
 * (issues #79 et #80).
 */
export function Shell({ session }: { session: Session }) {
  const meId = session.user.id;
  // Aucune conversation ouverte à l'arrivée : on atterrit sur l'accueil, et rien n'est marqué lu sans avoir été vu.
  const state = useConversations(meId, { autoSelect: false });
  // Sur téléphone, sans conversation ouverte : l'accueil ou la liste (une seule colonne, § 4.1).
  const [atHome, setAtHome] = useState(true);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [dialog, setDialog] = useState<"new" | "members" | null>(null);

  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [permission, setPermission] = useState<NotificationSupport>(notificationSupport);

  useEffect(() => realtime.onState(setConnection), []);
  useUnreadSignals(state.conversations, meId, open);
  const live = useLive();
  // Présence suivie pour tous ses contacts (membres de ses conversations).
  const contactIds = state.conversations.flatMap((c) => c.members.map((m) => m.user.id)).filter((id) => id !== meId);
  const contactKey = [...new Set(contactIds)].sort().join();
  useEffect(() => live.watch(contactKey ? contactKey.split(",") : []), [contactKey]);

  function open(conversationId: string) {
    setAtHome(false);
    state.select(conversationId);
  }

  function goHome() {
    state.select(null);
    setAtHome(true);
  }

  /** Téléphone : la liste ; ordinateur (liste déjà visible) : la conversation la plus récente. */
  function openMessaging() {
    setAtHome(false);
    if (isSmallScreen()) return;
    const latest = state.conversations[0];
    if (latest) state.select(latest.id);
    else setDialog("new");
  }

  function toggleCollapsed() {
    setCollapsed((c) => {
      writeCollapsed(!c);
      return !c;
    });
  }

  const selected = state.conversations.find((c) => c.id === state.selectedId) ?? null;
  const banner = CONNECTION_LABEL[connection];
  // L'accueil est à l'écran : toujours sans conversation sur ordinateur, sur demande sur téléphone.
  const homeShown = !selected && (atHome || !isSmallScreen());

  return (
    // Sur petit écran, une seule colonne : l'accueil, la liste ou la conversation ouverte (design system § 4.1).
    <div class={styles.shell} data-view={selected ? "chat" : atHome ? "home" : "list"} data-collapsed={collapsed && !isSmallScreen() ? "" : undefined}>
      <aside class={styles.sidebar} aria-label="Conversations">
        <h1 class={styles.visuallyHidden}>ChatISEN</h1>
        <div class={styles.brand}>
          <button
            type="button"
            class={styles.homeLink}
            aria-label="ChatISEN, retour à l'accueil"
            title="Retour à l'accueil"
            onClick={goHome}
          >
            {collapsed ? <Logo size={32} /> : <Wordmark size={32} />}
          </button>
          <button
            type="button"
            class={styles.collapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Déployer la barre latérale" : "Réduire la barre latérale"}
            title={collapsed ? "Déployer la barre latérale" : "Réduire la barre latérale"}
            onClick={toggleCollapsed}
          >
            <SidebarIcon />
          </button>
        </div>
        <button type="button" class={styles.create} onClick={() => setDialog("new")} title="Créer une conversation">
          <PlusIcon />
          <span class={styles.createLabel}>
            <span class={styles.visuallyHidden}>+ </span>
            Créer une conversation
          </span>
        </button>
        <button
          type="button"
          class={[styles.item, styles.homeItem, homeShown ? styles.active : ""].join(" ")}
          aria-current={homeShown ? "page" : undefined}
          title={collapsed ? "Accueil" : undefined}
          onClick={goHome}
        >
          <span class={styles.homeIcon}>
            <HomeIcon />
          </span>
          <span class={styles.itemText}>Accueil</span>
        </button>
        {!collapsed && state.conversations.length > 0 && (
          <label class={styles.search}>
            <SearchIcon />
            <span class={styles.visuallyHidden}>Rechercher une conversation</span>
            <input
              type="search"
              class={styles.searchInput}
              placeholder="Rechercher…"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
            />
          </label>
        )}
        {state.error && (
          <p class={styles.error} role="alert">
            {state.error}
          </p>
        )}
        {(["private", "group"] as const).map((type) => {
          const list = state.conversations.filter((c) => c.type === type && matchesQuery(titleOf(c, meId), query));
          return (
            <nav key={type} aria-labelledby={`section-${type}`}>
              <h2 id={`section-${type}`} class={styles.section}>
                {type === "private" ? "Privées" : "Groupes"}
              </h2>
              {state.loading ? (
                <ul class={styles.items} aria-hidden="true">
                  {[0, 1].map((i) => (
                    <li key={i} class={styles.skeleton}>
                      <span class={styles.skeletonAvatar} />
                      <span class={styles.skeletonLines}>
                        <span class={styles.skeletonLine} />
                        <span class={styles.skeletonLine} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : list.length === 0 ? (
                <p class={styles.empty}>{query.trim() ? "Aucun résultat." : "Aucune conversation."}</p>
              ) : (
                <ul class={styles.items}>
                  {list.map((c) => {
                    const peerId = c.type === "private" ? c.members.find((m) => m.user.id !== meId)?.user.id : undefined;
                    const online = peerId !== undefined && live.isOnline(peerId);
                    const typing = live.typingIn(c.id);
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          class={[
                            styles.item,
                            c.id === state.selectedId ? styles.active : "",
                            c.unreadCount > 0 && c.id !== state.selectedId ? styles.unread : "",
                          ].join(" ")}
                          aria-current={c.id === state.selectedId ? "page" : undefined}
                          title={collapsed ? titleOf(c, meId) : undefined}
                          onClick={() => open(c.id)}
                        >
                          <Avatar id={c.id} name={titleOf(c, meId)} shape={type === "group" ? "square" : "round"} online={online} />
                          {collapsed && c.unreadCount > 0 && c.id !== state.selectedId && (
                            <span class={styles.miniBadge} aria-hidden="true">
                              {c.unreadCount > 9 ? "9+" : c.unreadCount}
                            </span>
                          )}
                          <span class={styles.itemText}>
                            <span class={styles.itemTop}>
                              <span class={styles.itemTitle}>
                                {titleOf(c, meId)}
                                {online && <span class={styles.visuallyHidden}>, en ligne</span>}
                              </span>
                              {c.lastMessage && (
                                <time class={styles.stamp} dateTime={c.lastMessage.createdAt}>
                                  {shortStamp(new Date(c.lastMessage.createdAt))}
                                </time>
                              )}
                            </span>
                            <span class={styles.itemBottom}>
                              {typing.length > 0 ? (
                                <span class={`${styles.preview} ${styles.typing}`}>
                                  {c.type === "private" ? "En train d'écrire…" : `${c.members.find((m) => m.user.id === typing[0])?.user.displayName ?? "Quelqu'un"} écrit…`}
                                </span>
                              ) : (
                                <span class={styles.preview}>{previewOf(c, meId)}</span>
                              )}
                              {c.unreadCount > 0 && c.id !== state.selectedId && (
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
            {permission === "default" && (
              <button
                type="button"
                class={styles.iconAction}
                title="Activer les notifications"
                onClick={() => void Notification.requestPermission().then(setPermission, () => undefined)}
              >
                <BellIcon />
                <span class={styles.visuallyHidden}>Activer les notifications</span>
              </button>
            )}
            <button type="button" class={`${styles.iconAction} ${styles.signOut}`} onClick={() => void signOut()} title="Se déconnecter">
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
            onBack={() => {
              setAtHome(false);
              state.select(null);
            }}
            onShowMembers={selected.type === "group" ? () => setDialog("members") : undefined}
            onStartCall={selected.type === "private" ? (media) => {
              const peerId = selected.members.find((member) => member.user.id !== meId)?.user.id;
              if (peerId) void calls.start(selected.id, peerId, media).catch(() => undefined);
            } : undefined}
          />
        ) : (
          <Home
            class={styles.home}
            session={session}
            conversations={state.conversations}
            loading={state.loading}
            isOnline={(id) => live.isOnline(id)}
            onOpen={open}
            onOpenMessaging={openMessaging}
            onCreate={() => setDialog("new")}
          />
        )}
      </main>

      {dialog === "new" && (
        <NewConversationDialog
          meId={meId}
          onClose={() => setDialog(null)}
          onCreated={(view) => {
            state.put(view);
            open(view.id);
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
