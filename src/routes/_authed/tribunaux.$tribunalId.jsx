import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Scale, Vote } from "lucide-react";
import { toast } from "sonner";
import PersonaAvatar from "@/components/PersonaAvatar";
import ShareLinkButton from "@/components/ShareLinkButton";
import ArgumentComposer from "@/components/tribunaux/ArgumentComposer";
import { castTribunalVote, getTribunal } from "@/lib/fn/tribunalActions";

export const Route = createFileRoute("/_authed/tribunaux/$tribunalId")({
  component: TribunalPage,
  head: () => ({ meta: [{ title: "Tribunal — LE BOIS" }] }),
});

function SideArguments({ side, label, tone, argumentsList }) {
  const rows = argumentsList.filter((argument) => argument.side === side);
  return (
    <div className={`rounded-2xl border p-4 ${tone}`}>
      <h3 className="font-heading text-sm font-semibold">{label}</h3>
      {rows.length ? (
        <ul className="mt-3 space-y-3">
          {rows.map((argument) => {
            const who = {
              kind: argument.author_kind,
              handle: argument.author_handle,
              name: argument.author_name || argument.author_handle,
              avatar: argument.author_avatar,
            };
            return (
              <li key={argument.id} className="flex items-start gap-2.5">
                <PersonaAvatar identity={who} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-muted-foreground">
                    {argument.author_kind === "mesquin" ? argument.author_handle : `@${argument.author_handle}`}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed">{argument.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">Aucune plaidoirie de ce côté.</p>
      )}
    </div>
  );
}

function TribunalPage() {
  const { tribunalId } = Route.useParams();
  const query = useQuery({
    queryKey: ["tribunal", tribunalId],
    queryFn: () => getTribunal({ data: { id: tribunalId } }),
  });

  const vote = useMutation({
    mutationFn: (side) => castTribunalVote({ data: { tribunalId, side } }),
    onSuccess: () => {
      toast.success("Vote enregistré.");
      query.refetch();
    },
    onError: (error) => toast.error(error?.message || "Vote impossible."),
  });

  if (query.isLoading) {
    return <div className="mx-4 mt-6 h-64 animate-pulse rounded-2xl border border-border bg-card/40" />;
  }

  if (query.isError || !query.data?.tribunal) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="font-heading text-lg">Ce tribunal n’existe plus.</p>
        <Link to="/tribunaux" className="mt-4 inline-flex text-sm text-ember">
          Retour aux tribunaux
        </Link>
      </div>
    );
  }

  const { tribunal, arguments: argumentsList = [], myVote, results } = query.data;
  const closed = tribunal.status === "closed";
  const total = results?.total || 0;
  const percentA = total ? Math.round((results.A / total) * 100) : 0;

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-0">
        <Link to="/tribunaux" aria-label="Retour" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-heading text-lg font-semibold">Le tribunal</h1>
        <ShareLinkButton type="tribunal" id={tribunalId} />
      </div>

      <div className="mx-4 rounded-2xl border border-border bg-card/50 p-4 sm:mx-0">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-heading text-lg font-bold leading-snug">{tribunal.title}</h2>
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            {closed ? "Clos" : "Ouvert"}
          </span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{tribunal.question}</p>
        {tribunal.description ? (
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{tribunal.description}</p>
        ) : null}
        <p className="mt-3 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          Ouvert par {tribunal.creator_kind === "mesquin" ? tribunal.creator_handle : `@${tribunal.creator_handle}`}
        </p>
      </div>

      <div className="mx-4 mt-4 sm:mx-0">
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { side: "A", label: tribunal.side_a, tone: "border-sky-400/40 bg-sky-400/5" },
            { side: "B", label: tribunal.side_b, tone: "border-pink-400/40 bg-pink-400/5" },
          ].map((item) => (
            <button
              key={item.side}
              type="button"
              disabled={closed || !!myVote || vote.isPending}
              onClick={() => vote.mutate(item.side)}
              className={`flex min-h-16 flex-col justify-center rounded-2xl border px-4 py-3 text-left transition-colors disabled:cursor-default ${item.tone} ${
                myVote === item.side ? "ring-2 ring-ember/60" : ""
              }`}
            >
              <span className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Camp {item.side}</span>
              <span className="font-heading text-sm font-semibold">{item.label}</span>
              <span className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Vote className="h-3 w-3" strokeWidth={1.75} />
                {myVote ? (myVote === item.side ? "Ton vote" : "Voté") : "Voter"}
              </span>
            </button>
          ))}
        </div>

        {results ? (
          <div className="mt-4 rounded-2xl border border-border bg-card/50 p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Scale className="h-3.5 w-3.5" strokeWidth={1.75} /> {total} vote{total === 1 ? "" : "s"}
              </span>
              <span>
                {results.A} — {results.B}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-sky-400" style={{ width: `${percentA}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {percentA}% pour {tribunal.side_a} · {100 - percentA}% pour {tribunal.side_b}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Les résultats apparaissent dès que tu as voté.
          </p>
        )}
      </div>

      <div className="mx-4 mt-4 grid gap-3 sm:mx-0">
        <SideArguments
          side="A"
          label={tribunal.side_a}
          tone="border-sky-400/30 bg-sky-400/5"
          argumentsList={argumentsList}
        />
        <SideArguments
          side="B"
          label={tribunal.side_b}
          tone="border-pink-400/30 bg-pink-400/5"
          argumentsList={argumentsList}
        />
      </div>

      {!closed ? (
        <div className="mx-4 mt-4 sm:mx-0">
          <ArgumentComposer tribunal={tribunal} onPosted={() => query.refetch()} />
        </div>
      ) : null}
    </div>
  );
}
