import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AtSign, Bookmark, ChevronRight, FileText, Mailbox, Settings, ShieldCheck, Users, VenetianMask } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import PersonaAvatar from "@/components/PersonaAvatar";
import PostCard from "@/components/PostCard";
import { getCounts, listMine } from "@/lib/fn/posts";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/moi/")({
  component: MePage,
  head: () => ({ meta: [{ title: "Moi — LE BOIS" }] }),
});

function MePage() {
  const { profile, isLoading } = useIdentity();
  const identity = activeIdentity(profile);

  const postsQuery = useQuery({
    queryKey: ["mine"],
    queryFn: () => listMine(),
    enabled: !!profile,
  });

  const counts = useQuery({
    queryKey: ["counts"],
    queryFn: () => getCounts(),
    enabled: !!profile,
  });

  if (isLoading || !profile) {
    return <div className="mx-4 mt-6 h-64 animate-pulse rounded-2xl border border-border bg-card/40" />;
  }

  const posts = postsQuery.data?.items || [];

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Moi</p>
        <h1 className="mt-1 font-heading text-2xl font-bold">Mon coin du bois</h1>
      </header>

      <div className="mx-4 rounded-2xl border border-border bg-card/50 p-4 sm:mx-2">
        <div className="flex items-center gap-3">
          <PersonaAvatar identity={identity} size="lg" />
          <div className="min-w-0">
            <p className="truncate font-heading text-lg font-bold">{identity.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {identity.kind === "mesquin" ? identity.handle : `@${identity.handle}`}
            </p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              {profile.community || "Campus"} · {profile.city || "Yaoundé"}
            </p>
          </div>
        </div>
        {profile.bio ? <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{profile.bio}</p> : null}

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            { label: "Publications", value: posts.length },
            { label: "Favoris", value: counts.data?.favorites ?? 0 },
            { label: "Abonnements", value: counts.data?.follows ?? 0 },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-border bg-background/40 py-2">
              <p className="font-heading text-lg font-bold">{item.value}</p>
              <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{item.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mx-4 mt-3 grid gap-2 sm:mx-2">
        <Link
          to="/moi/mesquin"
          className="flex items-center justify-between rounded-xl border border-mist/40 bg-mist/5 px-4 py-3"
        >
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <VenetianMask className="h-4 w-4 text-mist" strokeWidth={1.75} /> Mon masque Mesquin
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link to="/moi/boites" className="flex items-center justify-between rounded-xl border border-ember/40 bg-ember/5 px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Mailbox className="h-4 w-4 text-ember" strokeWidth={1.75} /> Ma boîte à bois
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link to="/moi/favoris" className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Bookmark className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} /> Mes favoris
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link to="/moi/tags" className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <AtSign className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} /> Bois où je suis tagué{counts.data?.tagged ? ` (${counts.data.tagged})` : ""}
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link to="/moi/securite" className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} /> Sécurité du compte
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link to="/moi/parametres" className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Settings className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} /> Paramètres du profil
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link to="/moi/confidentialite" className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} /> Confidentialité et données
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
      </div>

      <section className="px-4 pb-6 pt-5 sm:px-2">
        <h2 className="mb-2 flex items-center gap-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <FileText className="h-4 w-4" strokeWidth={1.75} /> Mes publications
        </h2>
        {postsQuery.isLoading ? (
          <div className="space-y-3">
            {[0, 1].map((row) => (
              <div key={row} className="h-28 animate-pulse rounded-2xl border border-border bg-card/40" />
            ))}
          </div>
        ) : posts.length ? (
          <div className="space-y-3">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                mine
                myReaction={postsQuery.data?.reactions?.[post.id] ?? null}
                myVote={postsQuery.data?.votes?.[post.id] ?? null}
                onChanged={() => postsQuery.refetch()}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Bookmark}
            title="Rien de publié pour l’instant"
            description="Ta première publication ouvrira la porte du bois."
            action={
              <Link
                to="/bois"
                className="flex h-10 items-center gap-2 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
              >
                <Users className="h-4 w-4" strokeWidth={1.75} /> Aller au fil
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
