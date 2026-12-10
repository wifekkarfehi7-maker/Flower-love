-- ============================================================================
-- MenuQR — authorization test suite
--
-- Exercises the security model as the real roles do: `anon` and
-- `authenticated` with a JWT subject, never as the table owner. Any failed
-- expectation raises, so the script exits non-zero.
--
-- Run against a database with 00_bootstrap.sql + all migrations + seed.sql:
--   psql -v ON_ERROR_STOP=1 -d menuqr_test -f supabase/tests/01_rls.sql
-- ============================================================================

\set QUIET on
\pset tuples_only on
\pset format unaligned

create or replace function public.test_assert(p_condition boolean, p_label text)
returns void
language plpgsql
as $$
begin
  if p_condition is not true then
    raise exception 'FAILED: %', p_label;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (email, raw_user_meta_data)
values ('owner-a@test.tn', '{"full_name":"Owner A"}'::jsonb) returning id as id \gset ownera_
insert into auth.users (email, raw_user_meta_data)
values ('owner-b@test.tn', '{"full_name":"Owner B"}'::jsonb) returning id as id \gset ownerb_
insert into auth.users (email, raw_user_meta_data)
values ('staff@test.tn', '{"full_name":"Staff"}'::jsonb) returning id as id \gset staff_
insert into auth.users (email, raw_user_meta_data)
values ('admin@test.tn', '{"full_name":"Admin"}'::jsonb) returning id as id \gset admin_

do $$
begin
  perform public.test_assert(
    (select count(*) from public.profiles) = 4,
    'a profile row is created for every auth user'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Owner A builds a published venue
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

insert into public.restaurants (owner_id, name, slug, default_language)
values (:'ownera_id', 'Cafe A', 'cafe-a', 'ar') returning id as id \gset resta_

do $$
declare
  v_restaurant uuid := (select id from public.restaurants where slug = 'cafe-a');
begin
  perform public.test_assert(
    exists (select 1 from public.restaurant_members where restaurant_id = v_restaurant and role = 'owner'),
    'creating a venue makes the creator its owner'
  );
  perform public.test_assert(
    exists (select 1 from public.restaurant_settings where restaurant_id = v_restaurant),
    'creating a venue creates its settings row'
  );
  perform public.test_assert(
    exists (select 1 from public.qr_codes where restaurant_id = v_restaurant and table_id is null),
    'creating a venue creates its general QR code'
  );
  perform public.test_assert(
    exists (
      select 1 from public.subscriptions s
      join public.subscription_plans p on p.id = s.plan_id
      where s.restaurant_id = v_restaurant and p.code = 'free'
    ),
    'a new venue starts on the free plan'
  );
end $$;

insert into public.categories (restaurant_id, name_fr, sort_order)
values (:'resta_id', 'Boissons', 1) returning id as id \gset cata_

insert into public.products (restaurant_id, category_id, name_fr, price)
values (:'resta_id', :'cata_id', 'Cappuccino', 3.5) returning id as id \gset proda_

insert into public.restaurant_tables (restaurant_id, name, identifier)
values (:'resta_id', 'Table 1', 'table-1') returning id as id \gset tablea_

do $$
declare
  v_table uuid := (select id from public.restaurant_tables where identifier = 'table-1');
begin
  perform public.test_assert(
    exists (select 1 from public.qr_codes where table_id = v_table and is_active),
    'creating a table generates its QR code'
  );
end $$;

-- Plan quotas are enforced by the database, not only by the interface.
do $$
declare
  v_restaurant uuid := (select id from public.restaurants where slug = 'cafe-a');
  v_failed boolean := false;
begin
  for i in 2..5 loop
    insert into public.categories (restaurant_id, name_fr, sort_order) values (v_restaurant, 'Cat ' || i, i);
  end loop;

  begin
    insert into public.categories (restaurant_id, name_fr, sort_order) values (v_restaurant, 'Over limit', 6);
  exception when check_violation then
    v_failed := true;
  end;

  perform public.test_assert(v_failed, 'the free plan category limit is enforced in the database');
end $$;

-- Privileged columns are protected even from the venue's own owner.
do $$
declare
  v_restaurant uuid := (select id from public.restaurants where slug = 'cafe-a');
begin
  update public.restaurants set status = 'suspended' where id = v_restaurant;
  perform public.test_assert(
    (select status from public.restaurants where id = v_restaurant) = 'active',
    'an owner cannot suspend their own venue to escape moderation'
  );

  update public.profiles set platform_role = 'super_admin' where id = auth.uid();
  perform public.test_assert(
    (select platform_role from public.profiles where id = auth.uid()) = 'user',
    'a user cannot promote themselves to platform admin'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Owner B: a second tenant, unpublished
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', :'ownerb_id', false);
set role authenticated;

insert into public.restaurants (owner_id, name, slug, default_language, is_published)
values (:'ownerb_id', 'Cafe B', 'cafe-b', 'fr', false) returning id as id \gset restb_

do $$
declare
  v_a uuid := (select id from public.restaurants where slug = 'cafe-a');
  v_product uuid;
  v_rows integer;
  v_blocked boolean := false;
begin
  select id into v_product from public.products where restaurant_id = v_a;

  -- A published menu is public by design, so B can read the venue and its
  -- products. What B must never do is write to them, or read anything private.
  update public.restaurants set name = 'Hijacked' where id = v_a;
  get diagnostics v_rows = row_count;
  perform public.test_assert(v_rows = 0, 'another tenant cannot rename a venue');

  update public.products set price = 0 where restaurant_id = v_a;
  get diagnostics v_rows = row_count;
  perform public.test_assert(v_rows = 0, 'another tenant cannot change a venue''s prices');

  delete from public.products where restaurant_id = v_a;
  get diagnostics v_rows = row_count;
  perform public.test_assert(v_rows = 0, 'another tenant cannot delete a venue''s products');

  begin
    insert into public.categories (restaurant_id, name_fr) values (v_a, 'Injected');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'another tenant cannot add categories to a venue');

  perform public.test_assert(
    (select count(*) from public.restaurant_tables where restaurant_id = v_a) = 0,
    'another tenant cannot read a venue''s tables'
  );
  perform public.test_assert(
    (select count(*) from public.qr_codes where restaurant_id = v_a) = 0,
    'another tenant cannot read a venue''s QR tokens'
  );
  perform public.test_assert(
    (select count(*) from public.menu_views where restaurant_id = v_a) = 0,
    'another tenant cannot read a venue''s analytics'
  );
  perform public.test_assert(
    (select count(*) from public.subscriptions where restaurant_id = v_a) = 0,
    'another tenant cannot read a venue''s subscription'
  );
  perform public.test_assert(
    (select count(*) from public.restaurant_members where restaurant_id = v_a) = 0,
    'another tenant cannot read a venue''s team'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Anonymous visitors
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
begin
  perform public.test_assert(
    (select count(*) from public.restaurants where slug = 'cafe-a') = 1,
    'a published menu is readable by anyone'
  );
  perform public.test_assert(
    (select count(*) from public.restaurants where slug = 'cafe-b') = 0,
    'an unpublished venue is invisible to the public'
  );
end $$;

-- Tables and QR tokens are not merely filtered to nothing for a guest: since
-- 0007_grants `anon` holds no SELECT on them at all, so the read is refused
-- before any policy is consulted. Assert the refusal itself — a version that
-- only counted rows would still pass if the grant came back.
do $$
declare
  v_denied boolean;
begin
  begin
    perform count(*) from public.restaurant_tables;
    v_denied := false;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'the public cannot enumerate tables');

  begin
    perform count(*) from public.qr_codes;
    v_denied := false;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'the public cannot enumerate QR tokens');
end $$;

-- View tracking: allowed, de-duplicated, and only for public venues.
do $$
declare
  v_a uuid := (select id from public.restaurants where slug = 'cafe-a');
  v_b uuid;
begin
  perform public.track_menu_view(v_a, 'session-abcdef123456', null, null, 'ar', 'qr');
  perform public.track_menu_view(v_a, 'session-abcdef123456', null, null, 'ar', 'qr');
  perform public.track_menu_view(v_a, 'short', null, null, 'ar', 'qr');

  select id into v_b from public.restaurants r where r.slug = 'cafe-b';
  perform public.track_menu_view(coalesce(v_b, gen_random_uuid()), 'session-zzzzzz999999', null, null, 'fr', 'direct');
end $$;

reset role;
do $$
begin
  perform public.test_assert(
    (select count(*) from public.menu_views) = 1,
    'repeat views from one session inside the window are counted once'
  );
  perform public.test_assert(
    (select count(*) from public.menu_views where session_identifier = 'short') = 0,
    'a malformed session identifier records nothing'
  );
  perform public.test_assert(
    (select count(*) from public.menu_views mv join public.restaurants r on r.id = mv.restaurant_id where r.slug = 'cafe-b') = 0,
    'an unpublished venue records no views'
  );
end $$;

-- Token resolution only answers for a live, published venue. The token is read
-- here as the owner, because anon deliberately cannot list qr_codes at all.
select q.token as token
from public.qr_codes q
join public.restaurants r on r.id = q.restaurant_id
where r.slug = 'cafe-a' and q.table_id is not null \gset tablea_

-- Carried through a setting because psql does not interpolate variables inside
-- dollar-quoted blocks.
select set_config('test.qr_token', :'tablea_token', false);

set role anon;
do $$
declare
  v_token text := current_setting('test.qr_token', true);
begin
  perform public.test_assert(
    (select count(*) from public.resolve_qr_token('cafe-a', v_token)) = 1,
    'a table QR token resolves for a published venue'
  );
  perform public.test_assert(
    (select count(*) from public.resolve_qr_token('cafe-a', 'not-a-real-token')) = 0,
    'an unknown QR token resolves to nothing'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Staff role: availability only
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

-- The free plan has a single seat, already taken by the owner.
do $$
declare
  v_blocked boolean := false;
begin
  begin
    insert into public.restaurant_members (restaurant_id, user_id, role)
    values (
      (select id from public.restaurants where slug = 'cafe-a'),
      (select id from public.profiles where email = 'staff@test.tn'),
      'staff'
    );
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'the free plan team-size limit is enforced');
end $$;

-- Fixture: put the venue on a plan with room for staff.
reset role;
update public.subscriptions
set plan_id = (select id from public.subscription_plans where code = 'pro')
where restaurant_id = :'resta_id';

select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

insert into public.restaurant_members (restaurant_id, user_id, role)
values (:'resta_id', :'staff_id', 'staff');

reset role;
select set_config('request.jwt.claim.sub', :'staff_id', false);
set role authenticated;

do $$
declare
  v_product uuid := (select id from public.products limit 1);
  v_rows integer;
  v_blocked boolean := false;
begin
  perform public.test_assert(
    (select count(*) from public.restaurant_tables) = 1,
    'staff can see their own venue''s tables'
  );

  update public.products set price = 999 where id = v_product;
  get diagnostics v_rows = row_count;
  perform public.test_assert(v_rows = 0, 'staff cannot edit product prices');

  begin
    insert into public.categories (restaurant_id, name_fr)
    values ((select restaurant_id from public.products where id = v_product), 'Staff category');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'staff cannot create categories');

  perform public.set_product_availability(v_product, false);
  perform public.test_assert(
    (select is_available from public.products where id = v_product) = false,
    'staff can mark a dish sold out'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Platform administration
-- ---------------------------------------------------------------------------

do $$
declare
  v_denied boolean := false;
begin
  begin
    perform public.admin_platform_stats();
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'a normal user cannot call admin reporting');
end $$;

-- Bootstrapping the first administrator, exactly as the README describes:
-- from a trusted SQL session with no signed-in user.
reset role;
select set_config('request.jwt.claim.sub', '', false);
update public.profiles set platform_role = 'super_admin' where id = :'admin_id';

do $$
begin
  perform public.test_assert(
    (select platform_role from public.profiles where email = 'admin@test.tn') = 'super_admin',
    'the first administrator can be bootstrapped from a trusted SQL session'
  );
end $$;

select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;

do $$
declare
  v_a uuid := (select id from public.restaurants where slug = 'cafe-a');
begin
  perform public.test_assert(
    (select total_restaurants from public.admin_platform_stats()) = 2,
    'an admin sees every venue in platform stats'
  );
  perform public.test_assert(
    (select count(*) from public.admin_restaurants(null, null, 20, 0)) = 2,
    'an admin can list venues across tenants'
  );

  perform public.admin_set_restaurant_status(v_a, 'suspended', 'testing');
  perform public.test_assert(
    (select status from public.restaurants where id = v_a) = 'suspended',
    'an admin can suspend a venue'
  );
  perform public.test_assert(
    exists (select 1 from public.admin_audit_log where action = 'restaurant.suspend'),
    'admin actions are written to the audit log'
  );
end $$;

-- A suspended venue disappears from the public menu immediately.
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
begin
  perform public.test_assert(
    (select count(*) from public.restaurants where slug = 'cafe-a') = 0,
    'a suspended venue is no longer public'
  );
  perform public.test_assert(
    (select count(*) from public.products) = 0,
    'a suspended venue''s products are no longer public'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Storage: writes are scoped to the folder named after the venue
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', :'ownerb_id', false);
set role authenticated;

do $$
declare
  v_a uuid := (select id from public.restaurants r where r.slug = 'cafe-a');
  v_b uuid := (select id from public.restaurants r where r.slug = 'cafe-b');
  v_blocked boolean := false;
begin
  insert into storage.objects (bucket_id, name) values ('menu-images', v_b || '/product/own.webp');

  begin
    insert into storage.objects (bucket_id, name) values ('menu-images', v_a || '/product/stolen.webp');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a tenant cannot upload into another tenant''s image folder');

  begin
    insert into storage.objects (bucket_id, name) values ('menu-images', 'not-a-uuid/product/x.webp');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a malformed image path is rejected rather than crashing the policy');
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
-- Ordering (0008_ordering)
--
-- `anon` holds no write grant on orders, so everything below goes through
-- place_order, and what is checked is that the function refuses what it should
-- rather than that a policy happens to catch it afterwards.
--
-- The fixtures are handed over in session settings rather than psql variables:
-- psql does not interpolate inside a dollar-quoted block, and a guest cannot
-- look these ids up for itself — it holds no read on restaurant_tables at all,
-- and none on an unpublished venue. In the product they arrive from
-- resolve_qr_token.
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', '', false);

-- An earlier test marks cafe-a's dish sold out, and a sold-out dish is refused
-- further down on purpose. Put it back, for the same reason as the status
-- above: this block sets up its own state rather than inheriting one.
update public.products set is_available = true where restaurant_id = :'resta_id';

-- cafe-b has no menu of its own in the fixtures above, and the cross-tenant
-- checks need one to point at.
insert into public.categories (restaurant_id, name_fr, sort_order)
values (:'restb_id', 'Cafés', 1) returning id as id \gset catb_
insert into public.products (restaurant_id, category_id, name_fr, price)
values (:'restb_id', :'catb_id', 'Express', 2.0);
insert into public.restaurant_tables (restaurant_id, name, identifier)
values (:'restb_id', 'Table B1', 'table-b1');

select set_config('menuqr.rest_a', :'resta_id', false);
select set_config('menuqr.rest_b', :'restb_id', false);
select set_config('menuqr.table_a', (select id::text from public.restaurant_tables where restaurant_id = :'resta_id' limit 1), false);
select set_config('menuqr.table_b', (select id::text from public.restaurant_tables where restaurant_id = :'restb_id' limit 1), false);
select set_config('menuqr.prod_a', (select id::text from public.products where restaurant_id = :'resta_id' limit 1), false);
select set_config('menuqr.prod_b', (select id::text from public.products where restaurant_id = :'restb_id' limit 1), false);

-- The admin tests above suspend cafe-a, and a suspended venue is not public.
-- Put it back rather than depending on where in the file this block sits.
select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
select public.admin_set_restaurant_status(:'resta_id', 'active', 'ordering tests');

reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
declare
  v_rest_a uuid := current_setting('menuqr.rest_a')::uuid;
  v_prod_a uuid := current_setting('menuqr.prod_a')::uuid;
  v_blocked boolean;
begin
  -- A venue that has not switched ordering on does not take orders.
  begin
    perform public.place_order(v_rest_a, 'guest-session-0001',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 1)));
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a venue with ordering switched off refuses orders');
end $$;

-- The owner switches ordering on.
reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;
update public.restaurant_settings set enable_ordering = true where restaurant_id = :'resta_id';

reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

-- Placed as a guest; checked as the venue, because a guest cannot read the
-- orders table at all — which is itself asserted further down.
do $$
declare
  v_rest_a uuid := current_setting('menuqr.rest_a')::uuid;
  v_rest_b uuid := current_setting('menuqr.rest_b')::uuid;
  v_prod_a uuid := current_setting('menuqr.prod_a')::uuid;
  v_prod_b uuid := current_setting('menuqr.prod_b')::uuid;
  v_table_a uuid := current_setting('menuqr.table_a')::uuid;
  v_table_b uuid := current_setting('menuqr.table_b')::uuid;
  v_blocked boolean;
begin
  perform set_config('menuqr.order_plain',
    public.place_order(
      v_rest_a, 'guest-session-0002',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 2)),
      v_table_a, 'bla harissa'
    )::text, false);

  -- A forged unit price in the payload: place_order never reads one.
  perform set_config('menuqr.order_forged',
    public.place_order(
      v_rest_a, 'guest-session-0003',
      jsonb_build_array(jsonb_build_object(
        'product_id', v_prod_a, 'quantity', 1, 'unit_price', 0.001, 'price', 0.001))
    )::text, false);

  -- A table belonging to someone else is dropped, not honoured.
  perform set_config('menuqr.order_foreign_table',
    public.place_order(
      v_rest_a, 'guest-session-0007',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 1)),
      v_table_b
    )::text, false);

  -- Another venue's product cannot be put on this venue's bill.
  begin
    perform public.place_order(v_rest_a, 'guest-session-0004',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_b, 'quantity', 1)));
    v_blocked := false;
  exception when no_data_found then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a product from another venue cannot be ordered');

  -- An unpublished venue is not open for orders.
  begin
    perform public.place_order(v_rest_b, 'guest-session-0005',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_b, 'quantity', 1)));
    v_blocked := false;
  exception when no_data_found then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'an unpublished venue refuses orders');

  -- An empty order is rejected rather than stored as a zero-total row.
  begin
    perform public.place_order(v_rest_a, 'guest-session-0006', '[]'::jsonb);
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'an empty order is refused');
end $$;

reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

do $$
declare
  v_plain uuid := current_setting('menuqr.order_plain')::uuid;
  v_forged uuid := current_setting('menuqr.order_forged')::uuid;
  v_foreign uuid := current_setting('menuqr.order_foreign_table')::uuid;
  v_price numeric := (select price from public.products where id = current_setting('menuqr.prod_a')::uuid);
begin
  perform public.test_assert(v_plain is not null, 'a guest can place an order');
  perform public.test_assert(
    (select o.total from public.orders o where o.id = v_plain) = v_price * 2,
    'the order total is computed from the menu, not from the request'
  );
  perform public.test_assert(
    (select o.table_id from public.orders o where o.id = v_plain) = current_setting('menuqr.table_a')::uuid,
    'the order is attributed to the scanned table'
  );
  perform public.test_assert(
    (select o.customer_note from public.orders o where o.id = v_plain) = 'bla harissa',
    'the customer note is kept'
  );
  perform public.test_assert(
    (select o.status from public.orders o where o.id = v_plain) = 'pending',
    'a new order arrives as pending'
  );
  perform public.test_assert(
    (select count(*) from public.order_items i where i.order_id = v_plain) = 1
    and (select i.quantity from public.order_items i where i.order_id = v_plain) = 2,
    'the order carries its line with the quantity asked for'
  );
  perform public.test_assert(
    (select o.total from public.orders o where o.id = v_forged) = v_price,
    'a forged price in the payload is ignored'
  );
  perform public.test_assert(
    (select o.table_id from public.orders o where o.id = v_foreign) is null,
    'a table from another venue is not attributed'
  );
end $$;

-- A sold-out dish is refused, so the guest is told rather than served silence.
reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;
update public.products set is_available = false where id = current_setting('menuqr.prod_a')::uuid;

reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
declare
  v_blocked boolean;
begin
  begin
    perform public.place_order(current_setting('menuqr.rest_a')::uuid, 'guest-session-0008',
      jsonb_build_array(jsonb_build_object('product_id', current_setting('menuqr.prod_a')::uuid, 'quantity', 1)));
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a sold-out dish cannot be ordered');
end $$;

reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;
update public.products set is_available = true where id = current_setting('menuqr.prod_a')::uuid;

-- Remember the order the waiter will work on, while a role that can read it
-- is still current.
select set_config('menuqr.order_1', (select id::text from public.orders where session_identifier = 'guest-session-0002'), false);

reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
declare
  v_order uuid := current_setting('menuqr.order_1')::uuid;
  v_denied boolean;
begin
  -- Orders are not readable by the room at large.
  begin
    perform count(*) from public.orders;
    v_denied := false;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'a guest cannot read the orders table');

  -- A guest follows their own order, and only with the session that placed it.
  perform public.test_assert(
    (select count(*) from public.order_status_for_session(v_order, 'guest-session-0002')) = 1,
    'a guest can follow the order they placed'
  );
  perform public.test_assert(
    (select count(*) from public.order_status_for_session(v_order, 'guest-session-9999')) = 0,
    'knowing an order id is not enough to read it'
  );
end $$;

-- Numbering. A guest is told "order 12" and a waiter calls it out, so two
-- orders sharing a number would be worse than no number at all. Read as the
-- venue, since a guest holds no read on the table.
reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

do $$
declare
  v_rest_a uuid := current_setting('menuqr.rest_a')::uuid;
  v_prod_a uuid := current_setting('menuqr.prod_a')::uuid;
  v_numbers integer[];
begin
  -- Sorted by the number itself: created_at is the transaction timestamp, so
  -- orders placed in one transaction share it and cannot be ordered by it.
  select array_agg(o.order_number order by o.order_number)
  into v_numbers
  from public.orders o
  where o.restaurant_id = v_rest_a
    and o.created_at >= date_trunc('day', now());

  perform public.test_assert(
    array_length(v_numbers, 1) = cardinality(array(select distinct unnest(v_numbers))),
    format('every order today carries its own number (%s)', v_numbers)
  );
  -- 1..n with nothing missing: the day reads as a sequence, and a refused
  -- order does not burn a number on its way out.
  perform public.test_assert(
    v_numbers = array(select generate_series(1, array_length(v_numbers, 1))),
    format('the day is numbered from 1 with no gaps (%s)', v_numbers)
  );
  perform public.test_assert(
    not exists (
      select 1 from public.orders o
      where o.restaurant_id = v_rest_a and o.order_number is null
    ),
    'no order is left without a number'
  );
end $$;

-- The receipt a guest reads back: their own order, with what to expect.
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
declare
  v_order uuid := current_setting('menuqr.order_1')::uuid;
  v_row record;
begin
  select * into v_row from public.order_status_for_session(v_order, 'guest-session-0002');

  perform public.test_assert(v_row.order_number is not null, 'the receipt carries the order number');
  perform public.test_assert(v_row.table_name is not null, 'the receipt names the table');
  perform public.test_assert(
    jsonb_array_length(v_row.items) = 1 and (v_row.items->0->>'quantity')::int = 2,
    format('the receipt lists what was ordered (%s)', v_row.items)
  );
  perform public.test_assert(v_row.total > 0, 'the receipt carries the total');
end $$;

-- Staff hold no UPDATE on orders; the function is the only way through.
reset role;
select set_config('request.jwt.claim.sub', :'staff_id', false);
set role authenticated;

do $$
declare
  v_order uuid := current_setting('menuqr.order_1')::uuid;
begin
  perform public.set_order_status(v_order, 'confirmed');
  perform public.test_assert(
    (select o.status from public.orders o where o.id = v_order) = 'confirmed',
    'a waiter can move an order along'
  );
end $$;

-- Someone from another venue cannot.
reset role;
select set_config('request.jwt.claim.sub', :'ownerb_id', false);
set role authenticated;

do $$
declare
  v_order uuid := current_setting('menuqr.order_1')::uuid;
  v_blocked boolean;
begin
  begin
    perform public.set_order_status(v_order, 'cancelled');
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'another venue cannot touch these orders');

  perform public.test_assert(
    (select count(*) from public.orders) = 0,
    'another venue cannot read these orders'
  );
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
-- Reviews (0011_reviews)
--
-- Same shape as ordering: `anon` writes nothing directly, leave_review is the
-- only door, and what is checked here is that the door refuses what it should.
-- The fixtures still live in the session settings the ordering block set.
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
declare
  v_rest_a uuid := current_setting('menuqr.rest_a')::uuid;
  v_rest_b uuid := current_setting('menuqr.rest_b')::uuid;
  v_table_b uuid := current_setting('menuqr.table_b')::uuid;
  v_review uuid;
  v_blocked boolean;
begin
  -- Writing a row straight into the table is not a thing a guest can do,
  -- whatever rating it would carry.
  begin
    insert into public.reviews (restaurant_id, rating) values (v_rest_a, 5);
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a guest cannot insert a review directly');

  -- Nor read what anybody else said.
  begin
    perform count(*) from public.reviews;
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a guest cannot read the reviews table');

  -- A rating outside 1..5 is refused rather than clamped into a lie.
  begin
    perform public.leave_review(v_rest_a, 'guest-session-0101', 7::smallint);
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a rating outside 1..5 is refused');

  -- A session identifier too short to be a real one is refused, so a caller
  -- cannot collapse every guest into one bucket and then overwrite it.
  begin
    perform public.leave_review(v_rest_a, 'x', 5::smallint);
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a review needs a real session identifier');

  -- An unpublished venue takes no reviews.
  begin
    perform public.leave_review(v_rest_b, 'guest-session-0102', 5::smallint);
    v_blocked := false;
  exception when no_data_found then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'an unpublished venue cannot be reviewed');

  -- The good case, with a note and a table from the wrong venue attached.
  v_review := public.leave_review(
    v_rest_a, 'guest-session-0103', 4::smallint,
    '   maklet behi barcha   ', v_table_b, null
  );
  perform public.test_assert(v_review is not null, 'a guest can leave a rating');
  perform set_config('menuqr.review_1', v_review::text, false);

  -- Twice in a day is once too many.
  begin
    perform public.leave_review(v_rest_a, 'guest-session-0103', 1::smallint);
    v_blocked := false;
  exception when unique_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'one review per session per day');

  perform public.test_assert(
    public.has_reviewed_today(v_rest_a, 'guest-session-0103'),
    'a guest who has reviewed is told so'
  );
  perform public.test_assert(
    not public.has_reviewed_today(v_rest_a, 'guest-session-0104'),
    'a guest who has not reviewed is not told otherwise'
  );

  -- A second guest, so the average below has something to average.
  perform public.leave_review(v_rest_a, 'guest-session-0104', 2::smallint, null, null, null);
end $$;

reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

do $$
declare
  v_review uuid := current_setting('menuqr.review_1')::uuid;
  v_summary record;
begin
  perform public.test_assert(
    (select r.rating from public.reviews r where r.id = v_review) = 4,
    'the rating is stored as it was given'
  );
  perform public.test_assert(
    (select r.comment from public.reviews r where r.id = v_review) = 'maklet behi barcha',
    'the note is trimmed and kept'
  );
  perform public.test_assert(
    (select r.table_id from public.reviews r where r.id = v_review) is null,
    'a table from another venue is not attributed to the review'
  );

  select * into v_summary
  from public.restaurant_review_summary(current_setting('menuqr.rest_a')::uuid);
  perform public.test_assert(v_summary.total = 2, 'the venue sees both of its reviews');
  perform public.test_assert(v_summary.average = 3.00, 'the average is the average');
  perform public.test_assert(
    v_summary.four = 1 and v_summary.two = 1 and v_summary.five = 0,
    'the summary counts each star separately'
  );
end $$;

-- Another venue reads none of it, and cannot delete what it cannot see.
reset role;
select set_config('request.jwt.claim.sub', :'ownerb_id', false);
set role authenticated;

do $$
declare
  v_summary record;
begin
  perform public.test_assert(
    (select count(*) from public.reviews) = 0,
    'another venue cannot read these reviews'
  );

  delete from public.reviews where id = current_setting('menuqr.review_1')::uuid;
  perform public.test_assert(
    (select count(*) from public.reviews
     where restaurant_id = current_setting('menuqr.rest_a')::uuid) = 0,
    'a delete from another venue removes nothing it can see'
  );

  select * into v_summary
  from public.restaurant_review_summary(current_setting('menuqr.rest_a')::uuid);
  perform public.test_assert(
    coalesce(v_summary.total, 0) = 0,
    'the summary is empty for a venue that is not a member'
  );
end $$;

-- The owner's delete does land, and a waiter's does not.
reset role;
select set_config('request.jwt.claim.sub', :'staff_id', false);
set role authenticated;

do $$
begin
  delete from public.reviews where id = current_setting('menuqr.review_1')::uuid;
  perform public.test_assert(
    (select count(*) from public.reviews
     where id = current_setting('menuqr.review_1')::uuid) = 1,
    'a waiter cannot delete a review'
  );
end $$;

reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

do $$
begin
  delete from public.reviews where id = current_setting('menuqr.review_1')::uuid;
  perform public.test_assert(
    (select count(*) from public.reviews
     where id = current_setting('menuqr.review_1')::uuid) = 0,
    'an owner can remove a review'
  );
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
-- Book menu (0013_book_menu)
--
-- New columns, so the questions are: do existing rows keep the old behaviour,
-- does the database refuse values the form would never send, and can a guest
-- read what the book needs — through the same policies as the rest of the
-- menu, with nothing new opened.
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', :'ownera_id', false);
set role authenticated;

do $$
declare
  v_rest uuid := current_setting('menuqr.rest_a')::uuid;
  v_prod uuid := current_setting('menuqr.prod_a')::uuid;
  v_blocked boolean;
begin
  perform public.test_assert(
    (select menu_style from public.restaurant_settings where restaurant_id = v_rest) = 'classic',
    'an existing venue keeps the classic menu'
  );
  perform public.test_assert(
    (select badges from public.products where id = v_prod) = '{}'::text[],
    'an existing dish has no badges'
  );

  -- What the settings form sends.
  update public.restaurant_settings
    set menu_style = 'book', book_theme = '{"gold": "#C9A24B", "paper": "#f4ebdd"}'
    where restaurant_id = v_rest;
  perform public.test_assert(
    (select menu_style from public.restaurant_settings where restaurant_id = v_rest) = 'book',
    'an owner can switch to the book menu'
  );

  -- A colour that is really a CSS payload.
  begin
    update public.restaurant_settings
      set book_theme = '{"gold": "red; background: url(https://evil.example/x)"}'
      where restaurant_id = v_rest;
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a book colour must be a #rrggbb value');

  begin
    update public.restaurant_settings set book_theme = '{"background": "#000000"}' where restaurant_id = v_rest;
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'only the known book colours are accepted');

  begin
    update public.restaurant_settings set book_theme = '{"gold": 12}' where restaurant_id = v_rest;
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a book colour must be a string');

  begin
    update public.restaurant_settings set menu_style = 'scroll' where restaurant_id = v_rest;
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'only known menu styles are accepted');

  update public.products
    set badges = array['signature', 'spicy'], ingredients_fr = 'Semoule, agneau, légumes'
    where id = v_prod;

  begin
    update public.products set badges = array['halal-certified'] where id = v_prod;
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'only known badges are accepted');

  begin
    update public.products set ingredients_ar = repeat('x', 301) where id = v_prod;
    v_blocked := false;
  exception when check_violation then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'ingredients are capped');
end $$;

-- A guest reads it all through the existing public policies.
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;

do $$
begin
  perform public.test_assert(
    (select menu_style from public.restaurant_settings
      where restaurant_id = current_setting('menuqr.rest_a')::uuid) = 'book',
    'a guest can read which menu style the venue uses'
  );
  perform public.test_assert(
    (select book_theme ->> 'gold' from public.restaurant_settings
      where restaurant_id = current_setting('menuqr.rest_a')::uuid) = '#C9A24B',
    'a guest can read the book colours'
  );
  perform public.test_assert(
    (select badges from public.products where id = current_setting('menuqr.prod_a')::uuid)
      = array['signature', 'spicy']::text[]
    and (select ingredients_fr from public.products where id = current_setting('menuqr.prod_a')::uuid)
      = 'Semoule, agneau, légumes',
    'a guest can read a dish''s badges and ingredients'
  );
end $$;

-- Another venue still cannot touch this one's settings.
reset role;
select set_config('request.jwt.claim.sub', :'ownerb_id', false);
set role authenticated;

do $$
begin
  update public.restaurant_settings set menu_style = 'classic'
    where restaurant_id = current_setting('menuqr.rest_a')::uuid;
  perform public.test_assert(
    (select count(*) from public.restaurant_settings
      where restaurant_id = current_setting('menuqr.rest_a')::uuid and menu_style = 'classic') = 0,
    'another venue cannot change this venue''s menu style'
  );
end $$;

-- Put the fixtures back the way the rest of the file expects them.
reset role;
update public.restaurant_settings set menu_style = 'classic', book_theme = null where restaurant_id = :'resta_id';
update public.products set badges = '{}', ingredients_fr = null where restaurant_id = :'resta_id';
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- Book demos (seed.sql: seed_book_demos)
-- ---------------------------------------------------------------------------

reset role;
select public.seed_book_demos(:'ownera_id');
-- Running it again changes nothing: each venue is created only once.
select public.seed_book_demos(:'ownera_id');

do $$
begin
  perform public.test_assert(
    (select count(*) from public.restaurants where slug in ('demo-cafe-yasmine', 'demo-dar-zahra')) = 2,
    'the two book demos are created, once each'
  );
  perform public.test_assert(
    (select count(*) from public.restaurant_settings s join public.restaurants r on r.id = s.restaurant_id
      where r.slug in ('demo-cafe-yasmine', 'demo-dar-zahra') and s.menu_style = 'book'
        and s.enable_cart and not s.enable_ordering) = 2,
    'the demos open as books, with the basket but without sending orders'
  );
  perform public.test_assert(
    (select count(*) from public.products p join public.restaurants r on r.id = p.restaurant_id
      where r.slug in ('demo-cafe-yasmine', 'demo-dar-zahra') and p.name_ar is not null
        and p.name_fr is not null and p.name_en is not null) = 26,
    'every demo dish is named in Arabic, French and English'
  );
  perform public.test_assert(
    (select count(*) from public.products p join public.restaurants r on r.id = p.restaurant_id
      where r.slug in ('demo-cafe-yasmine', 'demo-dar-zahra') and not p.is_available) = 2,
    'each demo has one sold-out dish, to show it left out'
  );
  perform public.test_assert(
    (select book_theme ->> 'cover' from public.restaurant_settings s join public.restaurants r on r.id = s.restaurant_id
      where r.slug = 'demo-dar-zahra') = '#1F2A24',
    'the restaurant demo shows a palette of its own'
  );
  perform public.test_assert(
    (select count(*) from public.qr_codes q join public.restaurants r on r.id = q.restaurant_id
      where r.slug in ('demo-cafe-yasmine', 'demo-dar-zahra')) = 10,
    'each demo has a venue QR code and one per table'
  );
end $$;

select public.remove_demo_restaurant('demo-cafe-yasmine');
select public.remove_demo_restaurant('demo-dar-zahra');

-- ---------------------------------------------------------------------------
-- Table privileges (0007_grants)
--
-- RLS decides which rows a caller reaches; these grants decide which commands
-- exist for them at all. The suite checks both so that neither layer is
-- silently carrying the other — in particular, `anon` must hold no write
-- anywhere, so a mistaken policy cannot by itself expose a write to the
-- internet.
-- ---------------------------------------------------------------------------

do $$
declare
  r record;
  -- Everything a guest reads to render a published menu.
  v_public_read text[] := array[
    'restaurants', 'restaurant_settings', 'categories',
    'products', 'product_option_groups', 'product_options',
    'subscription_plans'
  ];
begin
  for r in
    select tablename from pg_tables where schemaname = 'public'
  loop
    -- No write reaches an anonymous visitor, on any table.
    perform public.test_assert(
      not has_table_privilege('anon', 'public.' || quote_ident(r.tablename), 'INSERT')
      and not has_table_privilege('anon', 'public.' || quote_ident(r.tablename), 'UPDATE')
      and not has_table_privilege('anon', 'public.' || quote_ident(r.tablename), 'DELETE'),
      format('anon holds no write grant on %s', r.tablename)
    );

    -- And it reads only what the public menu needs.
    perform public.test_assert(
      has_table_privilege('anon', 'public.' || quote_ident(r.tablename), 'SELECT')
        = (r.tablename = any(v_public_read)),
      format('anon read grant on %s matches the public-menu set', r.tablename)
    );
  end loop;
end $$;

do $$
begin
  -- Profiles are created by the auth trigger and deleted with the user.
  perform public.test_assert(
    not has_table_privilege('authenticated', 'public.profiles', 'INSERT')
    and not has_table_privilege('authenticated', 'public.profiles', 'DELETE'),
    'a signed-in user cannot insert or delete profile rows'
  );

  -- Analytics rows arrive through the tracking functions, which are the only
  -- writers; the audit log is written only by the admin functions.
  perform public.test_assert(
    not has_table_privilege('authenticated', 'public.menu_views', 'INSERT')
    and not has_table_privilege('authenticated', 'public.menu_interactions', 'INSERT')
    and not has_table_privilege('authenticated', 'public.admin_audit_log', 'INSERT'),
    'analytics and audit rows cannot be written directly by a client'
  );

  -- Settings live and die with their venue; nothing deletes one on its own.
  perform public.test_assert(
    not has_table_privilege('authenticated', 'public.restaurant_settings', 'DELETE'),
    'settings rows cannot be deleted independently of their venue'
  );

  -- The dashboard still has the grants it actually needs.
  perform public.test_assert(
    has_table_privilege('authenticated', 'public.restaurants', 'INSERT')
    and has_table_privilege('authenticated', 'public.categories', 'DELETE')
    and has_table_privilege('authenticated', 'public.products', 'UPDATE')
    and has_table_privilege('authenticated', 'public.qr_codes', 'INSERT'),
    'the dashboard keeps the grants the product needs'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Function privileges (0012_function_grants)
--
-- The same sweep as the tables above, for functions. On Supabase a new
-- function is granted EXECUTE to anon directly, so `revoke ... from public`
-- alone left every staff function callable from the internet. A guest may run
-- exactly what the public menu calls and what its policies call; nothing else.
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claim.sub', '', false);

do $$
declare
  r record;
  v_guest_functions text[] := array[
    'resolve_qr_token', 'track_menu_view', 'track_menu_interaction',
    'place_order', 'order_status_for_session',
    'leave_review', 'has_reviewed_today',
    'is_restaurant_public', 'is_super_admin'
  ];
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      -- the suite's own helper, which every block calls whatever its role
      and p.proname <> 'test_assert'
      and not exists (
        select 1 from pg_depend d
        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
  loop
    perform public.test_assert(
      has_function_privilege('anon', r.oid, 'EXECUTE') = (r.proname = any (v_guest_functions)),
      format('anon execute on %s matches the guest set', r.proname)
    );
  end loop;
end $$;

-- The attack itself: a venue's slug is in every menu link, and
-- remove_demo_restaurant deletes whichever venue owns the slug it is given.
set role anon;

do $$
declare
  v_blocked boolean;
begin
  begin
    perform public.remove_demo_restaurant('cafe-a');
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a guest cannot delete a venue by its slug');

  begin
    perform public.seed_demo_restaurant(gen_random_uuid(), 'planted-by-a-guest');
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'a guest cannot plant a venue on someone else''s account');
end $$;

reset role;

do $$
begin
  perform public.test_assert(
    (select count(*) from public.restaurants where slug = 'cafe-a') = 1,
    'the venue a guest aimed at is still there'
  );
end $$;

-- And the body holds on its own: were the grant ever to come back, an API
-- caller with no signed-in user is still refused. Re-opened for this block
-- only, then closed again.
grant execute on function public.remove_demo_restaurant(text) to anon;
grant execute on function public.seed_demo_restaurant(uuid, text) to anon;
grant execute on function public.seed_book_demos(uuid) to anon;
set role anon;

do $$
declare
  v_blocked boolean;
begin
  begin
    perform public.remove_demo_restaurant('cafe-a');
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'remove_demo_restaurant itself refuses a caller with no signed-in user');

  begin
    perform public.seed_demo_restaurant(gen_random_uuid(), 'planted-by-a-guest');
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'seed_demo_restaurant itself refuses a caller with no signed-in user');

  begin
    perform public.seed_book_demos(gen_random_uuid());
    v_blocked := false;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  perform public.test_assert(v_blocked, 'seed_book_demos itself refuses a caller with no signed-in user');
end $$;

reset role;
revoke execute on function public.remove_demo_restaurant(text) from anon;
revoke execute on function public.seed_demo_restaurant(uuid, text) from anon;
revoke execute on function public.seed_book_demos(uuid) from anon;

do $$
begin
  perform public.test_assert(
    (select count(*) from public.restaurants where slug = 'cafe-a') = 1
    and (select count(*) from public.restaurants where slug = 'planted-by-a-guest') = 0,
    'nothing was deleted or planted'
  );
end $$;

\pset tuples_only off
\echo 'ALL AUTHORIZATION TESTS PASSED'
