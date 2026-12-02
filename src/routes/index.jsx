import InstallButton from "@/components/InstallButton";
import { useEffect } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Scale, Users, VenetianMask } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import IdentityDuo from "@/components/landing/IdentityDuo";
import { useAuth } from "@/lib/AuthContext";

const FACTS = [
  {
    icon: VenetianMask,
    title: "Deux identités",
    text: "Chill pour ton nom, Mesquin pour parler librement. Bascule en un geste, sans te reconnecter.",
  },
  {
    icon: Users,
    title: "Les Coins",
    text: "Les groupes de ta fac, de ta ville, de ton quartier. Publics, privés ou sur demande.",
  },
  {
    icon: Scale,
    title: "Le Tribunal",
    text: "Des débats à deux camps, des arguments, un vote anonyme. Pas un défouloir.",
  },
];

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: "LE BOIS — Viens, on fend le bois." },
      {
        name: "description",
        content:
          "Le réseau social des étudiants camerounais : deux identités, un compte. Chill pour ton nom, Mesquin pour parler librement.",
      },
    ],
  }),
});

function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoadingAuth } = useAuth();

  // A visitor who is already signed in (coming back from Google, or opening a
  // bookmark) goes straight into the app instead of seeing the public page again.
  useEffect(() => {
    if (!isLoadingAuth && isAuthenticated) navigate({ to: "/bois", replace: true });
  }, [isLoadingAuth, isAuthenticated, navigate]);

  return (
    <div className="relative min-h-[100svh] overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[70vh] ember-glow" />

      <div className="relative mx-auto flex min-h-[100svh] w-full max-w-6xl flex-col px-5 pb-10 pt-6 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <BrandMark />
          <div className="flex items-center gap-2">
            <InstallButton variant="pill" />
            <Link
              to="/login"
              className="hidden h-10 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
            >
              Se connecter
            </Link>
            <Link
              to="/register"
              className="inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm font-semibold transition-colors hover:bg-secondary"
            >
              Créer un compte
            </Link>
          </div>
        </header>

        <main className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14 lg:py-14">
          <div>
            <p className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
              <span>Yaoundé</span>
              <span className="h-1 w-1 rounded-full bg-ember" />
              <span>Réseau étudiant</span>
              <span className="h-1 w-1 rounded-full bg-ember" />
              <span>18 ans et +</span>
            </p>

            <h1 className="mt-5 font-heading text-[clamp(2.6rem,8.4vw,4.9rem)] font-bold leading-[0.95]">
              Viens, on fend
              <br />
              le <span className="text-ember">bois</span>.
            </h1>

            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground sm:text-xl">
              Le réseau social des étudiants camerounais. Un fil pour ce qui se passe sur le campus, des coins pour
              rester entre vous, et une identité au choix pour chaque prise de parole.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/register"
                className="inline-flex h-12 items-center justify-center rounded-xl bg-ember px-7 font-heading text-base font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                Créer mon compte
              </Link>
              <Link
                to="/login"
                className="inline-flex h-12 items-center justify-center rounded-xl border border-border px-7 font-heading text-base font-semibold transition-colors hover:bg-secondary"
              >
                J'ai déjà un compte
              </Link>
            </div>

            <p className="mt-4 max-w-lg text-sm text-muted-foreground">
              Ton pseudo Mesquin change à chaque connexion. L'anonymat de base reste gratuit, pour toujours.
            </p>
          </div>

          <IdentityDuo />
        </main>

        <section className="grid gap-3 sm:grid-cols-3">
          {FACTS.map((fact) => (
            <div key={fact.title} className="rounded-xl border border-border/70 bg-card/40 p-4">
              <fact.icon className="h-4 w-4 text-copper" strokeWidth={1.75} />
              <h2 className="mt-3 font-heading text-base font-semibold">{fact.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{fact.text}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
