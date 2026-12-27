import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { inputClass, primaryButton } from "@/components/boxes/Parts";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { BOX_CATEGORIES, VISIBILITIES } from "@/lib/boxes";
import { saveBox } from "@/lib/fn/boxes";
import { uploadCover } from "@/lib/media";

const EMPTY = {
  title: "", description: "", welcome: "", category: "libre", categories: [], suggestions: "", blockedWords: "",
  coverUrl: "", visibility: "link", readPolicy: "all", accepting: true, allowGuests: true, allowComments: true,
  allowReactions: true, allowSharing: true, notifyMessages: true, notifyActivity: true,
};

const fromBox = (b) => ({
  id: b.id, title: b.title, description: b.description, welcome: b.welcome, category: b.category,
  categories: b.categories, suggestions: b.suggestions.join("\n"), blockedWords: b.blocked_words.join(", "),
  coverUrl: b.cover_url, visibility: b.visibility, readPolicy: b.read_policy, accepting: b.accepting,
  allowGuests: b.allow_guests, allowComments: b.allow_comments, allowReactions: b.allow_reactions,
  allowSharing: b.allow_sharing, notifyMessages: b.notify_messages, notifyActivity: b.notify_activity,
});

const TOGGLES = [
  ["accepting", "Recevoir des messages"],
  ["allowGuests", "Autoriser les invités sans compte"],
  ["allowComments", "Autoriser les commentaires"],
  ["allowReactions", "Autoriser les réactions"],
  ["allowSharing", "Autoriser le partage"],
  ["notifyMessages", "Me notifier des nouveaux messages"],
  ["notifyActivity", "Me notifier des commentaires et réactions"],
];

export default function BoxFormSheet({ open, box, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (open) setForm(box ? fromBox(box) : EMPTY);
  }, [open, box?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));

  const mutation = useMutation({
    mutationFn: () =>
      saveBox({
        data: {
          ...form,
          suggestions: form.suggestions.split("\n").map((s) => s.trim()).filter(Boolean),
          blockedWords: form.blockedWords.split(",").map((s) => s.trim()).filter(Boolean),
        },
      }),
    onSuccess: (result) => {
      toast.success(box ? "Boîte mise à jour." : "Ta boîte est créée.");
      onSaved(result);
    },
    onError: (error) => toast.error(error?.message || "Enregistrement impossible."),
  });

  const pickCover = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      set("coverUrl", await uploadCover(file));
    } catch (error) {
      toast.error(error?.message || "Envoi de l’image impossible.");
    } finally {
      setUploading(false);
    }
  };

  const toggleCategory = (id) =>
    set("categories", form.categories.includes(id) ? form.categories.filter((c) => c !== id) : [...form.categories, id]);

  const creation = !box;
  const label = "mt-4 block text-xs font-medium uppercase tracking-wider text-muted-foreground";
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={box ? "Réglages de la boîte" : "Nouvelle boîte à bois"}
      footer={
        <button
          type="button"
          disabled={mutation.isPending || uploading || form.title.trim().length < 3}
          onClick={() => mutation.mutate()}
          className={`${primaryButton} w-full`}
        >
          {mutation.isPending ? "Enregistrement…" : box ? "Enregistrer" : "Créer ma boîte"}
        </button>
      }
    >
      <label className={label} htmlFor="box-title">Nom de la boîte</label>
      <input id="box-title" value={form.title} maxLength={60} onChange={(e) => set("title", e.target.value)} placeholder="Ex. Ma boîte à confessions" className={`${inputClass} mt-1`} />

      <label className={label} htmlFor="box-desc">Description (facultatif)</label>
      <textarea id="box-desc" rows={2} maxLength={300} value={form.description} onChange={(e) => set("description", e.target.value)} className={`${inputClass} mt-1`} />

      {creation ? (
        <button type="button" aria-expanded={more} onClick={() => setMore((value) => !value)} className="mt-3 min-h-11 text-sm font-medium text-muted-foreground underline">
          {more ? "Masquer les réglages" : "Plus de réglages (facultatif)"}
        </button>
      ) : null}
      <div hidden={creation && !more}>
      <label className={label} htmlFor="box-cat">Catégorie principale</label>
      <select id="box-cat" value={form.category} onChange={(e) => set("category", e.target.value)} className={`${inputClass} mt-1`}>
        {BOX_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>

      <span className={label}>Autres catégories</span>
      <div className="mt-1 flex flex-wrap gap-2">
        {BOX_CATEGORIES.filter((c) => c.id !== form.category).map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={form.categories.includes(c.id)}
            onClick={() => toggleCategory(c.id)}
            className={`rounded-full border px-3 py-1.5 text-xs ${form.categories.includes(c.id) ? "border-ember bg-ember/15 text-ember" : "border-border text-muted-foreground"}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <label className={label} htmlFor="box-welcome">Message d’accueil (facultatif)</label>
      <textarea id="box-welcome" rows={2} maxLength={200} value={form.welcome} onChange={(e) => set("welcome", e.target.value)} className={`${inputClass} mt-1`} />

      <label className={label} htmlFor="box-sugg">Questions suggérées (une par ligne, 6 maximum)</label>
      <textarea id="box-sugg" rows={3} value={form.suggestions} onChange={(e) => set("suggestions", e.target.value)} className={`${inputClass} mt-1`} />

      <span className={label}>Image de couverture (facultatif)</span>
      {form.coverUrl ? <img src={form.coverUrl} alt="Couverture" className="mt-1 aspect-[2/1] w-full rounded-xl object-cover" /> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input type="file" accept="image/*" onChange={pickCover} disabled={uploading} aria-label="Choisir une image de couverture" className="text-xs" />
        {form.coverUrl ? <button type="button" onClick={() => set("coverUrl", "")} className="text-xs text-destructive">Retirer l’image</button> : null}
        {uploading ? <span className="text-xs text-muted-foreground">Envoi…</span> : null}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">L’image est publique pour qui connaît son adresse, même pour une boîte privée.</p>

      <span className={label}>Qui peut ouvrir la boîte</span>
      <div className="mt-1 space-y-2">
        {VISIBILITIES.map((v) => (
          <label key={v.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${form.visibility === v.id ? "border-ember/60 bg-ember/10" : "border-border"}`}>
            <input type="radio" name="visibility" checked={form.visibility === v.id} onChange={() => set("visibility", v.id)} />
            <span>
              <span className="block text-sm font-medium">{v.label}</span>
              <span className="block text-xs text-muted-foreground">{v.hint}</span>
            </span>
          </label>
        ))}
      </div>

      <label className={label} htmlFor="box-read">Qui lit les messages que tu publies</label>
      <select id="box-read" value={form.readPolicy} onChange={(e) => set("readPolicy", e.target.value)} className={`${inputClass} mt-1`}>
        <option value="all">Toute personne pouvant ouvrir la boîte</option>
        <option value="accounts">Seulement les comptes connectés</option>
      </select>
      <p className="mt-1 text-xs text-muted-foreground">Les messages reçus restent privés tant que tu ne les publies pas.</p>

      <div className="mt-4 divide-y divide-border rounded-xl border border-border">
        {TOGGLES.map(([name, text]) => (
          <label key={name} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-3 text-sm">
            {text}
            <input type="checkbox" checked={form[name]} onChange={(e) => set(name, e.target.checked)} className="h-5 w-5 accent-[#E8793A]" />
          </label>
        ))}
      </div>

      <label className={label} htmlFor="box-words">Mots à retenir pour vérification (séparés par des virgules)</label>
      <input id="box-words" value={form.blockedWords} onChange={(e) => set("blockedWords", e.target.value)} className={`${inputClass} mt-1`} />
      </div>
    </ResponsiveSheet>
  );
}
