// Fonction Supabase « send-push ». À déployer avec la vérification JWT DÉSACTIVÉE :
// l'accès est protégé par l'en-tête x-push-secret, connu de la base seulement.
// Secrets à définir : PUSH_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…)
import webpush from "npm:web-push@3.6.7";
import { createHandler } from "./handler.js";

const env = (name: string) => Deno.env.get(name) ?? "";

webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:admin@example.com", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));

Deno.serve(
  createHandler({
    secret: env("PUSH_SECRET"),
    send: (subscription: unknown, body: string, options: unknown) =>
      webpush.sendNotification(subscription as never, body, options as never),
    report: async (result: unknown) => {
      // SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement aux fonctions
      const key = env("SUPABASE_SERVICE_ROLE_KEY");
      await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/push_result_service`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p: result }),
      });
    },
  }),
);
