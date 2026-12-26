import { getChallenge, startGuest } from "@/lib/fn/boxes";

export const BOX_CATEGORIES = [
  { id: "confession", label: "Confessions", placeholder: "J’ai quelque chose à avouer…" },
  { id: "secret", label: "Secrets", placeholder: "Un secret que je n’ai jamais dit…" },
  { id: "question", label: "Pose-moi une question", placeholder: "Ma question pour toi…" },
  { id: "compliment", label: "Compliments et admirateurs secrets", placeholder: "Ce que j’admire chez toi…" },
  { id: "impression", label: "Première impression", placeholder: "La première fois que je t’ai vu, j’ai pensé…" },
  { id: "verite", label: "Vérités sans filtre", placeholder: "La vérité, sans détour…" },
  { id: "conseil", label: "Besoin de conseils", placeholder: "J’ai besoin d’un avis sur…" },
  { id: "taquine", label: "Taquine-moi", placeholder: "Allez, une petite pique…" },
  { id: "debat", label: "Débats et opinions", placeholder: "Mon opinion sur la question…" },
  { id: "libre", label: "Boîte libre", placeholder: "Écris ce que tu veux…" },
];
export const categoryOf = (id) => BOX_CATEGORIES.find((c) => c.id === id) || BOX_CATEGORIES.at(-1);

export const VISIBILITIES = [
  { id: "public", label: "Publique", hint: "Visible dans l’exploration et par le lien." },
  { id: "link", label: "Par lien seulement", hint: "Absente de l’exploration : il faut le lien." },
  { id: "private", label: "Privée", hint: "Personnes invitées, ou lien secret que tu peux renouveler." },
];

export const BODY_MAX = 1000;

const read = (store, key) => {
  try { return window[store].getItem(key) || ""; } catch { return ""; }
};
const write = (store, key, value) => {
  try {
    if (value) window[store].setItem(key, value);
    else window[store].removeItem(key);
  } catch { /* stockage indisponible */ }
};

export const draft = {
  get: (key) => read("sessionStorage", `le-bois-box-draft:${key}`),
  set: (key, value) => write("sessionStorage", `le-bois-box-draft:${key}`, value),
};

// ── Session invitée : jeton aléatoire gardé sur cet appareil, jamais un compte ──
const GUEST_KEY = "le-bois-guest";
let memoryGuest = "";
export const guestToken = () => read("localStorage", GUEST_KEY) || memoryGuest;
async function ensureGuest() {
  if (guestToken()) return guestToken();
  const { token } = await startGuest();
  memoryGuest = token;
  write("localStorage", GUEST_KEY, token);
  return token;
}
function forgetGuest() {
  memoryGuest = "";
  write("localStorage", GUEST_KEY, "");
}

// ── Preuve de travail : quelques secondes de calcul au plus, sans service externe ──
async function solve(challenge, zeros) {
  const prefix = "0".repeat(zeros);
  const encoder = new TextEncoder();
  for (let start = 0; start < 5_000_000; start += 500) {
    const hashes = await Promise.all(
      Array.from({ length: 500 }, (_, i) => crypto.subtle.digest("SHA-256", encoder.encode(`${challenge}:${start + i}`))),
    );
    for (let i = 0; i < hashes.length; i += 1) {
      const head = Array.from(new Uint8Array(hashes[i], 0, 4), (b) => b.toString(16).padStart(2, "0")).join("");
      if (head.startsWith(prefix)) return String(start + i);
    }
  }
  throw new Error("Vérification anti-robot impossible sur cet appareil.");
}

/**
 * Exécute une écriture publique. Compte connecté : tel quel. Invité : ajoute le jeton, et la preuve de travail si demandée.
 * Une session invitée expirée est recréée une seule fois.
 */
export async function asVisitor(signedIn, fn, data, { pow = false } = {}, retried = false) {
  if (signedIn) return fn({ data });
  try {
    const guest = await ensureGuest();
    let proof = {};
    if (pow) {
      const { challenge, zeros } = await getChallenge({ data: { guest } });
      proof = { challenge, solution: await solve(challenge, zeros) };
    }
    return await fn({ data: { ...data, ...proof, guest } });
  } catch (error) {
    if (!retried && error?.code === "NO_GUEST") {
      forgetGuest();
      return asVisitor(signedIn, fn, data, { pow }, true);
    }
    throw error;
  }
}

// ── Lien secret des boîtes privées : le code voyage après « # » (jamais envoyé au serveur web) ──
export function accessCode(slug) {
  const found = /[#&]k=([0-9a-f]{32})/i.exec(window.location.hash || "");
  if (found) {
    write("localStorage", `le-bois-box-key:${slug}`, found[1]);
    return found[1];
  }
  return read("localStorage", `le-bois-box-key:${slug}`);
}

export function boxUrl(slug, { code, messageId } = {}) {
  const path = messageId ? `/b/${slug}/m/${messageId}` : `/b/${slug}`;
  return `${window.location.origin}${path}${code ? `#k=${code}` : ""}`;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
