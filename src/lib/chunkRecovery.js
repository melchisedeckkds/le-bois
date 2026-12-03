// Après un nouveau déploiement, un onglet (ou l'application installée) peut encore pointer vers d'anciens fichiers
// qui n'existent plus : « Failed to fetch dynamically imported module ». On se répare seul : on désinscrit l'ancien
// service worker, on vide ses caches et on recharge, au plus une fois toutes les 30 secondes.
const KEY = "le-bois-chunk-reload";

export function isChunkError(error) {
  const text = String(error?.message || error || "");
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|error loading dynamically/i.test(text);
}

export async function recoverFromStaleBuild({ force = false } = {}) {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (!force && Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* stockage indisponible : on tente quand même */
  }
  try {
    const registrations = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(registrations.map((registration) => registration.unregister()));
  } catch {
    /* ignoré */
  }
  try {
    const keys = (await window.caches?.keys?.()) || [];
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  } catch {
    /* ignoré */
  }
  window.location.reload();
  return true;
}
