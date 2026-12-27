import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AtSign, Bookmark, ChevronRight, FileText, HelpCircle, Lock, LogOut, Mailbox, Settings, ShieldAlert, ShieldCheck, Users, VenetianMask } from "lucide-react";
import InstallButton from "@/components/InstallButton";
import { useAuth } from "@/lib/AuthContext";
import { listMyBoxes } from "@/lib/fn/boxes";
import { detachPush } from "@/lib/push";
import EmptyState from "@/components/EmptyState";
import PersonaAvatar from "@/components/PersonaAvatar";
import PostCard from "@/components/PostCard";
import { getCounts, listFollows, listMine, toggleFollow } from "@/lib/fn/posts";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/moi/")({
  component: MePage,
  head: () => ({ meta: [{ title: "Moi — LE BOIS" }] }),
});

const Group = ({ title, children }) => (
  <section className="mx-4 mt-4 sm:mx-2">
    <h2 className="mb-1 text-sm font-semibold text-muted-foreground">{title}</h2>
    <div className="divide-y divide-border rounded-2xl bg-card">{children}</div>
  </section>
);

const Row = ({ to, icon: Icon, children }) => (
  <Link to={to} className="flex min-h-12 items-center gap-3 px-3 text-sm">
    <Icon className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
    <span className="min-w-0 flex-1">{children}</span>
    <ChevronRight className="h-4 w-4 text-muted-foreground" />
  </Link>
);

/** La liste des personnes suivies n'était affichée nulle part : seul le compteur existait. */
function Follows() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["follows"], queryFn: () => listFollows() });
  const items = data?.items || [];
  if (!items.length) return null;
  const unfollow = async (handle) => {
    try {
      await toggleFollow({ data: { handle } });
      queryClient.invalidateQueries({ queryKey: ["follows"] });
      queryClient.invalidateQueries({ queryKey: ["counts"] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
    } catch (error) {
      toast.error(error?.message || "Action impossible.");
    }
  };
  return (
    <details className="mx-4 mt-4 rounded-2xl bg-card px-3 sm:mx-2">
      <summary className="flex min-h-12 cursor-pointer items-center text-sm">Mes abonnements ({items.length})</summary>
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.handle} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="truncate">{item.name} · @{item.handle}</span>
            <button type="button" onClick={() => unfollow(item.handle)} className="h-11 shrink-0 rounded-xl border border-border px-3">Ne plus suivre</button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function MePage() {
  const { profile, isLoading } = useIdentity();
  const identity = activeIdentity(profile);
  const { user, logout } = useAuth();
  const boxes = useQuery({ queryKey: ["box", "mine"], queryFn: () => listMyBoxes(), enabled: !!profile, retry: false });
  const boxUnread = (boxes.data?.items || []).reduce((sum, box) => sum + (box.unread || 0), 0);
  const signOut = async () => {
    await detachPush();
    await logout();
  };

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
      <header className="px-4 pb-3 pt-4 sm:px-2">
        <h1 className="font-heading text-2xl font-bold">Moi</h1>
      </header>

      <div className="mx-4 rounded-2xl border border-border bg-card/50 p-4 sm:mx-2">
        <div className="flex items-center gap-3">
          <PersonaAvatar identity={identity} size="lg" />
          <div className="min-w-0">
            <p className="truncate font-heading text-lg font-bold">{identity.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {identity.kind === "mesquin" ? identity.handle : `@${identity.handle}`}
            </p>
            <p className="mt-1 text-xs uppercase tracking-[0.14em] text-muted-foreground">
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
              <p className="text-xs text-muted-foreground">{item.label}</p>
            </div>
          ))}
        </div>
      </div>

      <Link to="/moi/boites" className="mx-4 mt-3 flex min-h-16 items-center gap-3 rounded-2xl bg-card p-4 sm:mx-2">
        <Mailbox className="h-6 w-6 text-ember" strokeWidth={1.75} />
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-base font-semibold">Ma Boîte à Bois</span>
          <span className="block text-sm text-muted-foreground">Messages anonymes reçus et lien à partager</span>
        </span>
        {boxUnread ? <span className="text-sm font-semibold text-ember">{boxUnread} nouveau(x)</span> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
      </Link>

      <Group title="Mon espace">
        <Row to="/moi/mesquin" icon={VenetianMask}>Mon masque Mesquin · mode anonyme</Row>
        <Row to="/coins" icon={Users}>Mes Coins</Row>
        <Row to="/moi/favoris" icon={Bookmark}>Mes favoris</Row>
        <Row to="/moi/tags" icon={AtSign}>Où je suis tagué{counts.data?.tagged ? ` (${counts.data.tagged})` : ""}</Row>
      </Group>

      <Follows />

      <Group title="Réglages">
        <Row to="/moi/parametres" icon={Settings}>Profil, apparence, notifications</Row>
        <Row to="/moi/securite" icon={ShieldCheck}>Sécurité du compte</Row>
        <Row to="/moi/confidentialite" icon={Lock}>Confidentialité et données</Row>
        <Row to="/aide" icon={HelpCircle}>Aide et dico du bois</Row>
        {user?.role === "admin" ? <Row to="/moderation" icon={ShieldAlert}>Modération</Row> : null}
        <InstallButton />
        <button type="button" onClick={signOut} className="flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm text-muted-foreground">
          <LogOut className="h-5 w-5" strokeWidth={1.75} /> Se déconnecter
        </button>
      </Group>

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
                className="flex h-11 items-center gap-2 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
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
