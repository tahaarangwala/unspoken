/* Deterministic avatar tint for an anonymous display name.
 * Kept out of primitives.jsx so that file only exports components. */

export const AVATAR_TONES = ["#5B6EE8", "#8B7FE0", "#6FAE8D", "#C9BFEF", "#4453C4", "#7BA88F"];

export function avatarColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % AVATAR_TONES.length;
  return AVATAR_TONES[h];
}
