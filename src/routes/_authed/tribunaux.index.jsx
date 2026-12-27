import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Scale } from "lucide-react";
import CreateTribunalDialog from "@/components/tribunaux/CreateTribunalDialog";
import EmptyState from "@/components/EmptyState";
import TribunalCard from "@/components/tribunaux/TribunalCard";
import { listTribunals } from "@/lib/fn/tribunals";

export const Route = createFileRoute("/_authed/tribunaux/")({
  component: TribunalsPage,
  head: () => ({ meta: [{ title: "Tribunaux — LE BOIS" }] }),
});

function TribunalsPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["tribunaux"],
    queryFn: () => listTribunals({ data: {} }),
  });

  const open = data?.open || [];
  const closed = data?.closed || [];

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <h1 className="font-heading text-2xl font-bold">Tribunaux</h1>
        <p className="mt-1 text-sm text-muted-foreground">Débats : choisis un camp et donne ton avis. On débat l’idée, jamais la personne.</p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="mt-4 flex h-11 items-center gap-2 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
        >
          <Plus className="h-4 w-4" strokeWidth={2} /> Lancer un débat
        </button>
      </header>

      {isLoading ? (
        <div className="space-y-3 px-4 sm:px-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-32 animate-pulse rounded-2xl border border-border bg-card/40" />
          ))}
        </div>
      ) : (
        <div className="space-y-6 px-4 pb-6 sm:px-2">
          <section>
            <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              En cours
            </h2>
            {open.length ? (
              <div className="space-y-3">
                {open.map((tribunal) => (
                  <TribunalCard key={tribunal.id} tribunal={tribunal} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Scale}
                title="Aucun débat ouvert"
                description="Lance le premier sujet qui divise le campus."
                action={
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="h-11 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
                  >
                    Lancer un débat
                  </button>
                }
              />
            )}
          </section>

          {closed.length ? (
            <section>
              <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Jugés
              </h2>
              <div className="space-y-3">
                {closed.map((tribunal) => (
                  <TribunalCard key={tribunal.id} tribunal={tribunal} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}

      <CreateTribunalDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
