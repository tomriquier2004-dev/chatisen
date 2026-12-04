import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { HttpMetrics, registerHttpMetrics } from "./http-metrics";

describe("HttpMetrics", () => {
  it("compte par méthode, gabarit de route et classe de statut", () => {
    const m = new HttpMetrics();
    m.record("GET", "/api/v1/conversations/:id", 200, 0.03);
    m.record("GET", "/api/v1/conversations/:id", 200, 0.04);
    m.record("GET", "/api/v1/conversations/:id", 503, 0.2);
    const out = m.render();
    expect(out).toContain('chatisen_http_requests_total{method="GET",route="/api/v1/conversations/:id",status_class="2xx"} 2');
    expect(out).toContain('chatisen_http_requests_total{method="GET",route="/api/v1/conversations/:id",status_class="5xx"} 1');
    expect(out).toContain('chatisen_http_request_duration_seconds_bucket{route="/api/v1/conversations/:id",le="0.05"} 2');
    expect(out).toContain('chatisen_http_request_duration_seconds_count{route="/api/v1/conversations/:id"} 3');
  });
});

describe("registerHttpMetrics", () => {
  async function build() {
    const metrics = new HttpMetrics();
    const app = Fastify();
    registerHttpMetrics(app, metrics);
    app.get("/api/v1/items/:id", async () => ({ ok: true }));
    app.get("/api/v1/boom", async () => {
      throw new Error("boom");
    });
    app.get("/metrics", async () => "x");
    return { app, metrics };
  }

  it("utilise le gabarit de route, pas l'URL : une infinité d'identifiants donne une seule série", async () => {
    const { app, metrics } = await build();
    for (const id of ["1", "2", "3", "abc"]) await app.inject({ url: `/api/v1/items/${id}` });
    const out = metrics.render();
    expect(out).toContain('route="/api/v1/items/:id",status_class="2xx"} 4');
    expect(out).not.toContain("/api/v1/items/1");
  });

  it("range toutes les URL inconnues sous « unmatched » (un balayage de 404 ne crée aucune série)", async () => {
    const { app, metrics } = await build();
    for (const path of ["/a", "/b", "/wp-admin", "/.env"]) await app.inject({ url: path });
    const out = metrics.render();
    expect(out).toContain('route="unmatched",status_class="4xx"} 4');
    expect(out).not.toContain("/wp-admin");
  });

  it("compte une erreur non gérée en 5xx", async () => {
    const { app, metrics } = await build();
    const res = await app.inject({ url: "/api/v1/boom" });
    expect(res.statusCode).toBe(500);
    expect(metrics.render()).toContain('route="/api/v1/boom",status_class="5xx"} 1');
  });

  it("ne compte pas /metrics : le scrape ne doit pas fausser les SLI", async () => {
    const { app, metrics } = await build();
    await app.inject({ url: "/metrics" });
    expect(metrics.render()).not.toContain('route="/metrics"');
  });
});
