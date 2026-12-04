/** Brique commune des métriques écrites à la main (format texte Prometheus 0.0.4), sans dépendance. */

/** Échappement d'une valeur de label : barre oblique inverse, guillemet et saut de ligne. */
export function escapeLabel(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
}

/** Histogramme cumulatif : chaque observation est comptée dans tous les seaux dont la borne la contient. */
export class Histogram {
  private readonly counts: number[];
  private count = 0;
  private sum = 0;

  constructor(readonly bounds: readonly number[]) {
    this.counts = bounds.map(() => 0);
  }

  /** Une durée négative ou non finie (horloge, erreur de calcul) compte comme zéro : jamais de série corrompue. */
  observe(value: number): void {
    const v = Number.isFinite(value) && value > 0 ? value : 0;
    this.count += 1;
    this.sum += v;
    for (let i = 0; i < this.bounds.length; i++) if (v <= this.bounds[i]!) this.counts[i]! += 1;
  }

  /** Lignes `_bucket`, `_sum` et `_count` ; `labels` est une liste `clé="valeur"` déjà échappée (sans accolades). */
  render(name: string, labels = ""): string[] {
    const prefix = labels === "" ? "" : `${labels},`;
    const plain = labels === "" ? "" : `{${labels}}`;
    return [
      ...this.bounds.map((bound, i) => `${name}_bucket{${prefix}le="${bound}"} ${this.counts[i]}`),
      `${name}_bucket{${prefix}le="+Inf"} ${this.count}`,
      `${name}_sum${plain} ${this.sum}`,
      `${name}_count${plain} ${this.count}`,
    ];
  }
}
