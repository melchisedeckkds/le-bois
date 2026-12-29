// Tests SQL de LE BOIS, exécutés sur un vrai Postgres embarqué (PGlite) : `npm run test:db`
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migDir = join(here, "..", "migrations");
const db = new PGlite();

// ── Environnement minimal imitant Supabase ──
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated;
`);
for (const f of readdirSync(migDir).filter((n) => /^\d{4}_.*\.sql$/.test(n) && !n.startsWith("0012_")).sort()) {
  try { await db.exec(readFileSync(join(migDir, f), "utf8")); }
  catch (e) { console.error(`✗ migration ${f} : ${e.message}`); process.exit(1); }
}

let passed = 0, failed = 0;
const as = async (uid) => db.exec(`select set_config('request.jwt.claim.sub', '${uid ?? ""}', false)`);
const call = async (fn, args = null) => {
  const sql = args === null ? `select public.${fn}() as r` : `select public.${fn}($1::jsonb) as r`;
  const res = await db.query(sql, args === null ? [] : [JSON.stringify(args)]);
  return res.rows[0].r;
};
const fails = async (fn, args, code) => {
  try { await call(fn, args); return null; }
  catch (e) { return { message: e.message, hint: e.hint ?? e.detail ?? "" , code: e.code}; }
};
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message}`); }
}
const ok = (c, m) => { if (!c) throw new Error(m || "assertion"); };
const norm = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const eq = (a, b, m) => { if (norm(a) !== norm(b)) throw new Error(`${m || "eq"}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const expectErr = async (fn, args, needle) => {
  const e = await fails(fn, args);
  ok(e, `${fn} aurait dû échouer`);
  if (needle) ok(`${e.message} ${e.hint}`.includes(needle), `message inattendu : ${e.message} / ${e.hint} (attendu ${needle})`);
};

const mkUser = async (email) => (await db.query(`insert into auth.users(email) values ($1) returning id`, [email])).rows[0].id;
const onboard = async (uid, handle, year = 2000, marker = "session-" + handle) => {
  await as(uid);
  return call("bois_onboarding", { marker, handle, displayName: handle.toUpperCase(), birthYear: year, city: "Yaoundé" });
};

const alice = await mkUser("alice@test"), bob = await mkUser("bob@test"), carl = await mkUser("carl@test"),
      dan = await mkUser("dan@test"), eve = await mkUser("eve@test"), admin = await mkUser("admin@test");
await db.query(`insert into coffre.admins(user_id) values ($1)`, [admin]);

console.log("\nIdentité");
await test("un mineur est refusé", async () => {
  await as(carl);
  await expectErr("bois_onboarding", { marker: "m-carl-1", handle: "carl", displayName: "Carl", birthYear: new Date().getFullYear() - 16 }, "18 ans");
});
await test("handle invalide refusé", async () => {
  await as(carl);
  await expectErr("bois_onboarding", { marker: "m-carl-1", handle: "C!", displayName: "Carl", birthYear: 1999 }, "Identifiant invalide");
});
let aliceBoot;
await test("onboarding crée profil + masque Mesquin", async () => {
  aliceBoot = await onboard(alice, "alice");
  ok(aliceBoot.profile.chill_handle === "alice");
  ok(/^Bois_[2-9A-HJ-NP-Z]{5}$/.test(aliceBoot.profile.mesquin_alias), aliceBoot.profile.mesquin_alias);
  ok(!("user_id" in aliceBoot.profile), "user_id ne doit pas fuiter");
});
await onboard(bob, "bob"); await onboard(carl, "carl"); await onboard(dan, "dan"); await onboard(eve, "eve");
await test("handle déjà pris", async () => {
  const u = await mkUser("z@test"); await as(u);
  await expectErr("bois_onboarding", { marker: "m-zzzzzz", handle: "alice", displayName: "Zed", birthYear: 1999 }, "déjà pris");
});
await test("même session = même masque ; nouvelle session = nouveau masque", async () => {
  await as(alice);
  const a1 = await call("bois_bootstrap", { marker: "session-alice" });
  eq(a1.profile.mesquin_alias, aliceBoot.profile.mesquin_alias);
  const a2 = await call("bois_bootstrap", { marker: "autre-session-xyz" });
  ok(a2.profile.mesquin_alias !== aliceBoot.profile.mesquin_alias, "le masque devrait changer");
  ok(a2.history.length >= 2);
});
await test("rotation manuelle limitée à 5/jour, et les changements de session ne comptent pas", async () => {
  await as(bob);
  for (let i = 0; i < 3; i++) await call("bois_bootstrap", { marker: "bob-sess-" + i });
  for (let i = 0; i < 5; i++) await call("bois_rotate_alias");
  await expectErr("bois_rotate_alias", null, "5 fois");
});
await test("bois_update_chill refuse un e-mail dans la bio", async () => {
  await as(alice);
  await expectErr("bois_update_chill", { displayName: "Alice", bio: "écris moi a alice@x.com" }, "e-mail");
});

console.log("\nPublications");
let post1;
await test("créer un post Chill", async () => {
  await as(alice);
  post1 = await call("bois_create_post", { kind: "discussion", body: "Salut le bois !", identity: "chill" });
  eq(post1.author_handle, "alice"); ok(!("user_id" in post1));
});
let postMesq;
await test("créer un post Mesquin : pseudo alias, aucun lien avec le compte dans public", async () => {
  await as(alice);
  const boot = await call("bois_bootstrap", { marker: "autre-session-xyz" });
  postMesq = await call("bois_create_post", { kind: "confession", body: "Un secret", identity: "mesquin" });
  eq(postMesq.author_handle, boot.profile.mesquin_alias);
  ok(postMesq.author_kind === "mesquin");
});
await test("PII refusée : téléphone, e-mail, adresse", async () => {
  await as(alice);
  await expectErr("bois_create_post", { kind: "discussion", body: "appelle le 6 77 12 34 56 ou le 677123456", identity: "chill" }, "téléphone");
  await expectErr("bois_create_post", { kind: "discussion", body: "mon mail a@b.cd", identity: "chill" }, "e-mail");
  await expectErr("bois_create_post", { kind: "discussion", body: "au 12 rue de la paix", identity: "chill" }, "adresse");
});
await test("express limité à 280 caractères", async () => {
  await as(bob);
  const p = await call("bois_create_post", { kind: "express", body: "x".repeat(400), identity: "chill" });
  eq(p.body.length, 280);
});
await test("sondage : 2 options minimum, un seul vote par compte", async () => {
  await as(bob);
  await expectErr("bois_create_post", { kind: "poll", body: "?", pollOptions: ["seul"], identity: "chill" }, "deux options");
  const poll = await call("bois_create_post", { kind: "poll", body: "Pizza ?", pollOptions: ["oui", "non"], identity: "chill" });
  await as(carl);
  const r = await call("bois_vote_poll", { postId: poll.id, optionIndex: 1 });
  eq(r.options[1].count, 1);
  await expectErr("bois_vote_poll", { postId: poll.id, optionIndex: 0 }, "déjà voté");
  await as(dan);
  const r2 = await call("bois_vote_poll", { postId: poll.id, optionIndex: 1 });
  eq(r2.options[1].count, 2);
});
await test("images : seuls les noms de fichiers attendus sont acceptés", async () => {
  await as(bob);
  await expectErr("bois_create_post", { kind: "media", body: "", mediaUris: ["https://evil.example/x.jpg"], identity: "chill" }, "Image invalide");
  const p = await call("bois_create_post", { kind: "media", body: "", mediaUris: ["123e4567-e89b-12d3-a456-426614174000.jpg"], identity: "chill" });
  ok(p.media_expires_at, "expiration des médias");
});
await test("limite de 8 publications par heure", async () => {
  const u = await mkUser("spam@test"); await onboard(u, "spammer");
  for (let i = 0; i < 8; i++) await call("bois_create_post", { kind: "discussion", body: "p" + i, identity: "chill" });
  await expectErr("bois_create_post", { kind: "discussion", body: "trop", identity: "chill" }, "très vite");
});
await test("le fil renvoie les posts visibles, pagine et marque mes posts", async () => {
  await as(alice);
  const feed = await call("bois_list_feed", { filter: "pour-toi", limit: 20 });
  ok(feed.items.length >= 3);
  ok(feed.mine.includes(post1.id));
  const hot = await call("bois_list_feed", { filter: "chaud", limit: 5 });
  ok(Array.isArray(hot.items));
  const first = await call("bois_list_feed", { filter: "pour-toi", limit: 2 });
  ok(first.nextCursor === "2", "curseur de pagination");
  const second = await call("bois_list_feed", { filter: "pour-toi", limit: 2, cursor: first.nextCursor });
  ok(!second.items.some((x) => first.items.some((y) => y.id === x.id)), "pas de doublon entre pages");
});

console.log("\nCommentaires & réactions");
let c1;
await test("commentaire + notification à l'auteur du post (persona correcte)", async () => {
  await as(bob);
  c1 = await call("bois_add_comment", { postId: post1.id, body: "Salut Alice", identity: "chill" });
  await as(alice);
  const n = await call("bois_list_notifications");
  ok(n.items.some((x) => x.type === "comment" && x.link === `/p/${post1.id}`));
  ok(!n.items.some((x) => "user_id" in x));
});
await test("profondeur maximale 3", async () => {
  await as(carl);
  let parent = c1.id;
  for (let i = 0; i < 3; i++) parent = (await call("bois_add_comment", { postId: post1.id, parentId: parent, body: "niveau " + (i + 1), identity: "chill" })).id;
  await expectErr("bois_add_comment", { postId: post1.id, parentId: parent, body: "trop profond", identity: "chill" }, "Profondeur");
});
await test("un parent d'un autre post est refusé", async () => {
  await as(carl);
  const other = await call("bois_create_post", { kind: "discussion", body: "autre", identity: "chill" });
  await expectErr("bois_add_comment", { postId: other.id, parentId: c1.id, body: "x", identity: "chill" }, "parent introuvable");
});
await test("réaction : ajout, changement, retrait", async () => {
  await as(bob);
  let r = await call("bois_react", { targetType: "post", targetId: post1.id, type: "like" });
  eq(r, { total: 1, mine: "like" });
  r = await call("bois_react", { targetType: "post", targetId: post1.id, type: "hot" });
  eq(r, { total: 1, mine: "hot" });
  r = await call("bois_react", { targetType: "post", targetId: post1.id, type: "hot" });
  eq(r, { total: 0, mine: null });
});
await test("la réponse à un commentaire Mesquin notifie sous le masque Mesquin seulement", async () => {
  await as(alice);
  const cm = await call("bois_add_comment", { postId: post1.id, body: "commentaire anonyme", identity: "mesquin" });
  await as(bob);
  await call("bois_add_comment", { postId: post1.id, parentId: cm.id, body: "réponse", identity: "chill" });
  await as(alice);
  await call("bois_switch_identity", { mode: "chill" });
  const nChill = await call("bois_list_notifications");
  ok(!nChill.items.some((x) => x.type === "reply"), "en mode Chill on ne voit pas les notifs Mesquin");
  await call("bois_switch_identity", { mode: "mesquin" });
  const nMesq = await call("bois_list_notifications");
  ok(nMesq.items.some((x) => x.type === "reply"), "en mode Mesquin on voit la réponse");
  await call("bois_switch_identity", { mode: "chill" });
});
await test("partage d'un post", async () => {
  await as(dan);
  const s = await call("bois_share_post", { postId: post1.id, identity: "chill", comment: "à lire" });
  eq(s.kind, "share"); eq(s.shared_from.id, post1.id);
});

console.log("\nFavoris / abonnements");
await test("favori : ajout puis retrait, liste, compteurs", async () => {
  await as(bob);
  eq((await call("bois_toggle_favorite", { targetType: "post", targetId: post1.id })).favorite, true);
  eq((await call("bois_list_favorites")).items.length, 1);
  eq((await call("bois_counts")).favorites, 1);
  eq((await call("bois_toggle_favorite", { targetType: "post", targetId: post1.id })).favorite, false);
});
await test("abonnement : suivre un Chill, fil « abonnements »", async () => {
  await as(bob);
  eq((await call("bois_toggle_follow", { handle: "@alice" })).following, true);
  const f = await call("bois_list_feed", { filter: "abonnements" });
  ok(f.items.length >= 1 && f.items.every((x) => x.author_handle === "alice"));
  await expectErr("bois_toggle_follow", { handle: "bob" }, "toi-même");
  await expectErr("bois_toggle_follow", { handle: "Bois_ABCDE" }, "Chill");
});
await test("fil abonnements vide : même forme de réponse", async () => {
  await as(eve);
  const f = await call("bois_list_feed", { filter: "abonnements" });
  eq(f.items, []); eq(f.reason, "no_follows");
});

console.log("\nSignalements & modération");
await test("signalement : dédoublonné par compte, masquage à 3 comptes distincts", async () => {
  await as(alice);
  const target = await call("bois_create_post", { kind: "ragot", body: "rumeur à signaler", identity: "chill" });
  for (const u of [bob, carl]) { await as(u); await call("bois_report", { targetType: "post", targetId: target.id, reason: "spam" }); }
  await as(bob);
  const dup = await call("bois_report", { targetType: "post", targetId: target.id, reason: "spam" });
  ok(dup.duplicate, "doublon détecté");
  let r = await call("bois_get_post", { id: target.id });
  eq(r.post.status, "visible", "2 signalements distincts ne masquent pas");
  await as(dan); await call("bois_report", { targetType: "post", targetId: target.id, reason: "spam" });
  await as(dan);
  await expectErr("bois_get_post", { id: target.id }, "plus disponible");
  await as(alice);
  r = await call("bois_get_post", { id: target.id });
  eq(r.post.status, "auto_hidden", "l'auteur voit encore son post");
  globalThis.hiddenPost = target;
});
await test("l'admin classe sans suite → le post masqué automatiquement est restauré", async () => {
  await as(admin);
  const ov = await call("bois_admin_overview");
  const rep = ov.reports.find((x) => x.target_id === globalThis.hiddenPost.id);
  ok(rep);
  await call("bois_admin_resolve", { reportId: rep.id, action: "dismiss" });
  await as(bob);
  eq((await call("bois_get_post", { id: globalThis.hiddenPost.id })).post.status, "visible");
  await as(admin);
  const ov2 = await call("bois_admin_overview");
  ok(!ov2.reports.some((x) => x.target_id === globalThis.hiddenPost.id), "tous les signalements de la cible sont clos");
});
await test("suspension : l'auteur ne peut plus écrire, notifié ; levée par l'admin", async () => {
  await as(dan);
  const bad = await call("bois_create_post", { kind: "discussion", body: "contenu litigieux", identity: "chill" });
  await as(eve); await call("bois_report", { targetType: "post", targetId: bad.id, reason: "harcelement" });
  await as(admin);
  const rep = (await call("bois_admin_overview")).reports.find((x) => x.target_id === bad.id);
  await call("bois_admin_resolve", { reportId: rep.id, action: "suspend" });
  await as(dan);
  await expectErr("bois_create_post", { kind: "discussion", body: "encore", identity: "chill" }, "suspendu");
  ok((await call("bois_list_notifications")).items.some((x) => x.type === "sanction"));
  await as(admin);
  await call("bois_admin_profile_action", { handle: "dan", action: "unsuspend" });
  await as(dan);
  await call("bois_create_post", { kind: "discussion", body: "de retour", identity: "chill" });
});
await test("la console de modération est réservée aux admins", async () => {
  await as(alice);
  await expectErr("bois_admin_overview", null, "réservé");
  await expectErr("bois_admin_resolve", { reportId: crypto.randomUUID(), action: "dismiss" }, "réservé");
});
await test("levée du masque : signalement grave + motif + journalisée", async () => {
  await as(carl);
  const p = await call("bois_create_post", { kind: "confession", body: "propos menaçant", identity: "mesquin" });
  await as(bob); await call("bois_report", { targetType: "post", targetId: p.id, reason: "menaces" });
  await as(admin);
  const rep = (await call("bois_admin_overview")).reports.find((x) => x.target_id === p.id);
  await expectErr("bois_admin_trace", { reportId: rep.id, reason: "court" }, "Motif");
  const t = await call("bois_admin_trace", { reportId: rep.id, reason: "menaces explicites envers un tiers" });
  eq(t.chill_handle, "carl");
  const log = await db.query(`select count(*)::int n from coffre.audit_log where action = 'trace'`);
  eq(log.rows[0].n, 1);
  // un signalement non grave ne permet pas la levée du masque
  await as(carl);
  const p2 = await call("bois_create_post", { kind: "discussion", body: "banal", identity: "mesquin" });
  await as(bob); await call("bois_report", { targetType: "post", targetId: p2.id, reason: "spam" });
  await as(admin);
  const rep2 = (await call("bois_admin_overview")).reports.find((x) => x.target_id === p2.id);
  await expectErr("bois_admin_trace", { reportId: rep2.id, reason: "motif suffisamment long" }, "graves");
});

console.log("\nCoins");
let pub, restricted, priv;
await test("création des trois types de coin", async () => {
  await as(alice);
  pub = (await call("bois_create_group", { name: "Campus ENSPY", access: "public", identity: "chill", description: "Le campus" })).groupId;
  restricted = (await call("bois_create_group", { name: "Promo IFA", access: "restricted", identity: "chill" })).groupId;
  priv = (await call("bois_create_group", { name: "Secret club", access: "private", identity: "chill" })).groupId;
  ok(pub && restricted && priv);
});
await test("coin public : on rejoint directement, on lit et on écrit ; un non-membre ne lit rien", async () => {
  await as(bob);
  const before = await call("bois_group_room", { groupId: pub });
  eq(before.messages, []);
  eq((await call("bois_join_group", { groupId: pub, identity: "chill" })).status, "active");
  const m = await call("bois_send_group_message", { groupId: pub, body: "Bonjour le coin", identity: "chill" });
  ok(m.mine && !("author_ref" in m) && !("user_id" in m));
  await as(carl);
  const room = await call("bois_group_room", { groupId: pub });
  eq(room.messages, [], "carl n'est pas membre → aucun message");
  await expectErr("bois_send_group_message", { groupId: pub, body: "intrus", identity: "chill" }, "pas membre");
  await call("bois_join_group", { groupId: pub, identity: "mesquin" });
  const room2 = await call("bois_group_room", { groupId: pub });
  eq(room2.messages.length, 1);
  eq(room2.group.member_count, 3);
});
await test("coin sur demande : pending → approbation par l'admin", async () => {
  await as(bob);
  eq((await call("bois_join_group", { groupId: restricted, identity: "chill" })).status, "pending");
  eq((await call("bois_group_room", { groupId: restricted })).messages, []);
  await expectErr("bois_group_moderate", { groupId: restricted, handle: "bob", action: "approve" }, "responsables");
  await as(alice);
  const room = await call("bois_group_room", { groupId: restricted });
  eq(room.pending.map((x) => x.handle), ["bob"]);
  await call("bois_group_moderate", { groupId: restricted, handle: "bob", action: "approve" });
  await as(bob);
  eq((await call("bois_group_room", { groupId: restricted })).membership, "active");
  ok((await call("bois_list_notifications")).items.some((x) => x.type === "join_accepted"));
});
await test("coin privé : introuvable sans code, accessible avec le code d'invitation", async () => {
  await as(carl);
  const locked = await call("bois_group_room", { groupId: priv });
  ok(locked.locked && locked.group.description === "");
  await expectErr("bois_join_group", { groupId: priv, identity: "chill" }, "invitation");
  await expectErr("bois_join_group", { groupId: priv, identity: "chill", code: "mauvais" }, "invitation");
  await as(alice);
  const code = (await call("bois_group_room", { groupId: priv })).inviteCode;
  ok(code && code.length === 10);
  await as(carl);
  eq((await call("bois_join_group", { groupId: priv, identity: "chill", code })).status, "active");
});
await test("coins : découverte masque le privé, expulsion/bannissement", async () => {
  await as(dan);
  const l = await call("bois_list_coins");
  ok(!l.discover.some((g) => g.id === priv), "le privé n'est pas listé");
  ok(l.discover.some((g) => g.id === pub));
  await call("bois_join_group", { groupId: pub, identity: "chill" });
  await as(alice);
  await call("bois_group_moderate", { groupId: pub, handle: "dan", action: "ban" });
  await as(dan);
  await expectErr("bois_join_group", { groupId: pub, identity: "chill" }, "ne peux pas");
  await expectErr("bois_send_group_message", { groupId: pub, body: "x", identity: "chill" }, "pas membre");
});
await test("archive « depuis l'arrivée » : un nouveau membre ne voit pas l'historique", async () => {
  await as(alice);
  await call("bois_group_update", { groupId: pub, description: "Le campus", rules: "Respect", archivePolicy: "since_join" });
  await as(eve);
  await call("bois_join_group", { groupId: pub, identity: "chill" });
  eq((await call("bois_group_room", { groupId: pub })).messages, []);
});
await test("quitter un coin : l'admin unique passe la main", async () => {
  await as(alice);
  await call("bois_leave_group", { groupId: pub });
  const r = await db.query(`select role from coffre.group_members where group_id=$1 and role='admin' and status='active'`, [pub]);
  eq(r.rows.length, 1, "un nouvel admin est désigné");
});

console.log("\nMessages directs");
let conv;
await test("demande de conversation : 1 message avant acceptation, puis réponse après", async () => {
  await as(bob);
  conv = (await call("bois_start_direct", { handle: "@carl" })).conversationId;
  await call("bois_send_direct", { conversationId: conv, body: "Salut Carl" });
  await expectErr("bois_send_direct", { conversationId: conv, body: "encore" }, "accepte");
  await as(carl);
  const l = await call("bois_list_coins");
  const dm = l.conversations.find((c) => c.id === conv);
  ok(dm && dm.incoming && dm.title === "bob");
  await expectErr("bois_send_direct", { conversationId: conv, body: "réponse" }, "Accepte");
  await call("bois_respond_direct", { conversationId: conv, action: "accept" });
  await call("bois_send_direct", { conversationId: conv, body: "Salut Bob" });
  const c = await call("bois_get_conversation", { conversationId: conv });
  eq(c.messages.length, 2); eq(c.messages.map((m) => m.mine), [false, true]);
});
await test("un tiers (même admin) ne peut pas lire une conversation privée", async () => {
  await as(eve);
  await expectErr("bois_get_conversation", { conversationId: conv }, "ne t’appartient pas");
  await as(admin);
  await expectErr("bois_get_conversation", { conversationId: conv }, "ne t’appartient pas");
});
await test("blocage : l'autre ne peut plus écrire", async () => {
  await as(carl);
  await call("bois_respond_direct", { conversationId: conv, action: "block" });
  await as(bob);
  await expectErr("bois_send_direct", { conversationId: conv, body: "hello ?" }, "Impossible");
  await expectErr("bois_start_direct", { handle: "carl" }, "Impossible");
});
await test("PII bloquée aussi en message direct", async () => {
  await as(carl);
  await call("bois_respond_direct", { conversationId: conv, action: "unblock" });
  await expectErr("bois_send_direct", { conversationId: conv, body: "mon num 677123456" }, "téléphone");
});

console.log("\nTribunaux");
let trib;
await test("créer, argumenter, voter une seule fois, résultats masqués avant le vote", async () => {
  await as(alice);
  trib = await call("bois_create_tribunal", { title: "Pizza ou ndolé ?", question: "Meilleur plat du campus", sideA: "Pizza", sideB: "Ndolé", identity: "chill" });
  await as(bob);
  await call("bois_post_argument", { tribunalId: trib.id, side: "A", body: "La pizza est reine", identity: "mesquin" });
  const before = await call("bois_get_tribunal", { id: trib.id });
  eq(before.results, null); eq(before.myVote, null); eq(before.arguments.length, 1);
  const v = await call("bois_cast_vote", { tribunalId: trib.id, side: "B" });
  eq(v.results, { A: 0, B: 1, total: 1 });
  await expectErr("bois_cast_vote", { tribunalId: trib.id, side: "A" }, "déjà voté");
  const after = await call("bois_get_tribunal", { id: trib.id });
  eq(after.myVote, "B");
  await as(carl);
  eq((await call("bois_get_tribunal", { id: trib.id })).results, null, "carl n'a pas voté");
});
await test("le bulletin n'est relié à aucun contenu public (pas d'identifiant dans public.*)", async () => {
  const cols = await db.query(`select table_name, column_name from information_schema.columns
     where table_schema='public' and column_name in ('user_id','author_ref','owner_id','created_by','reporter_ref')`);
  eq(cols.rows.map((r) => r.table_name), ["profiles"], "seule la table profiles (identité Chill) porte user_id");
});
await test("clôture automatique à l'échéance", async () => {
  await db.query(`update public.tribunals set closes_at = now() - interval '1 minute' where id = $1`, [trib.id]);
  await as(carl);
  const l = await call("bois_list_tribunals");
  ok(l.closed.some((t) => t.id === trib.id) && !l.open.some((t) => t.id === trib.id));
  await expectErr("bois_cast_vote", { tribunalId: trib.id, side: "A" }, "clos");
  await expectErr("bois_post_argument", { tribunalId: trib.id, side: "A", body: "trop tard", identity: "chill" }, "clos");
  const g = await call("bois_get_tribunal", { id: trib.id });
  eq(g.results, { A: 0, B: 1, total: 1 }, "résultats visibles une fois clos");
});

console.log("\nRecherche & divers");
await test("recherche : posts + coins ; caractères spéciaux neutralisés", async () => {
  await as(bob);
  const r = await call("bois_search", { q: "Salut" });
  ok(r.posts.length >= 1);
  const g = await call("bois_search", { q: "ENSPY" });
  ok(g.groups.some((x) => x.name === "Campus ENSPY"));
  const w = await call("bois_search", { q: "%%" });
  eq(w.posts, [], "% n'est pas un joker");
  eq((await call("bois_search", { q: "a" })).posts, [], "2 caractères minimum");
});
await test("supprimer son post ; pas celui d'un autre", async () => {
  await as(carl);
  await expectErr("bois_delete_post", { postId: post1.id }, "propres");
  await as(alice);
  await call("bois_delete_post", { postId: post1.id });
  await expectErr("bois_get_post", { id: post1.id }, "introuvable");
});
await test("export RGPD : contient mes données, aucune donnée d'autrui", async () => {
  await as(bob);
  const ex = await call("bois_export");
  ok(ex.publications.length >= 1 && ex.profil.chill_handle === "bob");
  ok(!JSON.stringify(ex).includes("alice@test"));
});
await test("préférences : thème et économie de données", async () => {
  await as(bob);
  await call("bois_set_preferences", { theme: "light", dataSaver: true });
  const b = await call("bois_bootstrap", { marker: "bob-sess-2" });
  eq(b.profile.theme, "light"); eq(b.profile.data_saver, true);
  await expectErr("bois_set_preferences", { theme: "rose" }, "Thème");
});
await test("suppression de compte : profil, publications, liens du coffre disparaissent", async () => {
  await as(bob);
  const mine = await call("bois_list_mine");
  ok(mine.items.length >= 1);
  await call("bois_delete_account");
  const left = await db.query(`select
     (select count(*)::int from public.profiles where chill_handle='bob') p,
     (select count(*)::int from coffre.record_owners where user_id=$1) o,
     (select count(*)::int from coffre.aliases where user_id=$1) a,
     (select count(*)::int from public.posts where author_handle='bob') po`, [bob]);
  eq(left.rows[0], { p: 0, o: 0, a: 0, po: 0 });
});

console.log("\nSécurité d'accès");
await test("le rôle authenticated ne peut lire AUCUNE table (public ni coffre)", async () => {
  await as(alice);
  await db.exec("set role authenticated");
  try {
    for (const t of ["public.profiles", "public.posts", "public.messages", "coffre.record_owners", "coffre.alias_state", "coffre.tribunal_votes"]) {
      let denied = false;
      try { await db.query(`select * from ${t} limit 1`); } catch { denied = true; }
      ok(denied, `${t} ne doit pas être lisible`);
    }
    let w = false;
    try { await db.query(`insert into public.posts(kind,author_kind,author_handle) values ('discussion','chill','x')`); } catch { w = true; }
    ok(w, "écriture directe interdite");
  } finally { await db.exec("reset role"); }
});
await test("le rôle authenticated peut appeler les RPC, pas les fonctions internes ; anon rien", async () => {
  await as(alice);
  await db.exec("set role authenticated");
  try {
    await db.query(`select public.bois_whoami()`);
    let denied = false;
    try { await db.query(`select coffre.is_admin('${alice}')`); } catch { denied = true; }
    ok(denied, "coffre.* inaccessible");
  } finally { await db.exec("reset role"); }
  await db.exec("set role anon");
  try {
    let denied = false;
    try { await db.query(`select public.bois_whoami()`); } catch { denied = true; }
    ok(denied, "anon ne peut rien appeler");
  } finally { await db.exec("reset role"); }
});
await test("sans session, tout RPC échoue", async () => {
  await as(null);
  await expectErr("bois_list_feed", {}, "Connexion requise");
});


console.log("\nTags @ (Bûcheron / Bûche)");
const tg1 = await mkUser("tg1@test"), tg2 = await mkUser("tg2@test"), tg3 = await mkUser("tg3@test");
await onboard(tg1, "tagger1"); await onboard(tg2, "tagger2"); await onboard(tg3, "tagger3");
let tagPost;
await test("un Mesquin peut taguer un Chill : le tag ne stocke que le pseudo Chill de la cible", async () => {
  await as(tg1);
  tagPost = await call("bois_create_post", { kind: "ragot", body: "Il paraît que carl a triché", identity: "mesquin", mentions: ["@Carl"] });
  eq(tagPost.mentions, ["carl"]);
  ok(tagPost.author_kind === "mesquin" && tagPost.author_handle.startsWith("Bois_"), "auteur masqué");
  ok(!JSON.stringify(tagPost).includes("tagger1"), "rien ne relie le bois au compte Chill de l'auteur");
});
await test("la personne taguée reçoit une notification générique, visible en mode Chill seulement", async () => {
  await as(carl);
  await call("bois_switch_identity", { mode: "chill" });
  const n = (await call("bois_list_notifications")).items.find((x) => x.type === "mention");
  ok(n, "notification de tag");
  ok(!n.text.includes("tagger1") && !n.text.includes("Bois_"), "aucune identité d'auteur dans la notification");
  await call("bois_switch_identity", { mode: "mesquin" });
  ok(!(await call("bois_list_notifications")).items.some((x) => x.type === "mention"), "invisible en mode Mesquin");
  await call("bois_switch_identity", { mode: "chill" });
});
await test("on ne peut pas se taguer soi-même, même depuis un masque", async () => {
  await as(tg1);
  await expectErr("bois_create_post", { kind: "ragot", body: "moi", identity: "mesquin", mentions: ["tagger1"] }, "SELF_MENTION");
});
await test("3 tags maximum ; un pseudo inconnu est refusé", async () => {
  await as(tg2);
  await expectErr("bois_create_post", { kind: "discussion", body: "x", mentions: ["alice", "bob", "carl", "dan"] }, "TOO_MANY_MENTIONS");
  await expectErr("bois_create_post", { kind: "discussion", body: "x", mentions: ["personne_inconnue"] }, "NOT_TAGGABLE");
});
await test("« personne ne peut me taguer » : même refus qu'un pseudo inconnu (aucune fuite) ; absent de l'autocomplétion", async () => {
  await as(eve);
  await call("bois_set_preferences", { tagPolicy: "nobody" });
  await as(tg2);
  const e1 = await fails("bois_create_post", { kind: "discussion", body: "x", mentions: ["eve"] });
  const e2 = await fails("bois_create_post", { kind: "discussion", body: "x", mentions: ["inconnu_total"] });
  ok(e1 && e2 && e1.hint === e2.hint, "même code d'erreur");
  const r = await call("bois_search_chill", { q: "ev" });
  ok(!r.items.some((i) => i.handle === "eve"), "eve n'est pas proposée");
  await as(eve);
  await call("bois_set_preferences", { tagPolicy: "everyone" });
});
await test("autocomplétion : 2 caractères minimum, jamais soi-même, jamais de masque, 8 résultats max", async () => {
  await as(tg2);
  eq((await call("bois_search_chill", { q: "c" })).items, []);
  const r = await call("bois_search_chill", { q: "tagger" });
  ok(r.items.length === 2 && !r.items.some((i) => i.handle === "tagger2"), "autres tagger seulement");
  ok(!JSON.stringify(r).includes("Bois_"), "aucun alias Mesquin");
  ok((await call("bois_search_chill", { q: "%_" })).items.length === 0, "jokers LIKE neutralisés");
});
await test("limite hebdomadaire par cible : 3 tags de la même personne", async () => {
  await as(tg3);
  for (let i = 0; i < 3; i++) await call("bois_create_post", { kind: "discussion", body: "salut dan " + i, mentions: ["dan"] });
  await expectErr("bois_create_post", { kind: "discussion", body: "encore", mentions: ["dan"] }, "RATE_LIMITED");
});
await test("la personne taguée voit ses bois, peut se retirer, et le compteur suit", async () => {
  await as(carl);
  ok((await call("bois_list_tagged_me", {})).items.some((x) => x.id === tagPost.id), "bois listé");
  ok((await call("bois_counts")).tagged >= 1, "compteur");
  await call("bois_untag_me", { postId: tagPost.id });
  ok(!(await call("bois_list_tagged_me", {})).items.some((x) => x.id === tagPost.id), "retiré");
  eq((await call("bois_get_post", { id: tagPost.id })).post.mentions, []);
});
await test("un signalement de la personne taguée compte double et passe en priorité haute", async () => {
  await as(tg1);
  const p = await call("bois_create_post", { kind: "ragot", body: "rumeur sur dan", identity: "mesquin", mentions: ["dan"] });
  await as(dan);
  await call("bois_report", { targetType: "post", targetId: p.id, reason: "harcelement" });
  await as(eve);
  await call("bois_report", { targetType: "post", targetId: p.id, reason: "harcelement" });
  await as(tg2);
  eq((await db.query(`select status from public.posts where id=$1`, [p.id])).rows[0].status, "auto_hidden");
  await as(admin);
  const ov = await call("bois_admin_overview");
  ok(ov.reports.some((r) => r.target_id === p.id && r.priority === 2), "priorité haute");
});
await test("supprimer son compte retire son pseudo des tags", async () => {
  const gone = await mkUser("gone@test"); await onboard(gone, "partante");
  await as(tg3);
  await call("bois_create_post", { kind: "discussion", body: "coucou partante", mentions: ["partante"] });
  await as(gone);
  await call("bois_delete_account");
  const rows = (await db.query(`select 1 from public.posts where 'partante' = any(mentions)`)).rows;
  eq(rows.length, 0);
});


console.log("\nPartage externe et signaux en direct");
await db.exec(`create schema if not exists realtime;
  create table realtime.sent (payload jsonb, event text, topic text, is_private boolean);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
    returns void language sql as $$ insert into realtime.sent values (payload, event, topic, private) $$;`);
const sh1 = await mkUser("sh1@test"), sh2 = await mkUser("sh2@test");
await onboard(sh1, "sharer1"); await onboard(sh2, "sharer2");
const SP = {};
await test("liens de partage : un seul jeton par contenu, sans lien avec un compte", async () => {
  await as(sh1);
  SP.disc = await call("bois_create_post", { kind: "discussion", body: "Faut-il supprimer les cours du samedi à la fac ? Dites-moi franchement ce que vous en pensez.", identity: "chill" });
  const a = await call("bois_create_share_link", { targetType: "post", targetId: SP.disc.id });
  const b = await call("bois_create_share_link", { targetType: "post", targetId: SP.disc.id });
  ok(a.token && a.token === b.token && a.token.length === 12, "jeton stable");
  SP.discTok = a.token;
  const cols = (await db.query(`select column_name from information_schema.columns where table_name='share_links'`)).rows.map((r) => r.column_name);
  ok(!cols.includes("user_id"), "aucune colonne user_id");
  await expectErr("bois_create_share_link", { targetType: "post", targetId: "00000000-0000-0000-0000-000000000000" }, "plus disponible");
  await as(null);
  await expectErr("bois_create_share_link", { targetType: "post", targetId: SP.disc.id }, "Connexion requise");
});
await test("aperçu : une discussion montre un extrait, jamais l'auteur", async () => {
  const r = await call("bois_share_preview", { token: SP.discTok });
  ok(r.ok && r.card === "discussion" && r.path === "/p/" + SP.disc.id, "carte et chemin");
  ok(r.title.includes("supprimer les cours") && r.description.length > 20, "extrait présent");
  ok(!JSON.stringify(r).includes("sharer1"), "aucun nom d'auteur");
});
await test("aperçu : confessions et ragots n'exposent AUCUN texte", async () => {
  await as(sh1);
  const c = await call("bois_create_post", { kind: "confession", body: "Je triche aux examens depuis deux ans", identity: "mesquin" });
  const g = await call("bois_create_post", { kind: "ragot", body: "On dit que le doyen a vendu les sujets", identity: "mesquin" });
  for (const [post, card] of [[c, "confession"], [g, "ragot"]]) {
    const t = (await call("bois_create_share_link", { targetType: "post", targetId: post.id })).token;
    const r = await call("bois_share_preview", { token: t });
    ok(r.card === card, "carte " + card);
    const txt = JSON.stringify(r).toLowerCase();
    ok(!txt.includes("triche") && !txt.includes("doyen") && !txt.includes("bois_"), "texte et alias absents : " + txt);
  }
});
await test("aperçu : un bois qui tague quelqu'un n'expose aucun extrait", async () => {
  await as(sh1);
  const tg = await call("bois_create_post", { kind: "discussion", body: "Alice a vraiment exagéré hier soir", identity: "chill", mentions: ["alice"] });
  const t = (await call("bois_create_share_link", { targetType: "post", targetId: tg.id })).token;
  const r = await call("bois_share_preview", { token: t });
  ok(!JSON.stringify(r).toLowerCase().includes("exagéré") && !JSON.stringify(r).includes("alice"), "protégée : " + JSON.stringify(r));
});
await test("aperçu : sondage = question + options + votes ; question ; contenu retiré = aperçu générique", async () => {
  await as(sh1);
  const poll = await call("bois_create_post", { kind: "poll", body: "Pizza ou poulet DG ?", pollOptions: ["Pizza", "Poulet DG"], identity: "chill" });
  const t = (await call("bois_create_share_link", { targetType: "post", targetId: poll.id })).token;
  const r = await call("bois_share_preview", { token: t });
  ok(r.card === "poll" && r.title.includes("Pizza ou poulet DG") && r.description.includes("Poulet DG"), JSON.stringify(r));
  await db.query(`update public.posts set status='auto_hidden' where id=$1`, [poll.id]);
  const hidden = await call("bois_share_preview", { token: t });
  ok(hidden.ok === false && hidden.card === "app" && !JSON.stringify(hidden).includes("Pizza"), "générique");
  await db.query(`update public.posts set status='visible' where id=$1`, [poll.id]);
});
await test("aperçu : tribunal et coins (public / privé)", async () => {
  await as(sh2);
  const trb = await call("bois_create_tribunal", { title: "Les cours en ligne", question: "Faut-il garder les cours en ligne ?", sideA: "Oui, gardons-les", sideB: "Non, retour en salle", description: "", format: "open", identity: "chill" });
  const tid = trb.id ?? trb.tribunalId ?? trb.tribunal?.id;
  const t1 = (await call("bois_create_share_link", { targetType: "tribunal", targetId: tid })).token;
  const r1 = await call("bois_share_preview", { token: t1 });
  ok(r1.card === "tribunal" && r1.title.includes("cours en ligne") && r1.description.includes("VS") && r1.path === "/tribunaux/" + tid, JSON.stringify(r1));
  const pub = (await call("bois_create_group", { name: "Club Maths ENSPY", access: "public", identity: "chill", description: "Entraide en maths" })).groupId;
  const prv = (await call("bois_create_group", { name: "Secret Des Anciens", access: "private", identity: "chill", description: "Très confidentiel" })).groupId;
  const rp = await call("bois_share_preview", { token: (await call("bois_create_share_link", { targetType: "group", targetId: pub })).token });
  ok(rp.title.includes("Club Maths ENSPY") && rp.description.includes("membre"), JSON.stringify(rp));
  const rv = await call("bois_share_preview", { token: (await call("bois_create_share_link", { targetType: "group", targetId: prv })).token });
  ok(!JSON.stringify(rv).includes("Secret") && !JSON.stringify(rv).includes("confidentiel"), "nom du coin privé caché");
});
await test("jeton inconnu ou « app » : aperçu générique, jamais d'erreur", async () => {
  for (const token of ["app", "zzzzzzzzzzzz", "", "x".repeat(100)]) {
    const r = await call("bois_share_preview", { token });
    ok(r.ok === false && r.card === "app" && r.path === "/", token);
  }
});
await test("anon : peut appeler l'aperçu public et RIEN d'autre", async () => {
  await db.exec("set role anon");
  try {
    const r = await db.query(`select public.bois_share_preview('{"token":"app"}'::jsonb) as r`);
    ok(r.rows[0].r.card === "app", "aperçu accessible");
    let denied = 0;
    for (const fn of ["bois_whoami()", "bois_create_share_link('{}'::jsonb)", "bois_list_feed('{}'::jsonb)"]) {
      try { await db.query(`select public.${fn}`); } catch { denied++; }
    }
    ok(denied === 3, "les autres RPC restent fermées à anon");
    let direct = false;
    try { await db.query(`select * from public.share_links`); } catch { direct = true; }
    ok(direct, "table share_links illisible");
  } finally { await db.exec("reset role"); }
});
await test("signaux en direct : type + identifiants seulement, jamais de contenu ni de compte", async () => {
  await db.query(`delete from realtime.sent`);
  await as(sh2);
  const po = await call("bois_create_post", { kind: "discussion", body: "SECRET-CONTENU-123", identity: "mesquin" });
  await as(sh1);
  await call("bois_react", { targetType: "post", targetId: po.id, reaction: "feu" });
  await call("bois_add_comment", { postId: po.id, body: "SECRET-COMMENTAIRE-456", identity: "chill" });
  const rows = (await db.query(`select * from realtime.sent`)).rows;
  const kinds = new Set(rows.map((r) => r.payload.t));
  ok(kinds.has("post") && kinds.has("comment"), "post + commentaire signalés : " + [...kinds]);
  ok(rows.every((r) => r.topic === "bois:live" && r.event === "change" && r.is_private === false), "canal public dédié");
  const dump = JSON.stringify(rows);
  ok(!dump.includes("SECRET") && !dump.includes("sharer") && !dump.includes("Bois_"), "aucun contenu ni pseudo");
  ok(rows.every((r) => Object.keys(r.payload).sort().join() === "id,pid,t"), "forme fixe");
});
await test("sans le module Realtime, les actions fonctionnent normalement", async () => {
  await db.exec(`drop function realtime.send(jsonb, text, text, boolean)`);
  await as(sh2);
  const po = await call("bois_create_post", { kind: "discussion", body: "toujours ok", identity: "chill" });
  ok(po.id, "publication sans Realtime");
});

console.log("\nPhoto de profil");
await test("photo : adresse externe refusée, image du bucket avatars acceptée, valeur existante conservée", async () => {
  await as(sh1);
  const good = "https://abc.supabase.co/storage/v1/object/public/avatars/123e4567-e89b-12d3-a456-426614174000.jpg";
  await expectErr("bois_update_chill", { displayName: "Sharer", avatarUrl: "https://evil.example/pixel.png" }, "galerie");
  await expectErr("bois_update_chill", { displayName: "Sharer", avatarUrl: "https://abc.supabase.co/storage/v1/object/public/media/x.jpg" }, "galerie");
  await call("bois_update_chill", { displayName: "Sharer", avatarUrl: good });
  await call("bois_update_chill", { displayName: "Sharer 2", avatarUrl: good });
  await call("bois_update_chill", { displayName: "Sharer 2", avatarUrl: "" });
});

console.log("\nMessagerie façon WhatsApp, non lus, notifications téléphone");
// Le vrai envoi passe par pg_net (absent ici) : on remplace l'envoi par un journal pour vérifier QUI est prévenu et AVEC QUOI.
await db.exec(`
  create table public.test_push_log (items jsonb);
  create or replace function coffre.push_send(items jsonb) returns void language sql as
    $$ insert into public.test_push_log select items where jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0 $$;
  create or replace function coffre.push_ready() returns boolean language sql as $$ select true $$;
`);
const pushed = async () => (await db.query(`select items from public.test_push_log order by ctid`)).rows.flatMap((r) => r.items);
// on repart aussi d'une file vide : le regroupement du moteur est testé à part (notifications.mjs)
const clearPush = () => db.exec(`delete from public.test_push_log; delete from coffre.push_outbox; delete from coffre.presence`);
const ep = (name) => `https://push.example/${name}`;
const keys = { p256dh: "B" + "x".repeat(86), auth: "y".repeat(22) };
// aperçu complet et sans heures silencieuses : ces tests vérifient QUI est prévenu et AVEC QUOI
const sub = async (uid, name) => {
  await as(uid);
  await call("bois_notif_save", { preview: "full", quiet_on: false });
  return call("bois_push_subscribe", { endpoint: ep(name), ...keys, ua: "test" });
};

const ua = await mkUser("wa@test"), ub = await mkUser("wb@test"), uc = await mkUser("wc@test"),
      ue = await mkUser("we@test"), ud = await mkUser("wd@test");
await onboard(ua, "lia"); await onboard(ub, "bao"); await onboard(uc, "cam"); await onboard(ue, "eli"); await onboard(ud, "dio");
let dmc;
await test("conversation directe de test : bao écrit à cam, cam accepte", async () => {
  await as(ub);
  dmc = (await call("bois_start_direct", { handle: "cam" })).conversationId;
  await call("bois_send_direct", { conversationId: dmc, body: "Salut Cam" });
  await as(uc);
  await call("bois_respond_direct", { conversationId: dmc, action: "accept" });
  ok(dmc);
});
await test("abonnement aux notifications : adresse invalide refusée, 5 appareils maximum, désabonnement", async () => {
  await as(ua);
  await expectErr("bois_push_subscribe", { endpoint: "http://pas-https.example/x", ...keys }, "invalide");
  await expectErr("bois_push_subscribe", { endpoint: ep("a"), p256dh: "court", auth: "court" }, "invalide");
  for (let i = 0; i < 7; i++) await call("bois_push_subscribe", { endpoint: ep("alice-" + i), ...keys });
  const n = (await db.query(`select count(*)::int n from coffre.push_subscriptions where user_id = $1`, [ua])).rows[0].n;
  eq(n, 5, "5 appareils au maximum");
  await call("bois_push_unsubscribe", { endpoint: ep("alice-6") });
  eq((await db.query(`select count(*)::int n from coffre.push_subscriptions where user_id = $1`, [ua])).rows[0].n, 4);
  await call("bois_push_unsubscribe", {});
  eq((await db.query(`select count(*)::int n from coffre.push_subscriptions where user_id = $1`, [ua])).rows[0].n, 0);
});
await test("un téléphone partagé passe au dernier compte connecté", async () => {
  await sub(ub, "partage"); await sub(uc, "partage");
  const r = await db.query(`select user_id from coffre.push_subscriptions where endpoint = $1`, [ep("partage")]);
  eq(r.rows.length, 1); eq(r.rows[0].user_id, uc);
  await db.query(`delete from coffre.push_subscriptions where endpoint = $1`, [ep("partage")]);
});
await test("droits : les comptes appellent l'abonnement ; le nettoyage est réservé à la clé de service", async () => {
  const priv = async (fn) => (await db.query(`select has_function_privilege('authenticated', $1, 'execute') as x`, [fn])).rows[0].x;
  ok(await priv("public.bois_push_subscribe(jsonb)"));
  ok(await priv("public.bois_chat_open(jsonb)"));
  ok(!(await priv("public.push_prune_service(jsonb)")), "push_prune_service ne doit pas être appelable par un compte");
  ok(!(await priv("coffre.push_message(uuid,uuid)")), "les fonctions internes restent inaccessibles");
});

let grp, convGrp, carlAlias, m1;
await test("coin de test : lia (Chill), bao (Chill), cam (Mesquin), eli (Chill) ; appareils enregistrés", async () => {
  await as(ua);
  grp = (await call("bois_create_group", { name: "Salon test", access: "public", identity: "chill" })).groupId;
  for (const [uid, who] of [[ub, "chill"], [uc, "mesquin"], [ue, "chill"]]) {
    await as(uid); await call("bois_join_group", { groupId: grp, identity: who });
  }
  for (const [uid, name] of [[ua, "alice"], [ub, "bob"], [uc, "carl"], [ue, "eve"]]) await sub(uid, name);
  await as(ua);
  const room = await call("bois_group_room", { groupId: grp, noMessages: true });
  convGrp = room.conversationId; eq(room.messages, []);
  carlAlias = room.members.find((m) => m.persona_kind === "mesquin").handle;
  ok(convGrp && /^Bois_/.test(carlAlias));
});

await test("nouveau message : les autres membres sont prévenus (jamais l'auteur) ; membre Mesquin = aucun détail", async () => {
  await clearPush();
  await as(ua);
  m1 = await call("bois_send_group_message", { groupId: grp, body: "Salut tout le monde", identity: "chill" });
  ok(m1.mine && m1.reply === null && !("user_id" in m1));
  const items = await pushed();
  const by = (name) => items.find((i) => i.endpoint === ep(name));
  ok(!by("alice"), "l'auteur n'est pas prévenu");
  eq(by("bob").payload.title, "Salon test"); eq(by("bob").payload.body, "@lia : Salut tout le monde");
  eq(by("bob").payload.url.split("?")[0], `/coins/${grp}`);
  eq(by("carl").payload.body, "Nouveau message", "membre Mesquin : écran verrouillé neutre");
  ok(!JSON.stringify(by("carl")).includes("Salon test") && !JSON.stringify(by("carl")).includes("Salut"));
});

await test("non lus : pastille par coin, total, premier message non lu, lecture qui ne recule jamais", async () => {
  await as(ub);
  const before = (await call("bois_unread_messages")).count;
  const l = await call("bois_list_coins");
  const g = l.myGroups.find((x) => x.id === grp);
  eq(g.unread, 1); eq(g.last_preview, "Salut tout le monde"); ok(g.last_at); eq(g.muted, false);
  ok(before >= 1);
  const open = await call("bois_chat_open", { conversationId: convGrp });
  eq(open.unreadCount, 1); eq(open.firstUnreadId, m1.id); eq(open.messages.length, 1);
  eq(open.messages[0].mine, false);
  await call("bois_chat_read", { conversationId: convGrp, messageId: m1.id });
  eq((await call("bois_unread_messages")).count, before - 1);
  eq((await call("bois_chat_open", { conversationId: convGrp })).firstUnreadId, null);
  await call("bois_chat_read", { conversationId: convGrp, messageId: m1.id });   // rejouer ne change rien
  eq((await call("bois_unread_messages")).count, before - 1);
});

await test("ses propres messages ne comptent jamais comme non lus ; écrire = tout lire", async () => {
  await as(uc);
  eq((await call("bois_list_coins")).myGroups.find((x) => x.id === grp).unread, 1);
  await call("bois_send_group_message", { groupId: grp, body: "Moi aussi", identity: "mesquin" });
  eq((await call("bois_list_coins")).myGroups.find((x) => x.id === grp).unread, 0);
});

let m2;
await test("réponse à un message + tags @pseudo : citation, notifications ciblées, pas de doublon de push", async () => {
  await clearPush();
  await as(ub);
  m2 = await call("bois_send_group_message", { groupId: grp, body: `Merci @lia et @${carlAlias.toLowerCase()} ! @inconnu @bao`, identity: "chill", replyTo: m1.id });
  eq(m2.reply.id, m1.id); eq(m2.reply.body, "Salut tout le monde"); eq(m2.reply.author_handle, "lia");
  ok(m2.mentions.includes("lia") && m2.mentions.includes(carlAlias), "tags reconnus (insensible à la casse)");
  ok(!m2.mentions.includes("bao") && !m2.mentions.includes("inconnu"), "ni soi-même ni un inconnu");
  const n = (await db.query(`select user_id, persona_kind, text from coffre.notifications where type = 'mention_msg'`)).rows;
  eq(n.length, 2);
  ok(n.find((x) => x.user_id === ua).text.includes("@bao t’a tagué"));
  eq(n.find((x) => x.user_id === uc).persona_kind, "mesquin");
  const items = await pushed();
  const to = (name) => items.filter((i) => i.endpoint === ep(name));
  eq(to("eve").length, 1, "eve reçoit le message");
  eq(to("alice").length, 1, "alice : uniquement la notification de tag, pas aussi le message");
  ok(to("alice")[0].payload.body.includes("t’a tagué"));
  eq(to("carl")[0].payload.body, "Nouvelle notification", "tag reçu sous masque Mesquin : détail masqué");
  ok(!to("bob").length);
});
await test("citer un message d'une autre conversation est refusé", async () => {
  await as(ub);
  const dmMsg = (await call("bois_chat_open", { conversationId: dmc })).messages[0];
  await expectErr("bois_send_group_message", { groupId: grp, body: "x", identity: "chill", replyTo: dmMsg.id }, "introuvable");
  await expectErr("bois_send_direct", { conversationId: dmc, body: "x", replyTo: m1.id }, "introuvable");
});
await test("sourdine : plus de push pour cette personne ; la pastille ne compte plus ce coin", async () => {
  await as(ue);
  eq((await call("bois_chat_mute", { conversationId: convGrp, muted: true })).muted, true);
  await clearPush();
  await as(ub);
  await call("bois_send_group_message", { groupId: grp, body: "Vous dormez ?", identity: "chill" });
  const items = await pushed();
  ok(!items.some((i) => i.endpoint === ep("eve")), "eve est en sourdine");
  ok(items.some((i) => i.endpoint === ep("alice")));
  await as(ue);
  const before = (await call("bois_unread_messages")).count;
  ok((await call("bois_list_coins")).myGroups.find((x) => x.id === grp).unread >= 1, "la pastille du coin reste visible");
  await call("bois_chat_mute", { conversationId: convGrp, muted: false });
  ok((await call("bois_unread_messages")).count > before, "hors sourdine, le coin compte dans le total");
});
await test("accès : un non-membre ne lit ni n'écrit ni ne marque comme lu", async () => {
  await as(ud);
  await expectErr("bois_chat_open", { conversationId: convGrp }, "pas membre");
  await expectErr("bois_chat_messages", { conversationId: convGrp }, "pas membre");
  await expectErr("bois_chat_read", { conversationId: convGrp }, "pas membre");
  await expectErr("bois_chat_mute", { conversationId: convGrp, muted: true }, "pas membre");
  await expectErr("bois_chat_open", { conversationId: dmc }, "ne t’appartient pas");
});

await test("supprimer pour tous : seulement ses messages ; le texte disparaît, la citation reste neutre", async () => {
  await as(uc);
  await expectErr("bois_delete_message", { messageId: m1.id }, "propres messages");
  await as(ua);
  await call("bois_delete_message", { messageId: m1.id });
  await as(ub);
  const msgs = (await call("bois_chat_messages", { conversationId: convGrp })).messages;
  const t = msgs.find((m) => m.id === m1.id);
  eq(t.deleted, true); eq(t.body, "");
  eq(msgs.find((m) => m.id === m2.id).reply.deleted, true);
  eq(msgs.find((m) => m.id === m2.id).reply.body, "");
  eq((await db.query(`select body from public.messages where id = $1`, [m1.id])).rows[0].body, "", "effacé de la base");
  const un = (await call("bois_list_coins")).myGroups.find((x) => x.id === grp).unread;
  ok(un >= 0);
});

await test("historique long : atterrit sur le premier non lu, charge les anciens par pages", async () => {
  // 130 anciens messages d'ua (déjà lus par personne) puis on remet uc « en retard » de 5 h
  await db.query(
    `insert into public.messages (conversation_id, body, author_kind, author_handle, created_date)
     select $1, 'ancien ' || g, 'chill', 'ua', now() - (131 - g) * interval '1 minute' from generate_series(1, 130) g`, [convGrp]);
  await db.query(`insert into coffre.conv_reads (conversation_id, user_id, last_read_at) values ($1, $2, now() - interval '5 hours')
                  on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at`, [convGrp, uc]);
  await as(uc);
  const open = await call("bois_chat_open", { conversationId: convGrp });
  ok(open.unreadCount >= 130, "non lus : " + open.unreadCount);
  const first = open.messages.find((m) => m.id === open.firstUnreadId);
  ok(first && first.body === "ancien 1", "premier non lu = le plus ancien : " + first?.body);
  eq(open.hasMore, false);
  // ue (à jour) : aucune pastille → fenêtre de 40 messages, bas de la conversation, et pages plus anciennes
  await as(ue);
  await call("bois_chat_read", { conversationId: convGrp });
  const e = await call("bois_chat_open", { conversationId: convGrp });
  eq(e.firstUnreadId, null); eq(e.messages.length, 40); eq(e.hasMore, true);
  let oldest = e.messages[0], total = e.messages.length, pages = 0, more = e.hasMore;
  while (more && pages < 10) {
    const page = await call("bois_chat_messages", { conversationId: convGrp, before: oldest.created_date, beforeId: oldest.id });
    ok(page.messages.every((m) => !e.messages.some((x) => x.id === m.id)), "pas de doublon entre pages");
    total += page.messages.length; oldest = page.messages[0]; more = page.hasMore; pages++;
  }
  eq(more, false); ok(total >= 130, "tout l'historique est atteignable : " + total);
});

await test("message direct : push au destinataire actif, coches « lu », citation", async () => {
  await clearPush();
  await as(ub);
  const d1 = await call("bois_send_direct", { conversationId: dmc, body: "Tu as vu ?" });
  eq(d1.reply, null);
  let items = await pushed();
  const toCarl = items.find((i) => i.endpoint === ep("carl"));
  ok(toCarl && toCarl.payload.title === "@bao" && toCarl.payload.url.startsWith(`/coins/messages/${dmc}?nt=`));
  await as(uc);
  eq((await call("bois_list_coins")).conversations.find((c) => c.id === dmc).unread >= 1, true);
  const before = (await call("bois_chat_open", { conversationId: dmc })).otherReadAt;
  await call("bois_chat_read", { conversationId: dmc, messageId: d1.id });
  const r = await call("bois_send_direct", { conversationId: dmc, body: "Oui !", replyTo: d1.id });
  eq(r.reply.id, d1.id);
  await as(ub);
  const o = await call("bois_chat_open", { conversationId: dmc });
  ok(o.otherReadAt && new Date(o.otherReadAt) >= new Date(d1.created_date), "bob voit que uc a lu (✓✓)");
  ok(before === null || new Date(before) <= new Date(o.otherReadAt));
});
await test("demande de conversation : une notification, pas de push de message en double", async () => {
  await sub(ue, "eve");
  await as(ud);
  const c2 = (await call("bois_start_direct", { handle: "eli" })).conversationId;
  await clearPush();
  await call("bois_send_direct", { conversationId: c2, body: "Bonjour Eve" });
  const items = await pushed();
  eq(items.length, 1, "un seul push : la demande");
  ok(items[0].payload.body.includes("veut t’écrire"));
  const notif = (await db.query(`select count(*)::int n from coffre.notifications where user_id = $1 and type = 'dm'`, [ue])).rows[0].n;
  eq(notif, 1);
});
await test("notifications de l'application : le contenu sous masque Mesquin n'apparaît jamais sur l'écran verrouillé", async () => {
  await clearPush();
  await as(ua);
  const pm = await call("bois_create_post", { kind: "discussion", body: "Pour le test des notifications", identity: "mesquin" });
  await sub(ua, "alice");
  await as(ue);
  await call("bois_add_comment", { postId: pm.id, body: "un commentaire", identity: "chill" });
  const items = await pushed();
  const a = items.find((i) => i.endpoint === ep("alice"));
  ok(a, "alice est prévenue");
  eq(a.payload.body, "Nouvelle notification"); eq(a.payload.url.split("?")[0], "/notifications");
});

console.log("\nLikes : une seule réaction par compte");
await test("un compte ne peut pas liker deux fois, même en changeant de masque ou de session", async () => {
  await as(ub);
  const p = await call("bois_create_post", { kind: "discussion", body: "Test des likes", identity: "chill" });
  await as(uc);
  const count = async () => (await db.query(`select count(*)::int n from coffre.reactions where user_id = $1 and target_id = $2`, [uc, p.id])).rows[0].n;
  let r = await call("bois_react", { targetType: "post", targetId: p.id, type: "like" });
  eq(r, { total: 1, mine: "like" });
  await call("bois_switch_identity", { mode: "mesquin" });
  await call("bois_bootstrap", { marker: "carl-nouvelle-session-1" });   // nouveau masque Mesquin
  await call("bois_bootstrap", { marker: "carl-nouvelle-session-2" });
  const feed = await call("bois_list_feed", {});
  eq(feed.reactions[p.id], "like", "l'application sait que ce compte a déjà liké, quel que soit le masque");
  r = await call("bois_react", { targetType: "post", targetId: p.id, type: "like" });   // = retirer, jamais un 2e like
  eq(r, { total: 0, mine: null });
  r = await call("bois_react", { targetType: "post", targetId: p.id, type: "like" });
  eq(r, { total: 1, mine: "like" }); eq(await count(), 1);
  await as(ue);
  r = await call("bois_react", { targetType: "post", targetId: p.id, type: "like" });
  eq(r.total, 2, "un autre compte compte bien pour un");
  let dup = null;
  try { await db.query(`insert into coffre.reactions (user_id, target_type, target_id, type) values ($1, 'post', $2, 'laugh')`, [uc, p.id]); }
  catch (e) { dup = e; }
  ok(dup, "la base refuse physiquement un doublon");
});

console.log(`\n${passed} réussis, ${failed} échoués`);
await db.close();
process.exit(failed ? 1 : 0);
