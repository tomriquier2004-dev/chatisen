import { randomUUID } from "node:crypto";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import { sql } from "kysely";
import {
  API_PREFIX,
  ErrorResponse,
  HealthLiveResponse,
  HealthReadyResponse,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
  type ErrorCode,
} from "@chatisen/shared";
import cookie from "@fastify/cookie";
import { microsoftConfig, secureCookies, type Config } from "./config";
import type { Db } from "./db";
import { AppError } from "./errors";
import { noopSessionEvents, type SessionEvents } from "./modules/auth/events";
import { authRoutes } from "./modules/auth/routes";
import { noopMembershipEvents, type MembershipEvents } from "./modules/conversations/events";
import { conversationRoutes } from "./modules/conversations/routes";
import { callRoutes } from "./modules/calls/routes";
import { turnRoutes } from "./modules/turn/routes";
import { messageRoutes } from "./modules/messages/routes";
import { FlowStateSigner, TokenService } from "./modules/auth/tokens";
import { EntraIdClient, type MicrosoftClient } from "./modules/auth/microsoft";
import { callMetrics } from "./realtime/call-metrics";
import { messageMetrics } from "./realtime/message-metrics";
import { httpMetrics, registerHttpMetrics } from "./plugins/http-metrics";
import { userRoutes } from "./modules/users/routes";
import { makeAuthenticate } from "./plugins/authenticate";
import { MemoryRateLimiter, type RateLimiter } from "./plugins/rate-limit";

export interface AppDeps {
  db: Db;
  /** Changements d'appartenance, branchés sur le temps réel quand il existe (architecture § 5.3). */
  membershipEvents?: MembershipEvents;
  /** Révocations de sessions, pour la déconnexion forcée des sockets (architecture § 5.3). */
  sessionEvents?: SessionEvents;
  /** Compteurs de limitation de débit ; en mémoire par défaut, Redis en déploiement (issue #71). */
  rateLimiter?: RateLimiter;
  /** Client OIDC Microsoft ; remplacé dans les tests. Par défaut, Entra ID si la configuration le permet. */
  microsoftClient?: MicrosoftClient;
}

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    tokens: TokenService;
    /** État de Redis pour /health/ready ; remplacé par attachRealtime quand l'adapter Redis est actif. */
    redisStatus: () => Promise<"up" | "down" | undefined>;
  }
}

function errorBody(code: ErrorCode, message: string, requestId: string): ErrorResponse {
  return { error: { code, message, requestId } };
}

/** Correspondance statut HTTP → code d'erreur (architecture § 5.1, issue #60). */
/** Échec d'une règle de composition ou de longueur minimale d'un nouveau mot de passe (le schéma de login n'en a pas). */
function isPasswordPolicyError(v: { instancePath?: string; keyword: string; params: Record<string, unknown> }): boolean {
  if (v.instancePath !== "/password") return false;
  return v.keyword === "pattern" || (v.keyword === "minLength" && v.params.limit === PASSWORD_MIN_LENGTH);
}

export function codeForStatus(status: number): { code: ErrorCode; message: string } {
  switch (status) {
    case 401:
      return { code: "UNAUTHENTICATED", message: "Authentification requise" };
    case 403:
      return { code: "FORBIDDEN", message: "Action non autorisée" };
    case 404:
      return { code: "NOT_FOUND", message: "Ressource introuvable" };
    case 429:
      return { code: "RATE_LIMITED", message: "Trop de requêtes, réessayez plus tard" };
    default:
      return { code: "VALIDATION_FAILED", message: "Requête invalide" };
  }
}

export function buildApp(config: Config, deps: AppDeps): FastifyInstance {
  const app = Fastify({
    // Logs JSON (pino) ; chaque ligne porte reqId, le même identifiant que error.requestId (architecture § 10.1).
    // Pas de requestIdHeader : un identifiant envoyé par le client ne fait pas foi.
    logger: { level: config.LOG_LEVEL },
    genReqId: () => randomUUID(),
    trustProxy: config.TRUST_PROXY,
  });
  const limits = { limiter: deps.rateLimiter ?? new MemoryRateLimiter(), enabled: config.RATE_LIMIT_ENABLED };

  const tokens = new TokenService(config.JWT_SECRET, config.ACCESS_TOKEN_TTL_SECONDS);
  const authenticate = makeAuthenticate(tokens);
  const msConfig = microsoftConfig(config);
  const microsoft = msConfig
    ? { client: deps.microsoftClient ?? new EntraIdClient(msConfig), flowSigner: new FlowStateSigner(config.JWT_SECRET) }
    : undefined;

  // Avant toute route : le crochet doit couvrir tous les contextes enfants (SLI de disponibilité et de latence).
  registerHttpMetrics(app);

  app.decorate("db", deps.db);
  app.decorate("tokens", tokens);
  app.decorate("redisStatus", async (): Promise<"up" | "down" | undefined> => undefined);
  app.addSchema(ErrorResponse);
  app.register(cookie);

  // Toute erreur sort au format unique du § 5.1, sans détail interne (FR-18, NFR-04).
  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send(errorBody(error.code, error.message, request.id));
    }
    if (error.validation) {
      // Règles du mot de passe : une phrase claire plutôt que l'expression régulière du schéma.
      const message = error.validation.some(isPasswordPolicyError) ? PASSWORD_POLICY_MESSAGE : error.message;
      return reply.code(400).send(errorBody("VALIDATION_FAILED", message, request.id));
    }
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, "unhandled error");
      return reply.code(500).send(errorBody("INTERNAL_ERROR", "Erreur interne du serveur", request.id));
    }
    // Autres 4xx (plugins, parseur JSON…) : code selon le statut, message générique (pas de détail interne).
    const { code, message } = codeForStatus(status);
    return reply.code(status).send(errorBody(code, message, request.id));
  });

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send(errorBody("NOT_FOUND", `Route introuvable : ${request.method} ${request.url}`, request.id)),
  );

  // Endpoint réservé au réseau interne Docker ; Caddy ne publie pas /metrics vers Internet.
  app.get("/metrics", async (_request, reply) => {
    const qualityRows = await app.db
      .selectFrom("call_quality_samples")
      .select(["candidate_type", sql<number>`count(*)`.as("samples")])
      .groupBy("candidate_type")
      .execute();
    const callsByCandidate = await sql<{ candidate_type: string; calls: number }>`
      SELECT candidate_type, COUNT(*)::int AS calls
      FROM (
        SELECT DISTINCT ON (call_id) call_id, candidate_type
        FROM call_quality_samples
        ORDER BY call_id, ts DESC
      ) latest
      GROUP BY candidate_type
    `.execute(app.db);
    const qualityMetrics = [
      "# HELP chatisen_call_quality_samples_total Stored WebRTC quality samples by selected ICE candidate type.",
      "# TYPE chatisen_call_quality_samples_total counter",
      ...qualityRows.map((row) => `chatisen_call_quality_samples_total{candidate_type="${String(row.candidate_type).replaceAll('"', '\\"')}"} ${Number(row.samples)}`),
      "# HELP chatisen_calls_by_ice_candidate_type Distinct calls classified by their latest selected ICE candidate.",
      "# TYPE chatisen_calls_by_ice_candidate_type gauge",
      ...callsByCandidate.rows.map((row) => `chatisen_calls_by_ice_candidate_type{candidate_type="${String(row.candidate_type).replaceAll('"', '\\"')}"} ${Number(row.calls)}`),
    ];
    return reply.type("text/plain; version=0.0.4; charset=utf-8")
      .send(callMetrics.render() + httpMetrics.render() + messageMetrics.render() + qualityMetrics.join("\n") + "\n");
  });
  app.register(
    async (api) => {
      api.get(
        "/health/live",
        { schema: { response: { 200: HealthLiveResponse } } },
        async (): Promise<HealthLiveResponse> => ({ status: "ok", uptimeSeconds: process.uptime() }),
      );

      api.get(
        "/health/ready",
        { schema: { response: { 200: HealthReadyResponse, 503: HealthReadyResponse } } },
        async (request, reply): Promise<HealthReadyResponse> => {
          let postgres: "up" | "down" = "up";
          try {
            await sql`SELECT 1`.execute(api.db);
          } catch (err) {
            request.log.warn({ err }, "postgres unreachable");
            postgres = "down";
          }
          const redis = await app.redisStatus();
          const ready = postgres === "up" && redis !== "down";
          reply.code(ready ? 200 : 503);
          return { status: ready ? "ready" : "not_ready", checks: redis ? { postgres, redis } : { postgres } };
        },
      );

      await api.register(authRoutes, {
        tokens,
        refreshTtlDays: config.REFRESH_TOKEN_TTL_DAYS,
        secureCookies: secureCookies(config),
        sessionEvents: deps.sessionEvents ?? noopSessionEvents,
        limits,
        microsoft,
      });
      await api.register(userRoutes, { authenticate });
      await api.register(messageRoutes, { authenticate });
      await api.register(callRoutes, { authenticate, limits });
      await api.register(turnRoutes, {
        authenticate,
        limits,
        sharedSecret: config.TURN_SHARED_SECRET,
        urls: config.TURN_URLS,
        credentialTtlSeconds: config.TURN_CREDENTIAL_TTL_SECONDS,
      });
      await api.register(conversationRoutes, {
        authenticate,
        events: deps.membershipEvents ?? noopMembershipEvents,
        limits,
      });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
