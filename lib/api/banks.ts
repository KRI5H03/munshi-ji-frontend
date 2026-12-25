import { api } from "@/lib/api/client";
import type { Bank } from "@/lib/types";

/** GET /api/businesses/banks: the firm's banks, the one that prints on bills first. */
export async function listBanks(signal?: AbortSignal): Promise<Bank[]> {
  return (await api<{ banks: Bank[] }>("/businesses/banks", { signal })).banks;
}

export type BankBody = { name: string; branch: string; accountNo: string; ifsc: string };

/** Owner only, like everything below. The first bank prints on bills by itself. */
export async function createBank(body: BankBody): Promise<Bank> {
  return (await api<{ bank: Bank }>("/businesses/banks", { method: "POST", body })).bank;
}

export async function updateBank(id: string, body: Partial<BankBody> & { printOnBills?: true }): Promise<Bank> {
  return (await api<{ bank: Bank }>(`/businesses/banks/${encodeURIComponent(id)}`, { method: "PATCH", body })).bank;
}

/** Old payments keep its name. */
export function deleteBank(id: string): Promise<void> {
  return api<void>(`/businesses/banks/${encodeURIComponent(id)}`, { method: "DELETE" });
}
