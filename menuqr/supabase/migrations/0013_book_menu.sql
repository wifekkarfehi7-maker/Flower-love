-- ============================================================================
-- Skanini — 0013_book_menu
--
-- What the book-style menu needs that the schema did not have yet. Additive
-- only: every existing row keeps behaving exactly as before, because each new
-- column defaults to "nothing changes" — the classic menu, no badges, no
-- ingredients, the default palette.
--
-- No new grants or policies: the tables keep their table-level grants from
-- 0007 and their RLS policies, which already cover new columns. A guest reads
-- these through the same "public reads" policies as the rest of the menu.
-- ============================================================================

-- How the public menu is presented. A text with a check rather than a new
-- enum type: two values, and a check is easier to extend than an enum is to
-- alter inside a transaction.
alter table public.restaurant_settings
  add column if not exists menu_style text not null default 'classic';

alter table public.restaurant_settings
  drop constraint if exists restaurant_settings_menu_style_check;
alter table public.restaurant_settings
  add constraint restaurant_settings_menu_style_check
  check (menu_style in ('classic', 'book'));

-- The book's colours, each optional: null, or any key left out, means the
-- default palette. Only five known keys and only #rrggbb values are accepted,
-- because these end up in a style attribute on a public page — a free-form
-- string there is a way to inject CSS, so the database refuses one even if a
-- client skips the form's validation.
alter table public.restaurant_settings
  add column if not exists book_theme jsonb;

alter table public.restaurant_settings
  drop constraint if exists restaurant_settings_book_theme_check;
alter table public.restaurant_settings
  add constraint restaurant_settings_book_theme_check
  check (
    book_theme is null
    or (
      jsonb_typeof(book_theme) = 'object'
      and (book_theme - array['cover', 'gold', 'accent', 'paper', 'ink']) = '{}'::jsonb
      and not jsonb_path_exists(
        book_theme,
        '$.* ? (@.type() != "string" || !(@ like_regex "^#[0-9a-fA-F]{6}$"))'
      )
    )
  );

-- Badges shown on a dish. A fixed vocabulary, so every language and every
-- theme can render each one properly instead of showing whatever was typed.
alter table public.products
  add column if not exists badges text[] not null default '{}';

alter table public.products
  drop constraint if exists products_badges_check;
alter table public.products
  add constraint products_badges_check
  check (
    badges <@ array['signature', 'new', 'spicy', 'vegetarian']::text[]
    and cardinality(badges) <= 4
  );

-- Ingredients, per language like the name and description beside them.
alter table public.products
  add column if not exists ingredients_ar text,
  add column if not exists ingredients_fr text,
  add column if not exists ingredients_en text;

alter table public.products
  drop constraint if exists products_ingredients_length_check;
alter table public.products
  add constraint products_ingredients_length_check
  check (
    coalesce(char_length(ingredients_ar), 0) <= 300
    and coalesce(char_length(ingredients_fr), 0) <= 300
    and coalesce(char_length(ingredients_en), 0) <= 300
  );
