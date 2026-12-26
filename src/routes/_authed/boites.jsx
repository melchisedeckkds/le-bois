import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Mailbox } from "lucide-react";
import { ErrorState, Skeleton, ghostButton, inputClass } from "@/components/boxes/Parts";
import EmptyState from "@/components/EmptyState";
import PersonaAvatar from "@/components/PersonaAvatar";
import { BOX_CATEGORIES, categoryOf } from "@/lib/boxes";
import { exploreBoxes } from "@/lib/fn/boxes";

export const Route = createFileRoute("/_authed/boites")({
  component: ExplorePage,
  head: () => ({ meta: [{ title: "Boîtes à bois — LE BOIS" }] }),
});

function ExplorePage() {
  const [category, setCategory] = useState("");
  const query = useQuery({ queryKey: ["box", "explore", category], queryFn: () => exploreBoxes({ data: { category } }) });
  const items = query.data?.items || [];
  return (
    <div className="px-4 py-5 sm:px-2">
      <div className="flex items-start justify-between gap-3">
        <h1 className="font-heading text-2xl font-bold">Boîtes à bois</h1>
        <Link to="/moi/boites" className={ghostButton}>Ma boîte</Link>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Les boîtes publiques. Tu y écris et discutes sous masque.</p>
      <select aria-label="Catégorie" value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputClass} mt-3`}>
        <option value="">Toutes les catégories</option>
        {BOX_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      <div className="mt-4 space-y-3">
        {query.isPending ? (
          <Skeleton />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length ? (
          items.map((box) => (
            <Link key={box.id} to="/b/$slug" params={{ slug: box.slug }} className="flex items-start gap-3 rounded-2xl border border-border bg-card/50 p-4">
              <PersonaAvatar identity={{ kind: "chill", ...box.owner }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-heading text-sm font-semibold">{box.title}</span>
                <span className="block text-xs text-muted-foreground">@{box.owner.handle} · {categoryOf(box.category).label}</span>
                {box.description ? <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{box.description}</span> : null}
              </span>
            </Link>
          ))
        ) : (
          <EmptyState icon={Mailbox} title="Aucune boîte publique" description="Crée la première depuis « Ma boîte à bois »." />
        )}
      </div>
    </div>
  );
}
