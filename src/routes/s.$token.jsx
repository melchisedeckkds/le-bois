import { useEffect } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Camera, EyeOff, HelpCircle, MessageCircle, Scale, Users, BarChart3, Flame } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { useAuth } from "@/lib/AuthContext";
import { returnToSearch } from "@/lib/authReturnTo";
import { rememberReturnTo } from "@/lib/authFlow";
import { getSharePreview } from "@/lib/fn/share";

const ICONS = {
  app: Flame,
  discussion: MessageCircle,
  question: HelpCircle,
  poll: BarChart3,
  photo: Camera,
  confession: EyeOff,
  ragot: EyeOff,
  tribunal: Scale,
  group: Users,
};

const CTA = {
  poll: "Voter maintenant",
  tribunal: "Choisir mon camp",
  group: "Rejoindre le coin",
  question: "Répondre",
  confession: "Lire la confession",
  ragot: "Voir le ragot",
};

export const Route = createFileRoute("/s/$token")({
  component: SharePage,
  head: () => ({ meta: [{ title: "LE BOIS — Viens, on fend le bois." }, { name: "robots", content: "noindex" }] }),
});

// Page d'atterrissage d'un lien partagé : jamais d'erreur, toujours une invitation claire.
function SharePage() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const query = useQuery({
    queryKey: ["share-preview", token],
    queryFn: () => getSharePreview({ data: { token } }),
    retry: 1,
    staleTime: 60_000,
  });
  const preview = query.data;
  const path = preview?.ok && preview.path?.startsWith("/") ? preview.path : "/bois";

  useEffect(() => {
    if (isLoadingAuth || !isAuthenticated) return;
    if (query.isLoading) return;
    navigate({ to: path === "/" ? "/bois" : path, replace: true });
  }, [isLoadingAuth, isAuthenticated, query.isLoading, path, navigate]);

  const card = preview?.card || "app";
  const Icon = ICONS[card] || Flame;
  const title = preview?.title || "LE BOIS — Viens, on fend le bois.";
  const description =
    preview?.description || "Le réseau social des étudiants camerounais. Chill sous ton nom, Mesquin sous masque.";
  const search = returnToSearch(path);

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-background px-5 py-10">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[60vh] ember-glow" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandMark />
        </div>
        <div className="rounded-3xl border border-border bg-card/70 p-6 shadow-xl backdrop-blur">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-ember/15 text-ember">
            <Icon className="h-6 w-6" strokeWidth={1.75} />
          </span>
          {query.isLoading ? (
            <div className="mt-4 space-y-2">
              <div className="h-6 w-4/5 animate-pulse rounded bg-secondary" />
              <div className="h-4 w-full animate-pulse rounded bg-secondary" />
            </div>
          ) : (
            <>
              <h1 className="mt-4 font-heading text-xl font-bold leading-snug">{title}</h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </>
          )}
          <Link
            to="/register"
            search={search}
            onClick={() => rememberReturnTo(path)}
            className="mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground active:scale-[0.98]"
          >
            {CTA[card] || "Rejoindre pour voir"}
          </Link>
          <Link
            to="/login"
            search={search}
            onClick={() => rememberReturnTo(path)}
            className="mt-3 flex h-11 w-full items-center justify-center rounded-xl border border-border text-sm text-muted-foreground active:scale-[0.98]"
          >
            J’ai déjà un compte
          </Link>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Gratuit · Chill sous ton nom, Mesquin sous masque · Viens, on fend le bois.
        </p>
      </div>
    </div>
  );
}
