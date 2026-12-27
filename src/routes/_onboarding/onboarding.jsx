import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Flame, ShieldCheck, VenetianMask } from "lucide-react";
import { toast } from "sonner";
import BrandMark from "@/components/BrandMark";
import { completeOnboarding } from "@/lib/fn/identity";
import { sessionMarker } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

const UNIVERSITES = [
  "ENSPY",
  "Université de Yaoundé I",
  "Université de Yaoundé II",
  "Université de Douala",
  "ESSEC",
  "Polytechnique de Douala",
  "ISTA",
  "Université de Dschang",
  "Université de Buea",
  "Autre établissement",
];

const VILLES = ["Yaoundé", "Douala", "Bafoussam", "Garoua", "Buea", "Bamenda", "Kribi", "Ngaoundéré", "Autre ville"];

export const Route = createFileRoute("/_onboarding/onboarding")({
  component: OnboardingPage,
  head: () => ({ meta: [{ title: "Ton entrée dans le bois — LE BOIS" }] }),
});

function OnboardingPage() {
  const navigate = useNavigate();
  const { profile, isLoading, refresh } = useIdentity();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    birthYear: "",
    accepted: false,
    handle: "",
    displayName: "",
    community: UNIVERSITES[0],
    city: VILLES[0],
    bio: "",
  });

  useEffect(() => {
    if (!isLoading && profile?.onboarded) navigate({ to: "/bois", replace: true });
  }, [isLoading, profile, navigate]);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const next = () => {
    const year = Number(form.birthYear);
    if (!year || year < 1900) return toast.error("Indique ton année de naissance.");
    if (new Date().getUTCFullYear() - year < 18) {
      return toast.error("Le Bois est réservé aux 18 ans et plus. Rien n’est conservé.");
    }
    if (!form.accepted) return toast.error("Accepte les conditions et la politique de confidentialité.");
    setStep(2);
  };

  const submit = async () => {
    if (!/^[a-z0-9_]{3,20}$/.test(form.handle.trim().toLowerCase())) {
      return toast.error("Ton identifiant : 3 à 20 lettres, chiffres ou tirets bas.");
    }
    if (!form.displayName.trim()) return toast.error("Ajoute un nom d’affichage.");
    setBusy(true);
    try {
      await completeOnboarding({
        data: {
          marker: sessionMarker(),
          handle: form.handle.trim().toLowerCase(),
          displayName: form.displayName.trim(),
          birthYear: Number(form.birthYear),
          bio: form.bio.trim(),
          community: form.community,
          city: form.city,
        },
      });
      await refresh();
      setStep(3);
    } catch (error) {
      toast.error(error?.message || "Inscription impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-[100svh] overflow-hidden bg-background px-5 py-10">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[50vh] ember-glow" />
      <div className="relative mx-auto w-full max-w-lg">
        <BrandMark />
        <p className="mt-3 text-xs uppercase tracking-[0.22em] text-muted-foreground">
          Étape {step} sur 3 · 18 ans et +
        </p>

        {step === 1 ? (
          <section className="mt-6 rounded-2xl border border-border bg-card/70 p-5">
            <h1 className="font-heading text-2xl font-semibold">Avant d’entrer</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Le Bois est réservé aux personnes majeures. On ne garde que ta majorité et ton année de naissance, jamais
              ta date exacte.
            </p>

            <label className="mt-5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Année de naissance
            </label>
            <input
              type="number"
              inputMode="numeric"
              value={form.birthYear}
              onChange={(event) => set("birthYear", event.target.value)}
              placeholder="2003"
              className="mt-2 h-11 w-full rounded-lg border border-border bg-background px-3 text-base outline-none focus:border-ember"
            />

            <label className="mt-5 flex items-start gap-3 text-sm leading-relaxed">
              <input
                type="checkbox"
                checked={form.accepted}
                onChange={(event) => set("accepted", event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--ember))]"
              />
              <span className="text-muted-foreground">
                J’ai 18 ans ou plus et j’accepte les conditions d’utilisation et la politique de confidentialité
                (version 1). Je comprends que l’anonymat n’est jamais absolu.
              </span>
            </label>

            <button
              type="button"
              onClick={next}
              className="mt-6 h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground"
            >
              Créer mon profil
            </button>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="mt-6 rounded-2xl border border-border bg-card/70 p-5">
            <h1 className="font-heading text-2xl font-semibold">Ton identité Chill</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              C’est ton nom public dans le bois. Tu pourras le modifier, mais pas ton identifiant.
            </p>

            <label className="mt-5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Identifiant
            </label>
            <div className="mt-2 flex items-center rounded-lg border border-border bg-background px-3">
              <span className="text-sm text-muted-foreground">@</span>
              <input
                value={form.handle}
                onChange={(event) => set("handle", event.target.value.replace(/\s/g, ""))}
                placeholder="ton_nom"
                className="h-11 w-full bg-transparent px-1 text-base outline-none"
              />
            </div>

            <label className="mt-4 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Nom affiché
            </label>
            <input
              value={form.displayName}
              onChange={(event) => set("displayName", event.target.value)}
              placeholder="Comment on t’appelle"
              className="mt-2 h-11 w-full rounded-lg border border-border bg-background px-3 text-base outline-none focus:border-ember"
            />

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Établissement
                </label>
                <select
                  value={form.community}
                  onChange={(event) => set("community", event.target.value)}
                  className="mt-2 h-11 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
                >
                  {UNIVERSITES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">Ville</label>
                <select
                  value={form.city}
                  onChange={(event) => set("city", event.target.value)}
                  className="mt-2 h-11 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
                >
                  {VILLES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="mt-4 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Bio (facultatif)
            </label>
            <textarea
              value={form.bio}
              onChange={(event) => set("bio", event.target.value.slice(0, 160))}
              rows={3}
              placeholder="Deux lignes sur toi."
              className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-base outline-none focus:border-ember"
            />

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="h-11 rounded-xl border border-border px-4 text-sm font-medium"
              >
                Retour
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={submit}
                className="h-11 flex-1 rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                {busy ? "Création…" : "Créer mon compte"}
              </button>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section className="mt-6 rounded-2xl border border-border bg-card/70 p-5">
            <h1 className="font-heading text-2xl font-semibold">Ton masque est prêt</h1>
            <div className="mt-5 space-y-3">
              <div className="flex items-center gap-3 rounded-xl border border-ember/40 bg-ember/10 p-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-ember text-primary-foreground">
                  <Flame className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div>
                  <p className="font-heading text-sm font-semibold">Chill</p>
                  <p className="text-xs text-muted-foreground">@{profile?.chill_handle}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-mist/40 bg-mist/10 p-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-mist text-background">
                  <VenetianMask className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div>
                  <p className="font-heading text-sm font-semibold">Mesquin</p>
                  <p className="text-xs text-muted-foreground">{profile?.mesquin_alias}</p>
                </div>
              </div>
            </div>
            <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-copper" strokeWidth={1.75} />
              Ton pseudo Mesquin change à chaque connexion. Il protège ton nom, pas ta façon d’écrire. Tu peux le
              renouveler à tout moment depuis Moi.
            </p>
            <Link
              to="/bois"
              className="mt-6 flex h-11 items-center justify-center rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground"
            >
              Entrer dans le bois
            </Link>
          </section>
        ) : null}
      </div>
    </div>
  );
}
