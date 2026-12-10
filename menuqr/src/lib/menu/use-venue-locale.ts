"use client";

import * as React from "react";

import { isLocale, locales, STORAGE_KEY, type Locale } from "@/lib/i18n/config";
import { useTranslation } from "@/lib/i18n/provider";
import type { Restaurant } from "@/types/database";

/**
 * The languages a venue offers, and the one a guest starts in: first-time
 * visitors get the venue's own language; a guest who has already chosen one
 * keeps it. Shared by the classic menu and the book so they cannot disagree.
 */
export function useVenueLocale(restaurant: Pick<Restaurant, "default_language" | "available_languages">) {
  const { setLocale } = useTranslation();
  const fallbackLocale = restaurant.default_language;

  const availableLocales = React.useMemo(() => {
    const list = (restaurant.available_languages ?? []).filter((value): value is Locale => isLocale(value));
    return list.length > 0 ? list : [...locales];
  }, [restaurant.available_languages]);

  React.useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    if (!isLocale(stored) && availableLocales.includes(fallbackLocale)) {
      setLocale(fallbackLocale);
    }
    // Once, on arrival: a later change is the guest's own choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { fallbackLocale, availableLocales };
}
