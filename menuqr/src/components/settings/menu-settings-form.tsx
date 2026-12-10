"use client";

import { BookOpen, Check, List, RotateCcw } from "lucide-react";
import * as React from "react";

import { ColorField, HEX_COLOR } from "@/components/shared/color-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertText, Field, Separator } from "@/components/ui/misc";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { translateDataError } from "@/lib/auth/error-map";
import { localeDirection, localeLabel, locales } from "@/lib/i18n/config";
import { useTranslation } from "@/lib/i18n/provider";
import {
  BOOK_THEME_DEFAULTS,
  BOOK_THEME_KEYS,
  resolveBookTheme,
  serializeBookTheme,
  type BookTheme,
  type BookThemeKey,
} from "@/lib/menu/book-theme";
import { notifyMenuChanged } from "@/lib/menu/revalidate";
import { useRestaurant } from "@/lib/restaurants/provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { MenuStyle } from "@/types/database";

export function MenuSettingsForm() {
  const { t } = useTranslation();
  const { restaurant, settings, setSettings, can } = useRestaurant();
  const toast = useToast();
  const canWrite = can("settings:write");

  const [values, setValues] = React.useState({
    show_unavailable_products: settings?.show_unavailable_products ?? true,
    show_prices: settings?.show_prices ?? true,
    enable_search: settings?.enable_search ?? true,
    show_product_images: settings?.show_product_images ?? true,
    enable_cart: settings?.enable_cart ?? false,
    enable_ordering: settings?.enable_ordering ?? false,
    allow_search_indexing: settings?.allow_search_indexing ?? true,
    announcement_ar: settings?.announcement_ar ?? "",
    announcement_fr: settings?.announcement_fr ?? "",
    announcement_en: settings?.announcement_en ?? "",
  });
  const [menuStyle, setMenuStyle] = React.useState<MenuStyle>(settings?.menu_style ?? "classic");
  const [bookTheme, setBookTheme] = React.useState<BookTheme>(() => resolveBookTheme(settings?.book_theme));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const colorLabels: Record<BookThemeKey, string> = {
    cover: t.settings.colorCover,
    gold: t.settings.colorGold,
    accent: t.settings.colorAccent,
    paper: t.settings.colorPaper,
    ink: t.settings.colorInk,
  };
  const badColor = BOOK_THEME_KEYS.some((key) => !HEX_COLOR.test(bookTheme[key]));
  const themeIsDefault = serializeBookTheme(bookTheme) === null;

  const toggles = [
    { key: "show_unavailable_products", label: t.settings.showUnavailable, help: t.settings.showUnavailableHelp },
    { key: "show_prices", label: t.settings.showPrices },
    { key: "show_product_images", label: t.settings.showImages },
    { key: "enable_search", label: t.settings.enableSearch },
    { key: "enable_cart", label: t.menu.cart, help: t.menu.cartNote },
    { key: "enable_ordering", label: t.settings.enableOrdering, help: t.settings.enableOrderingHelp },
    { key: "allow_search_indexing", label: t.settings.allowIndexing, help: t.settings.allowIndexingHelp },
  ] as const;

  const save = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    if (badColor) {
      setError(t.validation.invalidColor);
      return;
    }

    setSaving(true);
    setError(null);
    const { data, error: updateError } = await supabase
      .from("restaurant_settings")
      .update({
        show_unavailable_products: values.show_unavailable_products,
        show_prices: values.show_prices,
        enable_search: values.enable_search,
        show_product_images: values.show_product_images,
        enable_cart: values.enable_cart,
        // Ordering without the basket would collect orders from a list no
        // guest was shown, so it is stored off when the basket goes off.
        enable_ordering: values.enable_cart && values.enable_ordering,
        allow_search_indexing: values.allow_search_indexing,
        announcement_ar: values.announcement_ar.trim() || null,
        announcement_fr: values.announcement_fr.trim() || null,
        announcement_en: values.announcement_en.trim() || null,
        menu_style: menuStyle,
        // Only what differs from the house palette is stored, so a later
        // change to the defaults reaches every venue that never chose.
        book_theme: serializeBookTheme(bookTheme),
      })
      .eq("restaurant_id", restaurant.id)
      .select("*")
      .single();
    setSaving(false);

    if (updateError || !data) {
      setError(translateDataError(updateError?.message, t));
      return;
    }

    setSettings(data);
    notifyMenuChanged(restaurant.slug);
    toast({ title: t.restaurant.saved, variant: "success" });
  };

  return (
    <div className="space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertText className="text-foreground">{error}</AlertText>
        </Alert>
      ) : null}

      <section className="space-y-3" aria-labelledby="menu-style-heading">
        <div>
          <h3 id="menu-style-heading" className="text-sm font-semibold">
            {t.settings.menuStyle}
          </h3>
          <p className="text-xs text-muted-foreground">{t.settings.menuStyleHelp}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-labelledby="menu-style-heading">
          {(
            [
              ["classic", List, t.settings.styleClassic, t.settings.styleClassicHelp],
              ["book", BookOpen, t.settings.styleBook, t.settings.styleBookHelp],
            ] as const
          ).map(([value, Icon, label, help]) => {
            const selected = menuStyle === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!canWrite}
                onClick={() => setMenuStyle(value)}
                data-testid={`menu-style-${value}`}
                className={cn(
                  "relative flex items-start gap-3 rounded-xl border p-4 text-start transition-colors disabled:opacity-60",
                  selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/50"
                )}
              >
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-lg",
                    value === "book" ? "bg-[#2B1A12] text-[#E6C77A]" : "bg-muted text-foreground"
                  )}
                  aria-hidden
                >
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{help}</span>
                </span>
                {selected ? <Check className="absolute end-3 top-3 size-4 text-primary" aria-hidden /> : null}
              </button>
            );
          })}
        </div>

        {menuStyle === "book" ? (
          <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">{t.settings.bookColors}</h4>
                <p className="text-xs text-muted-foreground">{t.settings.bookColorsHelp}</p>
              </div>
              {!themeIsDefault && canWrite ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setBookTheme({ ...BOOK_THEME_DEFAULTS })}
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  {t.settings.resetColors}
                </Button>
              ) : null}
            </div>

            {/* A strip in the chosen colours, so the five swatches read as
                one palette rather than five separate decisions. */}
            <div
              className="flex h-10 overflow-hidden rounded-lg border border-border"
              aria-hidden
              style={{ background: HEX_COLOR.test(bookTheme.paper) ? bookTheme.paper : undefined }}
            >
              <span className="w-1/4" style={{ background: bookTheme.cover }} />
              <span className="w-2" style={{ background: bookTheme.gold }} />
              <span className="flex flex-1 items-center px-3 font-serif text-sm" style={{ color: bookTheme.ink }}>
                Couscous · 18.000 DT
              </span>
              <span className="w-8" style={{ background: bookTheme.accent }} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {BOOK_THEME_KEYS.map((key) => (
                <ColorField
                  key={key}
                  label={colorLabels[key]}
                  value={bookTheme[key]}
                  fallback={BOOK_THEME_DEFAULTS[key]}
                  disabled={!canWrite}
                  error={HEX_COLOR.test(bookTheme[key]) ? undefined : t.validation.invalidColor}
                  onChange={(value) => setBookTheme((current) => ({ ...current, [key]: value }))}
                />
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <Separator />

      <ul className="divide-y divide-border rounded-lg border border-border">
        {toggles.map((toggle) => (
          <li key={toggle.key}>
            <label className="flex items-center justify-between gap-4 p-3">
              <span>
                <span className="block text-sm font-medium">{toggle.label}</span>
                {"help" in toggle && toggle.help ? (
                  <span className="block text-xs text-muted-foreground">{toggle.help}</span>
                ) : null}
              </span>
              <Switch
                checked={values[toggle.key]}
                disabled={!canWrite}
                onCheckedChange={(checked) => setValues((current) => ({ ...current, [toggle.key]: checked }))}
              />
            </label>
          </li>
        ))}
      </ul>

      <Separator />

      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">{t.settings.announcement}</h3>
          <p className="text-xs text-muted-foreground">{t.settings.announcementHelp}</p>
        </div>

        {locales.map((locale) => (
          <Field key={locale} label={localeLabel[locale]} htmlFor={`announcement_${locale}`}>
            <Input
              id={`announcement_${locale}`}
              dir={localeDirection[locale]}
              disabled={!canWrite}
              value={values[`announcement_${locale}`]}
              onChange={(event) =>
                setValues((current) => ({ ...current, [`announcement_${locale}`]: event.target.value }))
              }
            />
          </Field>
        ))}
      </div>

      {canWrite ? (
        <Button loading={saving} onClick={() => void save()}>
          {t.common.save}
        </Button>
      ) : null}
    </div>
  );
}
