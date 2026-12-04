import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/AuthContext";
import { isConfigured } from "@/lib/supabase";
import { recoverFromStaleBuild } from "@/lib/chunkRecovery";
import { getRouter } from "./router";
import { initAppFeel } from "@/lib/appFeel";
import "./index.css";

initAppFeel();

function SetupScreen() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-3 px-6 text-center">
      <h1 className="font-heading text-2xl font-bold">LE BOIS n’est pas encore configuré</h1>
      <p className="text-sm text-muted-foreground">
        Renseigne <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> (fichier <code>.env</code> en local,
        variables d’environnement de l’hébergeur en production), puis relance. Voir <code>docs/GUIDE_DEPLOIEMENT.md</code>.
      </p>
    </div>
  );
}

// Pas de preventDefault : l'erreur doit remonter (elle est interceptée par l'écran « Mise à jour »).
window.addEventListener("vite:preloadError", () => {
  recoverFromStaleBuild();
});

// Certains hébergeurs / navigateurs ouvrent l'application sur /index.html : on revient à la racine avant le routage.
if (/^\/index\.html?$/i.test(window.location.pathname)) {
  window.history.replaceState(null, "", `/${window.location.search}${window.location.hash}`);
}

const root = ReactDOM.createRoot(document.getElementById("root"));

if (!isConfigured) {
  root.render(<SetupScreen />);
} else {
  const { router, queryClient } = getRouter();
  root.render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  );
}
