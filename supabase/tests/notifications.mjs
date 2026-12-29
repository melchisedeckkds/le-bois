// Tests du moteur de notifications (PGlite). pg_net est simulé : on enregistre ce qui serait envoyé à « send-push ».
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const migDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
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
await db.exec(`
  create schema net; create table net.sent (id serial, body jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as
    $$ insert into net.sent(body) values (body) returning id::bigint $$;
  insert into coffre.push_settings values ('url','https://x/functions/v1/send-push'), ('secret','s');
`);

let passed = 0, failed = 0;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await q(sql, args))[0];
const as = (uid) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ""]);
const call = async (uid, fn, args) => {
  await as(uid);
  return (await one(args === undefined ? `select public.${fn}() r` : `select public.${fn}($1::jsonb) r`, args === undefined ? [] : [JSON.stringify(args)])).r;
};
const ok = (c, m) => { if (!c) throw new Error(m || "assertion"); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m || "eq"} : ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
async function test(name, fn) {
  try { await reset(); await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message}`); }
}
const sent = async () => (await q("select body from net.sent order by id")).flatMap((r) => r.body.items);
const rows = (uid) => q("select * from coffre.push_outbox where user_id=$1 order by created_date", [uid]);

const U = {};
for (const h of ["ana", "bob", "cle", "dia", "eli", "fay", "adm"]) {
  U[h] = (await one("insert into auth.users(email) values ($1) returning id", [h + "@t"])).id;
  await call(U[h], "bois_onboarding", { marker: "session-" + h, handle: h + "_x", displayName: h, birthYear: 2000, city: "Yaoundé" });
}
await q("insert into coffre.admins(user_id) values ($1)", [U.adm]);
const sub = (u, n = 1) => call(u, "bois_push_subscribe", { endpoint: `https://push.test/${u}/${n}`, p256dh: "B".repeat(87), auth: "a".repeat(22) });

async function reset() {
  await db.exec(`delete from net.sent; delete from coffre.push_outbox; delete from coffre.notifications;
    delete from coffre.notif_prefs; delete from coffre.presence; delete from coffre.notif_control; delete from coffre.rate_events;
    delete from coffre.push_subscriptions; update coffre.push_settings set value='https://x' where key='url'; delete from coffre.notif_consent_log; delete from coffre.campaigns; delete from coffre.audit_log;`);
  // hors heures silencieuses quelle que soit l'heure d'exécution
  for (const u of Object.values(U)) await q("insert into coffre.notif_prefs(user_id, quiet_on) values ($1,false)", [u]);
}
const post = (u, identity = "chill", body = "Un sujet " + Math.random()) => call(u, "bois_create_post", { kind: "discussion", body, identity });
const comment = (u, postId, identity = "chill") => call(u, "bois_add_comment", { postId, body: "réponse " + Math.random(), identity });
const react = (u, id, type = "like") => call(u, "bois_react", { targetType: "post", targetId: id, type });
const dm = async () => {
  await db.exec("delete from coffre.conversation_members; delete from public.messages; delete from public.conversations; delete from coffre.conv_reads");
  const c = (await call(U.ana, "bois_start_direct", { handle: "bob_x" })).conversationId;
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "Premier message" });
  await call(U.bob, "bois_respond_direct", { conversationId: c, action: "accept" });
  await db.exec("delete from net.sent; delete from coffre.push_outbox; delete from coffre.notifications");
  return c;
};
const due = async (u) => { await q("update coffre.push_outbox set send_after = now() where user_id=$1 and status='pending'", [u]); await q("select coffre.dispatch_push()"); };

console.log("\nAbonnement et centre");
await test("sans abonnement : le centre reçoit, rien ne part", async () => {
  const p = await post(U.ana); await comment(U.bob, p.id);
  eq((await call(U.ana, "bois_list_notifications")).items.length, 1);
  eq((await rows(U.ana)).length, 0);
});
await test("message privé : un push immédiat, sans le texte par défaut", async () => {
  await sub(U.bob); const c = await dm();
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "mot secret" });
  const s = await sent(); eq(s.length, 1);
  eq(s[0].payload.body, "@ana_x t’a écrit."); ok(!JSON.stringify(s).includes("mot secret"));
  ok(/\?nt=/.test(s[0].payload.url));
});
await test("aperçu complet et générique respectés", async () => {
  await sub(U.bob); let c = await dm();
  await call(U.bob, "bois_notif_save", { preview: "full", quiet_on: false });
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "texte visible" });
  eq((await sent())[0].payload.body, "texte visible");
  c = await dm(); await call(U.bob, "bois_notif_save", { preview: "generic" });
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "autre" });
  const p = (await sent())[0].payload; eq([p.title, p.body], ["LE BOIS", "Nouvelle notification"]);
});
await test("plusieurs appareils : un envoi par appareil", async () => {
  await sub(U.bob, 1); await sub(U.bob, 2); const c = await dm();
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "salut" });
  eq((await sent()).length, 2);
});
await test("messages en rafale : regroupés, un seul push en attente", async () => {
  await sub(U.bob); const c = await dm();
  for (let i = 0; i < 5; i++) await call(U.ana, "bois_send_direct", { conversationId: c, body: "m" + i });
  eq((await sent()).length, 1);
  const r = await rows(U.bob); eq(r.filter((x) => x.status === "pending").length, 1);
});

console.log("\nRègles d'envoi");
await test("personne active dans l'application : pas de push", async () => {
  await sub(U.bob); const c = await dm(); await call(U.bob, "bois_ping", { tz: "Africa/Douala" });
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "là ?" });
  eq((await sent()).length, 0); eq((await rows(U.bob))[0].reason, "active_in_app");
});
await test("catégorie désactivée : rien ne part, le centre reste", async () => {
  await sub(U.ana); await call(U.ana, "bois_notif_save", { push_replies: false, quiet_on: false });
  const p = await post(U.ana); await comment(U.bob, p.id); await due(U.ana);
  eq((await sent()).length, 0); eq((await rows(U.ana))[0].reason, "category_off");
  eq((await call(U.ana, "bois_list_notifications")).items.length, 1);
});
await test("heures silencieuses : envoi reporté", async () => {
  await sub(U.bob); const c = await dm();
  const h = (await one("select extract(hour from now() at time zone 'Africa/Douala')::int h")).h;
  await call(U.bob, "bois_notif_save", { quiet_on: true, quiet_start: h, quiet_end: (h + 2) % 24 });
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "tard" });
  const r = (await rows(U.bob))[0]; eq(r.status, "pending"); ok(new Date(r.send_after) > new Date()); eq((await sent()).length, 0);
});
await test("plafond : 3 push non urgents par jour, les urgents passent", async () => {
  await sub(U.ana);
  for (let i = 0; i < 5; i++) { const p = await post(U.ana); await react(U.bob, p.id); await due(U.ana); }
  eq((await sent()).length, 3); eq((await rows(U.ana)).filter((x) => x.reason === "daily_cap").length, 2);
  const p = await post(U.ana); await comment(U.ana, p.id); const c = (await q("select id from public.comments order by created_date desc limit 1"))[0];
  await call(U.bob, "bois_add_comment", { postId: p.id, parentId: c.id, body: "direct", identity: "chill" }); await due(U.ana);
  ok((await sent()).some((x) => x.payload.title === "On t’a répondu 👀"));
});
await test("douze réactions : une notification, un push, compte réel", async () => {
  await sub(U.ana); const p = await post(U.ana);
  for (const h of ["bob", "cle", "dia", "eli", "fay"]) await react(U[h], p.id);
  await due(U.ana);
  const items = (await call(U.ana, "bois_list_notifications")).items; eq(items.length, 1); ok(items[0].text.startsWith("5 réactions"), items[0].text);
  eq((await sent()).length, 1);
});
await test("retirer puis remettre une réaction ne renotifie pas", async () => {
  await sub(U.ana); const p = await post(U.ana);
  await react(U.bob, p.id); await due(U.ana); await react(U.bob, p.id); await react(U.bob, p.id); await react(U.bob, p.id); await react(U.bob, p.id); await due(U.ana);
  eq((await sent()).length, 1); eq((await q("select 1 from coffre.notifications where user_id=$1", [U.ana])).length, 1);
});
await test("contenu supprimé avant l'envoi : annulé", async () => {
  await sub(U.ana); const p = await post(U.ana); await react(U.bob, p.id);
  await q("update public.posts set status='removed' where id=$1", [p.id]); await due(U.ana);
  eq((await sent()).length, 0); eq((await rows(U.ana))[0].reason, "content_removed");
});
await test("déjà lu avant l'envoi : annulé", async () => {
  await sub(U.ana); const p = await post(U.ana); await react(U.bob, p.id);
  await call(U.ana, "bois_mark_read", {}); await due(U.ana); eq((await sent()).length, 0);
});
await test("blocage entre deux personnes : le push en attente est annulé", async () => {
  await sub(U.bob); const c = await dm();
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "un" });
  await call(U.ana, "bois_send_direct", { conversationId: c, body: "deux" });
  await call(U.bob, "bois_respond_direct", { conversationId: c, action: "block" }); await db.exec("delete from net.sent"); await due(U.bob);
  eq((await sent()).length, 0);
});
await test("arrêt d'urgence : non essentiels suspendus", async () => {
  await call(U.adm, "bois_admin_notif", { paused: true });
  await sub(U.ana); const p = await post(U.ana); await comment(U.bob, p.id); await due(U.ana);
  eq((await sent()).length, 0); eq((await rows(U.ana))[0].reason, "emergency_stop");
});
await test("envoi non configuré : marqué en échec, jamais « envoyé »", async () => {
  await db.exec("update coffre.push_settings set value='' where key='url'");
  await sub(U.bob); const c = await dm(); await call(U.ana, "bois_send_direct", { conversationId: c, body: "x" });
  eq((await rows(U.bob))[0].reason, "not_configured");
  await db.exec("update coffre.push_settings set value='https://x' where key='url'");
});
await test("abonnement expiré retiré, échec temporaire réessayé", async () => {
  await sub(U.bob); const c = await dm(); await call(U.ana, "bois_send_direct", { conversationId: c, body: "x" });
  const it = (await sent())[0];
  await call(null, "push_result_service", { retry: [it.id] });
  eq((await rows(U.bob))[0].status, "pending");
  await call(null, "push_result_service", { dead: [it.endpoint] });
  eq((await q("select 1 from coffre.push_subscriptions where user_id=$1", [U.bob])).length, 0);
});

console.log("\nAnonymat");
await test("commentaire sous Mesquin : aucune trace de l'identité Chill", async () => {
  await sub(U.ana); await call(U.ana, "bois_notif_save", { preview: "full", quiet_on: false });
  const p = await post(U.ana); await comment(U.cle, p.id, "mesquin"); await due(U.ana);
  const all = JSON.stringify([await sent(), (await call(U.ana, "bois_list_notifications")).items, await rows(U.ana)]);
  ok(!all.includes("cle_x") && !all.includes(U.cle), "fuite");
});
await test("destinataire sous Mesquin : écran verrouillé générique, compteur visible en Chill", async () => {
  await sub(U.ana); await call(U.ana, "bois_notif_save", { preview: "full", quiet_on: false });
  const p = await post(U.ana, "mesquin"); await comment(U.bob, p.id); await due(U.ana);
  const s = (await sent())[0].payload; eq([s.title, s.body], ["LE BOIS", "Nouvelle notification"]); ok(!s.url.includes(p.id));
  const l = await call(U.ana, "bois_list_notifications"); eq([l.items.length, l.other], [0, 1]);
});
await test("Boîte à Bois : ni texte du message ni expéditeur, même en aperçu complet", async () => {
  await sub(U.ana); await call(U.ana, "bois_notif_save", { preview: "full", quiet_on: false });
  await db.exec("delete from coffre.boxes");
  const cat = (await one("select (coffre.box_categories())[1] c")).c;
  await call(U.ana, "bois_box_save", { title: "Dis-moi tout", category: cat });
  const b = await one("select id, slug from coffre.boxes limit 1");
  await call(U.bob, "bois_box_send", { slug: b.slug, body: "contenu très secret", category: cat, nonce: "n-" + Math.random() });
  await due(U.ana);
  const s = await sent(); eq(s.length, 1);
  ok(!JSON.stringify(s).includes("secret") && !JSON.stringify(s).includes("bob_x"), JSON.stringify(s));
});

console.log("\nCoins, Tribunaux, retours");
await test("Coin : un push regroupé, pas un par message", async () => {
  await db.exec("delete from coffre.group_members; delete from public.groups");
  const g = await call(U.ana, "bois_create_group", { name: "IFA", description: "Révisions", category: "Campus", access: "public", identity: "chill" });
  const gid = g.id || g.groupId;
  await call(U.bob, "bois_join_group", { groupId: gid, identity: "chill" }); await sub(U.bob);
  for (let i = 0; i < 6; i++) await call(U.ana, "bois_send_group_message", { groupId: gid, body: "msg " + i, identity: "chill" });
  eq((await sent()).length, 1);
});
const trib = () => call(U.ana, "bois_create_tribunal", { title: "Cours à 7 h", question: "Bonne idée ?", sideA: "Pour", sideB: "Contre", identity: "chill" });
await test("Tribunal : les participants sont prévenus, pas l'auteur", async () => {
  const t = await trib(); const id = t.id;
  await call(U.bob, "bois_post_argument", { tribunalId: id, side: "A", body: "argument de bob", identity: "chill" });
  await db.exec("delete from coffre.notifications");
  await call(U.cle, "bois_post_argument", { tribunalId: id, side: "B", body: "argument de cle", identity: "mesquin" });
  const n = await q("select user_id, text from coffre.notifications where type='tribunal'");
  eq(n.map((x) => x.user_id), [U.bob]); ok(!n[0].text.includes("cle"));
});
const away = async (u, days) => q("insert into coffre.presence(user_id,last_seen) values ($1, now() - make_interval(days => $2)) on conflict (user_id) do update set last_seen=excluded.last_seen", [u, days]);
const evening = async (u) => {
  const off = (18 - (await one("select extract(hour from now() at time zone 'UTC')::int h")).h + 24) % 24;
  const tz = `Etc/GMT${off > 12 ? "+" + (24 - off) : "-" + off}`;
  await q("update coffre.notif_prefs set tz=$2 where user_id=$1", [u, tz]);
};
await test("rappel de retour : seulement avec du neuf, pas deux fois en 48 h", async () => {
  await db.exec("delete from public.posts; delete from public.tribunals");
  await sub(U.dia); await away(U.dia, 3); await evening(U.dia);
  eq((await one("select coffre.run_reengagement() n")).n, 0, "rien de neuf");
  await trib();
  eq((await one("select coffre.run_reengagement() n")).n, 1);
  eq((await one("select coffre.run_reengagement() n")).n, 0);
});
await test("rappel : arrêt après 3 rappels ignorés, et désactivable", async () => {
  await db.exec("delete from public.tribunals"); await trib(); await sub(U.dia); await away(U.dia, 12); await evening(U.dia);
  for (let i = 0; i < 3; i++) await q("insert into coffre.push_outbox(user_id,category,collapse_key,title_full,body_full,title_masked,body_masked,status,sent_at) values ($1,'return','r'||$2,'t','b','t','b','sent', now() - make_interval(days => $2::int * 3))", [U.dia, i + 1]);
  eq((await one("select coffre.run_reengagement() n")).n, 0);
  await db.exec("delete from coffre.push_outbox"); await call(U.dia, "bois_notif_save", { push_return: false });
  eq((await one("select coffre.run_reengagement() n")).n, 0);
});
const localHour = async (u, target) => {
  const h = (await one("select extract(hour from now() at time zone 'UTC')::int h")).h;
  let off = (target - h + 24) % 24; if (off > 14) off -= 24;
  const tz = off === 0 ? "UTC" : `Etc/GMT${off > 0 ? "-" : "+"}${Math.abs(off)}`; // signe inversé dans Etc/*
  await q("update coffre.notif_prefs set tz=$2 where user_id=$1", [u, tz]);
};
await test("récapitulatif : un seul par jour, à 19 h locales, pour qui l'a demandé", async () => {
  await sub(U.bob); await localHour(U.bob, 19);
  await q("update coffre.notif_prefs set push_digest=true where user_id=$1", [U.bob]);
  await q("insert into coffre.notifications(user_id,persona_kind,type,text,link) values ($1,'chill','reply','x','/bois')", [U.bob]);
  await q("select coffre.run_digest()"); await q("select coffre.run_digest()");
  eq((await rows(U.bob)).filter((r) => r.category === "digest").length, 1);
});
await test("découverte : un débat actif est proposé à un ancien participant, une fois", async () => {
  await db.exec("delete from coffre.tribunal_votes; delete from public.tribunal_arguments; delete from public.tribunals");
  await sub(U.bob); await localHour(U.bob, 15);
  const old = (await trib()).id;
  await call(U.bob, "bois_post_argument", { tribunalId: old, side: "A", body: "ancien avis", identity: "chill" });
  await q("update public.tribunals set created_date = now() - interval '3 days' where id=$1", [old]);
  const hot = (await trib()).id;
  await q("update public.tribunals set argument_count = 3 where id=$1", [hot]);
  await db.exec("delete from coffre.push_outbox");
  await away(U.bob, 2);
  await q("select coffre.run_discovery()"); await q("select coffre.run_discovery()");
  eq((await rows(U.bob)).filter((r) => r.category === "discover").length, 1);
});
await test("retour après envoi et clic mesurés", async () => {
  await sub(U.bob); const c = await dm(); await call(U.ana, "bois_send_direct", { conversationId: c, body: "x" });
  const token = new URL((await sent())[0].payload.url, "https://x").searchParams.get("nt");
  await call(U.bob, "bois_push_clicked", { token }); await call(U.bob, "bois_ping", {});
  const r = (await rows(U.bob))[0]; ok(r.clicked_at && r.returned_at);
  const s = await call(U.adm, "bois_admin_notif", {}); eq(s.categories.find((x) => x.category === "dm").opened, 1);
});

console.log("\nProposition d'activation et accès");
await test("proposée après un vrai usage, « Plus tard » respecté", async () => {
  await db.exec("delete from coffre.record_owners; delete from coffre.boxes");
  eq((await call(U.eli, "bois_ping", {})).canPrompt, false);
  await post(U.eli); eq((await call(U.eli, "bois_ping", {})).canPrompt, true);
  await call(U.eli, "bois_notif_prompt", { action: "later" }); eq((await call(U.eli, "bois_ping", {})).canPrompt, false);
});
await test("administration refusée aux comptes ordinaires", async () => {
  for (const [fn, a] of [["bois_admin_notif", { paused: true }], ["bois_admin_campaigns", { action: "list" }]]) {
    let refused = false; try { await call(U.bob, fn, a); } catch { refused = true; } ok(refused, fn);
  }
});
await test("droits : rien pour anon, fonctions internes fermées", async () => {
  const bad = await q(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
    and p.proname = any('{bois_ping,bois_notif_save,bois_admin_notif,bois_admin_campaigns,push_result_service}') and has_function_privilege('anon', p.oid, 'execute')`);
  eq(bad.length, 0);
  ok(!(await one("select has_function_privilege('authenticated','public.push_result_service(jsonb)','execute') x")).x);
});
await test("campagne : confirmation de l'audience, délai, une par jour, préférences respectées", async () => {
  await sub(U.ana); await sub(U.bob); await call(U.bob, "bois_notif_save", { push_news: false });
  const l = await call(U.adm, "bois_admin_campaigns", { action: "create", title: "Nouveauté", body: "Les Boîtes arrivent", audience: "all", link: "/boites" });
  const id = l.items[0].id;
  let e = ""; try { await call(U.adm, "bois_admin_campaigns", { action: "schedule", id, confirmCount: 99 }); } catch (x) { e = x.message; } ok(e.includes("audience"), e);
  const r = await call(U.adm, "bois_admin_campaigns", { action: "schedule", id, confirmCount: 1 });
  ok(new Date(r.items[0].scheduled_at) - Date.now() > 9 * 60e3);
  await q("update coffre.campaigns set scheduled_at=now() where id=$1", [id]);
  eq((await one("select coffre.run_campaigns() n")).n, 1); eq((await sent()).length, 1);
  eq((await one("select coffre.run_campaigns() n")).n, 0);
  const l2 = await call(U.adm, "bois_admin_campaigns", { action: "create", title: "Encore", body: "Deuxième envoi", audience: "all" });
  e = ""; try { await call(U.adm, "bois_admin_campaigns", { action: "schedule", id: l2.items.find((x) => x.status === "draft").id, confirmCount: 1 }); } catch (x) { e = x.message; } ok(e.includes("24 heures"), e);
});
await test("les migrations 0014 et 0015 sont rejouables", async () => {
  for (const f of files.filter((n) => /^001[45]/.test(n))) await db.exec(readFileSync(join(migDir, f), "utf8"));
});

console.log(`\n${passed} réussis, ${failed} échoués`);
process.exit(failed ? 1 : 0);
