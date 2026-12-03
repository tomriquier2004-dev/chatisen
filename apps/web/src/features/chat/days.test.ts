import { describe, expect, it } from "vitest";
import { dayKey, dayLabel, shortStamp } from "./days";

// Dates locales construites champ par champ : le test ne dépend pas du fuseau de la machine.
const now = new Date(2026, 11, 3, 14, 30);

describe("dayLabel", () => {
  it("nomme aujourd'hui et hier", () => {
    expect(dayLabel(new Date(2026, 11, 3, 0, 5), now)).toBe("Aujourd'hui");
    expect(dayLabel(new Date(2026, 11, 2, 23, 59), now)).toBe("Hier");
  });

  it("donne le jour de la semaine dans les 7 derniers jours", () => {
    expect(dayLabel(new Date(2026, 10, 30, 9), now)).toBe("Lundi 30 novembre");
  });

  it("donne la date complète au-delà", () => {
    expect(dayLabel(new Date(2026, 10, 20, 9), now)).toBe("20 novembre 2026");
  });
});

describe("dayKey", () => {
  it("regroupe les messages d'un même jour local", () => {
    expect(dayKey(new Date(2026, 11, 3, 0, 1))).toBe(dayKey(new Date(2026, 11, 3, 23, 59)));
    expect(dayKey(new Date(2026, 11, 3))).not.toBe(dayKey(new Date(2026, 11, 2)));
  });
});

describe("shortStamp", () => {
  it("affiche l'heure aujourd'hui, « Hier », puis la date", () => {
    expect(shortStamp(new Date(2026, 11, 3, 9, 7), now)).toBe("09:07");
    expect(shortStamp(new Date(2026, 11, 2, 9, 7), now)).toBe("Hier");
    expect(shortStamp(new Date(2026, 10, 28, 9, 7), now)).toBe("28/11");
  });
});
