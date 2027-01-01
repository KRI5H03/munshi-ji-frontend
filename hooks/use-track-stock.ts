import { useQuery } from "@tanstack/react-query";
import { useFirmId } from "@/hooks/use-firm-id";
import { getProfile } from "@/lib/api/business";
import { keys } from "@/lib/query";

/**
 * Firm settings "Track stock". True only once the firm is loaded and it is ON, so a firm that
 * keeps no stock never sees a stock number flash by. The server applies the rule by itself.
 */
export function useTrackStock(): boolean {
  const firmId = useFirmId();
  const { data } = useQuery({
    queryKey: keys.profile(firmId ?? ""),
    queryFn: ({ signal }) => getProfile(signal),
    enabled: Boolean(firmId),
    staleTime: 5 * 60_000,
  });
  return data?.trackStock === true;
}
