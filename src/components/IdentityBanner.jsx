import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { rpc } from "@/lib/api";
import { deviceName } from "@/lib/boisAuth";

const LATER = "le-bois-identite-plus-tard";
const DEVICE = "le-bois-appareil";

/** Invitation non bloquante à activer l'Identité Bois, et signalement de l'appareil (alerte si nouveau). */
export default function IdentityBanner() {
  const [hidden, setHidden] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem(LATER) || 0) < 3 * 86400000; } catch { return false; }
  });
  const { data } = useQuery({ queryKey: ["account-status"], queryFn: () => rpc("bois_account_status"), staleTime: 600000, retry: false });

  useEffect(() => {
    try {
      let id = localStorage.getItem(DEVICE);
      if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE, id); }
      rpc("bois_security_ping", { deviceId: id, device: deviceName() }).catch(() => {});
    } catch { /* stockage indisponible : pas d'alerte d'appareil */ }
  }, []);

  if (!data || hidden) return null;
  const invite = data.migration === "ancien";
  const unconfirmed = Boolean(data.loginId) && !(data.hasKey && data.keyConfirmed);
  if (!invite && !unconfirmed) return null;

  const later = () => {
    try { localStorage.setItem(LATER, String(Date.now())); } catch { /* ignoré */ }
    setHidden(true);
  };
  return (
    <aside className="mx-4 mt-3 rounded-2xl border border-ember/40 bg-ember/10 p-4 sm:mx-0">
      <div className="flex items-start gap-2">
        <p className="flex-1 text-sm leading-relaxed">
          {invite
            ? "Le Bois évolue pour mieux protéger ton anonymat. Désormais, tu peux te connecter avec ton pseudo, sans utiliser ton adresse e-mail. Ton compte, tes publications et toutes tes conversations restent inchangés. Configure simplement ton nouvel accès sécurisé."
            : "Ta clé de récupération n’est pas confirmée. Sans elle, un mot de passe oublié peut te coûter le compte."}
        </p>
        <button type="button" onClick={later} aria-label="Plus tard" className="grid h-9 w-9 place-items-center"><X className="h-4 w-4" /></button>
      </div>
      <Link to="/moi/securite" className="mt-3 inline-flex h-10 items-center rounded-xl bg-ember px-4 text-sm font-semibold text-primary-foreground">
        {invite ? "Configurer" : "Régler maintenant"}
      </Link>
    </aside>
  );
}
