import { describe, expect, it } from "vitest";
import { render } from "preact-render-to-string";
import { Avatar, initials, toneOf } from "./Avatar";

describe("Avatar", () => {
  it("prend les initiales des deux premiers mots", () => {
    expect(initials("alice martin dupont")).toBe("AM");
    expect(initials("  ")).toBe("?");
  });

  it("garde la même teinte pour un même identifiant", () => {
    expect(toneOf("user-1")).toBe(toneOf("user-1"));
  });

  it("est masqué aux lecteurs d'écran (le nom est écrit à côté)", () => {
    expect(render(<Avatar id="u1" name="Bob" />)).toContain('aria-hidden="true"');
  });
});
