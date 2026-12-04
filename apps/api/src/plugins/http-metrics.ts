import type { FastifyInstance } from "fastify";
import { Histogram, escapeLabel } from "../observability/prometheus";

/** Seaux de latence (secondes) : resserrés autour de 100 à 500 ms, la zone des objectifs (docs/adr/0026). */
export const HTTP_DURATION_BUCKETS = [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] as const;

/** Gabarit de route des requêtes sans route connue (404) : une valeur unique, jamais l'URL brute. */
export const UNMATCHED_ROUTE = "unmatched";

/**
 * Requêtes HTTP vues par l'API : compteur par méthode, gabarit de route et classe de statut, et histogramme de
 * durée par gabarit de route. Sert de base aux SLI de disponibilité et de latence (docs/adr/0026).
 *
 * La cardinalité est bornée : le label `route` est le gabarit déclaré (`/api/v1/conversations/:id`), pas l'URL ;
 * une URL inconnue devient `unmatched`, donc un balayage de 404 ne crée aucune série.
 */
export class HttpMetrics {
  private readonly requests = new Map<string, number>();
  private readonly durations = new Map<string, Histogram>();

  record(method: string, route: string, statusCode: number, seconds: number): void {
    const statusClass = `${Math.floor(statusCode / 100)}xx`;
    const key = `${method}\u0000${route}\u0000${statusClass}`;
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
    let histogram = this.durations.get(route);
    if (!histogram) {
      histogram = new Histogram(HTTP_DURATION_BUCKETS);
      this.durations.set(route, histogram);
    }
    histogram.observe(seconds);
  }

  render(): string {
    const lines = [
      "# HELP chatisen_http_requests_total HTTP requests handled, by method, route template and status class.",
      "# TYPE chatisen_http_requests_total counter",
    ];
    for (const [key, value] of this.requests) {
      const [method, route, statusClass] = key.split("\u0000") as [string, string, string];
      lines.push(
        `chatisen_http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status_class="${statusClass}"} ${value}`,
      );
    }
    lines.push(
      "# HELP chatisen_http_request_duration_seconds HTTP request duration in seconds, by route template.",
      "# TYPE chatisen_http_request_duration_seconds histogram",
    );
    for (const [route, histogram] of this.durations) {
      lines.push(...histogram.render("chatisen_http_request_duration_seconds", `route="${escapeLabel(route)}"`));
    }
    return lines.join("\n") + "\n";
  }
}

export const httpMetrics = new HttpMetrics();

/** Mesure chaque réponse. `/metrics` n'est pas compté : le scrape de Prometheus ne doit pas fausser les SLI. */
export function registerHttpMetrics(app: FastifyInstance, metrics: HttpMetrics = httpMetrics): void {
  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions?.url ?? UNMATCHED_ROUTE;
    if (route === "/metrics") return;
    metrics.record(request.method, route, reply.statusCode, reply.elapsedTime / 1000);
  });
}
