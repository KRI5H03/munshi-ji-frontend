// Small API client for setting up fake data and reading back what was saved.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { API_URL } from "./env";

export type Login = {
  token: string;
  userId: string;
  businesses: { id: string; name: string; role: string; isDefault: boolean }[];
};

export const SESSION_FILE = "e2e/.auth/session.json";

export async function request<T>(method: string, path: string, body?: unknown, token?: string, biz?: string): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (biz) headers["X-Business-Id"] = biz;
  const res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { code: string; message: string } };
  if (!res.ok) throw Object.assign(new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`), { status: res.status, body: json });
  return json;
}

/** The API, logged in as the test user in the test firm (read from the saved session). */
export class Api {
  readonly token: string;
  readonly biz: string;
  /** `biz`: another firm of the same login (see ownFirm). */
  constructor(biz?: string) {
    const state = JSON.parse(readFileSync(SESSION_FILE, "utf8")) as {
      origins: { localStorage: { name: string; value: string }[] }[];
    };
    const session = JSON.parse(state.origins[0].localStorage[0].value) as { token: string; businessId: string };
    this.token = session.token;
    this.biz = biz ?? session.businessId;
  }
  get<T>(path: string) {
    return request<T>("GET", path, undefined, this.token, this.biz);
  }
  post<T>(path: string, body: unknown) {
    return request<T>("POST", path, body, this.token, this.biz);
  }
  patch<T>(path: string, body: unknown) {
    return request<T>("PATCH", path, body, this.token, this.biz);
  }
  put<T>(path: string, body: unknown) {
    return request<T>("PUT", path, body, this.token, this.biz);
  }
}

/**
 * A fresh firm for one test, opened in its browser: for tests that change firm settings (stock
 * switch, banks), so tests running at the same time do not see the change.
 */
export async function ownFirm(page: Page, name: string): Promise<Api> {
  const main = new Api();
  const { business } = await main.post<{ business: { id: string } }>("/businesses", { name, gstin: fakeGstin("09"), address: "12 Hing Ki Mandi, Agra" });
  await page.addInitScript(
    ([id, firm]) => {
      const key = "munshi-ji.session";
      const s = JSON.parse(localStorage.getItem(key) ?? "null");
      if (!s || s.businessId === id) return;
      s.businesses.push({ id, name: firm, role: "owner", isDefault: false });
      localStorage.setItem(key, JSON.stringify({ ...s, businessId: id }));
    },
    [business.id, name] as const,
  );
  return new Api(business.id);
}

/** A unique, recognisable marker for this test's fake data. */
export function tag(prefix: string): string {
  return `E2E ${prefix} ${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 1296).toString(36).toUpperCase()}`;
}

const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const r = (n: number, chars: string) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
/** A made-up GSTIN in the right shape for a state. */
export function fakeGstin(state: string): string {
  return `${state}${r(5, AZ)}${r(4, "0123456789")}${r(1, AZ)}${r(1, "123456789")}Z${r(1, "0123456789")}`;
}

export type Contact = { id: string; name: string; gstin: string | null; stateCode: string };
export type Item = { id: string; description: string; designNo: string; stockQty: number };

export async function makeContact(api: Api, body: Record<string, unknown>): Promise<Contact> {
  return api.post<Contact>("/contacts", body);
}
export async function makeItem(api: Api, name: string, openingStock: number): Promise<Item> {
  const designNo = name.replace(/\s+/g, "-").slice(0, 50);
  return (await api.post<{ item: Item }>("/items", { description: name, hsnCode: "62114290", designNo, unit: "PCS", openingStock })).item;
}
export async function stockOf(api: Api, itemId: string): Promise<number> {
  return (await api.get<{ item: Item }>(`/items/${itemId}`)).item.stockQty;
}

/** "₹16,171.00" -> 1617100 paise. */
export function paise(text: string | null): number {
  const m = /(-?)₹?\s*([\d,]+)\.(\d{2})/.exec(text ?? "");
  if (!m) throw new Error(`no amount in "${text}"`);
  return (m[1] ? -1 : 1) * (Number(m[2].replace(/,/g, "")) * 100 + Number(m[3]));
}
