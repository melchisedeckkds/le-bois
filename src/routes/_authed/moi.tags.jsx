import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, AtSign } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import PostCard from "@/components/PostCard";
import { listTaggedMe } from "@/lib/fn/posts";

export const Route = createFileRoute("/_authed/moi/tags")({
  component: TaggedPage,
  head: () => ({ meta: [{ title: "Bois où je suis tagué — LE BOIS" }] }),
});

function TaggedPage() {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["tagged"],
    queryFn: () => listTaggedMe({ data: {} }),
    refetchInterval: 60_000,
  });
  const items = data?.items || [];
  const mine = new Set(data?.mine || []);

  return (
    <div className="sm:px-2">
      <header className="flex items-center gap-2 px-4 pb-2 pt-5 sm:px-2">
        <Link to="/moi" aria-label="Retour" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Moi</p>
          <h1 className="font-heading text-2xl font-bold">Bois où je suis tagué</h1>
        </div>
      </header>
      <p className="px-4 pb-3 text-sm text-muted-foreground sm:px-2">
        Quand un bois te tague, tu es la <strong>Bûche</strong> : tu peux répondre (en Chill, la mention « Bûche »
        s’affiche devant ton pseudo), te retirer ou signaler.
      </p>
      {isLoading ? (
        <div className="mx-4 h-32 animate-pulse rounded-2xl border border-border bg-card/40 sm:mx-2" />
      ) : items.length ? (
        <div className="sm:space-y-3">
          {items.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              myReaction={data.reactions?.[post.id] ?? null}
              myVote={data.votes?.[post.id] ?? null}
              mine={mine.has(post.id)}
              onChanged={() => refetch()}
            />
          ))}
        </div>
      ) : (
        <EmptyState icon={AtSign} title="Personne ne parle de toi" description="Les bois qui te taguent apparaîtront ici." />
      )}
    </div>
  );
}
