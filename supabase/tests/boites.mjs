// Tests « Boîtes à bois » sur un vrai Postgres embarqué (PGlite), exécutés avec les rôles anon / authenticated.
// `npm run test:db` les lance après les tests historiques.
import { PGlite } from "@electric-sql/pglite";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migDir = join(here, "..", "migrations");
const db = new PGlite();

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated;
`);
const files = readdirSync(migDir).filter((n) => /^\d{4}_.*\.sql$/.test(n) && !n.startsWith("0012_")).sort();
for (const f of files) {
  try { await db.exec(readFileSync(join(migDir, f), "utf8")); }
  catch (e) { console.error(`✗ migration ${f} : ${e.message}`); process.exit(1); }
}

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message}`); }
}
const ok = (c, m) => { if (!c) throw new Error(m || "assertion"); };

// who : uuid d'un compte, ou null (sans connexion → rôle anon)
async function call(who, fn, args, headers) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)`,
    [who ?? "", headers ? JSON.stringify(headers) : ""]);
  await db.exec(`set role ${who ? "authenticated" : "anon"}`);
  try {
    const res = args === undefined
      ? await db.query(`select public.${fn}() as r`)
      : await db.query(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(args)]);
    return res.rows[0].r;
  } finally { await db.exec("reset role"); }
}
async function refused(who, fn, args, needle, headers) {
  let err = null;
  try { await call(who, fn, args, headers); } catch (e) { err = `${e.message} ${e.hint ?? ""}`; }
  ok(err, `${fn} aurait dû échouer`);
  if (needle) ok(err.includes(needle), `message inattendu : ${err} (attendu ${needle})`);
}
const sql = async (q, p) => (await db.query(q, p)).rows;

const mk = async (handle) => {
  const id = (await sql(`insert into auth.users(email) values ($1) returning id`, [handle + "@t"]))[0].id;
  await call(id, "bois_onboarding", { marker: "session-" + handle, handle, displayName: handle.toUpperCase(), birthYear: 2000 });
  return id;
};
const alice = await mk("alice"), bob = await mk("bob"), carl = await mk("carl"), dan = await mk("dan"),
  eve = await mk("eve"), fred = await mk("fred"), admin = await mk("boss");
await sql(`insert into coffre.admins(user_id) values ($1)`, [admin]);
const aliasOf = async (u) => (await sql(`select alias from coffre.alias_state where user_id = $1`, [u]))[0].alias;

const newGuest = async (headers) => (await call(null, "bois_box_guest_start", undefined, headers)).token;
const solve = async (guest) => {
  const c = await call(null, "bois_box_challenge", { guest });
  for (let n = 0; ; n++) {
    if (createHash("sha256").update(`${c.challenge}:${n}`).digest("hex").startsWith("0".repeat(c.zeros)))
      return { challenge: c.challenge, solution: String(n) };
  }
};
const send = (who, slug, body, extra = {}, headers) => call(who, "bois_box_send", { slug, body, nonce: randomUUID(), ...extra }, headers);
const guestSend = async (guest, slug, body, extra = {}, headers) =>
  send(null, slug, body, { guest, ...(await solve(guest)), ...extra }, headers);
const guestComment = async (guest, messageId, body, headers) =>
  call(null, "bois_box_comment", { messageId, body, guest, ...(await solve(guest)) }, headers);
const inbox = (who, id, tab = "all") => call(who, "bois_box_inbox", { id, tab });
const act = (who, messageId, action, extra = {}) => call(who, "bois_box_message_action", { messageId, action, ...extra });

console.log("\nScénario 1 — Création");
let box, box2;
await test("un Chill crée une boîte avec plusieurs catégories et obtient un lien", async () => {
  box = await call(alice, "bois_box_save", { title: "Dis-moi tout", category: "confession", categories: ["question", "compliment", "inconnue"],
    visibility: "public", suggestions: ["Un secret ?"], description: "Sans filtre" });
  ok(/^[0-9a-f]{12}$/.test(box.slug));
  const mine = await call(alice, "bois_box_mine");
  ok(mine.items[0].categories.length === 2, "catégorie inconnue ignorée");
  ok(!JSON.stringify(mine).includes(alice), "aucun identifiant de compte");
});
await test("deuxième boîte indépendante", async () => {
  box2 = await call(alice, "bois_box_save", { title: "Conseils", category: "conseil" });
  ok(box2.slug !== box.slug && box2.id !== box.id);
  ok((await call(alice, "bois_box_mine")).items.length === 2);
});
await test("couverture externe et coordonnées personnelles refusées", async () => {
  await refused(alice, "bois_box_save", { title: "X box", category: "libre", coverUrl: "https://evil.tld/a.jpg" }, "galerie");
  await refused(alice, "bois_box_save", { title: "Appelle 677123456", category: "libre" }, "téléphone");
});

console.log("\nScénario 2 — Restriction Mesquin (vérifiée par le serveur)");
await test("en Mesquin : ni création, ni consultation, ni gestion, ni export des messages reçus", async () => {
  await call(alice, "bois_switch_identity", { mode: "mesquin" });
  await refused(alice, "bois_box_save", { title: "Masque", category: "libre" }, "CHILL_ONLY");
  await refused(alice, "bois_box_mine", undefined, "CHILL_ONLY");
  await refused(alice, "bois_box_inbox", { id: box.id }, "CHILL_ONLY");
  await refused(alice, "bois_box_state", { id: box.id, action: "delete" }, "CHILL_ONLY");
  await refused(alice, "bois_box_access", { id: box.id }, "CHILL_ONLY");
  ok((await call(alice, "bois_box_export")).mes_boites.length === 0);
  await call(alice, "bois_switch_identity", { mode: "chill" });
  ok((await call(alice, "bois_box_save", { title: "De retour", category: "libre" })).id);
});

console.log("\nScénario 3 — Envoi anonyme par un compte");
let m1;
await test("bob envoie ; sa préférence Chill/Mesquin n'est pas modifiée", async () => {
  m1 = (await send(bob, box.slug, "Tu gères trop bien tes exposés", { category: "compliment" })).messageId;
  ok(m1);
  ok((await sql(`select identity_mode from public.profiles where user_id = $1`, [bob]))[0].identity_mode === "chill");
});
await test("le propriétaire reçoit, sans AUCUNE trace de l'expéditeur", async () => {
  const r = await inbox(alice, box.id);
  ok(r.items.length === 1 && r.counts.unread === 1 && r.items[0].author_type === "mesquin");
  const all = JSON.stringify([r, await call(alice, "bois_list_notifications"), await call(alice, "bois_box_mine"),
    await call(alice, "bois_box_view", { slug: box.slug }), await call(alice, "bois_box_thread", { messageId: m1 })]);
  for (const secret of [bob, "bob", "BOB", await aliasOf(bob), "sender_key", "client_nonce"]) ok(!all.includes(secret), "fuite : " + secret);
  ok(all.includes("Nouveau message dans ta boîte"));
});
await test("double envoi (même tentative ou même texte) = un seul message", async () => {
  const nonce = randomUUID();
  await call(carl, "bois_box_send", { slug: box.slug, body: "Une seule fois", nonce });
  ok((await call(carl, "bois_box_send", { slug: box.slug, body: "Une seule fois", nonce })).duplicate);
  ok((await send(carl, box.slug, "Une seule fois")).duplicate);
  ok((await inbox(alice, box.id)).items.length === 2);
});
await test("on ne peut pas écrire dans sa propre boîte", async () => refused(alice, "bois_box_send", { slug: box.slug, body: "bravo moi", nonce: "n" }, "SELF"));
await test("menaces refusées, mot interdit mis de côté, spam et coordonnées refusés", async () => {
  await refused(dan, "bois_box_send", { slug: box.slug, body: "suicide-toi", nonce: "a" }, "ABUSE");
  await refused(dan, "bois_box_send", { slug: box.slug, body: "Je vais te tuer demain", nonce: "b" }, "ABUSE");
  await refused(dan, "bois_box_send", { slug: box.slug, body: "mon mail x@y.com", nonce: "c" }, "PII_DETECTED");
  await refused(dan, "bois_box_send", { slug: box.slug, body: "http://a.com http://b.com", nonce: "d" }, "SPAM");
  await refused(dan, "bois_box_send", { slug: box.slug, body: "a".repeat(1001), nonce: "e" }, "TOO_LONG");
  const h = (await send(dan, box.slug, "Espèce de connard")).messageId;
  const row = (await inbox(alice, box.id, "flagged")).items.find((x) => x.id === h);
  ok(row?.moderation === "held");
  await refused(alice, "bois_box_message_action", { messageId: h, action: "publish" }, "HELD");
  await act(alice, h, "delete");
});
await test("limite par compte et par boîte", async () => {
  for (let i = 0; i < 6; i++) await send(eve, box2.slug, "message " + i);
  await refused(eve, "bois_box_send", { slug: box2.slug, body: "un de trop", nonce: "z" }, "RATE_LIMITED");
});

console.log("\nScénario 4 — Visiteur invité");
let guest, gm;
await test("un invité ouvre, envoie après la vérification anti-robot, le propriétaire reçoit", async () => {
  guest = await newGuest({ "cf-connecting-ip": "10.0.0.1" });
  const v = await call(null, "bois_box_view", { slug: box.slug, guest });
  ok(v.box.owner.handle === "alice" && !v.viewer.signedIn && v.messages.length === 0);
  gm = (await guestSend(guest, box.slug, "Salut de la part d'un passant")).messageId;
  const row = (await inbox(alice, box.id)).items.find((x) => x.id === gm);
  ok(row.author_type === "guest");
});
await test("protections : sans preuve, preuve réutilisée, piège à robots, jeton inconnu", async () => {
  await refused(null, "bois_box_send", { slug: box.slug, body: "robot", nonce: "r1", guest }, "CHALLENGE");
  const s = await solve(guest);
  await send(null, box.slug, "preuve valide", { guest, ...s });
  await refused(null, "bois_box_send", { slug: box.slug, body: "preuve rejouée", nonce: "r2", guest, ...s }, "CHALLENGE");
  const before = (await sql(`select count(*)::int n from coffre.box_messages`))[0].n;
  await call(null, "bois_box_send", { slug: box.slug, body: "bot", nonce: "r3", guest, website: "http://spam" });
  ok((await sql(`select count(*)::int n from coffre.box_messages`))[0].n === before);
  await refused(null, "bois_box_send", { slug: box.slug, body: "faux jeton", nonce: "r4", guest: "abc" }, "NO_GUEST");
});
await test("limite invitée par boîte, et invités désactivables", async () => {
  await guestSend(guest, box.slug, "troisième");
  const s = await solve(guest);
  await refused(null, "bois_box_send", { slug: box.slug, body: "quatrième", nonce: "q4", guest, ...s }, "RATE_LIMITED");
  await call(alice, "bois_box_save", { id: box2.id, title: "Conseils", category: "conseil", allowGuests: false });
  await refused(null, "bois_box_send", { slug: box2.slug, body: "bonjour", nonce: "g1", guest }, "ACCOUNT_REQUIRED");
});
await test("anon n'a accès qu'à la liste blanche, et à aucune table", async () => {
  const fns = await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'bois\\_%' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
  const got = fns.map((f) => f.proname).join(",");
  const want = ["bois_box_challenge","bois_box_comment","bois_box_guest_start","bois_box_preview","bois_box_react","bois_box_report",
    "bois_box_send","bois_box_sent","bois_box_thread","bois_box_view","bois_share_preview"].join(",");
  ok(got === want, got);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const t of ["coffre.boxes", "coffre.box_messages", "coffre.box_guests", "coffre.box_config"]) {
      let denied = false;
      try { await db.query(`select * from ${t} limit 1`); } catch { denied = true; }
      ok(denied, `${role} ne doit pas lire ${t}`);
    }
    await db.exec("reset role");
  }
});

console.log("\nScénario 5 — Publication");
await test("rien n'est public avant décision ; publier un message laisse les autres privés", async () => {
  ok((await call(carl, "bois_box_view", { slug: box.slug })).messages.length === 0);
  await refused(carl, "bois_box_thread", { messageId: m1 }, "NOT_FOUND");
  await refused(null, "bois_box_thread", { messageId: m1, guest }, "NOT_FOUND");
  await act(alice, m1, "publish");
  const v = await call(null, "bois_box_view", { slug: box.slug });
  ok(v.messages.length === 1 && v.messages[0].id === m1);
  ok(!JSON.stringify(v).includes("sender_key"));
});
await test("lecture réservée aux comptes", async () => {
  const base = { id: box.id, title: "Dis-moi tout", category: "confession", categories: ["question", "compliment"], visibility: "public" };
  await call(alice, "bois_box_save", { ...base, readPolicy: "accounts" });
  const v = await call(null, "bois_box_view", { slug: box.slug });
  ok(v.locked && v.messages.length === 0);
  await refused(null, "bois_box_thread", { messageId: m1 }, "ACCOUNT_REQUIRED");
  ok((await call(carl, "bois_box_view", { slug: box.slug })).messages.length === 1);
  await call(alice, "bois_box_save", { ...base, readPolicy: "all" });
});
await test("fil : publication à la demande, sans second fil de discussion, retirée à la dépublication", async () => {
  await act(alice, m1, "publish", { toFeed: true });
  const post = (await call(carl, "bois_list_feed", { filter: "pour-toi" })).items.find((x) => x.kind === "boite");
  ok(post && post.body === "" && post.shared_from.message_id === m1 && post.author_handle === "alice");
  await refused(carl, "bois_add_comment", { postId: post.id, body: "ici", identity: "chill" }, "dans la boîte");
  await refused(carl, "bois_react", { targetType: "post", targetId: post.id, type: "like" }, "dans la boîte");
  await refused(carl, "bois_share_post", { postId: post.id, identity: "chill" }, "depuis sa boîte");
  await refused(carl, "bois_toggle_favorite", { targetId: post.id }, "dans la boîte");
  await act(alice, m1, "unpublish");
  ok(!(await call(carl, "bois_list_feed", { filter: "pour-toi" })).items.some((x) => x.kind === "boite"));
  await act(alice, m1, "publish", { toFeed: true });
  await call(alice, "bois_box_save", { id: box.id, title: "Dis-moi tout", category: "confession", categories: ["compliment"], visibility: "link" });
  ok((await sql(`select count(*)::int n from public.posts where kind = 'boite'`))[0].n === 0, "boîte non publique → hors du fil");
  await refused(alice, "bois_box_message_action", { messageId: m1, action: "publish", toFeed: true }, "FORBIDDEN");
  await call(alice, "bois_box_save", { id: box.id, title: "Dis-moi tout", category: "confession", visibility: "public" });
});

console.log("\nScénario 6 — Interactions et badge « LE CONCERNÉ »");
let cCarl, cOwner;
await test("réactions de comptes et d'un invité, une seule par personne", async () => {
  await call(carl, "bois_box_react", { messageId: m1, targetType: "message", type: "like" });
  await call(dan, "bois_box_react", { messageId: m1, targetType: "message", type: "hot" });
  const r = await call(null, "bois_box_react", { messageId: m1, targetType: "message", type: "like", guest });
  ok(r.total === 3, JSON.stringify(r));
  ok((await call(carl, "bois_box_react", { messageId: m1, targetType: "message", type: "like" })).total === 2);
});
await test("commentaires sous masque propre à la discussion (différent du pseudo de session)", async () => {
  cCarl = (await call(carl, "bois_box_comment", { messageId: m1, body: "Je confirme" })).id;
  await refused(null, "bois_box_comment", { messageId: m1, body: "sans preuve", guest }, "CHALLENGE");
  await guestComment(guest, m1, "Moi aussi");
  const t = await call(dan, "bois_box_thread", { messageId: m1 });
  const [a, b] = t.comments;
  ok(a.author_type === "mesquin" && a.author_name === "Mesquin" && a.author_handle !== await aliasOf(carl));
  ok(b.author_type === "guest" && b.author_name === "Mesquin invité");
  ok(!JSON.stringify(t).includes(carl) && !JSON.stringify(t).includes('"carl"'));
});
await test("le propriétaire répond : badge posé par le serveur, profil Chill obligatoire", async () => {
  await call(alice, "bois_switch_identity", { mode: "mesquin" });
  await refused(alice, "bois_box_comment", { messageId: m1, body: "c'est moi" }, "CHILL_ONLY");
  await call(alice, "bois_switch_identity", { mode: "chill" });
  cOwner = (await call(alice, "bois_box_comment", { messageId: m1, parentId: cCarl, body: "Merci, ça me touche" })).id;
  const row = (await call(carl, "bois_box_thread", { messageId: m1 })).comments.find((c) => c.id === cOwner);
  ok(row.author_type === "owner" && row.author_handle === "alice");
});
await test("usurpation impossible : champs envoyés par le client ignorés", async () => {
  const id = (await call(dan, "bois_box_comment", { messageId: m1, body: "je suis la proprio", author_type: "owner",
    authorType: "owner", identity: "chill", author_name: "ALICE" })).id;
  const row = (await call(dan, "bois_box_thread", { messageId: m1 })).comments.find((c) => c.id === id);
  ok(row.author_type === "mesquin" && row.author_name === "Mesquin");
});
await test("réponses imbriquées limitées, réaction sur la réponse du concerné", async () => {
  const lvl2 = (await call(dan, "bois_box_comment", { messageId: m1, parentId: cOwner, body: "Belle réponse" })).id;
  await refused(carl, "bois_box_comment", { messageId: m1, parentId: lvl2, body: "trop loin" }, "DEPTH_EXCEEDED");
  ok((await call(dan, "bois_box_react", { messageId: m1, targetType: "comment", commentId: cOwner, type: "like" })).total === 1);
});
await test("notifications : propriétaire sans identité ; expéditeur prévenu en privé (masque Mesquin)", async () => {
  const own = (await call(alice, "bois_list_notifications")).items;
  ok(own.some((n) => n.type === "box_comment") && own.some((n) => n.type === "box_reaction"));
  ok(!JSON.stringify(own).includes("bob"));
  ok(!(await call(bob, "bois_list_notifications")).items.some((n) => n.type === "box_owner_reply"), "invisible en Chill");
  await call(bob, "bois_switch_identity", { mode: "mesquin" });
  ok((await call(bob, "bois_list_notifications")).items.some((n) => n.type === "box_owner_reply"));
  await call(bob, "bois_switch_identity", { mode: "chill" });
});
await test("réponse privée à un message non publié : lue par son auteur seulement", async () => {
  await call(alice, "bois_box_comment", { messageId: gm, body: "Merci à toi" });
  const t = await call(null, "bois_box_thread", { messageId: gm, guest });
  ok(t.viewer.isSender && t.comments.length === 1);
  await refused(carl, "bois_box_thread", { messageId: gm }, "NOT_FOUND");
  await refused(null, "bois_box_thread", { messageId: gm, guest: await newGuest() }, "NOT_FOUND");
  await refused(null, "bois_box_comment", { messageId: gm, body: "relance", guest }, "pas ouverte");
  ok((await call(null, "bois_box_sent", { guest, slug: box.slug })).items.some((x) => x.id === gm && x.replied));
  ok((await call(carl, "bois_box_sent", {})).items.every((x) => x.id !== gm && x.id !== m1));
});
await test("commentaires et réactions désactivables", async () => {
  await call(alice, "bois_box_save", { id: box.id, title: "Dis-moi tout", category: "confession", visibility: "public", allowComments: false, allowReactions: false });
  await refused(carl, "bois_box_comment", { messageId: m1, body: "non" }, "désactivés");
  await refused(carl, "bois_box_react", { messageId: m1, targetType: "message", type: "like" }, "désactivées");
  ok((await call(alice, "bois_box_comment", { messageId: m1, body: "Le concerné peut toujours" })).id);
  await call(alice, "bois_box_save", { id: box.id, title: "Dis-moi tout", category: "confession", visibility: "public", allowComments: true, allowReactions: true });
});

console.log("\nScénario 7 — Partage (données et aperçus)");
await test("aperçu public : jamais de texte de message ; rien d'identifiant pour une boîte privée", async () => {
  const p = await call(null, "bois_box_preview", { slug: box.slug });
  ok(p.card === "boite" && !JSON.stringify(p).includes("exposés"));
  await call(alice, "bois_box_save", { id: box2.id, title: "Cercle secret", category: "secret", visibility: "private", allowGuests: true });
  const q = await call(null, "bois_box_preview", { slug: box2.slug });
  ok(!q.ok && !JSON.stringify(q).includes("Cercle") && !JSON.stringify(q).includes("ALICE"));
});

console.log("\nScénario 8 — Confidentialité");
await test("boîte privée : le lien seul ne suffit pas", async () => {
  await refused(carl, "bois_box_view", { slug: box2.slug }, "NOT_FOUND");
  await refused(null, "bois_box_view", { slug: box2.slug, guest }, "NOT_FOUND");
  await refused(carl, "bois_box_view", { slug: box2.slug, code: "0".repeat(32) }, "NOT_FOUND");
  await refused(carl, "bois_box_send", { slug: box2.slug, body: "intrus", nonce: "i" }, "NOT_FOUND");
  await refused(carl, "bois_box_report", { slug: box2.slug, targetType: "box", reason: "spam" }, "NOT_FOUND");
  ok(!(await call(carl, "bois_box_explore", {})).items.some((b) => b.slug === box2.slug));
});
await test("invitation par pseudo, par lien secret, puis révocation", async () => {
  await call(alice, "bois_box_access", { id: box2.id, action: "add", handle: "carl" });
  ok((await call(carl, "bois_box_view", { slug: box2.slug })).box.title === "Cercle secret");
  const { code } = await call(alice, "bois_box_access", { id: box2.id });
  await call(dan, "bois_box_view", { slug: box2.slug, code });
  ok((await call(dan, "bois_box_view", { slug: box2.slug })).box, "autorisation conservée");
  await call(alice, "bois_box_access", { id: box2.id, action: "rotate", revokeAll: true });
  await refused(dan, "bois_box_view", { slug: box2.slug }, "NOT_FOUND");
  await refused(null, "bois_box_view", { slug: box2.slug, code, guest }, "NOT_FOUND");
});
await test("isolation : un autre compte ne lit ni ne modifie rien", async () => {
  await refused(carl, "bois_box_inbox", { id: box.id }, "NOT_FOUND");
  await refused(carl, "bois_box_save", { id: box.id, title: "piratée", category: "libre" }, "NOT_FOUND");
  for (const action of ["read", "publish", "unpublish", "delete", "archive", "block", "pin"])
    await refused(carl, "bois_box_message_action", { messageId: m1, action }, "NOT_FOUND");
  await refused(carl, "bois_box_state", { id: box.id, action: "delete" }, "NOT_FOUND");
  await refused(carl, "bois_box_access", { id: box.id, action: "add", handle: "carl" }, "NOT_FOUND");
  await refused(null, "bois_box_inbox", { id: box.id });
  await refused(null, "bois_box_save", { title: "anon", category: "libre" });
});

console.log("\nScénario 9 — Suppression, blocage, modération");
await test("bloquer l'auteur d'un message : envois ignorés en silence, identité jamais révélée", async () => {
  await act(alice, m1, "block");
  const before = (await inbox(alice, box.id)).items.length;
  ok((await send(bob, box.slug, "encore moi")).ok);
  ok((await inbox(alice, box.id)).items.length === before);
  await refused(bob, "bois_box_comment", { messageId: m1, body: "je passe ?" }, "Action impossible");
  const list = await call(alice, "bois_box_blocks", {});
  ok(list.items.length === 1 && !JSON.stringify(list).includes(bob));
  await call(alice, "bois_box_blocks", { action: "unblock", id: list.items[0].id });
  ok((await send(bob, box.slug, "après déblocage")).messageId);
});
await test("bloquer un commentateur invité bloque aussi sa nouvelle session depuis le même réseau", async () => {
  const h = { "cf-connecting-ip": "10.9.9.9" };
  const g = await newGuest(h);
  const id = (await guestComment(g, m1, "commentaire pénible", h)).id;
  await call(alice, "bois_box_blocks", { action: "block_comment", commentId: id });
  const g2 = await newGuest(h);
  await refused(null, "bois_box_comment", { messageId: m1, body: "me revoilà", guest: g2 }, "Action impossible", h);
});
await test("un visiteur signale un commentaire ; 3 comptes le masquent ; la modération tranche", async () => {
  await call(null, "bois_box_report", { messageId: m1, commentId: cCarl, targetType: "box_comment", reason: "harcelement", guest });
  const visible = async () => (await call(fred, "bois_box_thread", { messageId: m1 })).comments.find((c) => c.id === cCarl);
  ok(!(await visible()).removed, "un invité seul ne masque pas");
  for (const u of [dan, eve, fred]) await call(u, "bois_box_report", { messageId: m1, commentId: cCarl, targetType: "box_comment", reason: "harcelement" });
  ok((await visible()).removed && (await visible()).body === "");
  const over = await call(admin, "bois_admin_overview");
  const r = over.reports.find((x) => x.target_id === cCarl);
  await call(admin, "bois_admin_resolve", { reportId: r.id, action: "dismiss" });
  ok(!(await visible()).removed);
});
await test("la modération retire un message et suspend une boîte ; le propriétaire ne peut pas lever", async () => {
  await call(fred, "bois_box_report", { messageId: m1, targetType: "box_message", reason: "doxxing" });
  let r = (await call(admin, "bois_admin_overview")).reports.find((x) => x.target_id === m1);
  ok(r.priority === 3);
  const tr = await call(admin, "bois_admin_trace", { reportId: r.id, reason: "plainte grave vérifiée" });
  ok(tr.found && tr.chill_handle === "bob", "levée du masque journalisée, réservée à la modération");
  await refused(alice, "bois_admin_trace", { reportId: r.id, reason: "curiosité du propriétaire" }, "FORBIDDEN");
  await call(admin, "bois_admin_resolve", { reportId: r.id, action: "remove" });
  ok(!(await call(null, "bois_box_view", { slug: box.slug })).messages.some((x) => x.id === m1));
  await refused(carl, "bois_box_thread", { messageId: m1 }, "NOT_FOUND");
  await call(fred, "bois_box_report", { slug: box.slug, targetType: "box", reason: "illegal" });
  r = (await call(admin, "bois_admin_overview")).reports.find((x) => x.target_id === box.id);
  await call(admin, "bois_admin_resolve", { reportId: r.id, action: "remove" });
  await refused(carl, "bois_box_view", { slug: box.slug }, "NOT_FOUND");
  await refused(alice, "bois_box_state", { id: box.id, action: "reactivate" }, "modération");
  ok((await call(alice, "bois_box_mine")).items.find((b) => b.id === box.id).status === "suspended");
  await call(admin, "bois_admin_resolve", { reportId: r.id, action: "restore" });
  ok((await call(carl, "bois_box_view", { slug: box.slug })).box);
});
await test("pause, suspension, réactivation, fermeture, suppression", async () => {
  const m = (await send(fred, box.slug, "à publier puis supprimer")).messageId;
  await act(alice, m, "publish", { toFeed: true });
  await act(alice, m, "delete");
  ok(!(await call(null, "bois_box_view", { slug: box.slug })).messages.some((x) => x.id === m));
  ok((await sql(`select count(*)::int n from public.posts where kind = 'boite'`))[0].n === 0);
  await refused(fred, "bois_box_thread", { messageId: m }, "NOT_FOUND");
  const st = (action) => call(alice, "bois_box_state", { id: box.id, action });
  await st("pause"); await refused(carl, "bois_box_send", { slug: box.slug, body: "pause ?", nonce: "p" }, "CLOSED");
  await st("resume"); await st("suspend"); await refused(carl, "bois_box_view", { slug: box.slug }, "NOT_FOUND");
  await st("reactivate"); ok((await call(carl, "bois_box_view", { slug: box.slug })).box.accepting);
  await st("close"); await refused(carl, "bois_box_send", { slug: box.slug, body: "fermée ?", nonce: "f" }, "CLOSED");
  await refused(alice, "bois_box_save", { id: box.id, title: "rouvrir", category: "libre" }, "CLOSED");
  await st("delete"); await refused(carl, "bois_box_view", { slug: box.slug }, "NOT_FOUND");
  await refused(alice, "bois_box_inbox", { id: box.id }, "NOT_FOUND");
});
await test("purge à 30 jours", async () => {
  await sql(`update coffre.boxes set deleted_at = now() - interval '31 days' where status = 'deleted'`);
  await sql(`update public.reports set status = 'dismissed'`);
  await sql(`select coffre.box_purge()`);
  ok((await sql(`select count(*)::int n from coffre.boxes where status = 'deleted'`))[0].n === 0);
});
await test("suppression de compte : ses boîtes disparaissent ; export des envois", async () => {
  ok((await call(eve, "bois_box_export")).messages_envoyes.length >= 1);
  await call(alice, "bois_delete_account");
  ok((await sql(`select count(*)::int n from coffre.boxes`))[0].n === 0);
});
await test("retrait d'un commentaire : réservé au propriétaire de la boîte", async () => {
  const own = await call(fred, "bois_box_save", { title: "Retrait", category: "libre" });
  const msg = (await send(dan, own.slug, "à publier")).messageId;
  await act(fred, msg, "publish");
  const c = (await call(carl, "bois_box_comment", { messageId: msg, body: "à retirer" })).id;
  await refused(carl, "bois_box_blocks", { action: "remove_comment", commentId: c }, "NOT_FOUND");
  await call(fred, "bois_box_blocks", { action: "remove_comment", commentId: c });
  const t = await call(carl, "bois_box_thread", { messageId: msg });
  ok(t.comments[0].removed && t.comments[0].body === "" && t.message.comment_count === 0);
});
await test("scripts de réparation : anon limité à la liste blanche (11 fonctions)", async () => {
  for (const file of [join(here, "..", "verify_and_repair.sql"), join(migDir, "verify_and_repair.sql")]) {
    const text = readFileSync(file, "utf8");
    await db.exec(text.slice(text.indexOf("do $$"), text.indexOf("end $$;") + 7));
    const r = (await sql(`select count(*)::int total, count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))::int anon
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'bois\\_%'`))[0];
    ok(r.anon === 11, `anon=${r.anon}`);
    console.log("      fonctions publiques :", r.total);
  }
});
await test("la migration 0013 est rejouable, puis le retour arrière fonctionne", async () => {
  await db.exec(readFileSync(join(migDir, "0013_boites_a_bois.sql"), "utf8"));
  await db.exec(readFileSync(join(here, "..", "rollback", "0013_rollback.sql"), "utf8"));
  ok((await sql(`select to_regclass('coffre.boxes') t`))[0].t === null);
  ok((await call(bob, "bois_list_feed", {})).items);
  ok((await call(admin, "bois_admin_overview")).stats);
  ok((await sql(`select count(*)::int n from pg_proc where proname like 'bois\\_box%'`))[0].n === 0);
});

console.log(`\n${passed} réussis, ${failed} échoués`);
await db.close();
process.exit(failed ? 1 : 0);
