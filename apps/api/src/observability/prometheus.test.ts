import { describe, expect, it } from "vitest";
import { Histogram, escapeLabel } from "./prometheus";

describe("Histogram", () => {
  it("compte chaque observation dans tous les seaux dont la borne la contient (cumulatif)", () => {
    const h = new Histogram([0.1, 0.5, 1]);
    h.observe(0.05);
    h.observe(0.3);
    h.observe(2);
    const out = h.render("x_seconds").join("\n");
    expect(out).toContain('x_seconds_bucket{le="0.1"} 1');
    expect(out).toContain('x_seconds_bucket{le="0.5"} 2');
    expect(out).toContain('x_seconds_bucket{le="1"} 2');
    expect(out).toContain('x_seconds_bucket{le="+Inf"} 3');
    expect(out).toContain("x_seconds_count 3");
    expect(out).toContain("x_seconds_sum 2.35");
  });

  it("place la valeur exactement sur la borne dans ce seau (≤)", () => {
    const h = new Histogram([0.5]);
    h.observe(0.5);
    expect(h.render("x").join("\n")).toContain('x_bucket{le="0.5"} 1');
  });

  it("traite une durée négative, NaN ou infinie comme zéro", () => {
    const h = new Histogram([0.1]);
    h.observe(-1);
    h.observe(Number.NaN);
    h.observe(Number.POSITIVE_INFINITY);
    const out = h.render("x").join("\n");
    expect(out).toContain('x_bucket{le="0.1"} 3');
    expect(out).toContain("x_sum 0");
  });

  it("ajoute les labels devant `le` et sur _sum et _count", () => {
    const h = new Histogram([1]);
    h.observe(0.2);
    const out = h.render("x", 'route="/a"').join("\n");
    expect(out).toContain('x_bucket{route="/a",le="1"} 1');
    expect(out).toContain('x_sum{route="/a"} 0.2');
    expect(out).toContain('x_count{route="/a"} 1');
  });
});

describe("escapeLabel", () => {
  it("échappe la barre oblique inverse, le guillemet et le saut de ligne", () => {
    expect(escapeLabel('a\\b"c\nd')).toBe('a\\\\b\\"c\\nd');
  });
});
