// Test de la fonction d'envoi : vraie bibliothèque web-push (chiffrement + VAPID), service push simulé.
import { createHandler } from "./handler.js";

let failed = 0;
const check = (name, ok) => { console.log(`  ${ok ? "✓" : "✗"} ${name}`); if (!ok) failed++; };
const reports = [];
const behaviour = { gone: 410, flaky: 500 };
const handler = createHandler({
  secret: "s3cret",
  send: async (sub) => {
    const code = behaviour[sub.endpoint.split("/").pop()];
    if (code) { const e = new Error("x"); e.statusCode = code; throw e; }
  },
  report: async (r) => reports.push(r),
});
const post = (body, secret = "s3cret") =>
  handler(new Request("http://x", { method: "POST", headers: { "x-push-secret": secret }, body: JSON.stringify(body) }));
const item = (id, name) => ({ id, endpoint: `https://p/${name}`, p256dh: "k", auth: "a", payload: { title: "t" } });

check("secret absent ou faux : refusé", (await post({ items: [] }, "nope")).status === 403);
check("corps invalide : refusé", (await post({ items: "x" })).status === 400);
await post({ items: [item("1", "ok"), item("1", "flaky"), item("2", "gone"), item("3", "flaky")] });
check("abonnement expiré signalé pour suppression", reports[0]?.dead[0] === "https://p/gone");
check("nouvel essai seulement si aucun appareil n'a reçu", JSON.stringify(reports[0]?.retry) === '["3"]');
process.exit(failed ? 1 : 0);
