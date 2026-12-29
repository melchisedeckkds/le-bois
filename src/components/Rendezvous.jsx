import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listFeed } from "@/lib/fn/posts";

// Rendez-vous éditoriaux : affichés dans l'application seulement, jamais envoyés en push.
function moment(hour) {
  if (hour >= 5 && hour < 12) return ["Le Réveil du Bois ☀️", "Ce qui a chauffé ces derniers jours."];
  if (hour >= 12 && hour < 18) return ["Ça chauffe 🔥", "Les discussions les plus actives du moment."];
  return ["Le Débrief 🌙", "De quoi rattraper ce que tu as manqué."];
}

export default function Rendezvous() {
  const { data } = useQuery({
    queryKey: ["rendezvous"],
    queryFn: () => listFeed({ data: { filter: "chaud", limit: 10, cursor: "" } }),
    staleTime: 5 * 60000,
  });
  const posts = (data?.items || [])
    .filter((post) => post.body && post.kind !== "boite" && (post.comment_count > 0 || post.reaction_total > 0))
    .slice(0, 3);
  if (!posts.length) return null;
  const [title, subtitle] = moment(new Date().getHours());

  return (
    <section className="mb-4 rounded-2xl border border-border bg-card/50 p-4">
      <h2 className="font-heading text-sm font-semibold">{title}</h2>
      <p className="text-xs text-muted-foreground">{subtitle}</p>
      <ul className="mt-2 divide-y divide-border">
        {posts.map((post) => (
          <li key={post.id}>
            <Link to="/p/$postId" params={{ postId: post.id }} className="block py-2">
              <span className="line-clamp-2 text-sm">{post.body}</span>
              <span className="text-xs text-muted-foreground">
                {post.comment_count || 0} commentaire{post.comment_count > 1 ? "s" : ""} · {post.reaction_total || 0} réaction{post.reaction_total > 1 ? "s" : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
