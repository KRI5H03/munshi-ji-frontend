import type { QueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query";

/** After any payment change: party pages, the Customers list (owed), purchases (paid) and Summary are out of date. */
export function refreshAfterPayment(queryClient: QueryClient, firmId: string) {
  void queryClient.invalidateQueries({ queryKey: keys.accounts(firmId) });
  void queryClient.invalidateQueries({ queryKey: keys.contacts(firmId) });
  void queryClient.invalidateQueries({ queryKey: keys.purchases(firmId) });
  void queryClient.invalidateQueries({ queryKey: keys.summary(firmId) });
}
