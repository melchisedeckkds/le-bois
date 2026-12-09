import { useEffect, useState } from "react";
import { BellRing, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { disablePush, enablePush, isIos, isPushEnabled, isStandalone, pushConfigured, pushPermission, pushSupported } from "@/lib/push";

/** Active / coupe les notifications sur CET appareil (téléphone verrouillé, application fermée). */
export default function PushCard({ className = "" }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [permission, setPermission] = useState(pushPermission());

  useEffect(() => {
    isPushEnabled().then(setEnabled);
  }, []);

  if (!pushConfigured) return null;

  if (!pushSupported()) {
    return isIos() && !isStandalone() ? (
      <div className={`rounded-2xl border border-border bg-card/50 p-4 text-sm ${className}`}>
        <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4 text-ember" /> Notifications sur iPhone</p>
        <p className="mt-1 text-muted-foreground">
          Touche <strong>Partager</strong> puis <strong>Sur l’écran d’accueil</strong>, ouvre LE BOIS depuis cette icône et reviens ici pour les activer.
        </p>
      </div>
    ) : null;
  }

  const toggle = async () => {
    setBusy(true);
    try {
      if (enabled) {
        await disablePush();
        setEnabled(false);
        toast.success("Notifications coupées sur cet appareil.");
      } else {
        const result = await enablePush();
        setPermission(result);
        setEnabled(result === "granted");
        if (result === "granted") toast.success("Notifications activées sur cet appareil.");
        else if (result === "denied") toast.error("Autorisation refusée : réactive-la dans les réglages du navigateur.");
      }
    } catch (error) {
      toast.error(error?.message || "Action impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`rounded-2xl border p-4 ${enabled ? "border-border bg-card/50" : "border-ember/40 bg-ember/5"} ${className}`}>
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-ember" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Notifications sur ce téléphone</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {enabled
              ? "Tu es prévenu des nouveaux messages, tags et réponses, même application fermée. Sous le masque Mesquin, l’écran verrouillé n’affiche jamais le détail."
              : permission === "denied"
                ? "L’autorisation est bloquée : réactive-la dans les réglages du navigateur pour ce site."
                : "Reçois les nouveaux messages, tags et réponses même quand l’application est fermée."}
          </p>
        </div>
        <button
          type="button"
          disabled={busy || permission === "denied"}
          onClick={toggle}
          className={`h-9 shrink-0 rounded-lg px-3 text-xs font-semibold disabled:opacity-50 ${enabled ? "border border-border" : "bg-ember text-primary-foreground"}`}
        >
          {busy ? "…" : enabled ? "Couper" : "Activer"}
        </button>
      </div>
    </div>
  );
}
