"use client";

import * as React from "react";

import type { Locale } from "@/lib/i18n/config";
import { localized } from "@/lib/i18n/format";
import type { OptionGroupWithOptions } from "@/lib/menu/get-public-menu";
import type { CartItem } from "./menu-cart";
import type { CartSelection } from "./product-sheet";

/**
 * The guest's basket, shared by the classic menu and the book so the two
 * cannot disagree on what "the same dish twice" means: same dish and same
 * options make one line with a bigger quantity, capped at 99.
 */
export function useCart(
  optionGroupsByProduct: Record<string, OptionGroupWithOptions[]>,
  locale: Locale,
  fallbackLocale: Locale
) {
  const [cart, setCart] = React.useState<CartItem[]>([]);

  const add = React.useCallback(
    (selection: CartSelection) => {
      const optionIds = [...selection.optionIds].sort();
      const key = `${selection.product.id}:${optionIds.join(",")}`;
      const groups = optionGroupsByProduct[selection.product.id] ?? [];
      const optionLabels = optionIds
        .map((id) => {
          const option = groups.flatMap((group) => group.options).find((candidate) => candidate.id === id);
          return option ? localized(option, "name", locale, fallbackLocale) : null;
        })
        .filter((value): value is string => Boolean(value));

      setCart((current) => {
        const existing = current.find((item) => item.key === key);
        if (existing) {
          return current.map((item) =>
            item.key === key ? { ...item, quantity: Math.min(99, item.quantity + selection.quantity) } : item
          );
        }
        return [
          ...current,
          {
            key,
            product: selection.product,
            quantity: selection.quantity,
            optionLabels,
            optionIds: selection.optionIds,
            unitPrice: selection.unitPrice,
          },
        ];
      });
    },
    [optionGroupsByProduct, locale, fallbackLocale]
  );

  const changeQuantity = React.useCallback((key: string, quantity: number) => {
    setCart((current) =>
      quantity <= 0
        ? current.filter((item) => item.key !== key)
        : current.map((item) => (item.key === key ? { ...item, quantity: Math.min(99, quantity) } : item))
    );
  }, []);

  const remove = React.useCallback((key: string) => {
    setCart((current) => current.filter((item) => item.key !== key));
  }, []);

  const clear = React.useCallback(() => setCart([]), []);

  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  return { cart, count, add, changeQuantity, remove, clear };
}
