"use client";

import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { inputCls } from "@/components/ui/kit";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { errorMessage } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type Props<T> = {
  /** Fixed id for the input, so other code can focus it. */
  id?: string;
  label: string;
  /** Hide the label visually but keep it for screen readers. */
  hideLabel?: boolean;
  placeholder: string;
  queryKey: (search: string) => QueryKey;
  fetch: (search: string, signal: AbortSignal) => Promise<T[]>;
  /** Run the search only when this is true (the firm is known). */
  enabled: boolean;
  getKey: (option: T) => string;
  /** Text read out for an option, and used to describe it. */
  getText: (option: T) => string;
  renderOption: (option: T) => React.ReactNode;
  /** Options that cannot be picked (shown greyed, skipped by the arrow keys). */
  isDisabled?: (option: T) => boolean;
  filter?: (option: T) => boolean;
  onSelect: (option: T) => void;
  emptyText: (search: string) => string;
  /**
   * Offers "Add <typed text>" under the matches, unless one of them is exactly what was typed.
   * With no match at all it is the one thing to pick, so Enter opens it.
   */
  add?: { isSame: (option: T, text: string) => boolean; onAdd: (text: string) => void };
  error?: string;
  hint?: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
  inputClassName?: string;
};

/**
 * A search box with a list of matches below it (an ARIA combobox).
 * Typing searches the API; Up/Down move through the matches, Enter picks one, Esc closes the list.
 */
export function SearchSelect<T>(props: Props<T>) {
  const {
    id: fixedId,
    label,
    hideLabel,
    placeholder,
    queryKey,
    fetch,
    enabled,
    getKey,
    getText,
    renderOption,
    isDisabled = () => false,
    filter = () => true,
    onSelect,
    emptyText,
    add,
    error,
    hint,
    autoFocus,
    inputRef,
    className,
    inputClassName,
  } = props;
  const autoId = useId();
  const id = fixedId ?? autoId;
  const listId = `${id}-list`;
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  // Null until an arrow key or the mouse chooses: then it is the first match that can be picked.
  const [active, setActive] = useState<number | null>(null);
  // Enter picks from the list only once you have typed or used the arrows. The list also opens
  // when Enter lands here from the field before, and a second Enter must move on, not pick.
  const [engaged, setEngaged] = useState(false);
  const search = useDebouncedValue(text.trim(), 250);

  const queryClient = useQueryClient();
  const typed = useRef(""); // what the box holds now, for an answer that comes back later
  const request = (q: string) => ({
    queryKey: queryKey(q),
    queryFn: ({ signal }: { signal: AbortSignal }) => fetch(q, signal),
    staleTime: 15_000,
  });
  const query = useQuery({ ...request(search), enabled: enabled && open });
  const options = (query.data ?? []).filter(filter);
  /** The list on screen answers what is in the box (not what was there a moment ago). */
  const upToDate = search === text.trim() && query.isSuccess;
  const canAdd = (found: T[], q: string) => Boolean(add) && q !== "" && !found.some((o) => add!.isSame(o, q));
  const showAdd = upToDate && canAdd(options, search);
  // The "Add" row, when there is one, is the last row.
  const pickable = [...options.map((o) => !isDisabled(o)), ...(showAdd ? [true] : [])];
  // Matches that are all greyed out: do not fall through to Add, the arrow keys still reach it.
  const first = options.length > 0 ? options.findIndex((o) => !isDisabled(o)) : pickable.indexOf(true);
  const activeIndex = active !== null && pickable[active] ? active : first;

  function move(step: 1 | -1) {
    if (!pickable.includes(true)) return;
    let next = activeIndex === -1 && step === -1 ? pickable.length : activeIndex;
    do next = (next + step + pickable.length) % pickable.length;
    while (!pickable[next]);
    setActive(next);
    document.getElementById(`${id}-opt-${next}`)?.scrollIntoView({ block: "nearest" });
  }

  function clear() {
    setText("");
    typed.current = "";
    setOpen(false);
    setActive(null);
    setEngaged(false);
  }

  function pick(option: T) {
    onSelect(option);
    clear();
  }

  /** The typed text stays in the box: closing the popup without saving loses nothing. */
  function addNew(name: string) {
    setOpen(false);
    setActive(null);
    setEngaged(false);
    add?.onAdd(name);
  }

  /** Enter came before the matches did (fast typing): get them, then do what Enter does. */
  async function pickWhenFound(q: string) {
    let found: T[];
    try {
      found = (await queryClient.fetchQuery(request(q))).filter(filter);
    } catch {
      return; // the list shows the error
    }
    if (typed.current.trim() !== q) return; // typed on, or picked already
    const option = found.find((o) => !isDisabled(o));
    if (option) pick(option);
    else if (found.length === 0 && canAdd(found, q)) addNew(q);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setEngaged(true);
      if (!open) setOpen(true);
      else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      if (event.nativeEvent.isComposing) return;
      const q = text.trim();
      // With the list open and a match to pick, Enter picks it; otherwise the form moves on.
      if (open && engaged && q !== "" && !upToDate && !query.isError) {
        event.preventDefault();
        if (!event.repeat) void pickWhenFound(q);
      } else if (open && engaged && pickable[activeIndex]) {
        event.preventDefault();
        const option = options[activeIndex];
        if (option) pick(option);
        else addNew(search);
      }
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setEngaged(false);
    }
  }

  const showList = open && enabled;
  const describedBy = [error && `${id}-error`, !error && hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("relative", className)}>
      <label htmlFor={id} className={cn("mb-2 block text-base font-medium", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id={id}
          ref={inputRef}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && pickable[activeIndex] ? `${id}-opt-${activeIndex}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          autoFocus={autoFocus}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            typed.current = e.target.value;
            setOpen(true);
            setActive(null);
            setEngaged(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setEngaged(false);
          }}
          onKeyDown={onKeyDown}
          className={cn(inputCls, "pl-12", inputClassName)}
        />
      </div>

      {showList && (
        <div
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-border bg-card shadow-lg"
          // Keep focus in the input while clicking an option.
          onMouseDown={(e) => e.preventDefault()}
        >
          <ul id={listId} role="listbox" aria-label={label}>
            {options.map((option, index) => {
              const disabled = !pickable[index];
              return (
                <li
                  key={getKey(option)}
                  id={`${id}-opt-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  aria-disabled={disabled || undefined}
                  aria-label={getText(option)}
                  onMouseEnter={() => !disabled && setActive(index)}
                  onClick={() => !disabled && pick(option)}
                  className={cn(
                    "cursor-pointer border-b border-border px-4 py-3 last:border-b-0",
                    index === activeIndex && "bg-accent",
                    disabled && "cursor-not-allowed opacity-60",
                  )}
                >
                  {renderOption(option)}
                </li>
              );
            })}
            {showAdd && (
              <li
                id={`${id}-opt-${options.length}`}
                role="option"
                aria-selected={activeIndex === options.length}
                onMouseEnter={() => setActive(options.length)}
                onClick={() => addNew(search)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 px-4 py-3 text-lg font-semibold text-accent-foreground",
                  activeIndex === options.length && "bg-accent",
                )}
              >
                <Plus className="size-5 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">Add {search}</span>
              </li>
            )}
          </ul>
          {query.isPending && <p className="px-4 py-3 text-muted-foreground">Searching</p>}
          {query.isError && (
            <p className="px-4 py-3 text-destructive" role="alert">
              {errorMessage(query.error)}
            </p>
          )}
          {query.isSuccess && options.length === 0 && (
            <p className="px-4 py-3 text-muted-foreground">{emptyText(search)}</p>
          )}
        </div>
      )}

      {error ? (
        <p id={`${id}-error`} className="mt-2 font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-2 text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
