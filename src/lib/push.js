import { pushSubscribe, pushUnsubscribe } from "@/lib/fn/push";

// Clé publique VAPID (publique par conception) : voir docs / guide de mise à jour.
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || "";

function toBytes(base64url) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
function toBase64Url(buffer) {
  let s = "";
  new Uint8Array(buffer).forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Le serveur d'envoi est-il configuré ? (sinon on ne propose rien) */
export const pushConfigured = Boolean(VAPID_PUBLIC_KEY);

/** Ce navigateur sait-il recevoir des notifications ? (iPhone : seulement une fois l'application ajoutée à l'écran d'accueil) */
export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export const isIos = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);

export function pushPermission() {
  return pushSupported() ? Notification.permission : "unsupported";
}

async function registration() {
  return navigator.serviceWorker.ready;
}

async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await registration();
  return reg.pushManager.getSubscription();
}

export async function isPushEnabled() {
  try {
    return Boolean(await currentSubscription()) && Notification.permission === "granted";
  } catch {
    return false;
  }
}

async function sendToServer(sub) {
  const json = sub.toJSON();
  await pushSubscribe({
    data: {
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh || toBase64Url(sub.getKey("p256dh")),
      auth: json.keys?.auth || toBase64Url(sub.getKey("auth")),
      ua: navigator.userAgent.slice(0, 180),
    },
  });
}

/** Demande l'autorisation puis abonne cet appareil. Retourne "granted" | "denied" | "default". */
export async function enablePush() {
  if (!pushSupported() || !pushConfigured) throw new Error("Les notifications ne sont pas disponibles sur cet appareil.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission;
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(VAPID_PUBLIC_KEY) });
  }
  await sendToServer(sub);
  return "granted";
}

/** Retire cet appareil (ses notifications s'arrêtent). */
export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    await pushUnsubscribe({ data: { endpoint: sub.endpoint } });
  } catch { /* hors ligne : le serveur nettoiera l'appareil à la prochaine erreur */ }
  await sub.unsubscribe();
}

/** À l'ouverture de l'application : si c'est déjà autorisé, on réenregistre l'appareil (les adresses peuvent changer). */
export async function syncPush() {
  try {
    if (!pushSupported() || !pushConfigured || Notification.permission !== "granted") return;
    const sub = await currentSubscription();
    if (sub) await sendToServer(sub);
  } catch { /* silencieux */ }
}

/** Avant la déconnexion : cet appareil ne doit plus recevoir les notifications du compte qui part. */
export async function detachPush() {
  try {
    await disablePush();
  } catch { /* ignoré */ }
}

/** Pastille sur l'icône de l'application (Android / ordinateur / iPhone installé). */
export function setAppBadge(count) {
  try {
    if (count > 0) navigator.setAppBadge?.(count);
    else navigator.clearAppBadge?.();
  } catch { /* non supporté */ }
}
