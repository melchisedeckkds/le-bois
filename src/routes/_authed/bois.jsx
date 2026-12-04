import { useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { PenLine, Plus, Scale } from "lucide-react";
import Composer from "@/components/Composer";
import EmptyState from "@/components/EmptyState";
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
  const [composerOpen, setComposerOpen] = useState(false);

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
      <header className="px-4 pb-3 pt-5 sm:px-2">
        <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Bois du jour</p>
        <h1 className="mt-1 font-heading text-2xl font-bold">Le Bois</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ce qui se passe sur le campus, à visage découvert ou sous ton masque.
        </p>
      </header>

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2 sm:px-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === item.id ? "bg-ember text-primary-foreground" : "border border-border text-muted-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 pb-3 sm:px-2">
        {RUBRIQUES.map((item) => (
          <button
            key={item.id || "tout"}
            type="button"
            onClick={() => setKind(item.id)}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
              kind === item.id ? "border-copper/60 bg-copper/10 text-copper" : "border-border text-muted-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
        <Link
          to="/tribunaux"
          className="flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground"
        >
          <Scale className="h-3 w-3" /> Tribunaux
        </Link>
      </div>

      <button
        type="button"
        onClick={() => setComposerOpen(true)}
        className="mx-4 mb-3 flex w-[calc(100%-2rem)] items-center gap-3 rounded-xl border border-border bg-card/50 px-4 py-3 text-left sm:mx-2 sm:w-[calc(100%-1rem)]"
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-ember/15 text-ember">
          <PenLine className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <span className="text-sm text-muted-foreground">Qu’est-ce qui se passe dans le bois ?</span>
      </button>

      {isLoading ? (
        <div className="space-y-3 px-4 sm:px-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-32 animate-pulse rounded-2xl border border-border bg-card/40" />
          ))}
        </div>
      ) : posts.length ? (
        <div className="space-y-3 pb-4 sm:space-y-4">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              myReaction={reactions[post.id] ?? null}
              myVote={votes[post.id] ?? null}
              mine={mineIds.has(post.id)}
              onChanged={refetch}
            />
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
                onClick={() => setComposerOpen(true)}
                className="h-10 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
              >
                Écrire le premier post
              </button>
            }
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => setComposerOpen(true)}
        aria-label="Nouvelle publication"
        className="fixed bottom-20 right-4 z-20 grid h-14 w-14 place-items-center rounded-full bg-ember text-primary-foreground shadow-lg shadow-black/40 lg:hidden"
      >
        <Plus className="h-6 w-6" strokeWidth={2} />
      </button>

      <Composer open={composerOpen} onOpenChange={setComposerOpen} />
    </div>
  );
}
