import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { votePoll } from "@/lib/fn/posts";

export default function PollBlock({ post, myVote, onVoted }) {
  const options = post.poll_options || [];
  const total = options.reduce((sum, option) => sum + (option.count || 0), 0);
  const voted = myVote !== null && myVote !== undefined;

  const mutation = useMutation({
    mutationFn: (index) => votePoll({ data: { postId: post.id, optionIndex: index } }),
    onSuccess: () => {
      toast.success("Vote enregistré.");
      onVoted?.();
    },
    onError: (error) => toast.error(error?.message || "Vote impossible."),
  });

  return (
    <div className="mt-3 space-y-2">
      {options.map((option, index) => {
        const pct = total ? Math.round(((option.count || 0) / total) * 100) : 0;
        if (voted) {
          return (
            <div key={`${option.label}-${index}`} className="relative overflow-hidden rounded-lg border border-border">
              <div
                className={`absolute inset-y-0 left-0 ${index === myVote ? "bg-ember/25" : "bg-secondary"}`}
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center justify-between px-3 py-2 text-sm">
                <span className={index === myVote ? "font-semibold" : ""}>{option.label}</span>
                <span className="text-muted-foreground">{pct}%</span>
              </div>
            </div>
          );
        }
        return (
          <button
            key={`${option.label}-${index}`}
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(index)}
            className="w-full rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:border-ember/60 hover:bg-secondary/40 disabled:opacity-60"
          >
            {option.label}
          </button>
        );
      })}
      <p className="text-xs text-muted-foreground">
        {total} vote{total === 1 ? "" : "s"} · {voted ? "tu as voté, résultats visibles" : "résultats après ton vote"}
      </p>
    </div>
  );
}
