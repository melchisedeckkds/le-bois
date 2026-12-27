import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bookmark, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import EmptyState from "@/components/EmptyState";
import { KIND_LABELS } from "@/lib/constants";
import { listFavorites, toggleFavorite } from "@/lib/fn/posts";

export const Route = createFileRoute("/_authed/moi/favoris")({
  component: FavoritesPage,
  head: () => ({ meta: [{ title: "Mes favoris — LE BOIS" }] }),
});

function FavoritesPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["favorites"], queryFn: () => listFavorites() });
  const items = data?.items || [];

  const remove = useMutation({
    mutationFn: (row) => toggleFavorite({ data: { targetType: row.target_type, targetId: row.target_id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
      queryClient.invalidateQueries({ queryKey: ["counts"] });
      toast.success("Retiré des favoris.");
    },
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  return (
    <div className="sm:px-2">
      <header className="flex items-center gap-2 px-4 pb-4 pt-5 sm:px-2">
        <Link to="/moi" aria-label="Retour" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">Moi</p>
          <h1 className="font-heading text-2xl font-bold">Mes favoris</h1>
        </div>
      </header>
      <div className="px-4 pb-6 sm:px-2">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((row) => <div key={row} className="h-16 animate-pulse rounded-xl border border-border bg-card/40" />)}
          </div>
        ) : items.length ? (
          <ul className="space-y-2">
            {items.map((row) => (
              <li key={row.id} className="flex items-center gap-2 rounded-xl border border-border bg-card/40 p-3">
                <Link
                  to="/p/$postId"
                  params={{ postId: row.target_type === "post" ? row.target_id : row.target_id }}
                  className="min-w-0 flex-1"
                >
                  <p className="line-clamp-2 text-sm">{row.label}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.sublabel} · {KIND_LABELS[row.kind] || row.kind} ·{" "}
                    {formatDistanceToNow(new Date(row.created_date), { addSuffix: true, locale: fr })}
                  </p>
                </Link>
                <button
                  type="button"
                  aria-label="Retirer des favoris"
                  onClick={() => remove.mutate(row)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Bookmark} title="Aucun favori" description="Touche « ⋯ » sur une publication pour la garder ici." action={<Link to="/bois" className="inline-flex h-11 items-center rounded-xl bg-ember px-4 text-sm font-semibold text-primary-foreground">Voir le fil</Link>} />
        )}
      </div>
    </div>
  );
}
