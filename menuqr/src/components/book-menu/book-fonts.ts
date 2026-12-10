import { Amiri, Playfair_Display } from "next/font/google";

/**
 * The book's two faces: Playfair Display for French and English titles, Amiri
 * for Arabic. Body text stays in the site's Inter (and Cairo for Arabic UI
 * chrome), which every page has already loaded.
 *
 * `preload: false` on purpose. This module only loads with the book, but a
 * preloaded font is fetched whether or not a glyph needs it: a guest reading
 * in French has no use for Amiri's Arabic files, and the reverse.
 */
export const bookDisplay = Playfair_Display({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
  variable: "--font-book-display",
});

export const bookArabic = Amiri({
  subsets: ["arabic"],
  weight: ["400", "700"],
  display: "swap",
  preload: false,
  variable: "--font-book-arabic",
});
