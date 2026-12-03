/**
 * Logo ChatISEN (design system § 2.6) : un « C » qui est aussi une bulle de discussion (la queue
 * en bas à gauche) et, dans son ouverture, une onde de voix : messagerie et appels en un signe.
 * Même tracé que public/favicon.svg. Décoratif : le nom « ChatISEN » est toujours écrit à côté.
 */
export function Logo({ size = 40, class: className }: { size?: number; class?: string }) {
  return (
    <svg class={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="12" fill="var(--color-brand-primary)" />
      <g fill="none" stroke="var(--color-brand-ink)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M31.49 15.51A12 12 0 1 0 31.49 32.49" />
        <path d="M16.12 33.83 12.92 39.03 19.92 36.03" />
        <path d="M28.05 19.83A6.5 6.5 0 0 1 28.05 28.17" />
      </g>
      <circle cx="23" cy="24" r="2.3" fill="var(--color-brand-ink)" />
    </svg>
  );
}

/** Logo suivi du nom, « ISEN » en gras : en-têtes de la connexion et de la sidebar. */
export function Wordmark({ size = 32, class: className }: { size?: number; class?: string }) {
  return (
    <span class={className} style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
      <Logo size={size} />
      <span style={{ font: "var(--text-heading)", fontWeight: 500, letterSpacing: "-0.01em" }}>
        Chat<strong style={{ fontWeight: 700 }}>ISEN</strong>
      </span>
    </span>
  );
}
