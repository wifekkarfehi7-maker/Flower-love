import type * as React from "react";

/** What the book's chrome (bar, keys, contents) can ask of either engine. */
export interface BookEngineHandle {
  next: () => void;
  prev: () => void;
  /** A reader page index: 0 is the cover, whatever the reading direction. */
  goTo: (readerIndex: number) => void;
}

export interface BookEngineProps {
  /** One node per page, in reading order. */
  pages: React.ReactNode[];
  /** Reader indices of the hard pages (the covers), which do not bend. */
  hardPages: Set<number>;
  rtl: boolean;
  spread: boolean;
  startIndex: number;
  /** The first visible page in reading order, after every turn. */
  onPageChange: (readerIndex: number) => void;
  /** A page has started to turn (for the sound). */
  onTurn?: () => void;
}

/**
 * The pages on screen around `index`: one on a phone, otherwise a spread.
 * Spreads pair (1,2), (3,4)… after the first page, which stands alone, and the
 * last page of an even-length book stands alone too. The same rule holds in
 * reading order and in page-flip's order, since the page count is even.
 */
export function visibleReaderPages(index: number, total: number, spread: boolean) {
  if (!spread || index === 0) return [index];
  const first = index % 2 === 1 ? index : index - 1;
  return [first, first + 1].filter((candidate) => candidate < total);
}

/**
 * A tap is a press that barely moved and did not linger. Anything on an
 * interactive element is that element's tap, not the book's.
 */
export function edgeTapSide(
  event: { clientX: number; target: EventTarget | null },
  rect: DOMRect
): "left" | "right" | null {
  const target = event.target as HTMLElement | null;
  if (target?.closest("button, a, input, textarea, select, [role='button'], [data-no-flip]")) return null;
  const x = (event.clientX - rect.left) / rect.width;
  if (x < 0.22) return "left";
  if (x > 0.78) return "right";
  return null;
}
