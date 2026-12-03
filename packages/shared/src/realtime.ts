import { Type, type Static, type TSchema } from "@sinclair/typebox";
import { ErrorResponse } from "./errors";
import {
  CallAcceptedEvent,
  CallEndedEvent,
  CallHangupPayload,
  CallIdPayload,
  CallIncomingEvent,
  CallInviteAck,
  CallInvitePayload,
  CallMediaStateEvent,
  CallMediaStatePayload,
  RtcDescriptionEvent,
  RtcDescriptionPayload,
  RtcIceCandidateEvent,
  RtcIceCandidatePayload,
} from "./calls";
import {
  ConversationSyncPayload,
  MemberAddedEvent,
  MemberRemovedEvent,
  MemberUpdatedEvent,
  Message,
  MessageReadPayload,
  MessageSendPayload,
  PresenceEvent,
  PresenceQueryAck,
  PresenceQueryPayload,
  ReadByEvent,
  TypingEvent,
  TypingPayload,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from "./messages";

/**
 * Catalogue des événements Socket.IO (architecture § 5.2) : le contrat temps réel, lisible par
 * machine, à partir duquel la spécification AsyncAPI est générée (docs/api/asyncapi/).
 *
 * Il est vérifié à la compilation contre `ClientToServerEvents` et `ServerToClientEvents`, les
 * interfaces qui typent le serveur Socket.IO et le client : un événement ajouté à l'une d'elles sans
 * entrée ici, ou un schéma dont le type ne correspond plus à la signature, fait échouer `pnpm typecheck`.
 */

/** Données d'un ack réussi qui n'ont pas déjà leur schéma. */
export const MessageReadAck = Type.Object({ lastReadSeq: Type.Integer({ minimum: 0 }) }, { additionalProperties: false });
export type MessageReadAck = Static<typeof MessageReadAck>;
export const RelayedAck = Type.Object({ relayed: Type.Literal(true) }, { additionalProperties: false });
export type RelayedAck = Static<typeof RelayedAck>;

/** Enveloppe d'un ack : `{ ok: true, data }` ou `{ ok: false, error }` au format d'erreur unique (FR-18). */
export const AckSchema = <T extends TSchema>(data: T) =>
  Type.Union([
    Type.Object({ ok: Type.Literal(true), data }, { additionalProperties: false }),
    Type.Object({ ok: Type.Literal(false), error: ErrorResponse.properties.error }, { additionalProperties: false }),
  ]);

export interface RealtimeEventDoc {
  summary: string;
  /** Exigences couvertes (FR-xx, NFR-xx). */
  requirements: readonly string[];
}

/** Payload d'un événement (premier argument de sa signature). */
type PayloadOf<F> = F extends (payload: infer P, ...rest: never[]) => void ? P : never;
/** Données d'un ack réussi (second argument de la signature côté client → serveur). */
type AckDataOf<F> = F extends (payload: never, ack: (res: infer R) => void) => void
  ? R extends { ok: true; data: infer D } ? D : never
  : never;
/** Égalité stricte de deux types (dans les deux sens). */
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type SchemaFor<T> = TSchema & { static: T };

type ClientCatalog = {
  [K in keyof ClientToServerEvents]: RealtimeEventDoc & {
    payload: SchemaFor<PayloadOf<ClientToServerEvents[K]>>;
    ack: SchemaFor<AckDataOf<ClientToServerEvents[K]>>;
  };
};
type ServerCatalog = {
  [K in keyof ServerToClientEvents]: RealtimeEventDoc & { payload: SchemaFor<PayloadOf<ServerToClientEvents[K]>> };
};

/** Événements émis par le client ; chacun reçoit un ack. */
export const CLIENT_EVENTS = {
  "message:send": { summary: "Envoyer un message (idempotent par clientMsgId)", requirements: ["FR-05", "FR-07"], payload: MessageSendPayload, ack: Message },
  "conversation:sync": { summary: "Rattraper les messages manqués après une coupure (au plus 200)", requirements: ["FR-17"], payload: ConversationSyncPayload, ack: Type.Array(Message) },
  "message:read": { summary: "Accusé de lecture jusqu'à seq", requirements: ["FR-06"], payload: MessageReadPayload, ack: MessageReadAck },
  "typing:set": { summary: "Signaler le début ou la fin de la frappe (relayé aux autres membres)", requirements: ["FR-05"], payload: TypingPayload, ack: RelayedAck },
  "presence:query": { summary: "Savoir qui est en ligne parmi ses contacts (au plus 200)", requirements: ["FR-02"], payload: PresenceQueryPayload, ack: PresenceQueryAck },
  "call:invite": { summary: "Démarrer un appel 1-1", requirements: ["FR-09", "FR-10"], payload: CallInvitePayload, ack: CallInviteAck },
  "call:accept": { summary: "Accepter un appel entrant", requirements: ["FR-09", "FR-10"], payload: CallIdPayload, ack: CallIdPayload },
  "call:reject": { summary: "Refuser un appel entrant", requirements: ["FR-09", "FR-10"], payload: CallIdPayload, ack: CallIdPayload },
  "call:hangup": { summary: "Raccrocher (ou signaler l'échec de la négociation)", requirements: ["FR-09", "FR-10"], payload: CallHangupPayload, ack: CallIdPayload },
  "call:media-state": { summary: "Relayer l'état de la caméra au pair", requirements: ["FR-10"], payload: CallMediaStatePayload, ack: RelayedAck },
  "rtc:offer": { summary: "Offre SDP relayée au pair", requirements: ["FR-09", "FR-10"], payload: RtcDescriptionPayload, ack: RelayedAck },
  "rtc:answer": { summary: "Réponse SDP relayée au pair", requirements: ["FR-09", "FR-10"], payload: RtcDescriptionPayload, ack: RelayedAck },
  "rtc:ice-candidate": { summary: "Candidat ICE relayé au pair", requirements: ["FR-09", "FR-10"], payload: RtcIceCandidatePayload, ack: RelayedAck },
} as const satisfies ClientCatalog;

/** Événements émis par le serveur, sans ack. */
export const SERVER_EVENTS = {
  "message:new": { summary: "Nouveau message, diffusé aux membres de la conversation", requirements: ["FR-05"], payload: Message },
  "conversation:member-added": { summary: "Un membre a été ajouté (reçu aussi par lui)", requirements: ["FR-16"], payload: MemberAddedEvent },
  "conversation:member-removed": { summary: "Un membre a été retiré ou est parti (reçu aussi par lui)", requirements: ["FR-03", "FR-16"], payload: MemberRemovedEvent },
  "conversation:member-updated": { summary: "Le rôle d'un membre a changé", requirements: ["FR-16"], payload: MemberUpdatedEvent },
  "typing:update": { summary: "Un autre membre écrit, ou a cessé d'écrire", requirements: ["FR-05"], payload: TypingEvent },
  "message:read-by": { summary: "Un membre a lu jusqu'à lastReadSeq (accusé « Vu »)", requirements: ["FR-06"], payload: ReadByEvent },
  "presence:update": { summary: "Un contact se connecte ou se déconnecte", requirements: ["FR-02"], payload: PresenceEvent },
  "call:incoming": { summary: "Sonnerie d'un appel entrant", requirements: ["FR-09", "FR-10"], payload: CallIncomingEvent },
  "call:accepted": { summary: "L'appelé a accepté", requirements: ["FR-09", "FR-10"], payload: CallAcceptedEvent },
  "call:ended": { summary: "Fin d'appel, avec sa raison", requirements: ["FR-09", "FR-10"], payload: CallEndedEvent },
  "call:media-state": { summary: "État de la caméra du pair", requirements: ["FR-10"], payload: CallMediaStateEvent },
  "rtc:offer": { summary: "Offre SDP du pair", requirements: ["FR-09", "FR-10"], payload: RtcDescriptionEvent },
  "rtc:answer": { summary: "Réponse SDP du pair", requirements: ["FR-09", "FR-10"], payload: RtcDescriptionEvent },
  "rtc:ice-candidate": { summary: "Candidat ICE du pair", requirements: ["FR-09", "FR-10"], payload: RtcIceCandidateEvent },
} as const satisfies ServerCatalog;

/**
 * Contrôle dans l'autre sens : `satisfies` vérifie que le type du schéma est accepté par la signature ;
 * ces assertions vérifient qu'il lui est identique (pas de champ en plus ou en moins d'un côté).
 */
type ExactClient = {
  [K in keyof ClientToServerEvents]: [
    Same<Static<(typeof CLIENT_EVENTS)[K]["payload"]>, PayloadOf<ClientToServerEvents[K]>>,
    Same<Static<(typeof CLIENT_EVENTS)[K]["ack"]>, AckDataOf<ClientToServerEvents[K]>>,
  ];
};
type ExactServer = {
  [K in keyof ServerToClientEvents]: Same<Static<(typeof SERVER_EVENTS)[K]["payload"]>, PayloadOf<ServerToClientEvents[K]>>;
};
const exactClient: ExactClient[keyof ExactClient] extends [true, true] ? true : false = true;
const exactServer: ExactServer[keyof ExactServer] extends true ? true : false = true;
void exactClient;
void exactServer;
