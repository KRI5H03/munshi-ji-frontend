/** The page last opened from a table row: Esc there goes back to that list, and the arrows go on from that row. */
let opened: string | null = null;

export const openedRow = {
  get: () => opened,
  set: (href: string) => {
    opened = href;
  },
};
