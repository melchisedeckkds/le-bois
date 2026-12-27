/** Point d'entrée unique de la création : n'importe quel écran peut ouvrir le centre « Publier ». */
const listeners = new Set();

/** kind : "menu" (choisir), un format de publication, "tribunal" ou "coin". */
export function openCompose(kind = "menu") {
  listeners.forEach((listener) => listener(kind));
}

export function onCompose(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
