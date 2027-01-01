/**
 * Which list each page was opened from (by clicking a table row or a party's name), so Back returns to
 * that very list, with its page and filter, and the arrows go on from the row that was opened.
 *
 * A trail of steps, like footprints: month -> bill -> party -> the same bill again. Back follows it
 * backwards, one step at a time, and never round in a circle. Kept for this tab, also after a reload.
 */
type Step = { page: string; list: string; at: number }; // `at`: the list's place in the browser's history

const KEY = "munshi-ji.trail";
const MAX = 100;
const rowOf = new Map<string, string>(); // the list's path -> the row opened from it last

const pathOf = (href: string) => href.split(/[?#]/)[0]!;

/** The browser's own history, where it can be read (Chrome, Edge, newer Safari and Firefox). */
type History = { currentEntry: { index: number } | null; entries: () => { url: string | null }[] };
const historyNow = () => {
  const nav = (window as { navigation?: History }).navigation;
  const index = nav?.currentEntry?.index;
  return index === undefined ? null : { index, behind: nav!.entries()[index - 1]?.url };
};

function read(): Step[] {
  try {
    const steps: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(steps) ? (steps as Step[]) : [];
  } catch {
    return [];
  }
}
function write(steps: Step[]) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(steps.slice(-MAX)));
  } catch {
    // Storage blocked: Back then goes to the section's own list.
  }
}

export const openedRow = {
  /** Call while the list is still the page on screen. */
  set(href: string) {
    const page = pathOf(href);
    if (page === window.location.pathname) return; // a link to the page it is on goes nowhere
    write([...read(), { page, list: window.location.pathname + window.location.search, at: historyNow()?.index ?? -1 }]);
    rowOf.set(window.location.pathname, href);
  },
  /** The row opened last from the list on screen. */
  last: (): string | undefined => rowOf.get(window.location.pathname),
  /**
   * Goes back to the list the page on screen was opened from; false when it was not opened from one.
   * One step back in the history when the list is right behind (that keeps the scroll too). After paging
   * through this page's own list it is not, so then it opens the list's address.
   */
  goBack(router: { back: () => void; push: (href: string) => void }): boolean {
    const now = historyNow();
    const steps = read();
    // Steps made further on in the history belong to a later visit of this page.
    const i = steps.findLastIndex((s) => s.page === window.location.pathname && (!now || s.at < now.index));
    if (i < 0) return false;
    const { list } = steps[i]!;
    if (now?.behind === window.location.origin + list) {
      router.back();
    } else {
      write(steps.slice(0, i)); // used up: opening the list is a step forward in the history
      router.push(list);
    }
    return true;
  },
};
