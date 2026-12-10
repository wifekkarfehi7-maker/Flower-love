import type { CSSProperties } from "react";

import type { JsonValue } from "@/types/database";
import { readableOn } from "./theme";

export const BOOK_THEME_KEYS = ["cover", "gold", "accent", "paper", "ink"] as const;
export type BookThemeKey = (typeof BOOK_THEME_KEYS)[number];
export type BookTheme = Record<BookThemeKey, string>;

/** The house palette: espresso leather, gold leaf, burgundy, cream paper. */
export const BOOK_THEME_DEFAULTS: BookTheme = {
  cover: "#2B1A12",
  gold: "#C9A24B",
  accent: "#6B1E2E",
  paper: "#F4EBDD",
  ink: "#2B1A12",
};

const DEFAULT_GOLD_LIGHT = "#E6C77A";
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Only known keys with #rrggbb values survive. The database enforces the same
 * rule; repeating it here is what makes it safe to put these straight into a
 * style attribute even if a row ever slipped past it.
 */
export function parseBookTheme(value: JsonValue | null | undefined): Partial<BookTheme> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Partial<BookTheme> = {};
  for (const key of BOOK_THEME_KEYS) {
    const candidate = (value as Record<string, JsonValue>)[key];
    if (typeof candidate === "string" && HEX.test(candidate)) result[key] = candidate.toUpperCase();
  }
  return result;
}

export function resolveBookTheme(value: JsonValue | null | undefined): BookTheme {
  return { ...BOOK_THEME_DEFAULTS, ...parseBookTheme(value) };
}

/** What to store: only what differs from the defaults, or null for none. */
export function serializeBookTheme(theme: Partial<BookTheme>): Record<string, string> | null {
  const changed: Record<string, string> = {};
  for (const key of BOOK_THEME_KEYS) {
    const value = theme[key];
    if (value && HEX.test(value) && value.toUpperCase() !== BOOK_THEME_DEFAULTS[key]) {
      changed[key] = value.toUpperCase();
    }
  }
  return Object.keys(changed).length > 0 ? changed : null;
}

function mix(hex: string, toward: string, amount: number) {
  const channel = (value: string, start: number) => parseInt(value.slice(start, start + 2), 16);
  const blend = (start: number) =>
    Math.round(channel(hex, start) + (channel(toward, start) - channel(hex, start)) * amount)
      .toString(16)
      .padStart(2, "0");
  return `#${blend(1)}${blend(3)}${blend(5)}`;
}

/** The gold's highlight: the designed one for the house gold, derived otherwise. */
export function goldLight(gold: string) {
  return gold.toUpperCase() === BOOK_THEME_DEFAULTS.gold ? DEFAULT_GOLD_LIGHT : mix(gold, "#FFFFFF", 0.38);
}

/** The palette as CSS variables, for the book and for anything it portals. */
export function bookThemeStyle(theme: BookTheme): CSSProperties {
  return {
    "--book-cover": theme.cover,
    "--book-gold": theme.gold,
    "--book-gold-light": goldLight(theme.gold),
    "--book-accent": theme.accent,
    "--book-paper": theme.paper,
    "--book-ink": theme.ink,
    "--book-cover-deep": mix(theme.cover, "#000000", 0.35),
    "--book-paper-shade": mix(theme.paper, theme.ink, 0.08),
    "--book-ink-soft": mix(theme.ink, theme.paper, 0.32),
  } as CSSProperties;
}

/**
 * The book's palette in the classic menu's variables. The basket, the dish
 * options sheet and the rating sheet are the classic menu's own components —
 * reused, not copied — and they read --menu-*; this dresses them in the book's
 * paper, ink and burgundy so they feel part of it.
 */
export function bookDialogStyle(theme: BookTheme): CSSProperties {
  return {
    ...bookThemeStyle(theme),
    "--menu-bg": theme.paper,
    "--menu-surface": theme.paper,
    "--menu-surface-alt": mix(theme.paper, theme.ink, 0.07),
    "--menu-text": theme.ink,
    "--menu-muted": mix(theme.ink, theme.paper, 0.38),
    "--menu-border": mix(theme.paper, theme.ink, 0.16),
    "--menu-header-bg": theme.paper,
    "--menu-radius": "0.5rem",
    "--menu-accent": theme.accent,
    "--menu-accent-text": readableOn(theme.accent),
    "--menu-accent-alt": theme.gold,
    "--menu-accent-alt-text": readableOn(theme.gold),
  } as CSSProperties;
}
