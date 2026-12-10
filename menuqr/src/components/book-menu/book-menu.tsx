"use client";

import { ChevronLeft, ChevronRight, ListOrdered, ShoppingBag, Volume2, VolumeX } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import * as React from "react";

import { MenuCart } from "@/components/public-menu/menu-cart";
import { ProductSheet } from "@/components/public-menu/product-sheet";
import { ReviewSheet } from "@/components/public-menu/review-sheet";
import { useCart } from "@/components/public-menu/use-cart";
import { useMenuTracking } from "@/lib/analytics/use-menu-tracking";
import { localized, tableDisplayName } from "@/lib/i18n/format";
import { useTranslation } from "@/lib/i18n/provider";
import { buildBookPages } from "@/lib/menu/book-pages";
import { bookDialogStyle, bookThemeStyle, resolveBookTheme } from "@/lib/menu/book-theme";
import type { PublicMenu } from "@/lib/menu/get-public-menu";
import { parseOpeningHours, parseSocialLinks } from "@/lib/menu/opening-hours";
import { useVenueLocale } from "@/lib/menu/use-venue-locale";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/database";
import { bookArabic, bookDisplay } from "./book-fonts";
import { BackCoverPage, BlankPage, CoverPage, DividerPage, ProductPage, TocPage } from "./book-pages-view";
import { visibleReaderPages, type BookEngineHandle } from "./engine";
import { FadeEngine } from "./fade-engine";
import { FlipEngine } from "./flip-engine";
import { useFlipSound } from "./use-flip-sound";
import styles from "./book.module.css";

/** Two pages side by side from this width; matches the flip engine's own rule. */
const SPREAD_MIN_WIDTH = 660;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * The luxury book menu: a cover, contents, a divider per category and one
 * dish per page, turned like paper.
 *
 * It lives on the same /menu/[slug] address as the classic menu, so every QR
 * code already printed keeps working, with its table — scans, analytics and
 * orders go through the same hooks as the list does.
 */
export function BookMenu({ menu }: { menu: PublicMenu }) {
  const { restaurant, settings, categories, products, optionGroupsByProduct } = menu;
  const { t, locale, setLocale, dir } = useTranslation();
  const { fallbackLocale, availableLocales } = useVenueLocale(restaurant);
  const rtl = dir === "rtl";

  const theme = React.useMemo(() => resolveBookTheme(settings?.book_theme), [settings?.book_theme]);
  const themeStyle = React.useMemo(() => bookThemeStyle(theme), [theme]);
  const reduced = usePrefersReducedMotion();
  const { tableName, tableId, trackInteraction } = useMenuTracking(restaurant.id, locale);
  const tableLabel = tableName ? tableDisplayName(tableName, t.menu.tableLabel) : null;

  // The stage is measured before the engine mounts: it decides one page or
  // a spread, and the page shape that fills the screen.
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState<{ width: number; height: number } | null>(null);
  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const rect = stage.getBoundingClientRect();
      // The engine sits inside the stage's padding (see .engine).
      setBox({ width: Math.max(0, rect.width - 20), height: Math.max(0, rect.height - 18) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const spread = box ? box.width >= SPREAD_MIN_WIDTH : false;
  // A phone page takes the screen's own shape, within book-like limits; a
  // spread uses a classic page.
  const ratio = box
    ? spread
      ? 0.68
      : Math.min(0.72, Math.max(0.5, box.width / Math.max(1, box.height)))
    : 0.62;

  const name = localized(restaurant, "name", locale, fallbackLocale) || restaurant.name;
  const tagline = localized(restaurant, "description", locale, fallbackLocale);
  const hours = React.useMemo(() => parseOpeningHours(settings?.opening_hours), [settings?.opening_hours]);
  const social = React.useMemo(() => parseSocialLinks(settings?.social_links), [settings?.social_links]);
  const showPrice = settings?.show_prices ?? true;
  const cartEnabled = settings?.enable_cart ?? false;
  // Ordering rides on the basket, exactly as in the classic menu.
  const orderingEnabled = cartEnabled && (settings?.enable_ordering ?? false);

  // The basket, the options sheet, the receipt and the rating sheet are the
  // classic menu's own components, dressed in the book's palette.
  const cart = useCart(optionGroupsByProduct, locale, fallbackLocale);
  const dialogStyle = React.useMemo(() => bookDialogStyle(theme), [theme]);
  const [sheetProduct, setSheetProduct] = React.useState<Product | null>(null);
  const [cartOpen, setCartOpen] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const sound = useFlipSound();

  const addToCart = cart.add;
  const onAdd = React.useCallback(
    (product: Product): "added" | "options" => {
      // A dish with choices to make opens the same sheet the list uses.
      if ((optionGroupsByProduct[product.id] ?? []).length > 0) {
        setSheetProduct(product);
        return "options";
      }
      addToCart({ product, quantity: 1, optionIds: [], unitPrice: Number(product.price) });
      return "added";
    },
    [addToCart, optionGroupsByProduct]
  );

  const { pages: bookPages } = React.useMemo(
    () =>
      buildBookPages({
        categories,
        products,
        locale,
        fallbackLocale,
        otherTitle: t.products.noCategory,
        spread,
      }),
    [categories, products, locale, fallbackLocale, t.products.noCategory, spread]
  );
  const total = bookPages.length;

  const [current, setCurrent] = React.useState(0);
  const engineRef = React.useRef<BookEngineHandle>(null);

  // Photos load for the pages on screen and the next two turns, and stay
  // loaded once seen, so turning back never flashes an empty frame.
  const [loaded, setLoaded] = React.useState<Set<number>>(() => new Set());
  React.useEffect(() => {
    const visible = visibleReaderPages(current, total, spread);
    const reach = spread ? 4 : 2;
    const wanted = [...visible];
    for (let step = 1; step <= reach; step++) wanted.push(Math.max(...visible) + step, Math.min(...visible) - 1);
    setLoaded((previous) => {
      const next = new Set(previous);
      let changed = false;
      for (const index of wanted) {
        if (index >= 0 && index < total && !next.has(index)) {
          next.add(index);
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [current, spread, total]);

  // Pages that have been on screen for a moment are "seen": their entrance
  // animation has played and does not replay on the way back.
  const [seen, setSeen] = React.useState<Set<number>>(() => new Set());
  React.useEffect(() => {
    const visible = visibleReaderPages(current, total, spread);
    const timer = window.setTimeout(() => {
      setSeen((previous) => {
        if (visible.every((index) => previous.has(index))) return previous;
        const next = new Set(previous);
        for (const index of visible) next.add(index);
        return next;
      });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [current, spread, total]);

  // A dish counts as viewed once its page is on screen, as opening it in the
  // classic menu does — and once per visit, however often the guest flips by.
  const tracked = React.useRef(new Set<string>());
  React.useEffect(() => {
    for (const index of visibleReaderPages(current, total, spread)) {
      const page = bookPages[index];
      if (page?.kind === "product" && !tracked.current.has(page.product.id)) {
        tracked.current.add(page.product.id);
        trackInteraction("product", page.product.id);
      }
    }
  }, [current, bookPages, spread, total, trackInteraction]);

  const next = React.useCallback(() => engineRef.current?.next(), []);
  const prev = React.useCallback(() => engineRef.current?.prev(), []);
  const goTo = React.useCallback((index: number) => engineRef.current?.goTo(index), []);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [role='dialog']")) return;
      if (event.key === "ArrowRight") (rtl ? prev : next)();
      else if (event.key === "ArrowLeft") (rtl ? next : prev)();
      else if (event.key === "Home") goTo(0);
      else if (event.key === "End") goTo(total - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, next, prev, rtl, total]);

  // "List view" keeps the scanned table: the same query string, plus view=list.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const listHref = React.useMemo(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", "list");
    return `${pathname}?${params.toString()}`;
  }, [pathname, searchParams]);

  const firstToc = bookPages.findIndex((page) => page.kind === "toc");

  const rendered = bookPages.map((page, index) => {
    switch (page.kind) {
      case "cover":
        return (
          <CoverPage
            key={page.key}
            restaurant={restaurant}
            name={name}
            tagline={tagline}
            locale={locale}
            availableLocales={availableLocales}
            onLocale={setLocale}
            onOpen={next}
            tableLabel={tableLabel}
            t={t}
            rtl={rtl}
          />
        );
      case "toc":
        return (
          <TocPage
            key={page.key}
            entries={page.entries}
            continued={page.continued}
            number={index}
            seen={seen.has(index)}
            onGo={goTo}
            t={t}
          />
        );
      case "divider":
        return (
          <DividerPage
            key={page.key}
            title={page.title}
            description={page.description}
            count={page.count}
            chapter={page.chapter}
            seen={seen.has(index)}
            t={t}
          />
        );
      case "product":
        return (
          <ProductPage
            key={page.key}
            product={page.product}
            categoryTitle={page.categoryTitle}
            number={index}
            locale={locale}
            fallbackLocale={fallbackLocale}
            currency={restaurant.currency}
            showPrice={showPrice}
            loadImage={loaded.has(index)}
            seen={seen.has(index)}
            onAdd={cartEnabled ? onAdd : undefined}
            t={t}
          />
        );
      case "blank":
        return <BlankPage key={page.key} name={name} t={t} />;
      case "back":
        return (
          <BackCoverPage
            key={page.key}
            restaurant={restaurant}
            name={name}
            hours={hours}
            social={social}
            locale={locale}
            listHref={listHref}
            onRate={() => setReviewOpen(true)}
            t={t}
          />
        );
    }
  });

  const hardPages = React.useMemo(() => new Set([0, total - 1]), [total]);
  const Next = rtl ? ChevronLeft : ChevronRight;
  const Prev = rtl ? ChevronRight : ChevronLeft;
  const visible = visibleReaderPages(current, total, spread);
  const atEnd = Math.max(...visible) >= total - 1;

  // Remount on anything that reshapes the page list; see FlipEngine.
  const engineKey = `${locale}:${spread ? "spread" : "single"}:${reduced ? "fade" : "flip"}:${total}`;
  const engineProps = {
    pages: rendered,
    hardPages,
    rtl,
    spread,
    startIndex: Math.min(current, total - 1),
    onPageChange: setCurrent,
    onTurn: sound.play,
  };

  return (
    <div
      className={cn(styles.book, bookDisplay.variable, bookArabic.variable)}
      style={{ ...themeStyle, ["--page-ratio" as string]: String(ratio) }}
      data-script={locale === "ar" ? "arabic" : "latin"}
      dir={dir}
      data-testid="book-menu"
      data-spread={spread ? "true" : "false"}
      data-engine={reduced ? "fade" : "flip"}
    >
      <main
        ref={stageRef}
        className={styles.stage}
        role="region"
        aria-roledescription="book"
        aria-label={t.book.region}
      >
        {!box ? (
          <div className={styles.poster}>
            <div className={styles.posterPage}>
              <CoverPage
                restaurant={restaurant}
                name={name}
                tagline={tagline}
                locale={locale}
                availableLocales={availableLocales}
                onLocale={setLocale}
                t={t}
                rtl={rtl}
              />
            </div>
          </div>
        ) : (
          <div className={styles.engine}>
            {reduced ? (
              <FadeEngine key={engineKey} ref={engineRef} {...engineProps} />
            ) : (
              <FlipEngine key={engineKey} ref={engineRef} ratio={ratio} {...engineProps} />
            )}
          </div>
        )}
      </main>

      <nav className={styles.bar} aria-label={t.book.region}>
        <div className={styles.barGroup}>
          <button
            type="button"
            className={styles.barButton}
            onClick={prev}
            disabled={current === 0}
            aria-label={t.book.previousPage}
            data-testid="book-prev"
          >
            <Prev className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            className={styles.barButton}
            onClick={() => goTo(firstToc > 0 ? firstToc : 1)}
            aria-label={t.book.goToContents}
            data-testid="book-contents"
          >
            <ListOrdered className="size-5" aria-hidden />
          </button>
        </div>

        <p className={cn(styles.serif, styles.pageCount)} aria-live="polite" data-testid="book-page">
          <span className="sr-only">{t.book.page} </span>
          {/* The book's own numbering, as printed at the foot of each page:
              the contents is page 1 and the covers carry no number. Isolated
              left-to-right, or Arabic text would lay "1 / 20" out as "20 / 1". */}
          {current === 0 || current === total - 1 ? (
            <span aria-hidden>◆</span>
          ) : (
            <bdi dir="ltr">
              {current} / {total - 2}
            </bdi>
          )}
        </p>

        <div className={styles.barGroup}>
          <button
            type="button"
            className={styles.barButton}
            onClick={() => sound.setOn(!sound.on)}
            aria-pressed={sound.on}
            aria-label={t.book.pageSound}
            data-testid="book-sound"
          >
            {sound.on ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
          </button>
          {cartEnabled && cart.count > 0 ? (
            <button
              type="button"
              className={cn(styles.barButton, styles.cartButton)}
              onClick={() => setCartOpen(true)}
              aria-label={`${t.menu.cart} (${cart.count})`}
              data-testid="book-cart"
            >
              <ShoppingBag className="size-5" aria-hidden />
              <span className={styles.cartCount}>{cart.count}</span>
            </button>
          ) : null}
          <button
            type="button"
            className={styles.barButton}
            onClick={next}
            disabled={atEnd}
            aria-label={t.book.nextPage}
            data-testid="book-next"
          >
            <Next className="size-5" aria-hidden />
          </button>
        </div>
      </nav>

      <ProductSheet
        themeStyle={dialogStyle}
        product={sheetProduct}
        optionGroups={sheetProduct ? (optionGroupsByProduct[sheetProduct.id] ?? []) : []}
        open={Boolean(sheetProduct)}
        onOpenChange={(open) => !open && setSheetProduct(null)}
        locale={locale}
        fallbackLocale={fallbackLocale}
        currency={restaurant.currency}
        showPrice={showPrice}
        showImage={settings?.show_product_images ?? true}
        cartEnabled={cartEnabled}
        t={t}
        onAddToCart={cart.add}
      />

      {cartEnabled ? (
        <MenuCart
          open={cartOpen}
          onOpenChange={setCartOpen}
          items={cart.cart}
          onChangeQuantity={cart.changeQuantity}
          onRemove={cart.remove}
          onClear={() => {
            cart.clear();
            setCartOpen(false);
          }}
          onOrderPlaced={cart.clear}
          locale={locale}
          fallbackLocale={fallbackLocale}
          currency={restaurant.currency}
          t={t}
          themeStyle={dialogStyle}
          orderingEnabled={orderingEnabled}
          restaurantId={restaurant.id}
          tableId={tableId}
        />
      ) : null}

      <ReviewSheet
        themeStyle={dialogStyle}
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        restaurantId={restaurant.id}
        tableId={tableId}
        t={t}
      />
    </div>
  );
}
