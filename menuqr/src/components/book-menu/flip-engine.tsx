"use client";

import { PageFlip, type FlippingState } from "page-flip";
import * as React from "react";

import { edgeTapSide, visibleReaderPages, type BookEngineHandle, type BookEngineProps } from "./engine";
import styles from "./book.module.css";

/** Under twice this width the book shows one page at a time. */
const MIN_PAGE_WIDTH = 330;

/**
 * page-flip redraws every page on every animation frame, forever: idle, it
 * still rewrites each page's inline style sixty times a second, which on a
 * mid-range phone is a steady drain on battery and on smoothness. This lets
 * it draw while a page is moving and for a few frames after, then rest until
 * something changes. Pinned to page-flip 2.0.7, whose method names it uses.
 */
function quietWhenIdle(flip: PageFlip) {
  const render = flip.getRender() as {
    drawFrame: () => void;
    update: () => void;
    animation: unknown;
  };
  const draw = render.drawFrame.bind(render);
  const update = render.update.bind(render);
  let settle = 4;

  render.drawFrame = () => {
    if (render.animation != null || flip.getState() !== "read") {
      settle = 4;
      draw();
      return;
    }
    if (settle > 0) {
      settle -= 1;
      draw();
    }
  };
  render.update = () => {
    settle = 4;
    update();
  };

  return () => {
    settle = 4;
  };
}

/**
 * page-flip applies `disableFlipByClick` to its own programmatic turns too:
 * flipPrev() aims at a point that is not a corner and is silently refused, so
 * "previous", Arabic "next" and any backwards jump from the contents would do
 * nothing. The setting is meant for guests' taps, so it is lifted for exactly
 * the duration of a turn the book itself asks for.
 */
function turn(flip: PageFlip, action: () => void) {
  const settings = flip.getSettings();
  const was = settings.disableFlipByClick;
  settings.disableFlipByClick = false;
  try {
    action();
  } finally {
    settings.disableFlipByClick = was;
  }
}

/**
 * Apply `turn` to every programmatic turn on this instance — the book's own
 * calls and page-flip's swipe handler, which calls the same methods — so the
 * click guard is left with what it is for: taps on the page.
 *
 * Also widen what counts as a swipe from 250 ms to 400 ms: a thumb flicking a
 * page on a phone is often slower than 250 ms, and below the threshold
 * page-flip treats the gesture as a drag that must cross the spine to turn.
 */
function onlyTapsAreGuarded(flip: PageFlip) {
  const next = flip.flipNext.bind(flip);
  const prev = flip.flipPrev.bind(flip);
  const to = flip.flip.bind(flip);
  flip.flipNext = (corner) => turn(flip, () => next(corner));
  flip.flipPrev = (corner) => turn(flip, () => prev(corner));
  flip.flip = (page, corner) => turn(flip, () => to(page, corner));
  (flip.getUI() as { swipeTimeout: number }).swipeTimeout = 400;
}

/**
 * The page-turning book.
 *
 * page-flip moves the page elements into a container of its own, so React must
 * never insert, remove or reorder them after mount — it only updates what is
 * inside each page. The parent therefore remounts this component (by key)
 * whenever the page list changes shape: a new language, a rotation to a spread.
 * Pages are rendered in page-flip's order, which for Arabic is reversed: the
 * library only turns left-to-right, and a reversed book opened from its last
 * page turns exactly like an Arabic one.
 */
export const FlipEngine = React.forwardRef<BookEngineHandle, BookEngineProps & { ratio: number }>(
  function FlipEngine({ pages, hardPages, rtl, spread, startIndex, onPageChange, onTurn, ratio }, ref) {
    const hostRef = React.useRef<HTMLDivElement>(null);
    const sourceRef = React.useRef<HTMLDivElement>(null);
    const flipRef = React.useRef<PageFlip | null>(null);
    const wakeRef = React.useRef<() => void>(() => undefined);
    const total = pages.length;

    const toLib = React.useCallback((reader: number) => (rtl ? total - 1 - reader : reader), [rtl, total]);
    const onPageChangeRef = React.useRef(onPageChange);
    onPageChangeRef.current = onPageChange;
    const onTurnRef = React.useRef(onTurn);
    onTurnRef.current = onTurn;

    React.useEffect(() => {
      const host = hostRef.current;
      const source = sourceRef.current;
      if (!host || !source) return;

      const items = Array.from(source.children) as HTMLElement[];
      const block = document.createElement("div");
      block.className = styles.flipBlock ?? "";
      host.appendChild(block);

      const width = 400;
      const flip = new PageFlip(block, {
        width,
        height: Math.round(width / ratio),
        size: "stretch",
        minWidth: MIN_PAGE_WIDTH,
        maxWidth: 620,
        minHeight: 300,
        maxHeight: 1400,
        autoSize: false,
        usePortrait: true,
        showCover: true,
        drawShadow: true,
        maxShadowOpacity: 0.45,
        flippingTime: 760,
        // The book fills the screen; nothing under it should scroll.
        mobileScrollSupport: false,
        swipeDistance: 24,
        showPageCorners: true,
        // A tap in the middle of a page is for reading (or the button on it);
        // only the edges turn, handled below, plus page-flip's own corners.
        disableFlipByClick: true,
        clickEventForward: true,
        useMouseEvents: true,
        startPage: rtl ? total - 1 - startIndex : startIndex,
      });
      flip.loadFromHTML(items);
      onlyTapsAreGuarded(flip);
      const wake = quietWhenIdle(flip);
      wakeRef.current = wake;
      flipRef.current = flip;

      // Pairing is worked out in the library's own order, where it is simply
      // the cover alone and then (1,2), (3,4)…; only then is each page mapped
      // to reading order, where the first page read is the lowest index — in
      // Arabic, the one on the right.
      const report = (libIndex: number) => {
        const visible = visibleReaderPages(libIndex, total, spread);
        onPageChangeRef.current(Math.min(...visible.map((index) => (rtl ? total - 1 - index : index))));
      };
      flip.on("flip", (event) => {
        wake();
        report(event.data);
      });
      flip.on("changeState", (event: { data: FlippingState }) => {
        if (event.data !== "read") wake();
        if (event.data === "flipping") onTurnRef.current?.();
      });
      flip.on("changeOrientation", () => wake());

      return () => {
        flipRef.current = null;
        // Hand the pages back to React's container before page-flip tears its
        // own down, or they would be removed with it — and React, in strict
        // mode, mounts this effect twice.
        for (const item of items) {
          item.style.cssText = "";
          item.classList.remove("stf__item", "--soft", "--hard", "--simple", "--left", "--right");
          source.appendChild(item);
        }
        try {
          flip.destroy();
        } catch {
          block.remove();
        }
      };
      // Mount once per key: see the comment above the component.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    React.useImperativeHandle(
      ref,
      () => ({
        next: () => {
          const flip = flipRef.current;
          if (!flip) return;
          wakeRef.current();
          if (rtl) flip.flipPrev("bottom");
          else flip.flipNext("bottom");
        },
        prev: () => {
          const flip = flipRef.current;
          if (!flip) return;
          wakeRef.current();
          if (rtl) flip.flipNext("bottom");
          else flip.flipPrev("bottom");
        },
        goTo: (reader: number) => {
          const flip = flipRef.current;
          if (!flip) return;
          wakeRef.current();
          flip.flip(toLib(Math.max(0, Math.min(total - 1, reader))), "bottom");
        },
      }),
      [rtl, toLib, total]
    );

    // Edge taps. page-flip suppresses the browser's click on touch, so a tap is
    // read from pointer events, and checked a beat later: a tap on one of
    // page-flip's own corners already turns the page, and must not turn two.
    const press = React.useRef<{ x: number; y: number; at: number } | null>(null);
    const onPointerDown = (event: React.PointerEvent) => {
      press.current = { x: event.clientX, y: event.clientY, at: Date.now() };
    };
    const onPointerUp = (event: React.PointerEvent) => {
      const start = press.current;
      press.current = null;
      if (!start || !hostRef.current) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10 || Date.now() - start.at > 500) return;
      const side = edgeTapSide(event, hostRef.current.getBoundingClientRect());
      if (!side) return;
      window.setTimeout(() => {
        const flip = flipRef.current;
        if (!flip || flip.getState() !== "read") return;
        wakeRef.current();
        // In the library's order the right edge is always "next". For Arabic
        // that order is reversed, so the right edge goes back — as it does in
        // an Arabic book.
        if (side === "right") flip.flipNext("bottom");
        else flip.flipPrev("bottom");
      }, 40);
    };

    // Lib order: reversed for Arabic.
    const ordered = rtl ? [...pages].reverse() : pages;

    // The tap handlers sit on the element that is a React ancestor of both the
    // host and the pages. React routes events along its own tree, not the
    // DOM's: page-flip has moved the pages into the host, but to React they
    // are still children of the source container, so a handler on the host
    // alone would never hear a tap on a page.
    return (
      <div className={styles.engineInner} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <div ref={hostRef} className={styles.flipHost} />
        <div ref={sourceRef} className={styles.flipSource} aria-hidden>
          {ordered.map((page, libIndex) => {
            const reader = rtl ? total - 1 - libIndex : libIndex;
            return (
              <div
                key={reader}
                className={styles.pageShell}
                data-density={hardPages.has(reader) ? "hard" : "soft"}
                data-reader-index={reader}
              >
                {page}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
