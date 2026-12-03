import styles from "./Avatar.module.css";

/** Teintes pastel de la palette sémantique (design system § 2.3, « différenciation sobre des avatars »). */
const TONES = ["info", "success", "warning", "danger", "brand"] as const;
export type AvatarTone = (typeof TONES)[number];

/** Initiales d'un nom affiché : deux mots au plus, « ? » si le nom est vide. */
export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** Teinte stable pour un identifiant : la même personne ou le même groupe garde sa couleur partout. */
export function toneOf(id: string): AvatarTone {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return TONES[Math.abs(hash) % TONES.length]!;
}

export interface AvatarProps {
  /** Identifiant qui fixe la teinte (utilisateur ou conversation). */
  id: string;
  name: string;
  /** Groupe : carré aux coins arrondis ; personne : rond (design system § 5.2). */
  shape?: "round" | "square";
  size?: "sm" | "md" | "lg" | "xl";
  /** Pastille verte « en ligne ». Décorative : l'état est aussi écrit en texte à côté. */
  online?: boolean;
}

/** Avatar décoratif à initiales : le nom est toujours écrit à côté, il est donc masqué aux lecteurs d'écran. */
export function Avatar({ id, name, shape = "round", size = "md", online = false }: AvatarProps) {
  const classes = [styles.avatar, styles[size], shape === "square" ? styles.square : "", styles[toneOf(id)]].join(" ");
  return (
    <span class={classes} aria-hidden="true">
      {initials(name)}
      {online && <span class={styles.presence} data-testid="presence-dot" />}
    </span>
  );
}
