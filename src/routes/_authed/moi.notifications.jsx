import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import PushCard from "@/components/PushCard";
import { notifSettings, saveNotifSettings } from "@/lib/fn/notifications";
import { pushConfigured } from "@/lib/push";

export const Route = createFileRoute("/_authed/moi/notifications")({
  component: NotificationSettingsPage,
  head: () => ({ meta: [{ title: "Réglages des notifications — LE BOIS" }] }),
});

const CATEGORIES = [
  ["push_dm", "Messages privés", "Messages reçus et demandes de discussion acceptées."],
  ["push_replies", "Réponses et mentions", "Quand on te répond, commente ou tague."],
  ["push_reactions", "Réactions", "Regroupées pour ne pas te déranger à chaque flamme."],
  ["push_boxes", "Boîtes à Bois", "Nouveaux messages dans tes Boîtes."],
  ["push_groups", "Coins et Tribunaux", "Seulement les espaces auxquels tu participes."],
  ["push_discover", "Discussions populaires", "Un débat chaud, de temps en temps."],
  ["push_return", "Rappels de retour", "Si tu n’es pas passé depuis un moment et qu’il y a du nouveau."],
  ["push_news", "Nouveautés", "Annonces de l’équipe Le Bois."],
  ["push_digest", "Récapitulatif quotidien", "Un seul résumé en début de soirée."],
];

const PREVIEWS = [
  ["masked", "Discret", "On voit qui ou quoi, jamais le texte des messages."],
  ["full", "Complet", "Le texte s’affiche, même écran verrouillé."],
  ["generic", "Muet", "Seulement « Nouvelle notification »."],
];

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function Switch({ checked, label, hint, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      <span className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${checked ? "bg-ember" : "bg-secondary"}`}>
        <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${checked ? "translate-x-5" : ""}`} />
      </span>
    </button>
  );
}

function Segment({ value, options, onChange }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={`min-h-10 rounded-lg border px-2 text-xs font-medium ${value === id ? "border-ember bg-ember/10 text-ember" : "border-border"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

const Card = ({ title, children }) => (
  <section className="rounded-2xl border border-border bg-card/50 p-4">
    <h2 className="mb-2 font-heading text-sm font-semibold">{title}</h2>
    {children}
  </section>
);

function NotificationSettingsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: ["notif-settings"], queryFn: () => notifSettings() });
  const save = useMutation({
    mutationFn: (patch) => saveNotifSettings({ data: patch }),
    onSuccess: (fresh) => queryClient.setQueryData(["notif-settings"], fresh),
    onError: (error) => toast.error(error?.message || "Réglage non enregistré."),
  });

  const prefs = data?.prefs;
  const set = (key, value) => save.mutate({ [key]: value });
  const setAll = (value) =>
    save.mutate(Object.fromEntries(CATEGORIES.filter(([key]) => key !== "push_digest").map(([key]) => [key, value]).concat(value ? [] : [["push_digest", false], ["delivery", "immediate"]])));
  const hourSelect = (key, label) => (
    <label className="block text-xs text-muted-foreground">
      {label}
      <select value={prefs[key]} onChange={(e) => set(key, Number(e.target.value))} className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground">
        {HOURS.map((h) => (
          <option key={h} value={h}>{h} h</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-0">
        <Link to="/notifications" aria-label="Retour" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-heading text-lg font-semibold">Réglages des notifications</h1>
      </div>

      <div className="mx-4 space-y-3 sm:mx-0">
        <PushCard />
        {!pushConfigured ? (
          <p className="rounded-2xl border border-border bg-card/50 p-4 text-sm text-muted-foreground">
            L’envoi sur téléphone n’est pas encore activé pour Le Bois. Ton centre de notifications fonctionne normalement.
          </p>
        ) : null}

        {isLoading ? <div className="h-48 animate-pulse rounded-2xl border border-border bg-card/40" /> : null}
        {isError ? <p className="text-sm text-muted-foreground">Impossible de charger tes réglages. Réessaie dans un instant.</p> : null}

        {prefs ? (
          <>
            <Card title="Ce qui peut sonner">
              <div className="mb-1 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAll(true)} className="h-10 rounded-lg border border-border text-xs font-medium">Tout activer</button>
                <button type="button" onClick={() => setAll(false)} className="h-10 rounded-lg border border-border text-xs font-medium">Tout désactiver</button>
              </div>
              <div className="divide-y divide-border">
                {CATEGORIES.map(([key, label, hint]) => (
                  <Switch key={key} checked={Boolean(prefs[key])} label={label} hint={hint} onChange={(v) => set(key, v)} />
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Au plus {data.dailyCap} notifications non urgentes par jour. Les avis de modération arrivent toujours. Tout reste visible dans le centre.
              </p>
            </Card>

            <Card title="Rythme">
              <Segment value={prefs.delivery} options={[["immediate", "Au fil de l’eau"], ["digest", "Résumé du soir"]]} onChange={(v) => set("delivery", v)} />
              <p className="mt-2 text-xs text-muted-foreground">
                {prefs.delivery === "digest" ? "Seuls les messages privés et les réponses directes sonnent tout de suite." : "Chaque nouveauté autorisée t’arrive dès qu’elle se produit."}
              </p>
            </Card>

            <Card title="Heures silencieuses">
              <Switch checked={prefs.quiet_on} label="Ne pas me déranger la nuit" hint={`Heure de ton appareil (${prefs.tz}).`} onChange={(v) => set("quiet_on", v)} />
              {prefs.quiet_on ? (
                <div className="grid grid-cols-2 gap-2">
                  {hourSelect("quiet_start", "De")}
                  {hourSelect("quiet_end", "À")}
                </div>
              ) : null}
            </Card>

            <Card title="Aperçu sur l’écran verrouillé">
              <Segment value={prefs.preview} options={PREVIEWS} onChange={(v) => set("preview", v)} />
              <p className="mt-2 text-xs text-muted-foreground">
                {PREVIEWS.find(([id]) => id === prefs.preview)?.[2]} Ton masque Mesquin reste toujours discret.
              </p>
            </Card>
          </>
        ) : null}
      </div>
    </div>
  );
}
