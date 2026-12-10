-- ============================================================================
-- MenuQR — seed
-- 1. The three subscription plans (required: a new restaurant is put on the
--    free plan by the restaurants bootstrap trigger).
-- 2. seed_demo_restaurant() / remove_demo_restaurant() — an optional demo
--    café with realistic Tunisian menu items, easy to add and easy to drop.
--
-- Feature lists are stored as translation KEYS, not sentences: the app renders
-- them from its own ar/fr/en dictionaries so plans stay multilingual.
-- ============================================================================

insert into public.subscription_plans (
  code, name_ar, name_fr, name_en,
  description_ar, description_fr, description_en,
  price_monthly, price_yearly, currency,
  max_categories, max_products, max_tables, max_members,
  features, sort_order
) values
(
  'free',
  'تجريبي', 'Essai', 'Trial',
  'جرّب المنيو الرقمي ورمز QR بلا ما تخلّص.',
  'Essayez le menu digital et le QR code, gratuitement.',
  'Try the digital menu and QR code, free.',
  0, 0, 'TND',
  5, 30, 3, 1,
  '["menu_digital","qr_basic","languages_three","mobile_menu"]'::jsonb,
  1
),
(
  'pro',
  'اشتراك', 'Abonnement', 'Subscription',
  'كل المزايا بلا حدود: منتوجات، طاولات، طلبات من التليفون وتحليلات.',
  'Tout, sans limite : produits, tables, commandes depuis le téléphone et statistiques.',
  'Everything, with no limits: products, tables, phone ordering and analytics.',
  79.000, 790.000, 'TND',
  null, null, null, 10,
  '["everything_free","categories_unlimited","products_unlimited","tables_unlimited","qr_per_table","ordering","analytics","custom_branding","product_options","priority_support"]'::jsonb,
  2
)

on conflict (code) do update set
  name_ar = excluded.name_ar,
  name_fr = excluded.name_fr,
  name_en = excluded.name_en,
  description_ar = excluded.description_ar,
  description_fr = excluded.description_fr,
  description_en = excluded.description_en,
  price_monthly = excluded.price_monthly,
  price_yearly = excluded.price_yearly,
  max_categories = excluded.max_categories,
  max_products = excluded.max_products,
  max_tables = excluded.max_tables,
  max_members = excluded.max_members,
  features = excluded.features,
  sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- Demo restaurant
--   select public.seed_demo_restaurant('<your-user-uuid>');
--   select public.remove_demo_restaurant();
-- ---------------------------------------------------------------------------

create or replace function public.seed_demo_restaurant(
  p_owner uuid,
  p_slug text default 'cafe-el-medina'
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant uuid;
  v_breakfast uuid;
  v_pizza uuid;
  v_sandwich uuid;
  v_drinks uuid;
  v_desserts uuid;
  v_pro uuid;
begin
  -- No signed-in user is trusted only outside the API: someone at the SQL
  -- editor, where `role` is unset. Through the API that same "no user" is an
  -- anonymous visitor, and letting it through is how anyone on the internet
  -- could plant venues on other people's accounts.
  if auth.uid() is null then
    if coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated') then
      raise exception 'Not allowed' using errcode = 'insufficient_privilege';
    end if;
  elsif auth.uid() <> p_owner and not public.is_super_admin() then
    raise exception 'You can only seed demo data onto your own account' using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.profiles where id = p_owner) then
    raise exception 'No profile for %', p_owner using errcode = 'no_data_found';
  end if;

  if exists (select 1 from public.restaurants where slug = p_slug) then
    raise exception 'Slug % is already taken', p_slug using errcode = 'unique_violation';
  end if;

  insert into public.restaurants (
    owner_id, name, slug, restaurant_type,
    name_ar, name_fr, name_en,
    description_ar, description_fr, description_en,
    phone, address, currency, default_language,
    primary_color, secondary_color, theme
  ) values (
    p_owner, 'Café El Medina', p_slug, 'cafe',
    'قهوة المدينة', 'Café El Medina', 'Café El Medina',
    'قهوة تونسية أصيلة في قلب المدينة العتيقة — فطور، بيتزا، ساندويتش ومشروبات.',
    'Un café tunisien authentique au cœur de la médina — petit déjeuner, pizza, sandwichs et boissons.',
    'An authentic Tunisian café in the heart of the medina — breakfast, pizza, sandwiches and drinks.',
    '+216 71 000 000', 'Rue de la Kasbah, Tunis',
    'TND', 'ar',
    '#0F766E', '#F59E0B', 'coffee'
  )
  returning id into v_restaurant;

  -- The demo shows off per-table QR codes and analytics, so put it on Pro.
  select id into v_pro from public.subscription_plans where code = 'pro';
  if v_pro is not null then
    update public.subscriptions set plan_id = v_pro where restaurant_id = v_restaurant;
  end if;

  insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
  values (v_restaurant, 'فطور الصباح', 'Petit Déjeuner', 'Breakfast', 1)
  returning id into v_breakfast;

  insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
  values (v_restaurant, 'بيتزا', 'Pizza', 'Pizza', 2)
  returning id into v_pizza;

  insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
  values (v_restaurant, 'ساندويتش', 'Sandwich', 'Sandwich', 3)
  returning id into v_sandwich;

  insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
  values (v_restaurant, 'مشروبات', 'Boissons', 'Drinks', 4)
  returning id into v_drinks;

  insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
  values (v_restaurant, 'حلويات', 'Desserts', 'Desserts', 5)
  returning id into v_desserts;

  insert into public.products (
    restaurant_id, category_id, name_ar, name_fr, name_en,
    description_ar, description_fr, description_en, price, sort_order, is_featured
  ) values
  (v_restaurant, v_breakfast, 'لبلابي', 'Lablabi', 'Lablabi',
   'حمص ساخن بالخبز، الهريسة، الكمون وزيت الزيتون.',
   'Pois chiches chauds avec pain, harissa, cumin et huile d''olive.',
   'Hot chickpeas with bread, harissa, cumin and olive oil.', 6.000, 1, true),
  (v_restaurant, v_breakfast, 'كرواسون', 'Croissant', 'Croissant',
   'كرواسون بالزبدة طازج كل صباح.',
   'Croissant pur beurre, cuit chaque matin.',
   'All-butter croissant, baked every morning.', 1.500, 2, false),
  (v_restaurant, v_breakfast, 'شكشوكة', 'Chakchouka', 'Chakchouka',
   'طماطم، فلفل وبيض على الطريقة التونسية.',
   'Tomates, poivrons et œufs à la tunisienne.',
   'Tomatoes, peppers and eggs, Tunisian style.', 8.500, 3, false),
  (v_restaurant, v_pizza, 'بيتزا مارغريتا', 'Pizza Margherita', 'Margherita Pizza',
   'صلصة طماطم، موزاريلا وريحان.',
   'Sauce tomate, mozzarella et basilic.',
   'Tomato sauce, mozzarella and basil.', 12.500, 1, true),
  (v_restaurant, v_pizza, 'بيتزا تن', 'Pizza Thon', 'Tuna Pizza',
   'تن، زيتون، موزاريلا وصلصة طماطم.',
   'Thon, olives, mozzarella et sauce tomate.',
   'Tuna, olives, mozzarella and tomato sauce.', 15.000, 2, false),
  (v_restaurant, v_pizza, 'بيتزا أربعة أجبان', 'Pizza 4 Fromages', 'Four Cheese Pizza',
   'موزاريلا، غرويار، شيدر وجبن أزرق.',
   'Mozzarella, gruyère, cheddar et bleu.',
   'Mozzarella, gruyère, cheddar and blue cheese.', 17.000, 3, false),
  (v_restaurant, v_sandwich, 'ساندويتش إسكالوب', 'Sandwich Escalope', 'Escalope Sandwich',
   'إسكالوب دجاج، سلطة، جبن وصلصة.',
   'Escalope de poulet, salade, fromage et sauce.',
   'Chicken escalope, salad, cheese and sauce.', 7.500, 1, true),
  (v_restaurant, v_sandwich, 'ساندويتش تن', 'Sandwich Thon', 'Tuna Sandwich',
   'تن، بيض، زيتون وهريسة في خبز طابونة.',
   'Thon, œuf, olives et harissa dans du pain tabouna.',
   'Tuna, egg, olives and harissa in tabouna bread.', 5.500, 2, false),
  (v_restaurant, v_sandwich, 'شاباتي دجاج', 'Chapati Poulet', 'Chicken Chapati',
   'دجاج مشوي، جبن، سلطة وصلصة الثوم.',
   'Poulet grillé, fromage, salade et sauce à l''ail.',
   'Grilled chicken, cheese, salad and garlic sauce.', 9.000, 3, false),
  (v_restaurant, v_drinks, 'قهوة إكسبرس', 'Café Express', 'Espresso',
   'قهوة تونسية قوية.',
   'Café tunisien serré.',
   'Strong Tunisian espresso.', 1.800, 1, false),
  (v_restaurant, v_drinks, 'كابوتشينو', 'Cappuccino', 'Cappuccino',
   'إكسبرس بحليب مرغي وقليل من القرفة.',
   'Espresso, lait mousseux et une pointe de cannelle.',
   'Espresso, foamed milk and a hint of cinnamon.', 3.500, 2, true),
  (v_restaurant, v_drinks, 'عصير برتقال', 'Jus d''Orange', 'Orange Juice',
   'برتقال طازج معصور في الحين.',
   'Oranges fraîchement pressées.',
   'Freshly squeezed oranges.', 5.000, 3, false),
  (v_restaurant, v_drinks, 'شاي بالنعناع', 'Thé à la Menthe', 'Mint Tea',
   'شاي أحمر بالنعناع والصنوبر.',
   'Thé à la menthe avec pignons de pin.',
   'Mint tea with pine nuts.', 2.500, 4, false),
  (v_restaurant, v_desserts, 'كريب نوتيلا', 'Crêpe Nutella', 'Nutella Crêpe',
   'كريب طازج بالنوتيلا والموز.',
   'Crêpe fraîche au Nutella et banane.',
   'Fresh crêpe with Nutella and banana.', 8.500, 1, true),
  (v_restaurant, v_desserts, 'بقلاوة', 'Baklawa', 'Baklava',
   'بقلاوة تونسية باللوز والعسل.',
   'Baklawa tunisienne aux amandes et miel.',
   'Tunisian baklava with almonds and honey.', 4.000, 2, false);

  insert into public.restaurant_tables (restaurant_id, name, identifier, zone, seats, sort_order) values
  (v_restaurant, 'Table 1', 'table-1', 'Salle', 4, 1),
  (v_restaurant, 'Table 2', 'table-2', 'Salle', 4, 2),
  (v_restaurant, 'Table 3', 'table-3', 'Salle', 2, 3),
  (v_restaurant, 'Terrasse 1', 'terrasse-1', 'Terrasse', 6, 4),
  (v_restaurant, 'Terrasse 2', 'terrasse-2', 'Terrasse', 6, 5),
  (v_restaurant, 'VIP 1', 'vip-1', 'VIP', 8, 6);

  update public.restaurant_settings
    set opening_hours = '[
      {"day":0,"open":"07:00","close":"23:00","closed":false},
      {"day":1,"open":"07:00","close":"23:00","closed":false},
      {"day":2,"open":"07:00","close":"23:00","closed":false},
      {"day":3,"open":"07:00","close":"23:00","closed":false},
      {"day":4,"open":"07:00","close":"23:00","closed":false},
      {"day":5,"open":"07:00","close":"00:00","closed":false},
      {"day":6,"open":"08:00","close":"00:00","closed":false}
    ]'::jsonb
    where restaurant_id = v_restaurant;

  return v_restaurant;
end;
$$;

-- `from public` alone is not enough on Supabase, where anon holds its own grant.
revoke all on function public.seed_demo_restaurant(uuid, text) from public, anon;
grant execute on function public.seed_demo_restaurant(uuid, text) to authenticated;

create or replace function public.remove_demo_restaurant(p_slug text default 'cafe-el-medina')
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant uuid;
  v_owner uuid;
begin
  select id, owner_id into v_restaurant, v_owner from public.restaurants where slug = p_slug;
  if v_restaurant is null then
    return;
  end if;

  -- As above — and here it matters most: this deletes whichever venue owns
  -- the slug, and slugs are printed in every menu link.
  if auth.uid() is null then
    if coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated') then
      raise exception 'Not allowed' using errcode = 'insufficient_privilege';
    end if;
  elsif auth.uid() <> v_owner and not public.is_super_admin() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;

  delete from public.restaurants where id = v_restaurant;
end;
$$;

revoke all on function public.remove_demo_restaurant(text) from public, anon;
grant execute on function public.remove_demo_restaurant(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Book demos: a café and a restaurant, both on the book menu.
--   select public.seed_book_demos('<your-user-uuid>');
--   select public.remove_demo_restaurant('demo-cafe-yasmine');
--   select public.remove_demo_restaurant('demo-dar-zahra');
--
-- Illustrations are the SVGs in public/demo, drawn for this; replace them
-- with real photos from the dashboard. The basket is on so "Add" shows, but
-- ordering is off: a demo anyone can open must not send orders to a kitchen.
-- Each venue is created only if its slug is free, so running this twice is
-- harmless.
-- ---------------------------------------------------------------------------

create or replace function public.seed_book_demos(p_owner uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_rest uuid;
  v_cat uuid;
  v_pro uuid;
  v_hours constant jsonb := '[
    {"day":0,"open":"07:00","close":"23:00","closed":false},
    {"day":1,"open":"07:00","close":"23:00","closed":false},
    {"day":2,"open":"07:00","close":"23:00","closed":false},
    {"day":3,"open":"07:00","close":"23:00","closed":false},
    {"day":4,"open":"07:00","close":"23:00","closed":false},
    {"day":5,"open":"07:00","close":"00:00","closed":false},
    {"day":6,"open":"08:00","close":"00:00","closed":false}
  ]';
  v_social constant jsonb := '{"instagram":"https://www.instagram.com/","facebook":"https://www.facebook.com/"}';
begin
  -- The same rule as seed_demo_restaurant: through the API a caller must be
  -- signed in, and may only seed onto their own account unless an admin.
  if auth.uid() is null then
    if coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated') then
      raise exception 'Not allowed' using errcode = 'insufficient_privilege';
    end if;
  elsif auth.uid() <> p_owner and not public.is_super_admin() then
    raise exception 'You can only seed demo data onto your own account' using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.profiles where id = p_owner) then
    raise exception 'No profile for %', p_owner using errcode = 'no_data_found';
  end if;

  select id into v_pro from public.subscription_plans where code = 'pro';

  -- ------------------------------------------------------------- the café
  if not exists (select 1 from public.restaurants where slug = 'demo-cafe-yasmine') then
    insert into public.restaurants (
      owner_id, name, slug, restaurant_type, name_ar, name_fr, name_en,
      description_ar, description_fr, description_en,
      phone, address, currency, default_language, logo_url,
      primary_color, secondary_color, theme, is_published
    ) values (
      p_owner, 'Café Yasmine', 'demo-cafe-yasmine', 'cafe', 'قهوة الياسمين', 'Café Yasmine', 'Café Yasmine',
      'قهوة، شاي بالبوفريوة وحلويات تونسية، من الصباح بكري.',
      'Café, thé aux pignons et douceurs tunisiennes, dès le matin.',
      'Coffee, pine-nut tea and Tunisian sweets, from first light.',
      '+216 71 000 101', '12, rue du Jasmin, La Marsa', 'TND', 'ar', '/demo/logo-cafe-yasmine.svg',
      '#6B1E2E', '#C9A24B', 'coffee', true
    ) returning id into v_rest;

    if v_pro is not null then
      update public.subscriptions set plan_id = v_pro where restaurant_id = v_rest;
    end if;

    update public.restaurant_settings
      set menu_style = 'book', enable_cart = true, enable_ordering = false,
          opening_hours = v_hours, social_links = v_social
      where restaurant_id = v_rest;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en, sort_order)
    values (v_rest, 'القهوة', 'Cafés', 'Coffee',
      'محمّصة كل جمعة، تتطحن قدّامك.', 'Torréfié chaque semaine, moulu devant vous.', 'Roasted every week, ground in front of you.', 1)
    returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order)
    select v_rest, v_cat, x.* from (values
      ('قهوة ديريكت', 'Café direct', 'Café direct',
       'إكسبرس مركّز بشوية حليب سخون، على الطريقة التونسية.',
       'Expresso serré allongé d''un nuage de lait chaud, à la tunisienne.',
       'A short espresso with a cloud of hot milk, the Tunisian way.',
       'قهوة أرابيكا، حليب', 'Café arabica, lait entier', 'Arabica coffee, whole milk',
       1.800, array['signature']::text[], '/demo/cafe-direct.svg', 1),
      ('كابوسان', 'Capucin', 'Capucin',
       'إكسبرس تحت رغوة حليب ناعمة، في فنجان صغير.',
       'Expresso et mousse de lait onctueuse, servi en petite tasse.',
       'Espresso under silky milk foam, in a small cup.',
       'قهوة، رغوة حليب', 'Café, lait mousseux', 'Coffee, foamed milk',
       2.200, array[]::text[], '/demo/capucin.svg', 2),
      ('قهوة كريم', 'Café crème', 'Café crème',
       'قهوة كبيرة بالحليب، ناعمة وكريمية.',
       'Un grand café au lait, doux et crémeux.',
       'A large coffee with milk, smooth and creamy.',
       'قهوة، حليب', 'Café, lait', 'Coffee, milk',
       3.000, array[]::text[], '/demo/cafe-creme.svg', 3),
      ('قهوة عربي', 'Café turc', 'Turkish coffee',
       'قهوة مطحونة رقيقة تطيب في الززوة، بماء الزهر.',
       'Café moulu très fin, infusé au zezoua et parfumé à la fleur d''oranger.',
       'Finely ground coffee brewed in a zezoua, scented with orange blossom.',
       'قهوة، ماء زهر، سكر', 'Café, eau de fleur d''oranger, sucre', 'Coffee, orange blossom water, sugar',
       2.500, array[]::text[], '/demo/cafe-turc.svg', 4)
    ) as x;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
    values (v_rest, 'الشاي', 'Thés', 'Tea', 2) returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order)
    select v_rest, v_cat, x.* from (values
      ('شاي بالنعناع', 'Thé à la menthe', 'Mint tea',
       'شاي أخضر بالنعناع الطري، يتشرب حلو.',
       'Thé vert infusé à la menthe fraîche, servi bien sucré.',
       'Green tea infused with fresh mint, served sweet.',
       'شاي أخضر، نعناع، سكر', 'Thé vert, menthe fraîche, sucre', 'Green tea, fresh mint, sugar',
       2.000, array[]::text[], '/demo/the-menthe.svg', 1),
      ('شاي بالبوفريوة', 'Thé aux pignons', 'Pine-nut tea',
       'شاي أحمر بالنعناع وبوفريوة محمّصة، اختصاص الدار.',
       'Thé rouge à la menthe, garni de pignons grillés : la signature de la maison.',
       'Black mint tea topped with toasted pine nuts: the house signature.',
       'شاي أحمر، نعناع، بوفريوة', 'Thé noir, menthe, pignons de pin', 'Black tea, mint, pine nuts',
       5.000, array['signature']::text[], '/demo/the-pignons.svg', 2)
    ) as x;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
    values (v_rest, 'مشروبات باردة', 'Boissons fraîches', 'Cold drinks', 3) returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order)
    select v_rest, v_cat, x.* from (values
      ('سيتروناد', 'Citronnade', 'Citronnade',
       'قارص كامل مرحي بالسكر وشوية ماء زهر، بارد برشا.',
       'Citrons entiers mixés, sucre et une touche de fleur d''oranger. Bien frappée.',
       'Whole lemons blended with sugar and a touch of orange blossom, ice-cold.',
       'قارص، سكر، ماء زهر', 'Citron, sucre, eau de fleur d''oranger', 'Lemon, sugar, orange blossom water',
       4.000, array['signature']::text[], '/demo/citronnade.svg', 1),
      ('ليموناضة بالنعناع', 'Limonade à la menthe', 'Mint lemonade',
       'قارص معصور، نعناع طري وماء غازي.',
       'Citron pressé, menthe fraîche et eau pétillante.',
       'Fresh lemon, mint and sparkling water.',
       'قارص، نعناع، ماء غازي', 'Citron, menthe, eau pétillante', 'Lemon, mint, sparkling water',
       4.500, array['new']::text[], '/demo/limonade-menthe.svg', 2),
      ('عصير برتقال', 'Jus d''orange pressé', 'Fresh orange juice',
       'برتقال مالطي يتعصر في الحين.',
       'Oranges maltaises pressées à la commande.',
       'Maltese oranges, squeezed to order.',
       'برتقال مالطي', 'Oranges maltaises', 'Maltese oranges',
       5.500, array[]::text[], '/demo/jus-orange.svg', 3)
    ) as x;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
    values (v_rest, 'حلويات', 'Douceurs', 'Sweets', 4) returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order, is_available)
    select v_rest, v_cat, x.* from (values
      ('بمبالوني', 'Bambalouni', 'Bambalouni',
       'بمبالوني سيدي بوسعيد، يتقلى في الحين ومرشوش بالسكر.',
       'Le beignet de Sidi Bou Saïd, frit minute et roulé dans le sucre.',
       'The Sidi Bou Saïd doughnut, fried to order and rolled in sugar.',
       'فارينة، خميرة، سكر', 'Farine, levure, sucre', 'Flour, yeast, sugar',
       1.500, array['signature', 'vegetarian']::text[], '/demo/bambalouni.svg', 1, true),
      ('مقروض', 'Makroudh', 'Makroudh',
       'مقروض بالتمر مغطّس في العسل، ثلاثة حبّات.',
       'Losanges de semoule fourrés aux dattes et trempés dans le miel, par trois.',
       'Semolina diamonds filled with dates and dipped in honey, three to a plate.',
       'سميد، عجينة تمر، عسل', 'Semoule, pâte de dattes, miel', 'Semolina, date paste, honey',
       3.000, array['vegetarian']::text[], '/demo/makroudh.svg', 2, true),
      ('بقلاوة', 'Baklawa', 'Baklawa',
       'ورقة رقيقة، لوز وفستق، وشربات بالعطرشية.',
       'Feuilles fines, amandes et pistaches, sirop au géranium.',
       'Thin layers, almonds and pistachios, geranium syrup.',
       'لوز، فستق، عسل، عطرشية', 'Amandes, pistaches, miel, géranium', 'Almonds, pistachios, honey, geranium',
       4.500, array['vegetarian']::text[], '/demo/baklawa.svg', 3, true),
      ('بسيسة', 'Bsissa', 'Bsissa',
       'بسيسة قمح وشعير محمّص بزيت الزيتونة والسكر، فطور زمان.',
       'Blé et orge grillés, huile d''olive et sucre : le petit-déjeuner d''antan.',
       'Toasted wheat and barley with olive oil and sugar: the old-fashioned breakfast.',
       'قمح، شعير، زيت زيتونة، سكر', 'Blé, orge, huile d''olive, sucre', 'Wheat, barley, olive oil, sugar',
       4.500, array['vegetarian']::text[], '/demo/bsissa.svg', 4, true),
      -- Sold out today: the book leaves it out, the list greys it.
      ('كعك ورقة', 'Kaak warka', 'Kaak warka',
       'كعك بالورقة ومعجون اللوز.', 'Couronnes de pâte fine à la pâte d''amande.', 'Fine pastry rings with almond paste.',
       null, null, null,
       3.500, array[]::text[], null, 5, false)
    ) as x;

    insert into public.restaurant_tables (restaurant_id, name, identifier, zone, seats, sort_order) values
      (v_rest, 'Table 1', 'table-1', 'Salle', 2, 1),
      (v_rest, 'Table 2', 'table-2', 'Salle', 4, 2),
      (v_rest, 'Terrasse 1', 'terrasse-1', 'Terrasse', 4, 3),
      (v_rest, 'Terrasse 2', 'terrasse-2', 'Terrasse', 6, 4);
  end if;

  -- -------------------------------------------------------- the restaurant
  if not exists (select 1 from public.restaurants where slug = 'demo-dar-zahra') then
    insert into public.restaurants (
      owner_id, name, slug, restaurant_type, name_ar, name_fr, name_en,
      description_ar, description_fr, description_en,
      phone, address, currency, default_language, logo_url,
      primary_color, secondary_color, theme, is_published
    ) values (
      p_owner, 'Dar Zahra', 'demo-dar-zahra', 'restaurant', 'دار زهرة', 'Dar Zahra', 'Dar Zahra',
      'ماكلة تونسية متاع دار، في دار عربي في قلب المدينة.',
      'Cuisine tunisienne de famille, servie dans une maison de la médina.',
      'Family Tunisian cooking, served in a house in the medina.',
      '+216 71 000 202', '5, impasse Zahra, Médina de Tunis', 'TND', 'fr', '/demo/logo-dar-zahra.svg',
      '#7A2E1F', '#C9A24B', 'restaurant', true
    ) returning id into v_rest;

    if v_pro is not null then
      update public.subscriptions set plan_id = v_pro where restaurant_id = v_rest;
    end if;

    -- Its own palette, to show what a venue can change: olive cover,
    -- terracotta accents, a warmer paper. Gold and ink stay the house's.
    update public.restaurant_settings
      set menu_style = 'book', enable_cart = true, enable_ordering = false,
          book_theme = '{"cover": "#1F2A24", "accent": "#7A2E1F", "paper": "#F6EEDF"}',
          opening_hours = v_hours, social_links = v_social
      where restaurant_id = v_rest;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en, sort_order)
    values (v_rest, 'مقبلات', 'Entrées', 'Starters',
      'باش تبدا كيما في الدار.', 'Pour commencer comme à la maison.', 'To start, the way it is done at home.', 1)
    returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order)
    select v_rest, v_cat, x.* from (values
      ('بريك بالعظم', 'Brik à l''œuf', 'Egg brik',
       'ورقة ملسوقة مقرمشة، عظمة سايلة، تن، معدنوس وكبّار.',
       'Feuille de malsouka croustillante, œuf coulant, thon, persil et câpres.',
       'Crisp malsouka pastry, runny egg, tuna, parsley and capers.',
       'ملسوقة، عظم، تن، كبّار، معدنوس', 'Malsouka, œuf, thon, câpres, persil', 'Malsouka, egg, tuna, capers, parsley',
       3.500, array['signature']::text[], '/demo/brik.svg', 1),
      ('سلاطة مشوية', 'Salade méchouia', 'Méchouia salad',
       'فلفل وطماطم مشويين على الجمر، مرحيين بالثوم، بالعظم والزيتون.',
       'Poivrons et tomates grillés au feu de bois, pilés à l''ail, œuf et olives.',
       'Peppers and tomatoes grilled over wood, crushed with garlic, egg and olives.',
       'فلفل، طماطم، ثوم، كروية، عظم، تن', 'Poivrons, tomates, ail, carvi, œuf, thon', 'Peppers, tomatoes, garlic, caraway, egg, tuna',
       6.500, array['spicy']::text[], '/demo/mechouia.svg', 2),
      ('شربة فريك', 'Chorba frik', 'Frik soup',
       'شربة فريك بلحم العلوش، الطماطم والكسبر.',
       'Soupe de blé vert concassé, agneau, tomate et coriandre.',
       'Cracked green wheat soup with lamb, tomato and coriander.',
       'فريك، علوش، طماطم، كسبر، قارص', 'Frik, agneau, tomate, coriandre, citron', 'Frik, lamb, tomato, coriander, lemon',
       7.000, array[]::text[], '/demo/chorba.svg', 3),
      ('عجة مرقاز', 'Ojja merguez', 'Merguez ojja',
       'صلصة طماطم حارّة، مرقاز وعظم، تتقدّم في المقلاة.',
       'Sauce tomate pimentée, merguez et œufs pochés, servie dans sa poêle.',
       'Spicy tomato sauce, merguez and poached eggs, served in the pan.',
       'طماطم، هريسة، مرقاز، عظم، ثوم', 'Tomate, harissa, merguez, œufs, ail', 'Tomato, harissa, merguez, eggs, garlic',
       14.000, array['spicy']::text[], '/demo/ojja.svg', 4)
    ) as x;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
    values (v_rest, 'أطباق رئيسية', 'Plats', 'Mains', 2) returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order, is_available)
    select v_rest, v_cat, x.* from (values
      ('كسكسي بالعلوش', 'Couscous à l''agneau', 'Lamb couscous',
       'كسكسي مفتول باليد، لحم علوش مطيّب، خضرة الموسم وفلفل مشوي.',
       'Semoule roulée à la main, agneau mijoté, légumes de saison et piment grillé.',
       'Hand-rolled semolina, slow-cooked lamb, seasonal vegetables and grilled chilli.',
       'سميد، علوش، قرع، سفنارية، حمص، هريسة', 'Semoule, agneau, courge, carotte, pois chiches, harissa', 'Semolina, lamb, squash, carrot, chickpeas, harissa',
       28.000, array['signature']::text[], '/demo/couscous-agneau.svg', 1, true),
      ('كسكسي بالحوت', 'Couscous au poisson', 'Fish couscous',
       'كسكسي على الطريقة الصفاقسية بالمناني، مرقة بالكمون.',
       'Couscous à la sfaxienne au mérou, bouillon relevé au cumin.',
       'Sfax-style couscous with grouper, in a cumin-spiced broth.',
       'سميد، مناني، طماطم، كمون، فلفل', 'Semoule, mérou, tomate, cumin, piment', 'Semolina, grouper, tomato, cumin, chilli',
       34.000, array['spicy']::text[], '/demo/couscous-poisson.svg', 2, true),
      ('مشوي مشكّل', 'Grillade mixte', 'Mixed grill',
       'كوستيلات علوش، بروشات، مرقاز، سلاطة مشوية وفريت.',
       'Côtelettes d''agneau, brochettes, merguez, salade méchouia et frites.',
       'Lamb chops, skewers, merguez, méchouia salad and fries.',
       'علوش، دجاج، مرقاز، سلاطة مشوية', 'Agneau, poulet, merguez, salade méchouia', 'Lamb, chicken, merguez, méchouia salad',
       36.000, array[]::text[], '/demo/grillade.svg', 3, true),
      ('قاروص مشوي', 'Loup grillé', 'Grilled sea bass',
       'قاروص بنزرت مشوي كامل، بزيت الزيتونة، القارص والعشبة.',
       'Loup de Bizerte grillé entier, huile d''olive, citron et herbes.',
       'Whole sea bass from Bizerte, grilled with olive oil, lemon and herbs.',
       'قاروص، زيت زيتونة، قارص، عشبة', 'Loup, huile d''olive, citron, herbes', 'Sea bass, olive oil, lemon, herbs',
       38.000, array['new']::text[], '/demo/loup.svg', 4, true),
      -- Sold out today: the book leaves it out.
      ('ملوخية', 'Mloukhia', 'Mloukhia',
       'ملوخية مطيّبة على مهلها بلحم البقري.', 'Corète mijotée longuement au bœuf.', 'Jute leaves slow-cooked with beef.',
       null, null, null,
       24.000, array[]::text[], null, 5, false)
    ) as x;

    insert into public.categories (restaurant_id, name_ar, name_fr, name_en, sort_order)
    values (v_rest, 'حلويات', 'Desserts', 'Desserts', 3) returning id into v_cat;
    insert into public.products (restaurant_id, category_id, name_ar, name_fr, name_en, description_ar, description_fr, description_en,
      ingredients_ar, ingredients_fr, ingredients_en, price, badges, image_url, sort_order)
    select v_rest, v_cat, x.* from (values
      ('عصيدة زقوقو', 'Assida zgougou', 'Zgougou assida',
       'عصيدة زقوقو بالكريمة والفواكه الجافة.',
       'Crème de pin d''Alep, nappée de crème pâtissière et de fruits secs.',
       'Aleppo pine cream topped with custard and nuts.',
       'زقوقو، حليب، لوز، فستق', 'Zgougou, lait, amandes, pistaches', 'Zgougou, milk, almonds, pistachios',
       9.000, array['signature', 'vegetarian']::text[], '/demo/assida.svg', 1),
      ('بوزة بالبندق', 'Bouza', 'Bouza',
       'بوزة درع بالبندق، تتاكل بالمغرفة.',
       'Crème de sorgho et noisettes, à la cuillère.',
       'Sorghum and hazelnut cream, eaten with a spoon.',
       'درع، بندق، حليب', 'Sorgho, noisettes, lait', 'Sorghum, hazelnuts, milk',
       7.500, array['vegetarian']::text[], '/demo/bouza.svg', 2),
      ('غلال الموسم', 'Fruits de saison', 'Seasonal fruit',
       'طبق غلال من السوق حسب الموسم.',
       'Une coupe de fruits du marché, selon l''arrivage.',
       'A bowl of market fruit, as it comes in.',
       null, null, null,
       8.000, array['vegetarian']::text[], '/demo/fruits.svg', 3)
    ) as x;

    insert into public.restaurant_tables (restaurant_id, name, identifier, zone, seats, sort_order) values
      (v_rest, 'Table 1', 'table-1', 'Salle', 4, 1),
      (v_rest, 'Table 2', 'table-2', 'Salle', 4, 2),
      (v_rest, 'Table 3', 'table-3', 'Patio', 6, 3),
      (v_rest, 'Table 4', 'table-4', 'Patio', 8, 4);
  end if;
end;
$$;

-- `from public` alone is not enough on Supabase, where anon holds its own grant.
revoke all on function public.seed_book_demos(uuid) from public, anon;
grant execute on function public.seed_book_demos(uuid) to authenticated;
