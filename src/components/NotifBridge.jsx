import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { notifPrompt, ping, pushClicked } from "@/lib/fn/notifications";
import { enablePush, isIos, isStandalone, pushConfigured, pushPermission, pushSupported } from "@/lib/push";

const PING_EVERY = 60000;
// pas de proposition pendant une saisie ou un parcours en cours
const QUIET_PAGES = ["/notifications", "/moi/notifications", "/onboarding", "/coins/messages"];

function timezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** Signale la présence, mesure les ouvertures de notifications et propose (rarement) de les activer. */
export default function NotifBridge() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.searchStr });
  const [eligible, setEligible] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Présence : uniquement quand l'application est réellement visible
  useEffect(() => {
    const beat = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const res = await ping({ data: { tz: timezone() } });
        setEligible(Boolean(res?.canPrompt));
      } catch { /* migration absente ou hors ligne : silencieux */ }
    };
    beat();
    const timer = window.setInterval(beat, PING_EVERY);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, []);

  // Ouverture depuis une notification : on compte le clic puis on nettoie l'adresse
  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get("nt");
    if (!token) return;
    url.searchParams.delete("nt");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    pushClicked({ data: { token } }).catch(() => {});
  }, [pathname, search]);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.data?.type === "push-received") {
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        queryClient.invalidateQueries({ queryKey: ["unread-messages"] });
      }
      if (event.data?.type === "open-url" && typeof event.data.url === "string" && /^\/(?!\/)/.test(event.data.url)) {
        const target = new URL(event.data.url, window.location.origin);
        const token = target.searchParams.get("nt");
        if (token) pushClicked({ data: { token } }).catch(() => {});
        navigate({ to: target.pathname, search: Object.fromEntries([...target.searchParams].filter(([k]) => k !== "nt")) });
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [navigate, queryClient]);

  // iPhone hors écran d'accueil : on peut expliquer, pas demander
  const needsInstall = !pushSupported() && isIos() && !isStandalone();
  const askable = pushConfigured && (needsInstall || pushPermission() === "default");

  useEffect(() => {
    if (!eligible || !askable || open || QUIET_PAGES.some((p) => pathname.startsWith(p))) return undefined;
    const timer = window.setTimeout(() => {
      if (document.querySelector('[role="dialog"]') || document.activeElement?.matches?.("input, textarea")) return;
      setOpen(true);
      setEligible(false);
      notifPrompt({ data: { action: "shown" } }).catch(() => {});
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [eligible, askable, open, pathname]);

  const later = () => {
    setOpen(false);
    notifPrompt({ data: { action: "later" } }).catch(() => {});
  };

  const activate = async () => {
    setBusy(true);
    try {
      const result = await enablePush(); // la demande native ne part qu'après ce geste
      if (result === "granted") {
        notifPrompt({ data: { action: "accepted" } }).catch(() => {});
        toast.success("Notifications activées sur cet appareil.");
      } else if (result === "denied") {
        notifPrompt({ data: { action: "denied" } }).catch(() => {});
        toast.message("Pas de souci. Tu pourras les réactiver dans les réglages du navigateur pour ce site.");
      } else {
        notifPrompt({ data: { action: "later" } }).catch(() => {});
      }
      setOpen(false);
    } catch (error) {
      toast.error(error?.message || "Activation impossible.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog open onOpenChange={(value) => !value && later()}>
      <DialogContent className="max-w-sm">
        <DialogTitle className="font-heading text-lg">Reste au courant de ce qui se passe ! 🔥</DialogTitle>
        <DialogDescription>
          Reçois les réponses, les messages et les discussions qui te concernent, même lorsque tu n’es pas sur Le Bois.
        </DialogDescription>
        {needsInstall ? (
          <p className="text-sm">
            Sur iPhone : touche <strong>Partager</strong>, puis <strong>Sur l’écran d’accueil</strong>. Ouvre LE BOIS depuis cette icône pour les activer.
          </p>
        ) : null}
        <div className="grid gap-2">
          {!needsInstall ? (
            <button type="button" disabled={busy} onClick={activate} className="h-11 rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60">
              {busy ? "…" : "Activer les notifications"}
            </button>
          ) : null}
          <button type="button" onClick={later} className="h-11 rounded-xl border border-border text-sm font-medium text-muted-foreground">
            Plus tard
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
