import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Flame, Mailbox, Scale, Users } from "lucide-react";
import { openCompose } from "@/lib/compose";
import { exploreBoxes, listMyBoxes } from "@/lib/fn/boxes";
import { listCoins } from "@/lib/fn/coins";
import { listFeed } from "@/lib/fn/posts";
import { listTribunals } from "@/lib/fn/tribunals";

export const Route = createFileRoute("/_authed/decouvrir")({
  component: DiscoverPage,
  head: () => ({ meta: [{ title: "Découvrir — LE BOIS" }] }),
});

const action = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 font-heading text-sm font-semibold";

/** Une rubrique : ce que c'est, un aperçu (réel, sinon un exemple annoncé comme tel), une action. */
function Block({ icon: Icon, title, hint, to, children }) {
  return (
    <section className="rounded-2xl bg-card p-4">
      <Link to={to} className="flex min-h-11 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember/15 text-ember">
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          <span className="block text-sm text-muted-foreground">{hint}</span>
        </span>
        <ChevronRight className="h-5 w-5 text-muted-foreground" />
      </Link>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Example = ({ children }) => (
  <p className="rounded-xl bg-secondary p-3 text-sm">
    <span className="mr-2 text-xs uppercase tracking-wider text-muted-foreground">Exemple</span>
    {children}
  </p>
);

function DiscoverPage() {
  const coins = useQuery({ queryKey: ["coins"], queryFn: () => listCoins({ data: {} }) });
  const tribunals = useQuery({ queryKey: ["tribunaux"], queryFn: () => listTribunals({ data: {} }) });
  const boxes = useQuery({ queryKey: ["box", "explore", ""], queryFn: () => exploreBoxes({ data: { category: "" } }) });
  const mine = useQuery({ queryKey: ["box", "mine"], queryFn: () => listMyBoxes(), retry: false });
  const hot = useQuery({ queryKey: ["feed", "chaud", "", "discover"], queryFn: () => listFeed({ data: { filter: "chaud", limit: 3, cursor: "" } }) });

  const groups = (coins.data?.discover || []).slice(0, 2);
  const tribunal = tribunals.data?.open?.[0];
  const box = boxes.data?.items?.[0];
  const hasBox = Boolean(mine.data?.items?.length);
  const posts = (hot.data?.items || []).filter((post) => post.body).slice(0, 3);

  return (
    <div className="space-y-3 px-4 py-4 sm:px-2">
      <h1 className="font-heading text-2xl font-bold">Découvrir</h1>

      <Block icon={Users} title="Les Coins" hint="Communautés : rejoins un groupe" to="/coins">
        {groups.length ? (
          <ul className="space-y-2">
            {groups.map((group) => (
              <li key={group.id}>
                <Link to="/coins/$groupId" params={{ groupId: group.id }} className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-secondary px-3">
                  <span className="truncate text-sm font-semibold">{group.name}</span>
                  <span className="shrink-0 text-sm text-ember">Voir</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Example>« Révisions IFA » : un groupe où l’on s’entraide avant les partiels.</Example>
        )}
      </Block>

      <Block icon={Scale} title="Tribunaux" hint="Débats : donne ton avis" to="/tribunaux">
        {tribunal ? (
          <Link to="/tribunaux/$tribunalId" params={{ tribunalId: tribunal.id }} className="block rounded-xl bg-secondary p-3">
            <span className="block text-sm font-semibold">{tribunal.title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{tribunal.side_a} ou {tribunal.side_b} ?</span>
          </Link>
        ) : (
          <>
            <Example>« Les cours à 7 h » : Pour ou Contre ?</Example>
            <button type="button" onClick={() => openCompose("tribunal")} className={`${action} mt-3 bg-ember text-primary-foreground`}>Lancer un débat</button>
          </>
        )}
      </Block>

      <Block icon={Mailbox} title="Boîtes à Bois" hint="Messages anonymes : reçois des messages" to="/boites">
        {box ? (
          <Link to="/b/$slug" params={{ slug: box.slug }} className="block rounded-xl bg-secondary p-3">
            <span className="block truncate text-sm font-semibold">{box.title}</span>
            <span className="block text-sm text-muted-foreground">@{box.owner.handle} · écris-lui en anonyme</span>
          </Link>
        ) : (
          <Example>« Tu expliques super bien, merci. » Tu reçois, puis tu réponds si tu veux.</Example>
        )}
        <Link to="/moi/boites" className={`${action} mt-3 bg-ember text-primary-foreground`}>{hasBox ? "Ouvrir ma boîte" : "Créer ma boîte"}</Link>
      </Block>

      {posts.length ? (
        <section className="rounded-2xl bg-card p-4">
          <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
            <Flame className="h-5 w-5 text-ember" /> Ça chauffe
          </h2>
          <ul>
            {posts.map((post) => (
              <li key={post.id} className="border-b border-border last:border-0">
                <Link to="/p/$postId" params={{ postId: post.id }} className="block py-3">
                  <span className="line-clamp-2 text-sm">{post.body}</span>
                  <span className="text-xs text-muted-foreground">{post.comment_count || 0} réponse(s)</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
