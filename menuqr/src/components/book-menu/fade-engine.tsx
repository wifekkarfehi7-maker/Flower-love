"use client";

import * as React from "react";

import { edgeTapSide, visibleReaderPages, type BookEngineHandle, type BookEngineProps } from "./engine";
import styles from "./book.module.css";

/**
 * The book for guests who asked their phone for less motion: the same pages,
 * the same controls, and a short fade instead of a turning page. Only the
 * pages on screen are mounted, so it is also the lightest way to read it.
 */
export const FadeEngine = React.forwardRef<BookEngineHandle, BookEngineProps>(function FadeEngine(
  { pages, rtl, spread, startIndex, onPageChange, onTurn },
  ref
) {
  const total = pages.length;
  const [current, setCurrent] = React.useState(startIndex);
  const hostRef = React.useRef<HTMLDivElement>(null);

  const show = React.useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(total - 1, index));
      const first = Math.min(...visibleReaderPages(clamped, total, spread));
      setCurrent(first);
      onPageChange(first);
      onTurn?.();
    },
    [onPageChange, onTurn, spread, total]
  );

  const step = React.useCallback(
    (direction: 1 | -1) => {
      const visible = visibleReaderPages(current, total, spread);
      const edge = direction === 1 ? Math.max(...visible) + 1 : Math.min(...visible) - 1;
      if (edge < 0 || edge >= total) return;
      show(edge);
    },
    [current, show, spread, total]
  );

  React.useImperativeHandle(ref, () => ({ next: () => step(1), prev: () => step(-1), goTo: show }), [show, step]);

  const press = React.useRef<{ x: number; y: number; at: number } | null>(null);
  const onPointerDown = (event: React.PointerEvent) => {
    press.current = { x: event.clientX, y: event.clientY, at: Date.now() };
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    if (!start || !hostRef.current) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    // A swipe: mostly sideways and quick. Towards the reading direction's end
    // is forward — leftwards in French, rightwards in Arabic.
    if (Math.abs(dx) > 40 && Math.abs(dy) < 60 && Date.now() - start.at < 600) {
      const forward = rtl ? dx > 0 : dx < 0;
      step(forward ? 1 : -1);
      return;
    }
    if (Math.hypot(dx, dy) > 10 || Date.now() - start.at > 500) return;
    const side = edgeTapSide(event, hostRef.current.getBoundingClientRect());
    if (!side) return;
    const forward = rtl ? side === "left" : side === "right";
    step(forward ? 1 : -1);
  };

  const visible = visibleReaderPages(current, total, spread);
  // In a spread the page read first sits on the right in Arabic.
  const ordered = rtl ? [...visible].reverse() : visible;

  return (
    <div
      ref={hostRef}
      className={styles.fadeHost}
      data-spread={spread ? "true" : "false"}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      dir="ltr"
    >
      {ordered.map((index) => (
        <div
          key={index}
          className={styles.fadePage}
          data-side={visible.length === 2 ? (index === ordered[0] ? "left" : "right") : rtl ? "left" : "right"}
          data-single={visible.length === 1 && spread ? (index === 0 ? (rtl ? "left" : "right") : rtl ? "right" : "left") : undefined}
        >
          {pages[index]}
        </div>
      ))}
    </div>
  );
});
