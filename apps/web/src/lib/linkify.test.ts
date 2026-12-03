import { describe, expect, it } from "vitest";
import { linkify } from "./linkify";

describe("linkify", () => {
  it("laisse un texte sans lien intact", () => {
    expect(linkify("bonjour")).toEqual([{ kind: "text", text: "bonjour" }]);
  });

  it("isole un lien https et retire la ponctuation finale", () => {
    expect(linkify("voir https://isen.fr/cours. merci")).toEqual([
      { kind: "text", text: "voir " },
      { kind: "link", text: "https://isen.fr/cours", href: "https://isen.fr/cours" },
      { kind: "text", text: ". merci" },
    ]);
  });

  it("ne transforme jamais javascript: ni data: en lien", () => {
    const body = "javascript:alert(1) data:text/html,<script>";
    expect(linkify(body)).toEqual([{ kind: "text", text: body }]);
  });

  it("gère plusieurs liens", () => {
    const links = linkify("http://a.fr et https://b.fr").filter((s) => s.kind === "link");
    expect(links.map((l) => l.href)).toEqual(["http://a.fr", "https://b.fr"]);
  });
});
