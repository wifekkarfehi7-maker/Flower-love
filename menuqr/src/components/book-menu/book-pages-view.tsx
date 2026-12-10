"use client";

import { Check, ChevronLeft, ChevronRight, Facebook, Globe, ImageIcon, Instagram, List, MapPin, Phone, Plus, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import * as React from "react";

import { SITE_NAME } from "@/lib/config";
import { localeLabel, type Locale } from "@/lib/i18n/config";
import { formatPrice, localized } from "@/lib/i18n/format";
import type { Dictionary } from "@/lib/i18n/types";
import { badgeLabel, normalizeBadges } from "@/lib/menu/badges";
import { toRoman, type TocEntry } from "@/lib/menu/book-pages";
import type { OpeningHoursEntry, SocialLinks } from "@/lib/menu/opening-hours";
import { cn } from "@/lib/utils";
import type { Product, Restaurant } from "@/types/database";
import styles from "./book.module.css";

export function Ornament({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 14" className={cn(styles.ornament, className)} aria-hidden fill="none">
      <path d="M0 7h84" stroke="currentColor" strokeWidth="1" />
      <path d="M116 7h84" stroke="currentColor" strokeWidth="1" />
      <path d="M100 1.5 105.5 7 100 12.5 94.5 7Z" fill="currentColor" />
      <circle cx="88" cy="7" r="1.6" fill="currentColor" />
      <circle cx="112" cy="7" r="1.6" fill="currentColor" />
    </svg>
  );
}

function Corner({ corner }: { corner: "tl" | "tr" | "bl" | "br" }) {
  return (
    <svg viewBox="0 0 40 40" className={styles.corner} data-corner={corner} aria-hidden fill="none">
      <path d="M2 22V7a5 5 0 0 1 5-5h15" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 28V13a5 5 0 0 1 5-5h15" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
      <path d="M22 2c4 0 6.5 2.6 6.5 6.2M2 22c0 4 2.6 6.5 6.2 6.5" stroke="currentColor" strokeWidth="0.8" />
      <path d="M13 13 9.5 9.5" stroke="currentColor" strokeWidth="1" />
      <circle cx="8" cy="8" r="1.8" fill="currentColor" />
    </svg>
  );
}

/** Two gold hairlines with a flourish in each corner. */
export function Frame() {
  return (
    <span className={styles.frame} aria-hidden>
      <Corner corner="tl" />
      <Corner corner="tr" />
      <Corner corner="bl" />
      <Corner corner="br" />
    </span>
  );
}

function Rule() {
  return (
    <svg viewBox="0 0 120 10" className={styles.rule} aria-hidden fill="none">
      <path d="M0 5h50M70 5h50" stroke="currentColor" strokeWidth="1" />
      <path d="M60 1.5 63.5 5 60 8.5 56.5 5Z" fill="currentColor" />
    </svg>
  );
}

/** A served dish under a cloche, for a dish without its photo yet. */
function Cloche() {
  return (
    <svg viewBox="0 0 120 84" fill="none" aria-hidden>
      <path d="M8 66h104" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 66a44 40 0 0 1 88 0" stroke="currentColor" strokeWidth="1.6" />
      <path d="M30 54a30 27 0 0 1 20-21" stroke="currentColor" strokeWidth="1.2" opacity="0.55" strokeLinecap="round" />
      <circle cx="60" cy="21" r="4" stroke="currentColor" strokeWidth="1.6" />
      <path d="M22 74h76" stroke="currentColor" strokeWidth="1" opacity="0.5" strokeLinecap="round" />
    </svg>
  );
}

function Folio({ number }: { number: number }) {
  return <div className={styles.folio}>{number}</div>;
}

/** Local demo illustrations are SVG, which the image optimiser will not take. */
function isSvg(src: string) {
  return /\.svg($|\?)/i.test(src);
}

export function CoverPage({
  restaurant,
  name,
  tagline,
  locale,
  availableLocales,
  onLocale,
  onOpen,
  tableLabel,
  t,
  rtl,
}: {
  restaurant: Restaurant;
  name: string;
  tagline: string;
  /** "Table 7" when the guest scanned a table's code. */
  tableLabel?: string | null;
  locale: Locale;
  availableLocales: Locale[];
  onLocale: (locale: Locale) => void;
  onOpen?: () => void;
  t: Dictionary;
  rtl: boolean;
}) {
  const Arrow = rtl ? ChevronLeft : ChevronRight;
  return (
    <div className={cn(styles.page, styles.cover)} data-page="cover">
      <Frame />
      <div className={styles.logo}>
        <div className={styles.logoInner}>
          {restaurant.logo_url ? (
            <Image
              src={restaurant.logo_url}
              alt=""
              fill
              sizes="200px"
              className="object-cover"
              unoptimized={isSvg(restaurant.logo_url)}
              priority
            />
          ) : (
            <span className={cn(styles.serif, styles.monogram, styles.gold)} aria-hidden>
              {name.trim().charAt(0)}
            </span>
          )}
        </div>
      </div>

      <h1 className={cn(styles.serif, styles.coverTitle, styles.gold)}>{name}</h1>
      <Ornament />
      {tagline ? <p className={styles.tagline}>{tagline}</p> : null}
      {tableLabel ? (
        <p className={styles.tableChip} data-testid="book-table">
          {tableLabel}
        </p>
      ) : null}

      {availableLocales.length > 1 ? (
        <div className={styles.langs} role="group" aria-label={t.common.language}>
          {availableLocales.map((option) => (
            <button
              key={option}
              type="button"
              className={styles.lang}
              aria-pressed={option === locale}
              onClick={() => onLocale(option)}
              data-testid={`book-lang-${option}`}
            >
              {localeLabel[option]}
            </button>
          ))}
        </div>
      ) : null}

      {onOpen ? (
        <button type="button" className={styles.openHint} onClick={onOpen} data-testid="book-open">
          <span>{t.book.openHint}</span>
          <Arrow className="size-5" aria-hidden />
        </button>
      ) : (
        <div className={styles.openHint}>
          <span>{t.book.openHint}</span>
        </div>
      )}
    </div>
  );
}

export function TocPage({
  entries,
  continued,
  number,
  seen,
  onGo,
  t,
}: {
  entries: TocEntry[];
  continued: boolean;
  number: number;
  seen: boolean;
  onGo: (page: number) => void;
  t: Dictionary;
}) {
  return (
    <div className={cn(styles.page, styles.toc)} data-page="toc" data-seen={seen}>
      <Frame />
      <h2 className={cn(styles.serif, styles.pageHeading)}>{continued ? t.book.contentsContinued : t.book.contents}</h2>
      <Ornament />
      <ol className={styles.tocList}>
        {entries.map((entry) => (
          <li key={entry.categoryId}>
            <button type="button" className={styles.tocRow} onClick={() => onGo(entry.page)} data-testid="book-toc-entry">
              <span className={cn(styles.serif, styles.tocTitle)}>{entry.title}</span>
              <span className={styles.tocLeader} aria-hidden />
              <span className={styles.tocPage}>{entry.page}</span>
            </button>
          </li>
        ))}
      </ol>
      <Folio number={number} />
    </div>
  );
}

export function DividerPage({
  title,
  description,
  count,
  chapter,
  seen,
  t,
}: {
  title: string;
  description: string;
  count: number;
  chapter: number;
  seen: boolean;
  t: Dictionary;
}) {
  return (
    <div className={cn(styles.page, styles.divider)} data-page="divider" data-seen={seen}>
      <Frame />
      <span className={cn(styles.serif, styles.chapter, styles.gold)} aria-hidden>
        {toRoman(chapter)}
      </span>
      <Ornament />
      <h2 className={cn(styles.serif, styles.dividerTitle)}>{title}</h2>
      {description ? <p className={styles.dividerText}>{description}</p> : null}
      <p className={styles.dividerCount}>
        {count} {count === 1 ? t.book.dish : t.book.dishes}
      </p>
    </div>
  );
}

export const ProductPage = React.memo(function ProductPage({
  product,
  categoryTitle,
  number,
  locale,
  fallbackLocale,
  currency,
  showPrice,
  loadImage,
  seen,
  onAdd,
  t,
}: {
  product: Product;
  categoryTitle: string;
  number: number;
  locale: Locale;
  fallbackLocale: Locale;
  currency: string;
  showPrice: boolean;
  /** Only pages near the reader load their photo; see BookMenu. */
  loadImage: boolean;
  /** Seen pages skip the entrance animation; see book.module.css. */
  seen: boolean;
  /** Present when the venue has the basket on. */
  onAdd?: (product: Product) => "added" | "options";
  t: Dictionary;
}) {
  const [justAdded, setJustAdded] = React.useState(false);
  React.useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(false), 1400);
    return () => window.clearTimeout(timer);
  }, [justAdded]);
  const name = localized(product, "name", locale, fallbackLocale);
  const description = localized(product, "description", locale, fallbackLocale);
  const ingredients = localized(product, "ingredients", locale, fallbackLocale);
  const badges = normalizeBadges(product.badges);

  return (
    <article className={styles.page} data-page="product" data-product-id={product.id} data-seen={seen}>
      <Frame />
      <div className={styles.photo}>
        {product.image_url && loadImage ? (
          <Image
            src={product.image_url}
            alt={name}
            fill
            sizes="(max-width: 660px) 92vw, 46vw"
            unoptimized={isSvg(product.image_url)}
          />
        ) : (
          <span className={styles.photoEmpty} aria-hidden>
            {product.image_url ? <ImageIcon className="size-8 opacity-60" /> : <Cloche />}
          </span>
        )}
      </div>

      {onAdd ? (
        <button
          type="button"
          className={styles.addButton}
          data-added={justAdded}
          onClick={() => {
            if (onAdd(product) === "added") setJustAdded(true);
          }}
          aria-label={`${t.book.addDish} — ${name}`}
          data-testid="book-add"
        >
          {justAdded ? <Check aria-hidden /> : <Plus aria-hidden />}
          <span>{justAdded ? t.book.added : t.book.addDish}</span>
        </button>
      ) : null}

      <div className={styles.dish}>
        <p className={styles.kicker}>{categoryTitle}</p>
        <h3 className={cn(styles.serif, styles.dishName)}>{name}</h3>
        <Rule />
        {showPrice ? <p className={styles.price}>{formatPrice(product.price, currency, locale)}</p> : null}
        {description ? <p className={styles.description}>{description}</p> : null}
        {ingredients ? (
          <p className={styles.ingredients}>
            <span className="sr-only">{t.book.ingredients}: </span>
            {ingredients}
          </p>
        ) : null}
        {badges.length > 0 ? (
          <ul className={styles.badges}>
            {badges.map((badge) => (
              <li key={badge} className={styles.badge} data-badge={badge}>
                {badgeLabel(badge, t)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <Folio number={number} />
    </article>
  );
});

export function BlankPage({ name, t }: { name: string; t: Dictionary }) {
  return (
    <div className={cn(styles.page, styles.blank)} data-page="blank">
      <Frame />
      <Ornament />
      <p className={cn(styles.serif, styles.enjoy)}>{t.book.enjoy}</p>
      <p className="text-sm opacity-70">{name}</p>
      <Ornament />
    </div>
  );
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function dayName(day: number, locale: Locale) {
  // 2024-01-07 was a Sunday, so 7 + day lands on the right weekday.
  const date = new Date(Date.UTC(2024, 0, 7 + day, 12));
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : locale === "fr" ? "fr-TN" : "en-GB", {
    weekday: "short",
    timeZone: "UTC",
  }).format(date);
}

/** Consecutive days with the same hours share one line, as a menu card would print them. */
function groupHours(hours: OpeningHoursEntry[]) {
  const byDay = new Map(hours.map((entry) => [entry.day, entry]));
  const groups: { from: number; to: number; text: string | null; days: number[] }[] = [];
  for (const day of DAY_ORDER) {
    const entry = byDay.get(day);
    const text = !entry ? undefined : entry.closed ? null : `${entry.open}–${entry.close}`;
    if (text === undefined) continue;
    const last = groups[groups.length - 1];
    if (last && last.text === text && DAY_ORDER.indexOf(last.to) === DAY_ORDER.indexOf(day) - 1) {
      last.to = day;
      last.days.push(day);
    } else {
      groups.push({ from: day, to: day, text, days: [day] });
    }
  }
  return groups;
}

export function BackCoverPage({
  restaurant,
  name,
  hours,
  social,
  locale,
  listHref,
  onRate,
  t,
}: {
  restaurant: Restaurant;
  name: string;
  hours: OpeningHoursEntry[];
  social: SocialLinks;
  locale: Locale;
  listHref: string;
  onRate?: () => void;
  t: Dictionary;
}) {
  const groups = groupHours(hours);
  const today = new Date().getDay();
  const mapsHref =
    restaurant.google_maps_url ??
    (restaurant.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${restaurant.address} ${name}`)}`
      : null);

  return (
    <div className={cn(styles.page, styles.back)} data-page="back">
      <Frame />
      <h2 className={cn(styles.serif, styles.backTitle, styles.gold)}>{name}</h2>
      <Ornament />

      {restaurant.address || mapsHref ? (
        <section className={styles.backSection}>
          <p className={styles.backLabel}>{t.book.findUs}</p>
          {restaurant.address ? <p>{restaurant.address}</p> : null}
        </section>
      ) : null}

      {groups.length > 0 ? (
        <section className={styles.backSection}>
          <p className={styles.backLabel}>{t.book.hours}</p>
          <dl className={styles.hours} dir="auto">
            {groups.map((group) => (
              <React.Fragment key={group.from}>
                <dt data-today={group.days.includes(today)}>
                  {group.from === group.to
                    ? dayName(group.from, locale)
                    : `${dayName(group.from, locale)} – ${dayName(group.to, locale)}`}
                </dt>
                <dd data-today={group.days.includes(today)} dir="ltr">
                  {group.text ?? t.book.closedToday}
                </dd>
              </React.Fragment>
            ))}
          </dl>
        </section>
      ) : null}

      <div className={styles.backButtons}>
        {mapsHref ? (
          <a className={styles.backButton} href={mapsHref} target="_blank" rel="noreferrer noopener">
            <MapPin aria-hidden />
            {t.book.openMaps}
          </a>
        ) : null}
        {restaurant.phone ? (
          <a className={styles.backButton} href={`tel:${restaurant.phone.replace(/\s/g, "")}`}>
            <Phone aria-hidden />
            <span dir="ltr">{restaurant.phone}</span>
          </a>
        ) : null}
        {social.instagram ? (
          <a className={styles.backButton} href={social.instagram} target="_blank" rel="noreferrer noopener" aria-label="Instagram">
            <Instagram aria-hidden />
            Instagram
          </a>
        ) : null}
        {social.facebook ? (
          <a className={styles.backButton} href={social.facebook} target="_blank" rel="noreferrer noopener" aria-label="Facebook">
            <Facebook aria-hidden />
            Facebook
          </a>
        ) : null}
        {social.website ? (
          <a className={styles.backButton} href={social.website} target="_blank" rel="noreferrer noopener">
            <Globe aria-hidden />
            {t.restaurant.website}
          </a>
        ) : null}
      </div>

      {onRate ? (
        <button type="button" className={styles.rateButton} onClick={onRate} data-testid="book-rate">
          <Star aria-hidden />
          {t.reviews.rateCta}
        </button>
      ) : null}

      <div className={styles.powered}>
        <a href={listHref} data-testid="book-list-view">
          <List className="me-1 inline size-3.5 align-[-2px]" aria-hidden />
          {t.book.listView}
        </a>
        <span>
          {t.menu.poweredBy}{" "}
          <Link href="/" className="font-semibold">
            {SITE_NAME}
          </Link>
        </span>
      </div>
    </div>
  );
}
