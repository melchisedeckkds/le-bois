import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { startDirect } from "@/lib/fn/messages";
import { searchChill } from "@/lib/fn/posts";

/** Suggestions de personnes (identités Chill uniquement, décidé par le serveur) pour démarrer une conversation. */
export default function PeopleSearch({ term }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const q = term.trim().replace(/^@+/, "").toLowerCase();
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const people = useQuery({
    queryKey: ["chill-search", debounced],
    queryFn: () => searchChill({ data: { q: debounced } }),
    enabled: /^[a-z0-9_]{2,20}$/.test(debounced),
    staleTime: 60_000,
  });
  const write = useMutation({
    mutationFn: (handle) => startDirect({ data: { handle } }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["coins"] });
      navigate({ to: "/coins/messages/$conversationId", params: { conversationId: result.conversationId } });
    },
    onError: (error) => toast.error(error?.message || "Impossible d’écrire à cette personne."),
  });

  if (debounced.length < 2 || debounced !== q) return null;
  const items = [...(people.data?.items || [])];
  if (people.isLoading) return <p className="py-2 text-sm text-muted-foreground">Recherche…</p>;
  if (!items.some((user) => user.handle === debounced) && /^[a-z0-9_]{3,20}$/.test(debounced)) {
    // un compte qui refuse les tags n'apparaît pas dans les suggestions, mais reste joignable par son pseudo exact
    items.push({ handle: debounced, name: "Pseudo exact" });
  }
  if (!items.length) return <p className="py-2 text-sm text-muted-foreground">Personne avec ce pseudo.</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((user) => (
        <li key={user.handle} className="flex items-center justify-between gap-3 py-2">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{user.name}</span>
            <span className="block truncate text-sm text-muted-foreground">@{user.handle}</span>
          </span>
          <button type="button" disabled={write.isPending} onClick={() => write.mutate(user.handle)} className="h-11 shrink-0 rounded-xl border border-border px-4 text-sm font-semibold">
            Écrire
          </button>
        </li>
      ))}
    </ul>
  );
}
