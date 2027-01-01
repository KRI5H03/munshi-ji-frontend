/**
 * Which list each page was opened from (by clicking or Enter on a table row), so Back returns to that
 * very list, with its page and filter, and the arrows go on from the row that was opened.
 */
const listOf = new Map<string, string>(); // the opened page's path -> the list's whole address
const rowOf = new Map<string, string>(); // the list's path -> the row opened from it last

const pathOf = (href: string) => href.split(/[?#]/)[0]!;

/** The browser's own history, where it can be read (Chrome, Edge, newer Safari and Firefox). */
type History = { currentEntry: { index: number } | null; entries: () => { url: string | null }[] };

export const openedRow = {
  /** Call while the list is still the page on screen. */
  set(href: string) {
    listOf.set(pathOf(href), window.location.pathname + window.location.search);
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
    const list = listOf.get(window.location.pathname);
    if (!list) return false;
    const history = (window as { navigation?: History }).navigation;
    const behind = history?.currentEntry && history.entries()[history.currentEntry.index - 1]?.url;
    if (behind === window.location.origin + list) router.back();
    else router.push(list);
    return true;
  },
};
