import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteMyAccount, exportMyData } from "@/lib/fn/identity";
import { exportBoxData } from "@/lib/fn/boxes";
import { useAuth } from "@/lib/AuthContext";
import { rpc } from "@/lib/api";
import { BOIS_IDENTITY } from "@/lib/boisAuth";

export const Route = createFileRoute("/_authed/moi/confidentialite")({
  component: PrivacyPage,
  head: () => ({ meta: [{ title: "Confidentialité — LE BOIS" }] }),
});

function PrivacyPage() {
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const exportData = async () => {
    setBusy(true);
    try {
      const payload = { ...(await exportMyData({ data: {} })), boites_a_bois: await exportBoxData() };
      if (BOIS_IDENTITY) {
        const s = await rpc("bois_account_status");
        payload.connexion = { identifiant: s.loginId, adresse_de_secours: s.email, activite_de_securite: s.events };
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `le-bois-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Tes données sont téléchargées.");
    } catch (error) {
      toast.error(error?.message || "Export impossible.");
    } finally {
      setBusy(false);
    }
  };

  const removeAccount = async () => {
    setBusy(true);
    try {
      await deleteMyAccount({ data: {} });
      toast.success("Ton compte est supprimé.");
      await logout();
    } catch (error) {
      toast.error(error?.message || "Suppression impossible.");
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-0">
        <Link to="/moi" aria-label="Retour" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-heading text-lg font-semibold">Confidentialité</h1>
      </div>

      <div className="mx-4 space-y-3 sm:mx-0">
        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="font-heading text-sm font-semibold">Ce que le bois garde</h2>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
            <li>· Ton profil Chill : pseudo, nom affiché, bio, établissement, ville.</li>
            <li>· Ton masque Mesquin de la session, et l’historique de tes masques.</li>
            <li>· Tes publications, commentaires, votes et favoris.</li>
            <li>· Les signalements, même traités, pour la sécurité de tous.</li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Aucun numéro de téléphone, aucune adresse et aucune pièce d’identité ne sont demandés.
          </p>
          <a href="/identite" className="mt-2 inline-block text-xs text-primary underline">Le détail de ce qui est gardé, et combien de temps</a>
        </section>

        <button
          type="button"
          disabled={busy}
          onClick={exportData}
          className="flex h-12 w-full items-center gap-3 rounded-xl border border-border px-4 text-sm font-medium disabled:opacity-50"
        >
          <Download className="h-4 w-4" strokeWidth={1.75} /> Télécharger mes données
        </button>

        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="flex h-12 w-full items-center gap-3 rounded-xl border border-rose-400/40 bg-rose-400/5 px-4 text-sm font-medium text-rose-300"
        >
          <Trash2 className="h-4 w-4" strokeWidth={1.75} /> Supprimer mon compte
        </button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          La suppression efface ton profil, tes publications, tes commentaires, tes votes et tes masques. Elle est
          définitive.
        </p>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer définitivement ton compte ?</AlertDialogTitle>
            <AlertDialogDescription>
              Tout sera effacé : profil, publications, commentaires, votes et masques. Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={removeAccount}>
              {busy ? "Suppression…" : "Supprimer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
