"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/kit";
import { errorMessage } from "@/lib/api/client";
import { updateProfile } from "@/lib/api/business";
import { keys } from "@/lib/query";
import type { Business } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The "Track stock" switch. Saves at once; only the owner can change it. */
export function TrackStockCard({ firmId, firm, canEdit }: { firmId: string; firm: Business; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const on = firm.trackStock;
  const save = useMutation({
    mutationFn: (trackStock: boolean) => updateProfile({ trackStock }),
    onSuccess: (business) => {
      queryClient.setQueryData(keys.profile(firmId), business);
      void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
      toast.success(business.trackStock ? "Track stock is on. Check the stock of each item." : "Track stock is off");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Card className="flex items-start justify-between gap-6">
      <div>
        <h2 id="track-stock" className="text-xl font-bold">
          Track stock
        </h2>
        <p id="track-stock-text" className="mt-1 text-muted-foreground">
          {on
            ? "Sales take pieces out of stock and purchases add them. A sale with too little stock is refused."
            : "Off: bills save without checking or changing stock, and stock is hidden everywhere. Turning it on brings back the old counts; correct them with Adjust stock."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="track-stock"
        aria-describedby="track-stock-text"
        disabled={!canEdit || save.isPending}
        onClick={() => save.mutate(!on)}
        className={cn(
          "relative mt-1 h-8 w-14 shrink-0 rounded-full border outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
          on ? "border-primary bg-primary" : "border-input bg-muted",
        )}
      >
        <span className={cn("absolute top-1 left-1 size-5.5 rounded-full bg-white shadow transition-transform", on && "translate-x-6")} />
      </button>
    </Card>
  );
}
