// Worker Cloudflare : ajoute les balises d'aperçu (Open Graph / Twitter) aux liens /s/<jeton>.
// WhatsApp, Facebook, Telegram, X… lisent ces balises sans exécuter JavaScript : sans ce Worker, tous les
// liens partagés afficheraient le même aperçu. Les autres adresses sont servies directement par les fichiers statiques.
// L'aperçu vient de la fonction publique bois_share_preview (aucun nom d'auteur, aucun texte de confession/ragot).
// Même principe pour les Boîtes à bois (/b/<boîte>…) avec bois_box_preview : jamais le texte d'un message.

const CARDS = new Set(["app", "discussion", "question", "poll", "photo", "confession", "ragot", "tribunal", "group", "boite"]);
export const GENERIC = {
  ok: false,
  card: "app",
  path: "/",
  title: "LE BOIS — Viens, on fend le bois.",
  description:
    "Le réseau social des étudiants camerounais. Chill sous ton nom, Mesquin sous masque : un compte, deux visages.",
};

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Insère les balises d'aperçu dans index.html. Fonction pure (testée sans serveur). */
export function buildHtml(indexHtml, preview, origin, token, pagePath = `/s/${token}`) {
  const p = { ...GENERIC, ...(preview || {}) };
  const card = CARDS.has(p.card) ? p.card : "app";
  const title = String(p.title).slice(0, 140);
  const description = String(p.description).slice(0, 300);
  const url = `${origin}${pagePath}`;
  const image = `${origin}/og/${card}.png`;
  const tags = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="LE BOIS">`,
    `<meta property="og:locale" content="fr_FR">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(title)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<meta name="robots" content="noindex, nofollow">`,
    `<link rel="canonical" href="${esc(url)}">`,
  ].join("\n    ");
  return indexHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
    .replace(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${esc(description)}">`)
    .replace(/<\/head>/i, `    ${tags}\n  </head>`);
}

async function runtimeConfig(env, origin) {
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) return { url: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY };
  try {
    // écrit au build à partir de VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (valeurs déjà publiques dans l'application)
    const res = await env.ASSETS.fetch(new Request(`${origin}/worker-config.json`));
    if (res.ok) {
      const json = await res.json();
      if (json.url && json.key) return json;
    }
  } catch {
    /* configuration absente : aperçu générique */
  }
  return null;
}

export async function loadPreview(token, env, origin, fetchImpl = fetch, fn = "bois_share_preview", params = { token }) {
  const cfg = await runtimeConfig(env, origin);
  if (!cfg) return GENERIC;
  try {
    const res = await fetchImpl(`${cfg.url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ p: params }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return GENERIC;
    const json = await res.json();
    return json && typeof json === "object" ? json : GENERIC;
  } catch {
    return GENERIC; // panne ou lenteur : jamais d'erreur visible, simplement l'aperçu général
  }
}

export async function handleShare(request, env, fetchImpl = fetch) {
  const url = new URL(request.url);
  const match = /^\/s\/([A-Za-z0-9_-]{1,32})\/?$/.exec(url.pathname);
  const token = (match ? match[1] : "app").toLowerCase();
  const shell = await env.ASSETS.fetch(new Request(new URL("/", url).toString(), { headers: { accept: "text/html" } }));
  if (!shell.ok) return env.ASSETS.fetch(request);
  const [html, preview] = await Promise.all([shell.text(), loadPreview(token, env, url.origin, fetchImpl)]);
  return new Response(request.method === "HEAD" ? null : buildHtml(html, preview, url.origin, token), {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=60, s-maxage=120",
      "x-robots-tag": "noindex",
    },
  });
}

export async function handleBox(request, env, fetchImpl = fetch) {
  const url = new URL(request.url);
  const slug = /^\/b\/([0-9a-f]{12})(\/m\/[0-9a-f-]{36})?\/?$/.exec(url.pathname)?.[1];
  const shell = await env.ASSETS.fetch(new Request(new URL("/", url).toString(), { headers: { accept: "text/html" } }));
  if (!shell.ok) return env.ASSETS.fetch(request);
  const [html, preview] = await Promise.all([
    shell.text(),
    slug ? loadPreview("", env, url.origin, fetchImpl, "bois_box_preview", { slug }) : GENERIC,
  ]);
  return new Response(request.method === "HEAD" ? null : buildHtml(html, preview, url.origin, "", url.pathname), {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=60, s-maxage=120",
      "x-robots-tag": "noindex",
    },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/s/") || pathname === "/s") return handleShare(request, env);
    if (pathname.startsWith("/b/")) return handleBox(request, env);
    return env.ASSETS.fetch(request);
  },
};
