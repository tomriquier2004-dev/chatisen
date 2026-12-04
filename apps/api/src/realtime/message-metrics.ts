import { Histogram } from "../observability/prometheus";

/**
 * Issue d'un événement Socket.IO acquitté :
 * - `ok` : l'ack a la forme `{ ok: true }` ;
 * - `client_error` : refus attendu (validation, limite de débit, non-membre), pas une défaillance du service ;
 * - `server_error` : erreur interne (ou `AppError` de statut 5xx), compte contre le SLO.
 */
export type AckOutcome = "ok" | "client_error" | "server_error";
export type AckObserver = (outcome: AckOutcome, seconds: number) => void;

const OUTCOMES: AckOutcome[] = ["ok", "client_error", "server_error"];

/** Seaux de latence d'acquittement (secondes) : le test de charge mesure p99 à 162 ms pour 100 clients. */
export const ACK_DURATION_BUCKETS = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5] as const;

/** Envoi de message (`message:send`) : issues et délai jusqu'à l'ack. Base du SLI de messagerie (docs/adr/0026). */
export class MessageMetrics {
  private readonly outcomes = new Map<AckOutcome, number>(OUTCOMES.map((o) => [o, 0]));
  private readonly duration = new Histogram(ACK_DURATION_BUCKETS);

  record(outcome: AckOutcome, seconds: number): void {
    this.outcomes.set(outcome, (this.outcomes.get(outcome) ?? 0) + 1);
    this.duration.observe(seconds);
  }

  render(): string {
    const lines = [
      "# HELP chatisen_message_send_total message:send events acknowledged, by outcome.",
      "# TYPE chatisen_message_send_total counter",
      ...OUTCOMES.map((o) => `chatisen_message_send_total{outcome="${o}"} ${this.outcomes.get(o) ?? 0}`),
      "# HELP chatisen_message_send_ack_seconds Time from message:send receipt to its acknowledgement, in seconds.",
      "# TYPE chatisen_message_send_ack_seconds histogram",
      ...this.duration.render("chatisen_message_send_ack_seconds"),
    ];
    return lines.join("\n") + "\n";
  }
}

export const messageMetrics = new MessageMetrics();
