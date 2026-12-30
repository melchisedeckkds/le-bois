// Identité Bois côté navigateur : appels à la fonction serveur « bois-auth ».
import { ApiError } from "@/lib/api";
import { supabase } from "@/lib/supabase";

/** Interrupteur de mise en service : VITE_BOIS_IDENTITY=on (une fois le SQL et la fonction déployés). */
export const BOIS_IDENTITY = import.meta.env.VITE_BOIS_IDENTITY === "on";
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";

/** Identifiant technique interne d'un compte sans e-mail : ne doit jamais être affiché. */
export const isTechnicalEmail = (email) => /@id\.lebois\.invalid$/i.test(email || "");

export async function boisAuth(action, data = {}) {
  const { data: out, error } = await supabase.functions.invoke("bois-auth", { body: { action, ...data } });
  if (!error) return out;
  let body = null;
  try { body = await error.context.json(); } catch { /* pas de réponse : réseau */ }
  const e = new ApiError(body?.message || "Connexion impossible. Vérifie ton réseau et réessaie.", body?.code || "NETWORK");
  e.suggestions = body?.suggestions || [];
  e.requestId = body?.requestId || "";
  if (e.code === "SERVER" && e.requestId) e.message += ` (réf. ${e.requestId.slice(0, 8)})`;
  throw e;
}

/** Mêmes règles que le serveur (qui reste seul juge). */
export function passwordHint(password, loginId = "") {
  if (password.length < 10) return "10 caractères minimum.";
  if (new TextEncoder().encode(password).length > 72) return "72 caractères maximum.";
  if (new Set(password).size < 4) return "Trop répétitif.";
  if (loginId && password.toLowerCase().includes(loginId)) return "Ne mets pas ton pseudo dedans.";
  return null;
}
export function passwordScore(p) {
  if (!p) return 0;
  const kinds = [/[a-zà-ÿ]/, /[A-Z]/, /\d/, /[^A-Za-z0-9à-ÿ]/].filter((r) => r.test(p)).length;
  return Math.min(4, (p.length >= 10) + (p.length >= 14) + (p.length >= 18) + (kinds >= 3));
}

export function deviceName() {
  const ua = navigator.userAgent || "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone / iPad" : /Windows/i.test(ua) ? "Windows"
    : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Appareil";
  const nav = /Edg\//.test(ua) ? "Edge" : /Firefox/i.test(ua) ? "Firefox" : /Chrome/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "navigateur";
  return `${nav} · ${os}`;
}
export function agentName(agent) {
  if (!agent) return "Appareil inconnu";
  const os = /Android/i.test(agent) ? "Android" : /iPhone|iPad/i.test(agent) ? "iPhone / iPad" : /Windows/i.test(agent) ? "Windows"
    : /Mac OS/i.test(agent) ? "Mac" : /Linux/i.test(agent) ? "Linux" : null;
  return os ? `Appareil ${os}` : "Appareil inconnu";
}
