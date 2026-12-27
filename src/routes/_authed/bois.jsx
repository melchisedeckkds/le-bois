import { Fragment, useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { PenLine, SlidersHorizontal } from "lucide-react";
import { openCompose } from "@/lib/compose";
import LiveTribunal from "@/components/LiveTribunal";
import EmptyState from "@/components/EmptyState";
import Hint from "@/components/Hint";
import PostCard from "@/components/PostCard";
import { listFeed } from "@/lib/fn/posts";
import { clearFeedPending, feedGate, setFeedFrozen } from "@/lib/live";

export const Route = createFileRoute("/_authed/bois")({
  component: FeedPage,
  head: () => ({ meta: [{ title: "Le Bois — LE BOIS" }] }),
});

const FILTERS = [
  { id: "pour-toi", label: "Pour toi" },
  { id: "abonnements", label: "Abonnements" },
  { id: "chaud", label: "Ça chauffe" },
];

const RUBRIQUES = [
  { id: "", label: "Tout" },
  { id: "confession", label: "Confessions" },
  { id: "ragot", label: "Ragots" },
  { id: "poll", label: "Sondages" },
  { id: "question", label: "Questions" },
  { id: "express", label: "Bois Express" },
];

function useNewPostsPill() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    feedGate.listeners.add(setPending);
    const onScroll = () => setFeedFrozen(window.scrollY > 300);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      feedGate.listeners.delete(setPending);
      window.removeEventListener("scroll", onScroll);
      setFeedFrozen(false);
    };
  }, []);
  const show = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setFeedFrozen(false);
    clearFeedPending();
    queryClient.invalidateQueries({ queryKey: ["feed"] });
  };
  return { pending, show };
}

function FeedPage() {
  const newPosts = useNewPostsPill();
  const [filter, setFilter] = useState("pour-toi");
  const [kind, setKind] = useState("");
  const [showKinds, setShowKinds] = useState(false);

  const { data, isLoading, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["feed", filter, kind],
    initialPageParam: "",
    queryFn: ({ pageParam }) => listFeed({ data: { filter, kind: kind || null, limit: 20, cursor: pageParam || "" } }),
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
  });

  const pages = data?.pages || [];
  const posts = pages.flatMap((page) => page.items || []);
  const reactions = Object.assign({}, ...pages.map((page) => page.reactions || {}));
  const votes = Object.assign({}, ...pages.map((page) => page.votes || {}));
  const mineIds = new Set(pages.flatMap((page) => page.mine || []));
  const reason = pages[0]?.reason;

  return (
    <div className="sm:px-2">
      {newPosts.pending ? (
        <button
          type="button"
          onClick={newPosts.show}
          className="fixed left-1/2 top-[calc(4rem+env(safe-area-inset-top,0px))] z-40 -translate-x-1/2 rounded-full bg-ember px-4 py-2 text-xs font-semibold text-primary-foreground shadow-lg active:scale-95"
        >
          ↑ Nouveau bois
        </button>
      ) : null}
      <h1 className="sr-only">Accueil</h1>
      <Hint id="identite" className="mx-4 mt-3 sm:mx-2">Chill, c’est ton nom. Mesquin, c’est ton pseudo anonyme. Tu choisis en publiant.</Hint>
      <button
        type="button"
        onClick={() => openCompose("discussion")}
        className="mx-4 mt-3 flex min-h-14 w-[calc(100%-2rem)] items-center gap-3 rounded-xl bg-secondary px-4 text-left sm:mx-2 sm:w-[calc(100%-1rem)]"
      >
        <PenLine className="h-5 w-5 shrink-0 text-ember" strokeWidth={1.75} />
        <span className="text-base text-muted-foreground">Quoi de neuf dans le bois ?</span>
      </button>

      <div className="mt-1 flex items-center border-b border-border px-4 sm:px-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`min-h-11 shrink-0 border-b-2 px-2 text-sm ${
              filter === item.id ? "border-ember font-semibold text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={showKinds}
          aria-label="Filtrer par type"
          onClick={() => setShowKinds((value) => !value)}
          className={`ml-auto grid h-11 w-11 place-items-center rounded-lg ${kind ? "text-ember" : "text-muted-foreground"}`}
        >
          <SlidersHorizontal className="h-5 w-5" strokeWidth={1.75} />
        </button>
      </div>

      {showKinds || kind ? (
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-2 sm:px-2">
          {RUBRIQUES.map((item) => (
            <button
              key={item.id || "tout"}
              type="button"
              aria-pressed={kind === item.id}
              onClick={() => setKind(item.id)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm ${
                kind === item.id ? "border-ember bg-ember/15 text-ember" : "border-border text-muted-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {isLoading ? (
        <div className="space-y-3 px-4 sm:px-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-32 animate-pulse rounded-2xl border border-border bg-card/40" />
          ))}
        </div>
      ) : posts.length ? (
        <div className="space-y-3 pb-4 sm:space-y-4">
          {posts.map((post, index) => (
            <Fragment key={post.id}>
              <PostCard
                post={post}
                myReaction={reactions[post.id] ?? null}
                myVote={votes[post.id] ?? null}
                mine={mineIds.has(post.id)}
                onChanged={refetch}
              />
              {index === Math.min(2, posts.length - 1) && !kind ? <LiveTribunal /> : null}
            </Fragment>
          ))}
          {hasNextPage ? (
            <div className="px-4 text-center">
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="h-10 rounded-xl border border-border px-5 text-sm font-medium text-muted-foreground hover:bg-secondary"
              >
                {isFetchingNextPage ? "Chargement…" : "Voir plus de bois"}
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="px-4 sm:px-2">
          <EmptyState
            icon={PenLine}
            title={reason === "no_follows" ? "Tu ne suis encore personne" : "Le bois est calme"}
            description={
              reason === "no_follows"
                ? "Suis des identités Chill depuis leurs publications pour retrouver leurs posts ici."
                : "Ouvre le premier sujet du campus : une question, une confession, un sondage."
            }
            action={
              <button
                type="button"
                onClick={() => openCompose()}
                className="h-11 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
              >
                Publier quelque chose
              </button>
            }
          />
        </div>
      )}

    </div>
  );
}
