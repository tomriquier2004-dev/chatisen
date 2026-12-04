import { describe, expect, it } from "vitest";
import { MessageMetrics } from "./message-metrics";

describe("MessageMetrics", () => {
  it("expose les trois issues, même à zéro, pour que le SLI ne dépende pas d'une série absente", () => {
    const out = new MessageMetrics().render();
    expect(out).toContain('chatisen_message_send_total{outcome="ok"} 0');
    expect(out).toContain('chatisen_message_send_total{outcome="client_error"} 0');
    expect(out).toContain('chatisen_message_send_total{outcome="server_error"} 0');
  });

  it("compte les issues et range les délais dans l'histogramme", () => {
    const m = new MessageMetrics();
    m.record("ok", 0.04);
    m.record("ok", 0.3);
    m.record("client_error", 0.001);
    m.record("server_error", 6);
    const out = m.render();
    expect(out).toContain('chatisen_message_send_total{outcome="ok"} 2');
    expect(out).toContain('chatisen_message_send_total{outcome="client_error"} 1');
    expect(out).toContain('chatisen_message_send_total{outcome="server_error"} 1');
    expect(out).toContain('chatisen_message_send_ack_seconds_bucket{le="0.05"} 2');
    expect(out).toContain('chatisen_message_send_ack_seconds_bucket{le="0.5"} 3');
    expect(out).toContain('chatisen_message_send_ack_seconds_bucket{le="+Inf"} 4');
    expect(out).toContain("chatisen_message_send_ack_seconds_count 4");
  });
});
