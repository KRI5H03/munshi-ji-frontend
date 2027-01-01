"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Printer } from "lucide-react";
import { toast } from "sonner";
import { Card, btnOutline } from "@/components/ui/kit";
import { ListMessage } from "@/components/ui/list-states";
import { useFirmId } from "@/hooks/use-firm-id";
import { getProfile } from "@/lib/api/business";
import { errorMessage } from "@/lib/api/client";
import { keys } from "@/lib/query";
import { currentBusiness, useSession } from "@/lib/session";
import { firmLines } from "@/lib/statement";

export const th = "px-3 py-1.5 font-semibold";
export const thNum = `${th} text-right`;
export const tdNum = "num px-3 py-1 text-right whitespace-nowrap";

/** Every Summary page: the owner sees it, staff see why not. A fresh page for each firm. */
export function OwnerOnly({ children }: { children: (firmId: string) => React.ReactNode }) {
  const firmId = useFirmId();
  const role = currentBusiness(useSession())?.role;
  if (!firmId || !role) return <SummaryPlaceholder />;
  if (role !== "owner") {
    return (
      <ListMessage title="Only the owner can see the summary">
        <p className="flex items-center gap-2 text-muted-foreground">
          <Lock className="size-5" aria-hidden />
          Ask the owner if you need a figure from it.
        </p>
      </ListMessage>
    );
  }
  return <div key={firmId}>{children(firmId)}</div>;
}

export function SummaryPlaceholder() {
  return (
    <div role="status" aria-label="Loading summary" className="grid gap-4">
      <div className="h-10 w-64 animate-pulse rounded-lg bg-muted" />
      <Card className="h-96 animate-pulse" />
    </div>
  );
}

/** The firm's name and GSTIN, on top of a printed page and in the Excel file. */
export function useFirm(firmId: string) {
  return useQuery({ queryKey: keys.profile(firmId), queryFn: ({ signal }) => getProfile(signal), staleTime: 5 * 60_000 }).data;
}

/** On paper only: whose figures these are, and which. */
export function SummaryPrintHeader({ firmId, title, note }: { firmId: string; title: string; note?: string }) {
  const firm = useFirm(firmId);
  return (
    <div className="print-only mb-3">
      {firm && (
        <div className="border-b border-black pb-2 text-center">
          <p className="text-xl font-bold">{firm.name}</p>
          {firmLines(firm).map((l) => (
            <p key={l} className="whitespace-pre-line">
              {l}
            </p>
          ))}
        </div>
      )}
      <p className="mt-2 text-lg font-bold">{title}</p>
      {note && <p>{note}</p>}
    </div>
  );
}

/**
 * Print. With `load` it first fetches what the screen does not show (every bill); `data` holds that
 * until the print box closes.
 */
export function usePrint<T extends object>(queryKey: readonly unknown[], load: (signal: AbortSignal) => Promise<T>) {
  const queryClient = useQueryClient();
  const [data, setData] = useState<T | null>(null);
  const [preparing, setPreparing] = useState(false);
  useEffect(() => {
    if (!data) return;
    const done = () => setData(null);
    window.addEventListener("afterprint", done, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [data]);
  const print = async () => {
    setPreparing(true);
    try {
      // A new object each time, so printing twice prints twice.
      setData({ ...(await queryClient.fetchQuery({ queryKey, queryFn: ({ signal }) => load(signal), staleTime: 0, gcTime: 0 })) } as T);
    } catch (e) {
      toast.error(`Could not load the page to print. ${errorMessage(e)}`);
    } finally {
      setPreparing(false);
    }
  };
  return { data, preparing, print };
}

export function PrintButton({ onClick, preparing = false }: { onClick: () => void; preparing?: boolean }) {
  return (
    <button type="button" className={btnOutline} onClick={onClick} disabled={preparing}>
      <Printer className="size-5" aria-hidden />
      {preparing ? "Getting ready…" : "Print"}
    </button>
  );
}
