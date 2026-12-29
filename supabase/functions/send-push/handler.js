// Logique de l'envoi Web Push, séparée de Deno pour pouvoir être testée.
// Reçoit {items:[{id, endpoint, p256dh, auth, payload}]} de la base, envoie, puis lui rend compte.

const MAX_ITEMS = 1000;

/** Comparaison à temps constant du secret partagé. */
function sameSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function createHandler({ secret, send, report }) {
  return async (request) => {
    if (request.method !== "POST") return new Response("Méthode refusée", { status: 405 });
    if (!sameSecret(request.headers.get("x-push-secret") || "", secret)) return new Response("Accès refusé", { status: 403 });
    let items;
    try {
      items = (await request.json())?.items;
    } catch {
      items = null;
    }
    if (!Array.isArray(items) || items.length > MAX_ITEMS) return new Response("Requête invalide", { status: 400 });

    const dead = [];
    const delivered = new Set();
    const failed = new Set();
    for (let i = 0; i < items.length; i += 25) {
      await Promise.all(
        items.slice(i, i + 25).map(async (item) => {
          try {
            await send(
              { endpoint: item.endpoint, keys: { p256dh: item.p256dh, auth: item.auth } },
              JSON.stringify(item.payload || {}),
              { TTL: 12 * 3600 },
            );
            if (item.id) delivered.add(item.id);
          } catch (error) {
            // 404 / 410 : l'abonnement n'existe plus, on le retire
            if (error?.statusCode === 404 || error?.statusCode === 410) dead.push(item.endpoint);
            else if (item.id) failed.add(item.id);
          }
        }),
      );
    }
    // on ne réessaie que si AUCUN appareil de la personne n'a reçu
    const retry = [...failed].filter((id) => !delivered.has(id));
    if (dead.length || retry.length) await report({ dead, retry });
    return new Response(JSON.stringify({ sent: delivered.size, dead: dead.length, retry: retry.length }), {
      headers: { "Content-Type": "application/json" },
    });
  };
}
