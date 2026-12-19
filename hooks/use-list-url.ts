"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { pageFromUrl } from "@/lib/paging";

type Patch = Record<string, string | number | null | undefined>;

/**
 * A list's state lives in the URL (?page=2&q=ram&sort=oldest&tab=statement), so Back from a bill
 * returns to the same page, tab and search. Empty values are left out of the URL.
 */
export function useListUrl() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const href = useCallback(
    (patch: Patch) => {
      // Start from the live URL, so two quick changes in a row do not undo each other.
      const next = new URLSearchParams(typeof window === "undefined" ? params.toString() : window.location.search);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      const qs = next.toString();
      return qs ? `${pathname}?${qs}` : pathname;
    },
    [params, pathname],
  );

  /** "replace" for typing and toggles (no extra Back step); "push" for a click that should be undoable. */
  const set = useCallback(
    (patch: Patch, how: "push" | "replace" = "replace") => {
      router[how](href(patch), { scroll: false });
    },
    [router, href],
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
