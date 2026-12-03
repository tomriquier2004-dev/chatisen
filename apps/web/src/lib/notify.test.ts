import { describe, expect, it } from "vitest";
import { notificationBody, unreadTitle } from "./notify";

describe("unreadTitle", () => {
  it("affiche le nombre de non-lus, plafonné à 99+", () => {
    expect(unreadTitle(0)).toBe("ChatISEN");
    expect(unreadTitle(3)).toBe("(3) ChatISEN");
    expect(unreadTitle(250)).toBe("(99+) ChatISEN");
  });
});

describe("notificationBody", () => {
  it("met le message sur une ligne et le tronque", () => {
    expect(notificationBody("a\n\n b")).toBe("a b");
    expect(notificationBody("x".repeat(200))).toHaveLength(120);
  });
});
