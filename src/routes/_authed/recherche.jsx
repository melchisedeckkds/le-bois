import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import GroupCard from "@/components/coins/GroupCard";
import PostCard from "@/components/PostCard";
import PeopleSearch from "@/components/PeopleSearch";
import { searchAll } from "@/lib/fn/posts";

export const Route = createFileRoute("/_authed/recherche")({
  component: SearchPage,
  head: () => ({ meta: [{ title: "Recherche — LE BOIS" }] }),
});

function SearchPage() {
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");

  const { data, isFetching } = useQuery({
    queryKey: ["search", query],
    queryFn: () => searchAll({ data: { q: query } }),
    enabled: query.length >= 2,
  });

  const posts = data?.posts || [];
  const groups = data?.groups || [];
  const empty = query.length >= 2 && !isFetching && !posts.length && !groups.length;

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">Recherche</p>
        <h1 className="mt-1 font-heading text-2xl font-bold">Chercher dans le bois</h1>
      </header>

      <form
        className="mx-4 flex items-center gap-2 sm:mx-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(term.trim());
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Un sujet, un pseudo, un coin…"
            className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-base outline-none focus:border-ember"
          />
        </div>
        <button
          type="submit"
          className="h-11 shrink-0 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
        >
          Chercher
        </button>
      </form>

      <div className="px-4 pb-6 pt-4 sm:px-2">
        {query.length >= 2 ? (
          <section className="mb-4">
            <h2 className="font-heading text-sm font-semibold text-muted-foreground">Personnes</h2>
            <PeopleSearch term={query} />
          </section>
        ) : null}
        {query.length < 2 ? (
          <EmptyState
            icon={Search}
            title="Deux lettres suffisent"
            description="Cherche un sujet, un pseudo Chill ou le nom d’un coin du campus."
          />
        ) : isFetching ? (
          <div className="space-y-3">
            {[0, 1, 2].map((row) => (
              <div key={row} className="h-28 animate-pulse rounded-2xl border border-border bg-card/40" />
            ))}
          </div>
        ) : empty ? (
          <EmptyState
            icon={Search}
            title="Aucune publication ni Coin sur ce mot"
            description={`Aucun résultat pour « ${query} ». Essaie un autre mot.`}
          />
        ) : (
          <div className="space-y-6">
            {groups.length ? (
              <section>
                <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Coins
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {groups.map((group) => (
                    <GroupCard key={group.id} group={group} />
                  ))}
                </div>
              </section>
            ) : null}

            {posts.length ? (
              <section>
                <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Publications
                </h2>
                <div className="space-y-3">
                  {posts.map((post) => (
                    <PostCard key={post.id} post={post} />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
