// Fonction Supabase « bois-auth » (Identité Bois). À déployer avec la vérification JWT DÉSACTIVÉE :
// l'inscription et la connexion se font sans session ; chaque action sensible vérifie elle-même le jeton.
// Secrets : voir docs/identite-bois/04_GUIDE_SUPABASE.md
import { createHandler } from "./handler.js";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(
  createHandler({
    env: Deno.env.toObject(),
    // envois d'e-mail après la réponse : la durée de réponse ne révèle pas si un compte existe
    background: (p: Promise<unknown>) => {
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(p);
      else return p;
    },
  }),
);
