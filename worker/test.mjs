// Tests du Worker sans serveur : node worker/test.mjs
import assert from "node:assert/strict";
import { buildHtml, handleShare, handleBox, GENERIC } from "./index.js";

const INDEX = `<!doctype html><html><head><title>LE BOIS — Viens, on fend le bois.</title>
<meta name="description" content="ancienne description" /><meta name="theme-color" content="#14110F" /></head><body><div id="root"></div></body></html>`;
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => console.log("  ✓", name), (e) => { console.log("  ✗", name, "\n   ", e.message); process.exitCode = 1; }).finally(() => n++);

const env = (extra = {}) => ({
  SUPABASE_URL: "https://abc.supabase.co", SUPABASE_ANON_KEY: "pk",
  ASSETS: { fetch: async () => new Response(INDEX, { status: 200 }) }, ...extra,
});
const req = (path = "/s/abc123def456") => new Request("https://le-bois.example.dev" + path);

await t("injecte titre, description, image et URL propres à chaque lien", async () => {
  const html = buildHtml(INDEX, { ok: true, card: "tribunal", title: "⚖️ Tribunal : Faut-il garder les cours ?", description: "Oui VS Non — 12 vote(s)" }, "https://x.dev", "tok1");
  assert.match(html, /<title>⚖️ Tribunal : Faut-il garder les cours \?<\/title>/);
  assert.match(html, /og:image" content="https:\/\/x\.dev\/og\/tribunal\.png"/);
  assert.match(html, /og:url" content="https:\/\/x\.dev\/s\/tok1"/);
  assert.match(html, /twitter:card" content="summary_large_image"/);
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.equal((html.match(/name="description"/g) || []).length, 1, "une seule description");
  assert.ok(!html.includes("ancienne description"));
});
await t("échappe tout texte venant de la base (pas d'injection HTML)", async () => {
  const html = buildHtml(INDEX, { card: "discussion", title: `"><script>alert(1)</script>`, description: `<img src=x onerror=alert(1)>` }, "https://x.dev", "t");
  assert.ok(!html.includes("<script>alert") && !html.includes("<img src=x"));
  assert.match(html, /&lt;script&gt;/);
});
await t("carte inconnue → carte générale ; titre trop long tronqué", async () => {
  const html = buildHtml(INDEX, { card: "../../etc/passwd", title: "a".repeat(500), description: "d" }, "https://x.dev", "t");
  assert.match(html, /og\/app\.png/); assert.ok(!html.includes("a".repeat(200)));
});
await t("lien valide : aperçu issu de la base, en appelant seulement bois_share_preview avec la clé publique", async () => {
  const calls = [];
  const res = await handleShare(req(), env(), async (u, init) => { calls.push([u, init]); return new Response(JSON.stringify({ ok: true, card: "poll", title: "📊 Sondage : Pizza ?", description: "Pizza · Poulet" })); });
  const html = await res.text();
  assert.equal(res.status, 200); assert.match(html, /Sondage : Pizza/); assert.match(html, /og\/poll\.png/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "https://abc.supabase.co/rest/v1/rpc/bois_share_preview");
  assert.deepEqual(JSON.parse(calls[0][1].body), { p: { token: "abc123def456" } });
  assert.equal(calls[0][1].headers.apikey, "pk");
  assert.ok(!("Authorization" in calls[0][1].headers));
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
});
await t("panne de la base, réponse invalide ou lenteur : aperçu général, JAMAIS d'erreur", async () => {
  for (const f of [async () => { throw new Error("réseau"); }, async () => new Response("boom", { status: 500 }), async () => new Response("pas du json")]) {
    const res = await handleShare(req(), env(), f);
    assert.equal(res.status, 200); const html = await res.text();
    assert.match(html, /og\/app\.png/); assert.ok(html.includes('<div id="root">'), "la page de l'application est bien servie");
  }
});
await t("sans variables : lit worker-config.json écrit au build ; sinon aperçu général", async () => {
  const assets = { fetch: async (r) => new URL(r.url).pathname === "/worker-config.json"
      ? new Response(JSON.stringify({ url: "https://cfg.supabase.co", key: "k2" })) : new Response(INDEX) };
  let called;
  await handleShare(req(), { ASSETS: assets }, async (u) => { called = u; return new Response(JSON.stringify(GENERIC)); });
  assert.equal(called, "https://cfg.supabase.co/rest/v1/rpc/bois_share_preview");
  const res = await handleShare(req(), { ASSETS: { fetch: async () => new Response(INDEX) } }, async () => { throw new Error("ne doit pas être appelé"); });
  assert.match(await res.text(), /og\/app\.png/);
});
await t("jeton mal formé ou /s/app : aucune requête dangereuse, aperçu général", async () => {
  for (const path of ["/s/app", "/s/", "/s/%3Cscript%3E", "/s/" + "x".repeat(80)]) {
    const res = await handleShare(req(path), env(), async () => new Response(JSON.stringify(GENERIC)));
    assert.equal(res.status, 200);
  }
});
await t("boîte à bois : aperçu via bois_box_preview seulement, URL de la boîte conservée", async () => {
  const calls = [];
  const res = await handleBox(req("/b/0123456789ab"), env(), async (u, init) => { calls.push([u, init]); return new Response(JSON.stringify({ ok: true, card: "boite", title: "Boîte de test", description: "Écris-lui" })); });
  const html = await res.text();
  assert.equal(calls[0][0], "https://abc.supabase.co/rest/v1/rpc/bois_box_preview");
  assert.deepEqual(JSON.parse(calls[0][1].body), { p: { slug: "0123456789ab" } });
  assert.match(html, /og\/boite\.png/); assert.match(html, /og:url" content="https:\/\/le-bois\.example\.dev\/b\/0123456789ab"/);
});
await t("boîte à bois : adresse mal formée → aucune requête, aperçu général", async () => {
  const res = await handleBox(req("/b/%3Cscript%3E"), env(), async () => { throw new Error("interdit"); });
  assert.equal(res.status, 200); assert.match(await res.text(), /og\/app\.png/);
});
console.log(`\n${n} tests du Worker`);
