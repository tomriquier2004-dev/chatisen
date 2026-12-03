/**
 * Découpe un texte de message en morceaux de texte et en liens http(s). Le rendu reste en texte
 * (aucun HTML interprété) ; seuls les schémas http et https deviennent des liens, jamais
 * `javascript:` ou `data:` (protection XSS, architecture § 9).
 */
export type Segment = { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+/gi;
/** Ponctuation finale exclue du lien : « voir https://exemple.fr. » ne garde pas le point. */
const TRAILING = /[.,;:!?)\]}»]+$/;

export function linkify(body: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of body.matchAll(URL_PATTERN)) {
    const start = match.index;
    const raw = match[0];
    const trimmed = raw.replace(TRAILING, "");
    if (!isSafeUrl(trimmed)) continue;
    if (start > last) segments.push({ kind: "text", text: body.slice(last, start) });
    segments.push({ kind: "link", text: trimmed, href: trimmed });
    last = start + trimmed.length;
  }
  if (last < body.length) segments.push({ kind: "text", text: body.slice(last) });
  return segments;
}

function isSafeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
