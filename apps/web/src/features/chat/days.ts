/** Séparateurs de jour dans le fil de messages : libellés relatifs en français, fuseau du navigateur. */

const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const fullFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const shortDateFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" });

/** Clé du jour local (AAAA-M-J) : deux messages du même jour ont la même clé. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function daysBetween(a: Date, b: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(b) - start(a)) / 86_400_000);
}

/** « Aujourd'hui », « Hier », « lundi 1 décembre » dans la semaine écoulée, sinon la date complète. */
export function dayLabel(date: Date, now: Date = new Date()): string {
  const diff = daysBetween(date, now);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Hier";
  if (diff > 1 && diff < 7) {
    const label = weekdayFormat.format(date);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  return fullFormat.format(date);
}

/** Horodatage court de la liste des conversations : l'heure aujourd'hui, « Hier », sinon JJ/MM. */
export function shortStamp(date: Date, now: Date = new Date()): string {
  const diff = daysBetween(date, now);
  if (diff === 0) return timeFormat.format(date);
  if (diff === 1) return "Hier";
  return shortDateFormat.format(date);
}
