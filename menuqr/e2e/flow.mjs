/**
 * End-to-end verification against a running MenuQR + Supabase stack.
 *
 *   supabase start
 *   npm run dev
 *   npm run e2e
 *
 * It drives a real browser through the whole product: register, log in,
 * create a venue, build a menu, upload an image, open the public menu, scan a
 * table QR, read the analytics that scan produced, reset a password through
 * the emailed link, and check the admin surface and the demo venue.
 *
 * Database assertions go through the local Supabase Postgres container, so the
 * checks confirm what was actually persisted rather than what the UI claims.
 */
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const MAIL = process.env.E2E_MAIL ?? "http://127.0.0.1:54324";
const DB_CONTAINER = process.env.E2E_DB_CONTAINER ?? "supabase_db_menuqr";
const CHROME = process.env.E2E_CHROME;
const SHOTS = process.env.E2E_SHOTS ?? "/tmp/menuqr-e2e";
const PASSWORD = "MenuQR-e2e-2026";

mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(label, ok, detail = "") {
  results.push({ label, ok: Boolean(ok) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `\n      ${String(detail).slice(0, 300)}` : ""}`);
}

function sql(query) {
  return execFileSync("docker", ["exec", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-tAc", query], {
    encoding: "utf8",
  }).trim();
}

const uniq = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

// A real 64×64 PNG for the upload step.
const IMAGE_PATH = "/tmp/menuqr-e2e-product.png";
writeFileSync(
  IMAGE_PATH,
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAXklEQVR42u3QMQEAAAgDoK1/aM3g4QcF" +
      "aEmwqhZQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAgL8FDR8AAeqfaLcAAAAASUVORK5CYII=",
    "base64"
  )
);

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});

/** A dashboard context, with the interface pinned to English for stable selectors. */
async function freshContext(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  await context.addInitScript(() => window.localStorage.setItem("menuqr-locale", "en"));
  return context;
}

/** A first-time guest: a phone, and no stored language preference. */
function guestContextOptions() {
  return { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
}

async function registerAccount(page, email) {
  await page.goto(`${BASE}/register`, { waitUntil: "networkidle" });
  await page.fill("#fullName", "E2E Owner");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.fill("#confirmPassword", PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/onboarding", { timeout: 30000 });
}

async function login(page, email, password = PASSWORD) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
}

try {
  // =======================================================================
  // 1. Owner journey: register -> menu -> QR -> analytics
  // =======================================================================
  const stamp = uniq();
  const email = `owner-${stamp}@menuqr.test`;
  const slug = `e2e-cafe-${stamp}`;

  const ownerContext = await freshContext();
  const page = await ownerContext.newPage();
  const clientErrors = [];
  page.on("pageerror", (e) => clientErrors.push(String(e)));
  page.on("console", (m) => {
    const text = m.text();
    // Aborted route prefetches are expected when a script navigates faster than
    // Next can finish them; it falls back to a normal navigation on its own.
    const benign =
      text.includes("404") ||
      text.includes("Failed to fetch RSC payload") ||
      // `supabase start` brings up no realtime service here, so the socket
      // cannot connect. The app treats that as normal — the timer carries the
      // same rows — so it must not fail the run either.
      text.includes("realtime/v1/websocket");
    if (m.type() === "error" && !benign) clientErrors.push(text);
  });

  await registerAccount(page, email);
  check("register creates an account and lands on onboarding", page.url().includes("/onboarding"));
  check("the auth trigger created a profile row", sql(`select count(*) from public.profiles where email = '${email}'`) === "1");

  await page.fill("#name", `E2E Cafe ${stamp}`);
  await page.fill("#slug", slug);
  await page.click('button[type="submit"]');
  await page.waitForSelector("#firstCategory", { timeout: 30000 });

  const restaurantId = sql(`select id from public.restaurants where slug = '${slug}'`);
  check("onboarding creates the venue", Boolean(restaurantId));
  check("the venue bootstrap made the creator its owner", sql(`select count(*) from public.restaurant_members where restaurant_id = '${restaurantId}' and role = 'owner'`) === "1");
  check("the venue starts on the free plan", sql(`select p.code from public.subscriptions s join public.subscription_plans p on p.id = s.plan_id where s.restaurant_id = '${restaurantId}'`) === "free");
  check("the venue got its general QR code", sql(`select count(*) from public.qr_codes where restaurant_id = '${restaurantId}' and table_id is null`) === "1");

  await page.fill("#firstCategory", "Drinks");
  await page.getByRole("button", { name: "Finish" }).click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  check("onboarding creates the first category and reaches the dashboard", sql(`select count(*) from public.categories where restaurant_id = '${restaurantId}'`) === "1");

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.waitForURL("**/login", { timeout: 30000 });
  check("logging out returns to the login page", page.url().includes("/login"));

  await login(page, email);
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  check("logging back in reaches the dashboard", page.url().includes("/dashboard"));

  await page.goto(`${BASE}/dashboard/categories`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New category" }).first().click();
  await page.getByRole("tab", { name: "English" }).click();
  await page.fill("#name_en", "Pizza");
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(1500);
  check("a category can be created", sql(`select count(*) from public.categories where restaurant_id = '${restaurantId}'`) === "2");

  await page.goto(`${BASE}/dashboard/products`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New product" }).first().click();
  await page.getByRole("tab", { name: "English" }).click();
  await page.fill("#name_en", "Pizza Margherita");
  await page.fill("#price", "12.500");
  await page.locator("#category_id").click();
  await page.getByRole("option", { name: "Pizza", exact: true }).click();
  await page.setInputFiles('input[type="file"]', IMAGE_PATH);
  await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(2000);

  const imageUrl = sql(`select coalesce(image_url, '') from public.products where restaurant_id = '${restaurantId}'`);
  check("a product can be created", sql(`select count(*) from public.products where restaurant_id = '${restaurantId}'`) === "1");
  check("the product keeps its exact price", sql(`select price::text from public.products where restaurant_id = '${restaurantId}'`) === "12.500");
  check("the product is linked to its category", sql(`select count(*) from public.products p join public.categories c on c.id = p.category_id where p.restaurant_id = '${restaurantId}'`) === "1");
  check("the uploaded image is stored and linked", imageUrl.includes("/storage/v1/object/public/menu-images/"), imageUrl || "(no image_url)");
  check("the image object exists in the bucket", sql(`select count(*) from storage.objects where bucket_id = 'menu-images'`) !== "0");
  check("the stored image is publicly served", (await page.request.get(imageUrl)).status() === 200);

  // Badges and ingredients, edited from the same dialog.
  await page.getByRole("button", { name: "Actions" }).first().click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("dialog").getByRole("tab", { name: "Français" }).click();
  await page.fill("#ingredients_fr", "Tomate, mozzarella, basilic");
  await page.getByTestId("badge-signature").click();
  await page.getByTestId("badge-vegetarian").click();
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(2000);
  check("a dish can carry badges",
    sql(`select array_to_string(badges, ',') from public.products where restaurant_id = '${restaurantId}'`) === "signature,vegetarian",
    sql(`select badges from public.products where restaurant_id = '${restaurantId}'`));
  check("a dish can list its ingredients",
    sql(`select ingredients_fr from public.products where restaurant_id = '${restaurantId}'`) === "Tomate, mozzarella, basilic");

  await page.goto(`${BASE}/dashboard/tables`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New table" }).first().click();
  await page.fill("#name", "Table 7");
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(1500);
  const tableId = sql(`select id from public.restaurant_tables where restaurant_id = '${restaurantId}'`);
  check("a table can be created", Boolean(tableId));
  check("its QR code is generated automatically", sql(`select count(*) from public.qr_codes where table_id = '${tableId}'`) === "1");

  await page.goto(`${BASE}/dashboard/qr`, { waitUntil: "networkidle" });
  check("the QR page renders a scannable code", (await page.locator('img[src^="data:image/png"]').count()) >= 1);
  await page.screenshot({ path: `${SHOTS}/qr-codes.png` });

  // --- the guest side -----------------------------------------------------
  const guestContext = await browser.newContext(guestContextOptions());
  const guest = await guestContext.newPage();
  await guest.goto(`${BASE}/menu/${slug}`, { waitUntil: "networkidle" });
  check("the public menu renders the venue", (await guest.locator("h1").first().innerText()).includes("E2E Cafe"));
  check("the public menu lists the product under its category", (await guest.getByRole("heading", { name: "Pizza" }).count()) >= 1);
  check("the price is shown in Tunisian format", (await guest.getByText(/12\.500/).count()) >= 1);
  check("the menu opens in the venue's own language, right-to-left", (await guest.getAttribute("html", "dir")) === "rtl");
  check(
    "the uploaded image renders on the menu",
    await guest.locator("img").evaluateAll((imgs) => imgs.some((i) => decodeURIComponent(i.currentSrc || i.src).includes("menu-images")))
  );
  await guest.screenshot({ path: `${SHOTS}/public-menu.png` });

  await guest.getByText("Pizza Margherita").first().click();
  await guest.waitForTimeout(1500);
  check("the product detail sheet opens", (await guest.locator('[role="dialog"]').count()) >= 1);
  await guest.screenshot({ path: `${SHOTS}/product-sheet.png` });

  // --- scanning a table QR ------------------------------------------------
  const token = sql(`select token from public.qr_codes where table_id = '${tableId}'`);
  const scanContext = await browser.newContext(guestContextOptions());
  const scanned = await scanContext.newPage();
  await scanned.goto(`${BASE}/menu/${slug}?t=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
  await scanned.waitForTimeout(2500);
  check("scanning a table QR identifies the table", (await scanned.getByText(/Table 7/).count()) >= 1);
  check("the scan is recorded as a QR view", Number(sql(`select count(*) from public.menu_views where restaurant_id = '${restaurantId}' and source = 'qr'`)) >= 1);
  check("the scan is attributed to that table", sql(`select count(*) from public.menu_views where table_id = '${tableId}'`) !== "0");
  check("the QR scan counter increments", Number(sql(`select scan_count from public.qr_codes where table_id = '${tableId}'`)) >= 1);
  check("opening a product records interest", Number(sql(`select count(*) from public.menu_interactions where restaurant_id = '${restaurantId}' and kind = 'product'`)) >= 1);
  await scanned.screenshot({ path: `${SHOTS}/scanned-menu.png` });

  // --- and the owner sees it ---------------------------------------------
  await page.goto(`${BASE}/dashboard/analytics`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const analytics = await page.locator("main").innerText();
  check("analytics reports the scan", /Scans today[\s\S]{0,40}[1-9]/.test(analytics), analytics.slice(0, 200));
  check("analytics ranks the viewed product", analytics.includes("Pizza Margherita"), analytics.slice(0, 200));
  await page.screenshot({ path: `${SHOTS}/analytics.png` });

  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  check("the dashboard overview reflects the activity", /QR scans[\s\S]{0,30}[1-9]/.test(await page.locator("main").innerText()));
  check("no uncaught client errors during the owner journey", clientErrors.length === 0, clientErrors.slice(0, 3).join(" | "));

  // =======================================================================
  // 1b. Ordering: a guest sends one, the venue's screen picks it up live
  // =======================================================================
  await page.goto(`${BASE}/dashboard/settings`, { waitUntil: "networkidle" });
  // The menu style is stored with its colours; only what differs from the
  // house palette is kept. Put back to classic straight after: the guest
  // checks further down are written against the classic menu.
  await page.getByTestId("menu-style-book").click();
  await page.getByLabel("Gold").last().fill("#B8902F");
  await page.getByRole("button", { name: "Save" }).first().click();
  await page.waitForTimeout(2000);
  check("a venue can choose the book menu",
    sql(`select menu_style from public.restaurant_settings where restaurant_id = '${restaurantId}'`) === "book");
  check("only the colours that differ from the defaults are stored",
    sql(`select book_theme::text from public.restaurant_settings where restaurant_id = '${restaurantId}'`) === '{"gold": "#B8902F"}',
    sql(`select book_theme::text from public.restaurant_settings where restaurant_id = '${restaurantId}'`));
  await page.getByTestId("menu-style-classic").click();
  await page.getByRole("button", { name: "Save" }).first().click();
  await page.waitForTimeout(1500);

  // Each toggle sits in a label that also carries its help text, so the
  // accessible name is the whole paragraph; match the row by its exact title.
  const settingsToggle = (label) =>
    page.locator("li").filter({ has: page.getByText(label, { exact: true }) }).getByRole("switch");
  await settingsToggle("My selection").click();
  await settingsToggle("Take orders from the phone").click();
  await page.getByRole("button", { name: "Save" }).first().click();
  await page.waitForTimeout(2000);
  check(
    "a venue can switch ordering on",
    sql(`select enable_ordering::text from public.restaurant_settings where restaurant_id = '${restaurantId}'`) === "true"
  );

  // The waiter's screen is opened first, so the order has to arrive on a page
  // that was already sitting there — which is the point of the feature.
  const kitchen = await ownerContext.newPage();
  await kitchen.goto(`${BASE}/dashboard/orders`, { waitUntil: "networkidle" });
  check("the orders screen opens", /Orders/i.test(await kitchen.locator("h1").innerText()));

  // A phone, but with the interface pinned to English: what is under test here
  // is ordering, not the first-visit language pick the guest checks above.
  // A waiter is rarely sitting on the orders screen, so the alert has to reach
  // them elsewhere. Parked on another page before the order exists — opened
  // after, the order would rightly be part of what was already there.
  const elsewhere = await ownerContext.newPage();
  await ownerContext.grantPermissions(["notifications"], { origin: BASE });
  await elsewhere.goto(`${BASE}/dashboard/menu`, { waitUntil: "networkidle" });
  await elsewhere.waitForTimeout(2000);
  // Stand in for the operating system: record what would have been shown,
  // through either path the app may take (service worker on Android, the page
  // API on desktop), and make the tab report that nobody is looking at it —
  // the only situation in which a system notification is sent at all.
  await elsewhere.evaluate(() => {
    window.__notified = [];
    const record = (via, title, options) => window.__notified.push({ via, title, body: options?.body ?? "" });
    ServiceWorkerRegistration.prototype.showNotification = function (title, options) {
      record("worker", title, options);
      return Promise.resolve();
    };
    const Real = window.Notification;
    window.Notification = class {
      constructor(title, options) {
        record("page", title, options);
      }
      close() {}
      static get permission() {
        return Real.permission;
      }
      static requestPermission() {
        return Real.requestPermission();
      }
    };
    document.hasFocus = () => false;
  });

  const diner = await freshContext(guestContextOptions());
  const dinerPage = await diner.newPage();
  await dinerPage.goto(`${BASE}/menu/${slug}?t=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
  await dinerPage.waitForTimeout(2500);
  await dinerPage.getByText("Pizza Margherita").first().click();
  await dinerPage.waitForTimeout(1200);
  // The button reads "Add · 12.500 DT", so match inside the sheet by prefix.
  await dinerPage.locator('[role="dialog"]').getByRole("button", { name: /^Add/ }).click();
  await dinerPage.waitForTimeout(800);
  await dinerPage.getByRole("button", { name: /My selection/i }).click();
  await dinerPage.waitForTimeout(800);
  await dinerPage.fill("#orderNote", "bla harissa");
  await dinerPage.getByRole("button", { name: "Send order" }).click();
  await dinerPage.waitForTimeout(3000);

  const orderId = sql(`select id from public.orders where restaurant_id = '${restaurantId}' order by created_at desc limit 1`);
  check("the order reaches the database", Boolean(orderId));
  check("the order is priced from the menu, not the browser",
    sql(`select total::text from public.orders where id = '${orderId}'`) === "12.500");
  check("the order carries the scanned table",
    sql(`select count(*) from public.orders where id = '${orderId}' and table_id = '${tableId}'`) === "1");
  check("the kitchen note is kept",
    sql(`select customer_note from public.orders where id = '${orderId}'`) === "bla harissa");
  // A dialog is portalled onto document.body, outside the element the venue's
  // palette is declared on. When that palette is not repeated on the panel,
  // every var(--menu-*) resolves to nothing and the sheet renders transparent
  // with the menu showing through it — which is what a guest sees, not a bug
  // any assertion about text would catch.
  const panelPaint = await dinerPage.locator('[role="dialog"]').evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color };
  });
  const alpha = (value) => {
    const parts = value.match(/[\d.]+/g) ?? [];
    return parts.length === 4 ? Number(parts[3]) : 1;
  };
  check(
    "the order sheet paints an opaque panel, not the menu behind it",
    panelPaint.background !== "transparent" && alpha(panelPaint.background) === 1,
    JSON.stringify(panelPaint)
  );

  const receipt = await dinerPage.locator('[role="dialog"]').innerText();
  const orderNumber = sql(`select order_number::text from public.orders where id = '${orderId}'`);
  check("the first order of the day is number 1", orderNumber === "1", orderNumber);
  check("the guest is shown their order number", receipt.includes(orderNumber), receipt.slice(0, 200));
  check("the receipt names the table", /Table 7/.test(receipt), receipt.slice(0, 200));
  check("the receipt lists what was ordered", /Pizza Margherita/.test(receipt), receipt.slice(0, 200));
  check("the receipt shows the total", /12\.500/.test(receipt), receipt.slice(0, 200));
  check("the receipt shows how far along the order is", /Waiting|Confirmed|prepared|Served/i.test(receipt));
  await dinerPage.screenshot({ path: `${SHOTS}/order-receipt.png` });

  // No reload. Locally the realtime service does not run, so what this proves
  // is the safety net: the screen re-reads on its own and the order turns up.
  // The websocket path is the same data, arriving sooner.
  await kitchen.waitForTimeout(25000);

  const badge = await elsewhere.locator('nav a[href="/dashboard/orders"] span').last().innerText();
  check("a new order shows a count on another page of the dashboard", badge.trim() === "1", badge);

  const card = elsewhere.getByTestId("order-notification");
  const cardText = (await card.count()) ? await card.first().innerText() : "";
  check("a notification card pops up on whatever page the waiter is on", /New order/.test(cardText), cardText);
  check("the card carries the order number", cardText.includes(`#${orderNumber}`), cardText);
  check("the card names the table as the owner wrote it", /Table 7/.test(cardText) && !/Table Table/.test(cardText), cardText);
  check("the card previews what was ordered, like a message",
    (await elsewhere.getByTestId("order-notification-preview").innerText()).includes("1× Pizza Margherita"));
  check("the card shows what the order is worth", /12\.500/.test(cardText), cardText);
  const bell = (await elsewhere.getByTestId("orders-bell").innerText()).trim();
  check("the header bell carries the count too, where a phone can see it", bell === "1", bell);
  const tabTitle = await elsewhere.title();
  check("the tab title shows the count, like a chat app", tabTitle.startsWith("(1) "), tabTitle);
  const notified = await elsewhere.evaluate(() => window.__notified);
  check(
    "a system notification is sent while the tab is in the background",
    notified.length === 1 &&
      notified[0].title === `New order #${orderNumber} · Table 7` &&
      notified[0].body.includes("1× Pizza Margherita") &&
      /12\.500/.test(notified[0].body),
    JSON.stringify(notified)
  );
  await elsewhere.screenshot({ path: `${SHOTS}/order-notification.png` });

  // Still there after the waiter has had time to look away: it waits to be
  // acted on rather than timing out unseen.
  await elsewhere.waitForTimeout(16000);
  check("the card waits to be acted on instead of vanishing", (await card.count()) === 1);

  await card.first().getByRole("button", { name: /View order/ }).click();
  await elsewhere.waitForURL("**/dashboard/orders", { timeout: 15000 });
  check("tapping the card opens the orders screen", elsewhere.url().endsWith("/dashboard/orders"), elsewhere.url());
  await elsewhere.waitForTimeout(1500);
  // Looking at the list is not the same as dealing with it: the count stays
  // until someone confirms, and it survives the full page load just made.
  check("the waiting count survives a page load and a glance at the list",
    (await elsewhere.title()).startsWith("(1) "), await elsewhere.title());
  await elsewhere.close();
  const kitchenText = await kitchen.locator("main").innerText();
  check("the order appears on the waiter's screen without a reload",
    kitchenText.includes("Pizza Margherita"), kitchenText.slice(0, 200));
  check("the waiter sees which table it came from", kitchenText.includes("Table 7"));
  check("the waiter sees the same order number the guest has", kitchenText.includes(orderNumber));
  await kitchen.screenshot({ path: `${SHOTS}/orders-live.png` });

  await kitchen.getByRole("button", { name: "Confirm" }).first().click();
  await kitchen.waitForTimeout(2000);
  check("a waiter can confirm the order",
    sql(`select status from public.orders where id = '${orderId}'`) === "confirmed");
  check("confirming clears the waiting count straight away",
    !(await kitchen.title()).startsWith("(") && (await kitchen.getByTestId("orders-bell").innerText()).trim() === "",
    await kitchen.title());

  await dinerPage.waitForTimeout(16000);
  check("the guest's receipt follows the kitchen",
    /Confirmed/i.test(await dinerPage.locator('[role="dialog"]').innerText()),
    (await dinerPage.locator('[role="dialog"]').innerText()).slice(0, 200));

  // Served: the receipt now asks how it was, tied to this order.
  await kitchen.reload({ waitUntil: "networkidle" });
  await kitchen.getByRole("button", { name: "Start preparing" }).first().click();
  await kitchen.waitForTimeout(1500);
  await kitchen.getByRole("button", { name: "Served" }).first().click();
  await kitchen.waitForTimeout(1500);
  check("the order can be marked served",
    sql(`select status from public.orders where id = '${orderId}'`) === "served");

  await dinerPage.waitForTimeout(16000);
  const receiptReview = dinerPage.getByTestId("receipt-review");
  check("once served, the receipt asks the guest how it was", (await receiptReview.count()) === 1);
  await receiptReview.getByTestId("review-star-5").click();
  await receiptReview.getByTestId("review-comment").fill("  Pizza bnina barcha, merci!  ");
  await receiptReview.getByTestId("review-submit").click();
  await dinerPage.waitForTimeout(2500);
  check("the guest is thanked for the review",
    /Thanks for your feedback/.test(await receiptReview.innerText()), await receiptReview.innerText());
  check("the review reaches the venue, tied to the order and the table",
    sql(`select rating || '|' || coalesce(comment, '') || '|' || (order_id = '${orderId}') || '|' || (table_id = '${tableId}')
         from public.reviews where restaurant_id = '${restaurantId}' and order_id = '${orderId}'`)
      === "5|Pizza bnina barcha, merci!|true|true",
    sql(`select rating, comment, order_id, table_id from public.reviews where restaurant_id = '${restaurantId}'`));
  await dinerPage.screenshot({ path: `${SHOTS}/receipt-review.png` });

  check("the guest cannot read the orders table directly",
    (await dinerPage.evaluate(async () => {
      const response = await fetch(`${window.location.origin.replace(/:\d+$/, ":54321")}/rest/v1/orders?select=id`, {
        headers: { apikey: "x" },
      }).catch(() => null);
      return response ? response.status : 401;
    })) !== 200);

  await diner.close();

  // =======================================================================
  // 1c. Reviews: a guest who did not order still gets asked
  // =======================================================================
  const critic = await freshContext(guestContextOptions());
  const criticPage = await critic.newPage();
  await criticPage.goto(`${BASE}/menu/${slug}`, { waitUntil: "networkidle" });
  await criticPage.waitForTimeout(2000);
  await criticPage.getByTestId("review-open").click();
  await criticPage.waitForTimeout(1200);
  const sheetPaint = await criticPage.getByTestId("review-sheet").evaluate((el) => getComputedStyle(el).backgroundColor);
  check("the review sheet paints an opaque panel on a phone",
    sheetPaint !== "transparent" && alpha(sheetPaint) === 1, sheetPaint);
  check("the submit button waits for a rating",
    await criticPage.getByTestId("review-submit").isDisabled());
  await criticPage.getByTestId("review-star-2").click();
  check("the chosen star is named, not just coloured",
    (await criticPage.getByTestId("review-sheet").innerText()).includes("Fair"));
  await criticPage.getByTestId("review-comment").fill("Service lent, 30 minutes d'attente.");
  // Let the star and button transitions settle, so the picture is what a
  // guest sees rather than a frame from the middle of a fade.
  await criticPage.waitForTimeout(600);
  await criticPage.screenshot({ path: `${SHOTS}/review-sheet.png` });
  await criticPage.getByTestId("review-submit").click();
  await criticPage.waitForTimeout(2500);
  check("a guest can rate the venue from the menu",
    sql(`select count(*) from public.reviews where restaurant_id = '${restaurantId}' and rating = 2 and order_id is null`) === "1");
  await criticPage.keyboard.press("Escape");
  await criticPage.waitForTimeout(800);
  await criticPage.getByTestId("review-open").click();
  await criticPage.waitForTimeout(2000);
  check("the same phone is thanked, not asked again, the same day",
    /already left a review today/.test(await criticPage.getByTestId("review-sheet").innerText()));
  check("a guest cannot read reviews directly",
    (await criticPage.evaluate(async () => {
      const response = await fetch(`${window.location.origin.replace(/:\d+$/, ":54321")}/rest/v1/reviews?select=id`, {
        headers: { apikey: "x" },
      }).catch(() => null);
      return response ? response.status : 401;
    })) !== 200);
  await critic.close();

  await page.goto(`${BASE}/dashboard/reviews`, { waitUntil: "networkidle" });
  const reviewsText = await page.locator("main").innerText();
  check("the owner sees the average", (await page.getByTestId("reviews-average").innerText()).trim() === "3.5",
    await page.getByTestId("reviews-average").innerText());
  check("the owner sees how many reviews there are", (await page.getByTestId("reviews-total").innerText()).trim() === "2");
  check("the owner reads what guests wrote",
    reviewsText.includes("Pizza bnina barcha, merci!") && reviewsText.includes("30 minutes"), reviewsText.slice(0, 300));
  check("a review left from an order says which one", reviewsText.includes(`#${orderNumber}`));
  await page.screenshot({ path: `${SHOTS}/reviews-dashboard.png`, fullPage: true });

  await page.getByRole("button", { name: "3 stars or fewer" }).click();
  const lowText = await page.getByTestId("reviews-list").innerText();
  check("the low-score filter shows only what needs attention",
    lowText.includes("30 minutes") && !lowText.includes("Pizza bnina"), lowText.slice(0, 200));

  await page.getByTestId("reviews-list").getByRole("button", { name: "Delete" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await page.waitForTimeout(2000);
  check("an owner can remove a review",
    sql(`select count(*) from public.reviews where restaurant_id = '${restaurantId}'`) === "1");
  check("the average follows the removal",
    (await page.getByTestId("reviews-average").innerText()).trim() === "5.0",
    await page.getByTestId("reviews-average").innerText());

  // =======================================================================
  // 1d. The book menu: same address, same QR codes, a different reading
  // =======================================================================
  // A second dish, so the book has more than one page of food, and a third
  // that is sold out, which a book must not show.
  const pizzaCategory = sql(`select category_id from public.products where restaurant_id = '${restaurantId}' and name_en = 'Pizza Margherita'`);
  sql(`insert into public.products (restaurant_id, category_id, name_en, name_ar, price, sort_order, badges, description_en)
       values ('${restaurantId}', '${pizzaCategory}', 'Pizza Merguez', 'بيتزا مرقاز', 16.5, 2, '{spicy}', 'Spicy lamb sausage, peppers, mozzarella.'),
              ('${restaurantId}', '${pizzaCategory}', 'Sold-out Calzone', null, 14, 3, '{}', null)`);
  sql(`update public.products set is_available = false where restaurant_id = '${restaurantId}' and name_en = 'Sold-out Calzone'`);

  await page.goto(`${BASE}/dashboard/settings`, { waitUntil: "networkidle" });
  await page.getByTestId("menu-style-book").click();
  await page.getByRole("button", { name: "Save" }).first().click();
  await page.waitForTimeout(2000);

  const reader = await freshContext(guestContextOptions());
  const readerPage = await reader.newPage();
  const readerErrors = [];
  readerPage.on("pageerror", (error) => readerErrors.push(error.message));
  await readerPage.goto(`${BASE}/menu/${slug}?t=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
  await readerPage.waitForTimeout(2500);
  check("a venue on the book style opens as a book, at the same address",
    (await readerPage.getByTestId("book-menu").count()) === 1);
  check("a QR code printed before the switch still names its table", /Table 7/.test(await readerPage.getByTestId("book-table").innerText().catch(() => "")));
  const pageCount = async () => (await readerPage.getByTestId("book-page").innerText()).replace(/\s+/g, " ").trim();
  const bookText = async () => readerPage.locator('[data-testid="book-menu"] [data-page]:visible').allInnerTexts().then((texts) => texts.join(" | "));

  await readerPage.getByTestId("book-next").click();
  await readerPage.waitForTimeout(1300);
  check("the first page after the cover is the contents", /Contents/.test(await bookText()) && /1 \/ \d+/.test(await pageCount()), await bookText());
  await readerPage.getByTestId("book-toc-entry").first().click();
  await readerPage.waitForTimeout(1500);
  check("a contents entry turns to its chapter", /Pizza/.test(await bookText()) && /2 dishes/i.test(await bookText()), await bookText());
  await readerPage.getByTestId("book-next").click();
  await readerPage.waitForTimeout(1300);
  const dishPage = await bookText();
  check("a dish has its own page, with its price", /Pizza Margherita/.test(dishPage) && /12\.500 DT/.test(dishPage), dishPage.slice(0, 200));
  check("the dish page shows its badges and ingredients",
    /Signature/i.test(dishPage) && /Vegetarian/i.test(dishPage) && /Tomate, mozzarella, basilic/.test(dishPage), dishPage.slice(0, 300));
  await readerPage.screenshot({ path: `${SHOTS}/book-dish.png` });

  const bookPages = await readerPage.locator('[data-testid="book-menu"] [data-page]').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ""));
  check("a sold-out dish is left out of the book", !bookPages.some((text) => text.includes("Sold-out Calzone")));

  // Ordering from the book: the same basket, receipt and kitchen as the list.
  await readerPage.locator('[data-testid="book-add"]:visible').first().click();
  await readerPage.waitForTimeout(500);
  check("a dish can be added from its page", /Added/.test(await readerPage.locator('[data-testid="book-add"]:visible').first().innerText()));
  check("the bar shows the basket and its count", (await readerPage.getByTestId("book-cart").innerText()).includes("1"));
  const ordersBefore = Number(sql(`select count(*) from public.orders where restaurant_id = '${restaurantId}'`));
  await readerPage.getByTestId("book-cart").click();
  await readerPage.waitForTimeout(1000);
  await readerPage.getByRole("button", { name: "Send order" }).click();
  await readerPage.waitForTimeout(3000);
  const bookOrder = sql(`select o.id from public.orders o where o.restaurant_id = '${restaurantId}' order by o.created_at desc limit 1`);
  check("an order sent from the book reaches the kitchen",
    Number(sql(`select count(*) from public.orders where restaurant_id = '${restaurantId}'`)) === ordersBefore + 1);
  check("the book's order carries the scanned table and the dish",
    sql(`select count(*) from public.orders where id = '${bookOrder}' and table_id = '${tableId}'`) === "1"
      && sql(`select count(*) from public.order_items where order_id = '${bookOrder}'`) === "1");
  check("the receipt appears over the book", /Table 7/.test(await readerPage.locator('[role="dialog"]').innerText()));
  await readerPage.screenshot({ path: `${SHOTS}/book-receipt.png` });
  await readerPage.keyboard.press("Escape");
  await readerPage.waitForTimeout(800);

  // The page sound is off until asked for, and remembered once it is.
  check("the page sound starts off", (await readerPage.getByTestId("book-sound").getAttribute("aria-pressed")) === "false");
  await readerPage.getByTestId("book-sound").click();
  check("the page sound can be switched on and is remembered",
    (await readerPage.getByTestId("book-sound").getAttribute("aria-pressed")) === "true"
      && (await readerPage.evaluate(() => window.localStorage.getItem("menuqr-book-sound"))) === "on");
  await readerPage.getByTestId("book-sound").click();

  // Rating from the back cover.
  await readerPage.keyboard.press("End");
  await readerPage.waitForTimeout(1500);
  await readerPage.getByTestId("book-rate").click();
  await readerPage.waitForTimeout(1000);
  await readerPage.getByTestId("review-star-4").click();
  await readerPage.getByTestId("review-submit").click();
  await readerPage.waitForTimeout(2000);
  check("a guest can rate the venue from the back cover",
    sql(`select count(*) from public.reviews where restaurant_id = '${restaurantId}' and rating = 4`) !== "0");
  await readerPage.keyboard.press("Escape");
  await readerPage.waitForTimeout(600);
  await readerPage.keyboard.press("Home");
  await readerPage.waitForTimeout(1500);
  await readerPage.getByTestId("book-next").click();
  await readerPage.waitForTimeout(1300);
  await readerPage.getByTestId("book-toc-entry").first().click();
  await readerPage.waitForTimeout(1500);
  await readerPage.getByTestId("book-next").click();
  await readerPage.waitForTimeout(1300);

  // A swipe turns the page, as a finger would: leftwards in English.
  const cdp = await reader.newCDPSession(readerPage);
  const swipe = async (fromX, toX, y = 480) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fromX, y }] });
    for (let i = 1; i <= 5; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fromX + ((toX - fromX) * i) / 5, y }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await readerPage.waitForTimeout(1400);
  };
  const beforeSwipe = await pageCount();
  await swipe(320, 70);
  check("a swipe turns the page", (await pageCount()) !== beforeSwipe && /Pizza Merguez/.test(await bookText()), `${beforeSwipe} → ${await pageCount()}`);
  await readerPage.touchscreen.tap(195, 560);
  await readerPage.waitForTimeout(1300);
  check("a tap in the middle of a page does not turn it", /Pizza Merguez/.test(await bookText()));

  check("a scan of the book is recorded against its table",
    sql(`select count(*) from public.menu_views where restaurant_id = '${restaurantId}' and table_id = '${tableId}'`) !== "0");

  // Arabic: the book turns the other way.
  await readerPage.goto(`${BASE}/menu/${slug}?t=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
  await readerPage.waitForTimeout(2000);
  await readerPage.getByTestId("book-lang-ar").click();
  await readerPage.waitForTimeout(1500);
  check("in Arabic the book reads right to left", (await readerPage.getByTestId("book-menu").getAttribute("dir")) === "rtl");
  await swipe(70, 320);
  check("in Arabic a rightward swipe is the one that goes forward", /1 \/ \d+/.test(await pageCount()), await pageCount());
  await readerPage.screenshot({ path: `${SHOTS}/book-arabic-contents.png` });
  check("the book runs without page errors", readerErrors.length === 0, readerErrors.join(" | "));
  await reader.close();

  // The list is one link away, for searching and for screen readers.
  const lister = await freshContext(guestContextOptions());
  const listerPage = await lister.newPage();
  await listerPage.goto(`${BASE}/menu/${slug}?t=${encodeURIComponent(token)}&view=list`, { waitUntil: "networkidle" });
  await listerPage.waitForTimeout(1500);
  check("?view=list shows the classic menu of a book venue",
    (await listerPage.getByTestId("book-menu").count()) === 0 && /Pizza Merguez/.test(await listerPage.locator("main").innerText()));
  await lister.close();

  // Phones set to reduce motion get a fade, with the same controls.
  const still = await freshContext({ ...guestContextOptions(), reducedMotion: "reduce" });
  const stillPage = await still.newPage();
  await stillPage.goto(`${BASE}/menu/${slug}`, { waitUntil: "networkidle" });
  await stillPage.waitForTimeout(2000);
  check("reduced motion swaps the page turn for a fade", (await stillPage.getByTestId("book-menu").getAttribute("data-engine")) === "fade");
  await stillPage.getByTestId("book-next").click();
  await stillPage.waitForTimeout(500);
  check("the fade book still turns its pages", /1 \/ \d+/.test((await stillPage.getByTestId("book-page").innerText()).replace(/\s+/g, " ")));
  await still.close();

  // Back to classic: what every guest check below and above was written for.
  await page.goto(`${BASE}/dashboard/settings`, { waitUntil: "networkidle" });
  await page.getByTestId("menu-style-classic").click();
  await page.getByRole("button", { name: "Save" }).first().click();
  await page.waitForTimeout(2000);
  const classic = await freshContext(guestContextOptions());
  const classicPage = await classic.newPage();
  await classicPage.goto(`${BASE}/menu/${slug}?t=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
  await classicPage.waitForTimeout(1500);
  check("switching back restores the classic menu at the same address",
    (await classicPage.getByTestId("book-menu").count()) === 0 && /Pizza Margherita/.test(await classicPage.locator("main").innerText()));
  await classic.close();

  // =======================================================================
  // 1e. The book demos: a café and a restaurant with their own palette
  // =======================================================================
  if (sql(`select count(*) from public.restaurants where slug = 'demo-dar-zahra'`) === "0") {
    sql(`select public.seed_book_demos((select owner_id from public.restaurants where id = '${restaurantId}'))`);
  }
  const bookDemo = await freshContext(guestContextOptions());
  const bookDemoPage = await bookDemo.newPage();
  await bookDemoPage.goto(`${BASE}/menu/demo-dar-zahra`, { waitUntil: "networkidle" });
  await bookDemoPage.waitForTimeout(2500);
  check("the restaurant demo opens as a book", (await bookDemoPage.getByTestId("book-menu").count()) === 1);
  check("the demo wears its own palette",
    (await bookDemoPage.getByTestId("book-menu").evaluate((el) => getComputedStyle(el).getPropertyValue("--book-cover").trim())) === "#1F2A24");
  for (let i = 0; i < 3; i++) {
    await bookDemoPage.getByTestId("book-next").click();
    await bookDemoPage.waitForTimeout(1200);
  }
  const bookDemoImage = bookDemoPage.locator('[data-page="product"]:visible img').first();
  check("a demo dish shows its illustration",
    (await bookDemoImage.count()) === 1 && (await bookDemoImage.evaluate((img) => img.complete && img.naturalWidth > 0)));
  const bookDemoText = await bookDemoPage.locator('[data-testid="book-menu"] [data-page]').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? "").join(" "));
  check("the demo's sold-out dish is left out", !bookDemoText.includes("Mloukhia") && /couscous/i.test(bookDemoText));
  await bookDemoPage.screenshot({ path: `${SHOTS}/book-demo.png` });
  await bookDemo.close();

  // =======================================================================
  // 2. Password reset, through the actual email
  // =======================================================================
  const resetEmail = `reset-${uniq()}@menuqr.test`;
  const resetOwner = await freshContext();
  await registerAccount(await resetOwner.newPage(), resetEmail);

  // The middleware keeps signed-in users away from /forgot-password.
  const anonContext = await freshContext();
  const resetPage = await anonContext.newPage();
  await resetPage.goto(`${BASE}/forgot-password`, { waitUntil: "networkidle" });
  await resetPage.fill("#email", resetEmail);
  await resetPage.click('button[type="submit"]');
  await resetPage.waitForTimeout(3000);
  check("the app confirms a reset email was sent", /Check your email/i.test(await resetPage.locator("body").innerText()));

  // The catcher keeps every run's mail, so pick the message addressed to this
  // account rather than whatever happens to be on top.
  const inbox = await (await fetch(`${MAIL}/api/v1/messages`)).json();
  const message = (inbox.messages ?? inbox).find((m) =>
    (m.To ?? []).some((recipient) => recipient.Address === resetEmail)
  );
  check("the reset email is delivered to the right address", Boolean(message));

  const detail = await (await fetch(`${MAIL}/api/v1/message/${message.ID ?? message.id}`)).json();
  const html = detail.HTML ?? detail.Text ?? "";
  const link = (html.match(/https?:\/\/[^"'\s<)]+/g) ?? [])
    .map((url) => url.replaceAll("&amp;", "&"))
    .find((url) => url.includes("token") || url.includes("verify"));
  check("the email carries a recovery link", Boolean(link));
  check(
    "the recovery link returns to the configured site URL",
    decodeURIComponent(link ?? "").includes("/auth/callback?next=/reset-password"),
    link
  );

  // The link comes back to NEXT_PUBLIC_SITE_URL, which is what it should do.
  // When this run targets a different origin (say a production build on another
  // port), point the return trip at that origin so the flow can continue.
  const recovery = new URL(link);
  const redirectTo = recovery.searchParams.get("redirect_to");
  if (redirectTo) {
    const target = new URL(redirectTo);
    const base = new URL(BASE);
    target.protocol = base.protocol;
    target.host = base.host;
    recovery.searchParams.set("redirect_to", target.toString());
  }

  await resetPage.goto(recovery.toString(), { waitUntil: "networkidle" });
  await resetPage.waitForTimeout(2000);
  check("the recovery link opens the reset form", resetPage.url().includes("/reset-password"), resetPage.url());

  const newPassword = "MenuQR-changed-2026";
  await resetPage.fill("#password", newPassword);
  await resetPage.fill("#confirmPassword", newPassword);
  await resetPage.click('button[type="submit"]');
  await resetPage.waitForTimeout(3000);
  check("the new password is accepted", /Password updated/i.test(await resetPage.locator("body").innerText()));

  const afterResetContext = await freshContext();
  const afterReset = await afterResetContext.newPage();
  await login(afterReset, resetEmail, PASSWORD);
  await afterReset.waitForTimeout(2500);
  check("the old password no longer works", /Wrong email or password/i.test(await afterReset.locator("body").innerText()));

  await afterReset.fill("#password", newPassword);
  await afterReset.click('button[type="submit"]');
  await afterReset.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });
  check("the new password signs in", /\/(onboarding|dashboard)/.test(afterReset.url()));

  // =======================================================================
  // 3. Platform administration and the demo venue
  // =======================================================================
  // The README's documented bootstrap: promote from a trusted SQL session.
  sql(`update public.profiles set platform_role = 'super_admin' where email = '${email}'`);
  check("the documented admin bootstrap works", sql(`select platform_role from public.profiles where email = '${email}'`) === "super_admin");

  const adminContext = await freshContext();
  const admin = await adminContext.newPage();
  await login(admin, email);
  await admin.waitForURL("**/dashboard", { timeout: 30000 });
  await admin.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  const adminText = await admin.locator("main").innerText();
  check("an admin can open the platform dashboard", /Total venues/.test(adminText), adminText.slice(0, 160));
  check("platform stats count real venues", /Total venues[\s\S]{0,40}[1-9]/.test(adminText));
  await admin.goto(`${BASE}/admin/restaurants`, { waitUntil: "networkidle" });
  check("the admin venue list spans tenants", (await admin.locator("main").innerText()).includes("E2E Cafe"));
  await admin.screenshot({ path: `${SHOTS}/admin.png` });

  const plainContext = await freshContext();
  const plain = await plainContext.newPage();
  await login(plain, resetEmail, newPassword);
  await plain.waitForTimeout(2000);
  await plain.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  const plainText = await plain.locator("body").innerText();
  check("a non-admin is refused, with an explanation", /Access denied|permission/i.test(plainText), plainText.slice(0, 160));
  check("a non-admin sees no platform data", !plainText.includes("Total venues"));

  // The demo venue the landing page links to, created from the owner's own
  // dashboard (the settings page belongs to a venue, so it needs that account).
  sql(`select public.remove_demo_restaurant('cafe-el-medina')`);
  await admin.goto(`${BASE}/dashboard/settings`, { waitUntil: "networkidle" });
  await admin.getByRole("tab", { name: "Team" }).click();
  await admin.getByRole("button", { name: "Create demo venue" }).click();
  await admin.waitForTimeout(3000);
  check("the demo venue can be created from the dashboard", sql(`select count(*) from public.restaurants where slug = 'cafe-el-medina'`) === "1");
  check("the demo venue has a full menu", Number(sql(`select count(*) from public.products p join public.restaurants r on r.id = p.restaurant_id where r.slug = 'cafe-el-medina'`)) >= 14);

  const demoContext = await browser.newContext(guestContextOptions());
  const demo = await demoContext.newPage();
  await demo.goto(`${BASE}/menu/cafe-el-medina`, { waitUntil: "networkidle" });
  const demoText = await demo.locator("body").innerText();
  check("the demo menu linked from the landing page renders", /قهوة المدينة|Café El Medina/.test(demoText));
  check("the demo menu shows realistic Tunisian prices", /12\.500/.test(demoText));
  await demo.screenshot({ path: `${SHOTS}/demo-menu.png` });

  await admin.getByRole("button", { name: "Remove demo venue" }).click();
  await admin.waitForTimeout(3000);
  check("the demo venue can be removed again", sql(`select count(*) from public.restaurants where slug = 'cafe-el-medina'`) === "0");
} catch (error) {
  check("the run completed without throwing", false, error?.stack ?? String(error));
} finally {
  await browser.close();
}

const failures = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failures}/${results.length} end-to-end checks passed`);
console.log(`screenshots: ${SHOTS}`);
process.exit(failures === 0 ? 0 : 1);
