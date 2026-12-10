import type { Locale } from "@/lib/i18n/config";
import { localized } from "@/lib/i18n/format";
import type { Category, Product } from "@/types/database";

export interface TocEntry {
  categoryId: string;
  title: string;
  /** Reader page index of the category's divider page. */
  page: number;
  count: number;
}

export type BookPage =
  | { kind: "cover"; key: string }
  | { kind: "toc"; key: string; entries: TocEntry[]; continued: boolean }
  | {
      kind: "divider";
      key: string;
      categoryId: string;
      title: string;
      description: string;
      count: number;
      /** 1-based chapter number, for the roman numeral on the divider. */
      chapter: number;
    }
  | { kind: "product"; key: string; product: Product; categoryTitle: string }
  | { kind: "blank"; key: string }
  | { kind: "back"; key: string };

/** Enough rows to stay legible on a small phone; more spill onto a second page. */
const TOC_ROWS_PER_PAGE = 11;
const UNCATEGORIZED = "__uncategorized__";

/**
 * The menu as a book, in reading order: cover, contents, then for each
 * category a divider followed by one dish per page, and the back cover.
 *
 * Unavailable dishes are left out — a book cannot grey a page out the way a
 * list greys a row, and a guest who flips to a dish they cannot order has
 * been shown something useless. Empty categories are left out with them.
 *
 * `spread` is true when two pages show side by side. A spread book needs an
 * even page count so the back cover closes the book on its own; when the
 * count is odd a closing page is added before it.
 */
export function buildBookPages({
  categories,
  products,
  locale,
  fallbackLocale,
  otherTitle,
  spread,
}: {
  categories: Category[];
  products: Product[];
  locale: Locale;
  fallbackLocale: Locale;
  otherTitle: string;
  spread: boolean;
}): { pages: BookPage[]; toc: TocEntry[] } {
  const available = products.filter((product) => product.is_available);

  const byCategory = new Map<string, Product[]>();
  for (const product of available) {
    const key = product.category_id ?? UNCATEGORIZED;
    const list = byCategory.get(key) ?? [];
    list.push(product);
    byCategory.set(key, list);
  }

  const sections = categories
    .filter((category) => (byCategory.get(category.id)?.length ?? 0) > 0)
    .map((category) => ({
      id: category.id,
      title: localized(category, "name", locale, fallbackLocale),
      description: localized(category, "description", locale, fallbackLocale),
      items: byCategory.get(category.id) ?? [],
    }));

  // A dish with no category still belongs in the book; the classic menu shows
  // it under "other", and so does this. (Dishes in a switched-off category
  // never reach the page: the public read policy leaves them out.)
  const categoryIds = new Set(categories.map((category) => category.id));
  const loose = available.filter((product) => !product.category_id || !categoryIds.has(product.category_id));
  if (loose.length > 0) {
    sections.push({ id: UNCATEGORIZED, title: otherTitle, description: "", items: loose });
  }

  const tocPageCount = Math.max(1, Math.ceil(sections.length / TOC_ROWS_PER_PAGE));
  const toc: TocEntry[] = [];
  let index = 1 + tocPageCount;
  for (const section of sections) {
    toc.push({ categoryId: section.id, title: section.title, page: index, count: section.items.length });
    index += 1 + section.items.length;
  }

  const pages: BookPage[] = [{ kind: "cover", key: "cover" }];

  for (let chunk = 0; chunk < tocPageCount; chunk++) {
    pages.push({
      kind: "toc",
      key: `toc-${chunk}`,
      entries: toc.slice(chunk * TOC_ROWS_PER_PAGE, (chunk + 1) * TOC_ROWS_PER_PAGE),
      continued: chunk > 0,
    });
  }

  sections.forEach((section, sectionIndex) => {
    pages.push({
      kind: "divider",
      key: `divider-${section.id}`,
      categoryId: section.id,
      title: section.title,
      description: section.description,
      count: section.items.length,
      chapter: sectionIndex + 1,
    });
    for (const product of section.items) {
      pages.push({ kind: "product", key: `product-${product.id}`, product, categoryTitle: section.title });
    }
  });

  if (spread && (pages.length + 1) % 2 === 1) {
    pages.push({ kind: "blank", key: "blank" });
  }
  pages.push({ kind: "back", key: "back" });

  return { pages, toc };
}

export function toRoman(value: number) {
  const numerals: [number, string][] = [
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let rest = Math.max(1, Math.min(value, 39));
  let result = "";
  for (const [amount, numeral] of numerals) {
    while (rest >= amount) {
      result += numeral;
      rest -= amount;
    }
  }
  return result;
}
