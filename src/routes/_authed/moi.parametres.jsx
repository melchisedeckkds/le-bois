import PushCard from "@/components/PushCard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import AvatarPicker from "@/components/AvatarPicker";
import { setPreferences, updateChill } from "@/lib/fn/identity";
import { UNIVERSITES, VILLES } from "@/lib/constants";
import { applyTheme } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/moi/parametres")({
  component: SettingsPage,
  head: () => ({ meta: [{ title: "Paramètres — LE BOIS" }] }),
});

function SettingsPage() {
  const { profile, refresh } = useIdentity();
  const [form, setForm] = useState({ displayName: "", bio: "", avatarUrl: "", community: "", city: "" });
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (!profile) return;
    setForm({
      displayName: profile.display_name || "",
      bio: profile.bio || "",
      avatarUrl: profile.avatar_url || "",
      community: profile.community || "",
      city: profile.city || "",
    });
  }, [profile?.id]);

  if (!profile) {
    return <div className="mx-4 mt-6 h-48 animate-pulse rounded-2xl border border-border bg-card/40" />;
  }

  const save = async () => {
    setSaving(true);
    try {
      await updateChill({ data: form });
      await refresh();
      toast.success("Profil mis à jour.");
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  };

  const changeAvatar = async (avatarUrl) => {
    await updateChill({ data: { ...form, avatarUrl } });
    set("avatarUrl", avatarUrl);
    await refresh();
    toast.success(avatarUrl ? "Photo mise à jour." : "Photo retirée.");
  };

  const changeTheme = async (theme) => {
    try {
      await setPreferences({ data: { theme } });
      applyTheme(theme);
      await refresh();
    } catch (error) {
      toast.error(error?.message || "Thème impossible.");
    }
  };

  const toggleTags = async () => {
    const next = profile.tag_policy === "nobody" ? "everyone" : "nobody";
    try {
      await setPreferences({ data: { tagPolicy: next } });
      await refresh();
      toast.success(next === "nobody" ? "Plus personne ne peut te taguer." : "Les autres peuvent à nouveau te taguer.");
    } catch (error) {
      toast.error(error?.message || "Préférence impossible.");
    }
  };

  const toggleDataSaver = async () => {
    try {
      await setPreferences({ data: { dataSaver: !profile.data_saver } });
      await refresh();
      toast.success(profile.data_saver ? "Images en pleine qualité." : "Mode économie de données activé.");
    } catch (error) {
      toast.error(error?.message || "Préférence impossible.");
    }
  };

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-0">
        <Link to="/moi" aria-label="Retour" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-heading text-lg font-semibold">Paramètres</h1>
      </div>

      <div className="mx-4 space-y-3 sm:mx-0">
        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="font-heading text-sm font-semibold">Profil Chill</h2>
          <label className="mt-3 block text-xs text-muted-foreground">Nom affiché</label>
          <input
            value={form.displayName}
            onChange={(event) => set("displayName", event.target.value.slice(0, 40))}
            className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-ember"
          />
          <label className="mt-3 block text-xs text-muted-foreground">Bio</label>
          <textarea
            value={form.bio}
            onChange={(event) => set("bio", event.target.value.slice(0, 180))}
            rows={3}
            className="mt-1 w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
          />
          <label className="mt-3 block text-xs text-muted-foreground">Photo de profil</label>
          <AvatarPicker
            value={form.avatarUrl}
            name={form.displayName}
            handle={profile.chill_handle}
            onChange={changeAvatar}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Visible avec ton identité Chill uniquement. Ton masque Mesquin n'a jamais de photo.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-muted-foreground">Établissement</label>
              <select
                value={form.community}
                onChange={(event) => set("community", event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
              >
                <option value="">Non précisé</option>
                {UNIVERSITES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground">Ville</label>
              <select
                value={form.city}
                onChange={(event) => set("city", event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
              >
                <option value="">Non précisée</option>
                {VILLES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={saving || !form.displayName.trim()}
            onClick={save}
            className="mt-4 h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </section>

        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="font-heading text-sm font-semibold">Tags @</h2>
          <button
            type="button"
            onClick={toggleTags}
            className="mt-3 flex w-full items-center justify-between gap-3 text-left"
          >
            <span>
              <span className="block text-sm font-medium">Autoriser les autres à me taguer</span>
              <span className="block text-xs text-muted-foreground">
                {profile.tag_policy === "nobody"
                  ? "Désactivé : on ne peut pas te taguer, et tu n’apparais plus dans la recherche de tags."
                  : "Activé : tu es prévenu quand un bois te tague, et tu as un droit de réponse."}
              </span>
            </span>
            <span className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${profile.tag_policy === "nobody" ? "bg-secondary" : "bg-ember"}`}>
              <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${profile.tag_policy === "nobody" ? "" : "translate-x-5"}`} />
            </span>
          </button>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Cela n’empêche pas quelqu’un d’écrire ton nom dans un texte : pour cela, utilise « Signaler ».
          </p>
        </section>

        <PushCard />
        <Link to="/moi/notifications" className="flex min-h-12 items-center justify-between rounded-2xl border border-border bg-card/50 px-4 text-sm font-medium">
          Réglages des notifications <span aria-hidden>→</span>
        </Link>

        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="font-heading text-sm font-semibold">Apparence</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              { id: "dark", label: "Braise (sombre)" },
              { id: "light", label: "Cendre (clair)" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => changeTheme(item.id)}
                className={`h-10 rounded-lg border px-3 text-xs font-medium ${
                  (profile.theme || "dark") === item.id ? "border-ember bg-ember/10 text-ember" : "border-border"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleDataSaver}
            className="mt-3 flex w-full items-center justify-between rounded-lg border border-border px-3 py-3 text-left"
          >
            <span>
              <span className="block text-sm font-medium">Économie de données</span>
              <span className="block text-xs text-muted-foreground">Charge les images en basse qualité.</span>
            </span>
            <span
              className={`ml-3 grid h-6 w-11 shrink-0 place-items-center rounded-full transition-colors ${
                profile.data_saver ? "bg-ember" : "bg-secondary"
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-background transition-transform ${
                  profile.data_saver ? "translate-x-2.5" : "-translate-x-2.5"
                }`}
              />
            </span>
          </button>
        </section>
      </div>
    </div>
  );
}
