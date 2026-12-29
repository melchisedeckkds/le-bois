import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { adminCampaigns, adminNotif } from "@/lib/fn/admin";

const AUDIENCES = [
  ["all", "Tout le monde"],
  ["active_7d", "Actifs ces 7 jours"],
  ["inactive_7d", "Absents depuis 7 jours"],
  ["tribunal", "Participants aux Tribunaux"],
  ["boxes", "Propriétaires de Boîtes"],
  ["coins", "Membres de Coins"],
];
const CATEGORY = { dm: "Messages privés", replies: "Réponses", reactions: "Réactions", boxes: "Boîtes", groups: "Coins et Tribunaux", discover: "Découverte", return: "Retours", news: "Campagnes", digest: "Récapitulatif", system: "Système" };
const STATUS = { draft: "Brouillon", scheduled: "Programmée", sent: "Envoyée", paused: "Suspendue", cancelled: "Annulée" };
const REASON = { emergency_stop: "arrêt d’urgence", category_off: "catégorie désactivée", digest_mode: "mode résumé", active_in_app: "déjà dans l’app", low_interest: "jamais ouvert", daily_cap: "plafond du jour", no_device: "aucun appareil", not_configured: "envoi non configuré" };

const pct = (part, whole) => (whole ? `${Math.round((100 * part) / whole)} %` : "—");
const empty = { title: "", body: "", bodyB: "", link: "/bois", audience: "active_7d" };
const input = "mt-1 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground";
const small = "h-9 rounded-lg border border-border px-3 text-xs font-medium disabled:opacity-50";

export default function AdminNotifications() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(empty);
  const [at, setAt] = useState("");
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const fail = (error) => toast.error(error?.message || "Action impossible.");

  const stats = useQuery({ queryKey: ["admin-notif"], queryFn: () => adminNotif({ data: {} }) });
  const campaigns = useQuery({ queryKey: ["admin-campaigns"], queryFn: () => adminCampaigns({ data: { action: "list" } }) });

  const control = useMutation({
    mutationFn: (patch) => adminNotif({ data: patch }),
    onSuccess: (fresh) => queryClient.setQueryData(["admin-notif"], fresh),
    onError: fail,
  });
  const campaign = useMutation({
    mutationFn: (payload) => adminCampaigns({ data: payload }),
    onSuccess: (fresh, payload) => {
      queryClient.setQueryData(["admin-campaigns"], fresh);
      if (payload.action === "create") setForm(empty);
      toast.success(payload.action === "create" ? "Brouillon enregistré." : "Campagne mise à jour.");
    },
    onError: fail,
  });

  // Jamais d'envoi sans voir le nombre de destinataires et confirmer
  const schedule = async (row) => {
    try {
      const { count } = await adminCampaigns({ data: { action: "preview", audience: row.audience } });
      const when = at ? new Date(at) : null;
      if (!window.confirm(`Programmer « ${row.title} » pour ${count} personne(s) ${when ? `le ${when.toLocaleString("fr-FR")}` : "dans 15 minutes"} ?`)) return;
      campaign.mutate({ action: "schedule", id: row.id, confirmCount: count, at: when ? when.toISOString() : null });
    } catch (error) {
      fail(error);
    }
  };

  const s = stats.data;
  if (stats.isError) return <p className="text-sm text-muted-foreground">Statistiques indisponibles : applique les migrations 0014 et 0015.</p>;
  if (!s) return <div className="h-40 animate-pulse rounded-2xl border border-border bg-card/40" />;

  return (
    <section className="space-y-3">
      <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">Notifications (30 jours)</h2>

      <div className={`rounded-xl border p-3 ${s.paused ? "border-rose-400/50 bg-rose-400/10" : "border-border bg-card/40"}`}>
        <p className="text-sm font-medium">{s.paused ? "Envois non essentiels SUSPENDUS" : "Envois actifs"}{s.ready ? "" : " · envoi push non configuré"}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={small}
            disabled={control.isPending}
            onClick={() => window.confirm(s.paused ? "Reprendre les envois ?" : "Suspendre toutes les notifications non essentielles ?") && control.mutate({ paused: !s.paused })}
          >
            {s.paused ? "Reprendre" : "Arrêt d’urgence"}
          </button>
          <label className="text-xs text-muted-foreground">
            Plafond par jour{" "}
            <select value={s.dailyCap} onChange={(e) => control.mutate({ dailyCap: Number(e.target.value) })} className="h-9 rounded-lg border border-border bg-background px-2 text-foreground">
              {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          ["Abonnés", `${s.subscribed} / ${s.users}`],
          ["Activation", pct(s.subscribed, s.users)],
          ["Appareils", s.devices],
          ["Créées", s.generated],
          ["Désactivations", s.optOuts],
          ["« Plus tard »", s.promptLater],
          ["Retour J7", pct(s.j7?.returned, s.j7?.cohort)],
          ["Retour J30", pct(s.j30?.returned, s.j30?.cohort)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card/40 p-3">
            <p className="font-heading text-xl font-bold">{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      {s.categories.length ? (
        <ul className="space-y-1 text-xs">
          {s.categories.map((c) => (
            <li key={c.category} className="rounded-lg border border-border bg-card/30 px-3 py-2">
              <span className="font-medium">{CATEGORY[c.category] || c.category}</span>
              <span className="block text-muted-foreground">
                {c.sent} envoyées · {pct(c.opened, c.sent)} ouvertes · {pct(c.returned, c.sent)} retours
                {c.minutes != null ? ` en ${c.minutes} min` : ""} · {c.skipped} écartées · {c.failed} échecs
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {Object.keys(s.reasons).length ? (
        <p className="text-xs text-muted-foreground">
          Non envoyées : {Object.entries(s.reasons).map(([k, v]) => `${REASON[k] || k} (${v})`).join(", ")}.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">« Envoyées » = transmises au service d’envoi ; la réception sur le téléphone n’est pas mesurable.</p>

      <div className="rounded-xl border border-border bg-card/40 p-3">
        <h3 className="text-sm font-semibold">Nouvelle campagne</h3>
        <label className="mt-2 block text-xs text-muted-foreground">Titre
          <input value={form.title} maxLength={60} onChange={(e) => set("title", e.target.value)} className={`${input} h-11`} />
        </label>
        <label className="mt-2 block text-xs text-muted-foreground">Message
          <textarea value={form.body} maxLength={160} rows={2} onChange={(e) => set("body", e.target.value)} className={`${input} py-2`} />
        </label>
        <label className="mt-2 block text-xs text-muted-foreground">Variante B (facultatif, pour comparer)
          <input value={form.bodyB} maxLength={160} onChange={(e) => set("bodyB", e.target.value)} className={`${input} h-11`} />
        </label>
        <label className="mt-2 block text-xs text-muted-foreground">Page ouverte
          <input value={form.link} onChange={(e) => set("link", e.target.value)} className={`${input} h-11`} />
        </label>
        <label className="mt-2 block text-xs text-muted-foreground">Audience
          <select value={form.audience} onChange={(e) => set("audience", e.target.value)} className={`${input} h-11`}>
            {AUDIENCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <button type="button" disabled={campaign.isPending || !form.title.trim() || !form.body.trim()} onClick={() => campaign.mutate({ action: "create", ...form })} className="mt-3 h-11 w-full rounded-xl bg-ember text-sm font-semibold text-primary-foreground disabled:opacity-50">
          Enregistrer le brouillon
        </button>
      </div>

      <label className="block text-xs text-muted-foreground">Date d’envoi pour « Programmer » (vide = dans 15 minutes)
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={`${input} h-11`} />
      </label>
      <ul className="space-y-2">
        {(campaigns.data?.items || []).map((row) => (
          <li key={row.id} className="rounded-xl border border-border bg-card/30 p-3">
            <p className="text-sm font-medium">{row.title} · {STATUS[row.status]}</p>
            <p className="text-xs text-muted-foreground">
              {AUDIENCES.find(([id]) => id === row.audience)?.[1]}
              {row.scheduled_at ? ` · ${new Date(row.scheduled_at).toLocaleString("fr-FR")}` : ""}
              {row.status === "sent" ? ` · ${row.recipients} destinataires, ${row.sent} push, ${row.clicked} ouvertes${row.body_b ? ` (dont B : ${row.clicked_b})` : ""}` : ""}
              {row.note ? ` · ${row.note}` : ""}
            </p>
            {row.status !== "sent" && row.status !== "cancelled" ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {row.status !== "scheduled" ? <button type="button" className={small} onClick={() => schedule(row)}>Programmer</button> : null}
                {row.status === "scheduled" ? <button type="button" className={small} onClick={() => campaign.mutate({ action: "pause", id: row.id })}>Suspendre</button> : null}
                <button type="button" className={small} onClick={() => campaign.mutate({ action: "cancel", id: row.id })}>Annuler</button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
