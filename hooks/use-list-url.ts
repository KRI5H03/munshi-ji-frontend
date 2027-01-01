"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { pageFromUrl } from "@/lib/paging";

type Patch = Record<string, string | number | null | undefined>;

/** The address with some of its ?values changed. Empty values are left out. */
function withPatch(pathname: string, search: string, patch: Patch): string {
  const next = new URLSearchParams(search);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === "") next.delete(k);
    else next.set(k, String(v));
  }
  const qs = next.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * A list's state lives in the URL (?page=2&q=ram&sort=oldest&tab=statement), so Back from a bill
 * returns to the same page, tab and search. Empty values are left out of the URL.
 */
export function useListUrl() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  // The address changes only when the router is done. Until then this holds what it will become,
  // so a second quick change (type, then click a filter) builds on the first and does not undo it.
  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = null;
  }, [params]);

  const live = useCallback(() => (typeof window === "undefined" ? params.toString() : window.location.search), [params]);
  // For links drawn on the page: from the same values as the rest of the page. The window's address
  // changes a moment later, so links made from it could still carry the old sort or filter.
  const href = useCallback((patch: Patch) => withPatch(pathname, params.toString(), patch), [pathname, params]);

  /** "replace" for typing and toggles (no extra Back step); "push" for a click that should be undoable. */
  const set = useCallback(
    (patch: Patch, how: "push" | "replace" = "replace") => {
      const next = withPatch(pathname, pending.current ?? live(), patch);
      pending.current = next.slice(pathname.length);
      router[how](next, { scroll: false });
    },
    [router, pathname, live],
  );

  return { get: (k: string) => params.get(k), page: pageFromUrl(params.get("page")), href, set };
}

/**
 * The search box of a list, kept in ?q=. Typing updates the box at once and the URL after 300 ms
 * (back to page 1). Back/forward to another search puts that text back in the box.
 */
export function useUrlSearch(url: ReturnType<typeof useListUrl>) {
  const urlQ = url.get("q") ?? "";
  const [text, setText] = useState(urlQ);
  const debounced = useDebouncedValue(text.trim(), 300);
  // Reads the newest URL without re-running when only the URL changed.
  const pushSearch = useEffectEvent((q: string) => {
    if (q !== urlQ) url.set({ q, page: null });
  });
  useEffect(() => {
    pushSearch(debounced);
  }, [debounced]);

  const seen = useRef(urlQ);
  useEffect(() => {
    if (urlQ === seen.current) return;
    seen.current = urlQ;
    setText((t) => (t.trim() === urlQ ? t : urlQ));
  }, [urlQ]);

  return { text, setText, search: urlQ, typing: text.trim() !== urlQ };
}
