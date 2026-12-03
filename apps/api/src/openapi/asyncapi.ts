/**
 * Génère la spécification AsyncAPI 3.0 des événements Socket.IO (architecture § 5.2) à partir du
 * catalogue de `packages/shared/src/realtime.ts`, lui-même vérifié à la compilation contre les
 * interfaces qui typent le serveur et le client. Aucune dépendance de plus : les schémas TypeBox
 * sont déjà du JSON Schema, que le format de schéma par défaut d'AsyncAPI accepte tel quel.
 *
 * Usage : pnpm --filter @chatisen/api asyncapi   (écrit docs/api/asyncapi/asyncapi.json).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AckSchema, CLIENT_EVENTS, SERVER_EVENTS, type RealtimeEventDoc } from "@chatisen/shared";
import { Type, type TSchema } from "@sinclair/typebox";

type Json = Record<string, unknown>;

const schemas: Record<string, Json> = {};

/** Schéma TypeBox -> schéma AsyncAPI : un schéma nommé (`$id`) devient un composant référencé. */
function toSchema(input: unknown, isRoot = false): Json {
  if (Array.isArray(input)) return input.map((item) => toSchema(item)) as unknown as Json;
  if (input === null || typeof input !== "object") return input as Json;
  const src: Json = {};
  for (const [key, value] of Object.entries(input as Json)) {
    if (key === "$id" || key === "$schema") continue;
    src[key] =
      key === "properties"
        ? Object.fromEntries(Object.entries(value as Json).map(([k, v]) => [k, toSchema(v)]))
        : typeof value === "object" && value !== null
          ? toSchema(value)
          : value;
  }
  const id = (input as Json).$id as string | undefined;
  if (id && !isRoot) {
    schemas[id] ??= src;
    return { $ref: `#/components/schemas/${id}` };
  }
  return src;
}

/** `message:send` -> `message_send` : les clés de composants AsyncAPI n'acceptent pas `:`. */
const key = (event: string) => event.replace(/[^A-Za-z0-9_.-]/g, "_");

function main(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  const out = resolve(here, "../../../../docs/api/asyncapi");

  const channels: Json = {};
  const operations: Json = {};
  const messages: Json = {};

  const channel = (event: string): Json => {
    const id = key(event);
    channels[id] ??= { address: event, messages: {} };
    return channels[id] as Json;
  };
  const plain = (schema: TSchema): Json => toSchema(JSON.parse(JSON.stringify(schema)), true);
  // L'échec d'un ack est le même pour tous les événements : un seul composant au lieu de 11 copies.
  schemas.AckFailure = plain(AckSchema(Type.Null()).anyOf[1]);
  const ackPayload = (data: TSchema): Json => ({
    anyOf: [plain(AckSchema(data).anyOf[0]), { $ref: "#/components/schemas/AckFailure" }],
  });

  const message = (name: string, event: string, doc: RealtimeEventDoc, payload: Json, title: string): Json => {
    messages[name] = {
      name: event,
      title,
      summary: doc.summary,
      payload,
      "x-requirements": doc.requirements,
    };
    return { $ref: `#/components/messages/${name}` };
  };

  // Client -> serveur : le serveur reçoit l'événement et répond par l'ack Socket.IO.
  for (const [event, doc] of Object.entries(CLIENT_EVENTS)) {
    const id = key(event);
    const ch = channel(event);
    const chMessages = ch.messages as Json;
    chMessages[`${id}.request`] = message(`${id}.request`, event, doc, plain(doc.payload), `${event} (client → serveur)`);
    chMessages[`${id}.ack`] = message(`${id}.ack`, event, { ...doc, summary: `Ack de ${event} : { ok: true, data } ou { ok: false, error }` }, ackPayload(doc.ack), `${event} (ack)`);
    operations[`receive_${id}`] = {
      action: "receive",
      summary: doc.summary,
      channel: { $ref: `#/channels/${id}` },
      messages: [{ $ref: `#/channels/${id}/messages/${id}.request` }],
      reply: { channel: { $ref: `#/channels/${id}` }, messages: [{ $ref: `#/channels/${id}/messages/${id}.ack` }] },
    };
  }

  // Serveur -> client : émis par le serveur vers les rooms user:<id> ou conv:<id>, sans ack.
  for (const [event, doc] of Object.entries(SERVER_EVENTS)) {
    const id = key(event);
    const ch = channel(event);
    (ch.messages as Json)[`${id}.event`] = message(`${id}.event`, event, doc, plain(doc.payload), `${event} (serveur → client)`);
    operations[`send_${id}`] = {
      action: "send",
      summary: doc.summary,
      channel: { $ref: `#/channels/${id}` },
      messages: [{ $ref: `#/channels/${id}/messages/${id}.event` }],
    };
  }

  const stable = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(stable)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v as Json).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]))
        : v;

  const spec: Json = {
    asyncapi: "3.0.0",
    info: {
      title: "ChatISEN temps réel (Socket.IO)",
      version: "0.0.0",
      description:
        "Événements Socket.IO, décrits du point de vue du serveur : « receive » = émis par le client, avec un ack ; " +
        "« send » = émis par le serveur. Spécification générée à partir de packages/shared/src/realtime.ts " +
        "(apps/api/src/openapi/asyncapi.ts). Les rooms (user:<id>, conv:<id>, session:<id>) sont choisies par le serveur, " +
        "jamais par le client (docs/architecture.md § 5.2 et § 5.3).",
    },
    defaultContentType: "application/json",
    servers: {
      chatisen: {
        host: "{host}",
        pathname: "/socket.io",
        protocol: "wss",
        description: "Même origine que le client web, derrière Caddy (Engine.IO, transport WebSocket).",
        variables: { host: { default: "localhost", description: "Nom de domaine du déploiement" } },
        security: [{ $ref: "#/components/securitySchemes/accessToken" }],
      },
    },
    channels,
    operations,
    components: {
      securitySchemes: {
        accessToken: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description:
            "Access token (15 min) passé dans socket.handshake.auth.token, vérifié au handshake ; " +
            "la socket est fermée à son expiration (docs/architecture.md § 6.1).",
        },
      },
      messages,
      schemas,
    },
  };

  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, "asyncapi.json"), JSON.stringify(stable(spec), null, 2) + "\n");
  console.log(
    `AsyncAPI écrite dans ${out} : ${Object.keys(CLIENT_EVENTS).length} événements client, ${Object.keys(SERVER_EVENTS).length} événements serveur`,
  );
}

main();
