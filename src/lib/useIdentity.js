import { useQuery, useQueryClient } from "@tanstack/react-query";
import { bootstrapIdentity } from "@/lib/fn/identity";
import { sessionMarker } from "@/lib/session";

export function useIdentity({ enabled = true } = {}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["identity"],
    queryFn: () => bootstrapIdentity({ data: { marker: sessionMarker() } }),
    staleTime: Infinity,
    retry: false,
    enabled,
  });

  return {
    profile: query.data?.profile ?? null,
    history: query.data?.history ?? [],
    isLoading: query.isPending,
    error: query.error,
    refresh: async () => {
      await query.refetch();
      queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  };
}
