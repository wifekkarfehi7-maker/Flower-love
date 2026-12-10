import type { Dictionary } from "@/lib/i18n/types";
import type { ProductBadge } from "@/types/database";

/** The fixed vocabulary the database accepts (products_badges_check). */
export const PRODUCT_BADGES: ProductBadge[] = ["signature", "new", "spicy", "vegetarian"];

export function badgeLabel(badge: ProductBadge, t: Dictionary) {
  const labels: Record<ProductBadge, string> = {
    signature: t.products.badgeSignature,
    new: t.products.badgeNew,
    spicy: t.products.badgeSpicy,
    vegetarian: t.products.badgeVegetarian,
  };
  return labels[badge];
}

/** Keeps a list in canonical order and drops anything the database would refuse. */
export function normalizeBadges(values: readonly string[] | null | undefined): ProductBadge[] {
  const present = new Set(values ?? []);
  return PRODUCT_BADGES.filter((badge) => present.has(badge));
}
