import type { ComponentChildren, Ref } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ConversationView } from "@chatisen/shared";
import { calls } from "../../app/services";
import type { CallState } from "./callState";
import { Avatar } from "../../ui/Avatar";
import { CloseIcon, HangUpIcon, MicIcon, MicOffIcon, PhoneIcon, VideoIcon, VideoOffIcon } from "../../ui/icons";
import styles from "./CallOverlay.module.css";

export interface CallOverlayProps {
  conversations: ConversationView[];
}

/** Overlay global : sonnerie entrante visible même si l'utilisateur consulte un autre écran. */
export function CallOverlay({ conversations }: CallOverlayProps) {
  const [state, setState] = useState<CallState>(calls.state);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => calls.subscribe(setState), []);
  const localStream = calls.localStream;
  const remoteStream = calls.remoteStream;
  const localCameraEnabled = calls.cameraEnabled;
  const remoteCameraEnabled = calls.remoteCameraEnabled;
  const conversationId = "conversationId" in state ? state.conversationId : null;
  const conversation = conversations.find((item) => item.id === conversationId);
  const peerId = "peerId" in state ? state.peerId : null;
  const peerName = conversation?.members.find((member) => member.user.id === peerId)?.user.displayName ?? "Votre correspondant";
  const callId = "callId" in state ? state.callId : null;
  const media = "media" in state ? state.media : null;

  useEffect(() => {
    if (state.status === "incoming") acceptRef.current?.focus();
  }, [state.status, callId]);

  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = localStream;
    if (remoteVideo.current) remoteVideo.current.srcObject = remoteStream;
    if (remoteAudio.current) remoteAudio.current.srcObject = remoteStream;
  }, [localStream, remoteStream, localCameraEnabled, remoteCameraEnabled, state.status]);

  useEffect(() => {
    if (state.status !== "connected") {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [state.status, callId]);

  if (state.status === "idle") return null;

  const finishLabel = state.status === "ended" ? endedMessage(state) : null;
  const incoming = state.status === "incoming";
  const connected = state.status === "connected";
  const inCall = state.status === "connecting" || connected;

  const title = incoming
    ? "Appel entrant"
    : state.status === "outgoing"
      ? "Appel sortant"
      : connected
        ? "Appel en cours"
        : state.status === "ended"
          ? "Appel terminé"
          : "Connexion à l'appel";
  const ringing = incoming || state.status === "outgoing";
  const showVideo = inCall && media === "video";

  return (
    <div class={styles.backdrop}>
      <section
        class={`${styles.panel} ${showVideo ? styles.videoPanel : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            if (incoming) void calls.reject().catch(() => undefined);
            else if (inCall || state.status === "outgoing") void calls.hangup().catch(() => undefined);
          }
        }}
      >
        <header class={styles.header}>
          <span class={styles.kind}>
            {media === "video" ? <VideoIcon size={14} /> : <PhoneIcon size={14} />}
            <span id="call-title">{title}</span>
          </span>
          {connected && (
            <span class={styles.duration} aria-label={`Durée ${formatDuration(elapsed)}`}>
              <span class={styles.liveDot} aria-hidden="true" />
              {formatDuration(elapsed)}
            </span>
          )}
        </header>

        {showVideo ? (
          <div class={styles.remote}>
            {remoteStream && remoteCameraEnabled ? (
              <video ref={remoteVideo} autoPlay playsInline class={styles.remoteVideo} aria-label="Vidéo de votre correspondant" />
            ) : (
              <div class={styles.stage}>
                <Avatar id={peerId ?? peerName} name={peerName} size="xl" />
                <p role="status" class={styles.stageText}>
                  {remoteStream && !remoteCameraEnabled
                    ? `Caméra de ${peerName} coupée`
                    : connected
                      ? "La vidéo de votre correspondant arrive…"
                      : "Connexion média…"}
                </p>
                {remoteStream && !remoteCameraEnabled && <audio ref={remoteAudio} autoPlay />}
              </div>
            )}
            {localStream && localCameraEnabled ? (
              <video ref={localVideo} autoPlay playsInline muted class={styles.localVideo} aria-label="Aperçu de votre caméra" />
            ) : localStream && !localCameraEnabled ? (
              <p class={styles.localCameraOff} role="status">
                Votre caméra est coupée
              </p>
            ) : null}
          </div>
        ) : (
          <div class={styles.stage}>
            <span class={`${styles.ring} ${ringing ? styles.ringing : ""} ${connected ? styles.live : ""}`}>
              <Avatar id={peerId ?? peerName} name={peerName} size="xl" />
            </span>
            <p class={styles.peer}>{peerName}</p>
            {inCall && <audio ref={remoteAudio} autoPlay />}
            <p class={styles.stageText} role={state.status === "ended" ? "status" : undefined}>
              {incoming
                ? `${media === "video" ? "Appel vidéo" : "Appel vocal"} · ${peerName} vous appelle.`
                : state.status === "outgoing"
                  ? `${media === "video" ? "Appel vidéo…" : "Appel vocal…"} En attente de réponse`
                  : state.status === "ended"
                    ? finishLabel
                    : connected
                      ? "Appel vocal connecté"
                      : "Établissement de la connexion…"}
            </p>
          </div>
        )}

        {state.status === "connecting" && (
          <p class={styles.status} role="status">
            Connexion en cours…
          </p>
        )}

        <div class={styles.controls}>
          {incoming && (
            <>
              <RoundButton label="Refuser" tone="danger" onClick={() => void calls.reject().catch(() => undefined)}>
                <HangUpIcon />
              </RoundButton>
              <RoundButton label="Accepter" tone="accept" buttonRef={acceptRef} onClick={() => void calls.accept().catch(() => undefined)}>
                {media === "video" ? <VideoIcon size={22} /> : <PhoneIcon size={22} />}
              </RoundButton>
            </>
          )}
          {state.status === "outgoing" && (
            <RoundButton label="Annuler l'appel" tone="danger" onClick={() => void calls.hangup().catch(() => undefined)}>
              <HangUpIcon />
            </RoundButton>
          )}
          {connected && (
            <>
              <RoundButton
                label={calls.microphoneEnabled ? "Couper le micro" : "Rétablir le micro"}
                tone={calls.microphoneEnabled ? "neutral" : "off"}
                pressed={!calls.microphoneEnabled}
                onClick={() => calls.setMicrophoneEnabled(!calls.microphoneEnabled)}
              >
                {calls.microphoneEnabled ? <MicIcon /> : <MicOffIcon />}
              </RoundButton>
              {media === "video" && (
                <RoundButton
                  label={calls.cameraEnabled ? "Couper la caméra" : "Rétablir la caméra"}
                  tone={calls.cameraEnabled ? "neutral" : "off"}
                  pressed={!calls.cameraEnabled}
                  onClick={() => calls.setCameraEnabled(!calls.cameraEnabled)}
                >
                  {calls.cameraEnabled ? <VideoIcon size={22} /> : <VideoOffIcon />}
                </RoundButton>
              )}
              <RoundButton label="Raccrocher" tone="danger" onClick={() => void calls.hangup().catch(() => undefined)}>
                <HangUpIcon />
              </RoundButton>
            </>
          )}
          {state.status === "ended" && (
            <RoundButton label="Fermer" tone="neutral" onClick={() => calls.dismissEnded()}>
              <CloseIcon />
            </RoundButton>
          )}
        </div>
      </section>
    </div>
  );
}

interface RoundButtonProps {
  label: string;
  tone: "neutral" | "off" | "danger" | "accept";
  pressed?: boolean;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ComponentChildren;
}

/** Bouton rond de la barre d'appel (design system § 5.4) : icône, libellé visible dessous, nom accessible identique. */
function RoundButton({ label, tone, pressed, onClick, buttonRef, children }: RoundButtonProps) {
  return (
    <span class={styles.control}>
      <button ref={buttonRef} type="button" class={`${styles.round} ${styles[tone]}`} aria-pressed={pressed} aria-label={label} onClick={onClick}>
        {children}
      </button>
      <span class={styles.controlLabel} aria-hidden="true">
        {label}
      </span>
    </span>
  );
}

function endedMessage(state: Extract<CallState, { status: "ended" }>): string {
  if (state.failure === "permission-denied") return "Accès au micro ou à la caméra refusé.";
  if (state.failure === "device-not-found") return "Aucun micro ou caméra disponible.";
  if (state.failure === "ice-failed") return "Impossible d'établir la connexion média.";
  if (state.failure === "network") return "Connexion au serveur perdue.";
  if (state.failure) return "L'appel n'a pas pu être établi.";
  switch (state.reason) {
    case "rejected": return "Appel refusé.";
    case "timeout": return "Sans réponse.";
    case "busy": return "Votre correspondant est déjà en appel.";
    case "disconnected": return "Connexion perdue.";
    case "removed": return "Vous avez été retiré de la conversation.";
    case "failed": return "Échec de l'appel.";
    default: return "Appel terminé.";
  }
}

function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}
