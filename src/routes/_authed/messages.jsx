import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Users } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import Hint from "@/components/Hint";
import PeopleSearch from "@/components/PeopleSearch";
import { shortTime, UnreadPill } from "@/components/coins/GroupCard";
import { listCoins } from "@/lib/fn/coins";

export const Route = createFileRoute("/_authed/messages")({
  component: MessagesPage,
  head: () => ({ meta: [{ title: "Messages — LE BOIS" }] }),
});

const TABS = [["all", "Tout"], ["direct", "Privés"], ["coin", "Coins"]];

function MessagesPage() {
  const [tab, setTab] = useState("all");
  const [term, setTerm] = useState("");
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["coins"], queryFn: () => listCoins({ data: {} }), refetchInterval: 30000 });

  const direct = (data?.conversations || []).map((c) => ({
    key: c.id, type: "direct", title: `@${c.title}`, at: c.last_at, unread: c.unread, muted: c.muted, request: c.incoming,
    preview: c.incoming ? "Demande de conversation" : c.last_preview || "Aucun message",
    link: { to: "/coins/messages/$conversationId", params: { conversationId: c.id } },
  }));
  const groups = (data?.myGroups || []).map((g) => ({
    key: g.id, type: "coin", title: g.name, at: g.last_at, unread: g.unread, muted: g.muted,
    preview: g.membership === "pending" ? "Demande envoyée" : g.last_preview || "Personne n’a encore parlé",
    link: { to: "/coins/$groupId", params: { groupId: g.id } },
  }));
  const rows = [...direct, ...groups]
    .filter((row) => tab === "all" || row.type === tab)
    .sort((a, b) => Number(Boolean(b.request)) - Number(Boolean(a.request)) || new Date(b.at || 0) - new Date(a.at || 0));

  return (
    <div className="px-4 py-4 sm:px-2">
      <h1 className="font-heading text-2xl font-bold">Messages</h1>
      <Hint id="messages" className="mt-3">Tes messages privés et les discussions de tes Coins sont réunis ici.</Hint>
      <input
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        aria-label="Écrire à quelqu’un : tape son pseudo"
        placeholder="Écrire à quelqu’un : tape son pseudo"
        className="mt-3 h-12 w-full rounded-xl bg-secondary px-4 text-base outline-none"
      />
      <PeopleSearch term={term} />

      <div className="mt-2 flex border-b border-border">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 border-b-2 px-3 text-sm ${tab === id ? "border-ember font-semibold" : "border-transparent text-muted-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3 pt-3" aria-busy="true" aria-label="Chargement">
          {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-card" />)}
        </div>
      ) : isError ? (
        <div className="py-10 text-center">
          <p className="text-sm">Impossible de charger tes messages.</p>
          <button type="button" onClick={() => refetch()} className="mt-3 h-11 rounded-xl border border-border px-4 text-sm">Réessayer</button>
        </div>
      ) : rows.length ? (
        <ul>
          {rows.map((row) => (
            <li key={row.key}>
              <Link {...row.link} className="flex min-h-16 items-center gap-3 border-b border-border py-2">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-secondary text-ember">
                  {row.type === "coin" ? <Users className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate text-base ${row.unread ? "font-bold" : "font-semibold"}`}>{row.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{row.at ? shortTime(row.at) : ""}</span>
                  </span>
                  <span className={`block truncate text-sm ${row.request ? "text-ember" : "text-muted-foreground"}`}>{row.preview}</span>
                </span>
                {row.unread ? <UnreadPill count={row.unread} muted={row.muted} /> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="pt-4">
          <EmptyState
            icon={tab === "coin" ? Users : MessageCircle}
            title={tab === "coin" ? "Aucun Coin pour l’instant" : "Aucune conversation"}
            description={tab === "coin" ? "Rejoins un groupe qui t’intéresse." : "Tape un pseudo ci-dessus pour écrire à quelqu’un."}
            action={
              tab === "direct" ? null : (
                <Link to="/coins" className="inline-flex h-11 items-center rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground">
                  Découvrir les Coins
                </Link>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
