import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Scale } from "lucide-react";
import { listTribunals } from "@/lib/fn/tribunals";

/** Un seul débat en cours, inséré dans le fil. Rien s'il n'y en a pas : aucune fausse donnée. */
export default function LiveTribunal() {
  const { data } = useQuery({ queryKey: ["tribunaux"], queryFn: () => listTribunals({ data: {} }) });
  const tribunal = data?.open?.[0];
  if (!tribunal) return null;
  return (
    <Link to="/tribunaux/$tribunalId" params={{ tribunalId: tribunal.id }} className="mx-4 block rounded-2xl bg-card p-4 sm:mx-0">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Scale className="h-4 w-4 text-ember" /> Débat en cours · donne ton avis
      </span>
      <span className="mt-1 block font-heading text-base font-semibold">{tribunal.title}</span>
      <span className="mt-2 grid grid-cols-2 gap-2 text-center text-sm">
        <span className="truncate rounded-lg bg-secondary px-2 py-2">{tribunal.side_a}</span>
        <span className="truncate rounded-lg bg-secondary px-2 py-2">{tribunal.side_b}</span>
      </span>
    </Link>
  );
}
