/**
 * page-flip 2.0.7 ships no type declarations. This covers the part of its API
 * the book menu uses; the shapes are taken from the package's own sources
 * (src/PageFlip.ts, src/Settings.ts) for that exact version, which is pinned.
 */
declare module "page-flip" {
  export type FlipCorner = "top" | "bottom";
  export type FlippingState = "user_fold" | "fold_corner" | "flipping" | "read";
  export type Orientation = "portrait" | "landscape";

  export interface FlipSetting {
    startPage: number;
    size: "fixed" | "stretch";
    width: number;
    height: number;
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
    drawShadow: boolean;
    flippingTime: number;
    usePortrait: boolean;
    startZIndex: number;
    autoSize: boolean;
    maxShadowOpacity: number;
    showCover: boolean;
    mobileScrollSupport: boolean;
    clickEventForward: boolean;
    useMouseEvents: boolean;
    swipeDistance: number;
    showPageCorners: boolean;
    disableFlipByClick: boolean;
  }

  export interface WidgetEvent<T> {
    data: T;
    object: PageFlip;
  }

  export class PageFlip {
    constructor(element: HTMLElement, setting: Partial<FlipSetting>);
    loadFromHTML(items: HTMLElement[] | NodeListOf<HTMLElement>): void;
    destroy(): void;
    update(): void;
    flipNext(corner?: FlipCorner): void;
    flipPrev(corner?: FlipCorner): void;
    flip(page: number, corner?: FlipCorner): void;
    turnToPage(page: number): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getState(): FlippingState;
    getOrientation(): Orientation;
    /** The live settings object; page-flip reads it on every turn. */
    getSettings(): FlipSetting;
    /** Internal; used only to pause the idle redraw loop. */
    getRender(): unknown;
    /** Internal; used only to widen the swipe window. */
    getUI(): unknown;
    on(event: "flip", callback: (event: WidgetEvent<number>) => void): PageFlip;
    on(event: "changeState", callback: (event: WidgetEvent<FlippingState>) => void): PageFlip;
    on(event: "changeOrientation", callback: (event: WidgetEvent<Orientation>) => void): PageFlip;
    on(event: "init" | "update", callback: (event: WidgetEvent<{ page: number; mode: Orientation }>) => void): PageFlip;
    off(event: string): void;
  }
}
