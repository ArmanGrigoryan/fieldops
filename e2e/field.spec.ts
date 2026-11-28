import { expect, test, type Browser, type Page } from "@playwright/test";
import { cleanup } from "./db";

const stamp = String(Date.now()).slice(-6);
const CUSTOMER = `E2E ${stamp}`;
const SECOND = `E2E ${stamp} B`;
const ADDRESS = `${stamp} E2E Street, Brussels`;
const SECRET_NOTE = `Gate code ${stamp} beware of the dog`;

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await cleanup();
});

const login = async (page: Page, who: string, landing: RegExp) => {
  await page.goto("/en/login");
  await page.getByLabel("Email").fill(`${who}@fieldops.demo`);
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(landing);
};
const newPage = async (browser: Browser) => (await browser.newContext()).newPage();
// an appointment five days from now at 10:00 Brussels time (always in the future, never today)
const day = new Date(Date.now() + 5 * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
const START = `${day}T10:00`;
const OVERLAP = `${day}T10:30`;
let trackUrl = "";
let adminUrl = "";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");

test("public site: languages and SEO files", async ({ page, request }) => {
  await page.goto("/nl");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Vraag een interventie aan");
  await page.goto("/fr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Demandez une intervention");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /*/track/");
  expect(robots).toContain("Disallow: /*/tech");
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain("/track/");
  expect((await request.get("/en/track/not-a-real-token-123")).status()).toBe(404);
});

test("private pages need a login; technicians go to their own view; dispatchers cannot edit setup", async ({ page, browser }) => {
  await page.goto("/en/admin");
  await expect(page).toHaveURL(/\/en\/login/);
  await page.goto("/en/tech");
  await expect(page).toHaveURL(/\/en\/login/);
  await login(page, "tech1", /\/en\/tech$/);
  await page.goto("/en/admin");
  await expect(page).toHaveURL(/\/en\/tech/);
  const staff = await newPage(browser);
  await login(staff, "dispatch", /\/en\/admin$/);
  await staff.goto("/en/admin/services");
  await expect(staff).toHaveURL(/forbidden=1/);
  await staff.goto("/en/tech");
  await expect(staff).toHaveURL(/\/en\/admin/);
});

test("a customer requests a visit and gets a private progress page", async ({ page }) => {
  await page.goto("/en");
  await page.getByLabel("Your name").fill(CUSTOMER);
  await page.getByLabel("Email").fill("e2e.customer@example.com");
  await page.getByLabel("Service").selectOption({ label: "Boiler service · about 60 min" });
  await page.getByLabel("Site address").fill(ADDRESS);
  await page.getByLabel("What is the problem?").fill("The boiler makes a banging noise");
  await page.getByTestId("request-submit").click();
  await expect(page).toHaveURL(/\/en\/track\//);
  trackUrl = page.url().split("?")[0];
  await expect(page.getByTestId("track-status")).toContainText("Request received");
  await expect(page.getByTestId("track-nowindow")).toBeVisible();
  await expect(page.getByTestId("location-note")).toContainText("never track");
});

test("a dispatcher schedules the visit; a second visit cannot overlap for the same technician", async ({ page }) => {
  await login(page, "dispatch", /\/en\/admin$/);
  await page.goto("/en/admin/jobs");
  const row = page.getByTestId("job-row").filter({ hasText: CUSTOMER });
  await expect(row).toBeVisible();
  await row.getByRole("link", { name: "Open" }).click();
  await expect(page).toHaveURL(/\/admin\/jobs\/[a-z0-9]+$/);
  adminUrl = page.url();
  const ilse = await page.locator("#technician option", { hasText: "Ilse" }).getAttribute("value");
  await page.getByLabel("Technician").selectOption(ilse!);
  await page.getByLabel("Start (Brussels time)").fill(START);
  await page.getByTestId("schedule").click();
  await expect(page.getByTestId("job-status")).toContainText("Appointment planned");
  await expect(page.getByTestId("appointment")).toBeVisible();
  await page.goto(trackUrl);
  await expect(page.getByTestId("track-status")).toContainText("Appointment planned");
  await expect(page.getByTestId("track-window")).toBeVisible();
  await expect(page.getByTestId("track-tech")).toContainText("Ilse");

  // phone request for the same technician half an hour later: refused
  await page.goto("/en/admin/jobs");
  await page.getByLabel("Your name").fill(SECOND);
  await page.getByLabel("Email").fill("e2e.second@example.com");
  await page.getByLabel("Site address").fill(`${stamp} Second Street, Brussels`);
  await page.getByLabel("What is the problem?").fill("Second visit to test overlaps");
  await page.getByTestId("btn-create-job").click();
  await expect(page).toHaveURL(/\/admin\/jobs\/[a-z0-9]+\?ok=1/);
  await page.getByLabel("Technician").selectOption(ilse!);
  await page.getByLabel("Start (Brussels time)").fill(OVERLAP);
  await page.getByTestId("schedule").click();
  await expect(page.getByTestId("flash-error")).toContainText("already has an appointment");
  await expect(page.getByTestId("job-status")).toContainText("Request received");
});

test("the technician does the visit on a phone: draft note, checklist, photo, completion", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await ctx.newPage();
  await login(page, "tech1", /\/en\/tech$/);
  const job = () => page.getByTestId("job").filter({ hasText: ADDRESS });
  await expect(job()).toBeVisible();
  await expect(page.getByText("never tracked").first()).toBeVisible();

  // an unsent note draft survives a reload (kept on this device)
  await job().getByTestId("note-text").fill(SECRET_NOTE);
  await page.reload();
  await expect(job().getByTestId("note-text")).toHaveValue(SECRET_NOTE);
  await job().getByTestId("note-submit").click();
  await expect(job().getByTestId("notes")).toContainText(SECRET_NOTE);
  await expect(job().getByTestId("note-text")).toHaveValue("");

  await job().getByTestId("start").click();
  await expect(job().getByTestId("job-status")).toContainText("Technician on the way");
  await job().getByTestId("arrive").click();
  await expect(job().getByTestId("job-status")).toContainText("Technician on site");

  // cannot complete with open tasks
  await job().getByTestId("summary").fill("Replaced the gasket and tested the boiler");
  await job().getByTestId("complete").click();
  await expect(page.getByTestId("flash-error")).toContainText("Tick every checklist task");

  // a fake image is refused, a real one is stored
  await job().getByTestId("photo-input").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await job().getByTestId("photo-submit").click();
  await expect(page.getByTestId("flash-error")).toContainText("Only JPEG, PNG or WebP");
  await job().getByTestId("photo-input").setInputFiles({ name: "site.png", mimeType: "image/png", buffer: PNG });
  await job().getByTestId("photo-submit").click();
  await expect(job().getByTestId("photo-count")).toContainText("1/3");

  const tasks = job().getByTestId("task");
  const n = await tasks.count();
  expect(n).toBe(4);
  for (let i = 0; i < n; i++) {
    await job().locator("[data-testid=task][data-done='0']").first().click();
    await expect(job().locator("[data-testid=task][data-done='1']")).toHaveCount(i + 1);
  }
  await job().getByTestId("summary").fill("Replaced the gasket and tested the boiler");
  await job().getByTestId("complete").click();
  await expect(job()).toHaveCount(0); // completed jobs leave the technician's list
  await ctx.close();
});

test("the customer sees the result; internal notes and photos stay private", async ({ page, browser, request }) => {
  await page.goto(trackUrl);
  await expect(page.getByTestId("track-status")).toContainText("Completed");
  await expect(page.getByTestId("track-summary")).toContainText("Replaced the gasket");
  await expect(page.getByTestId("track-tasks")).toContainText("4 of 4");
  expect(await page.content()).not.toContain(stamp + " beware");
  expect(await page.content()).not.toContain("Gate code");
  expect(await page.locator("img").count()).toBe(0);

  const staff = await newPage(browser);
  await login(staff, "dispatch", /\/en\/admin$/);
  await staff.goto(adminUrl);
  await expect(staff.getByTestId("job-status")).toContainText("Completed");
  await expect(staff.getByTestId("notes")).toContainText(SECRET_NOTE);
  await expect(staff.getByTestId("task-count")).toContainText("4/4");
  const src = await staff.getByTestId("photos").locator("img").first().getAttribute("src");
  expect(src).toMatch(/^\/api\/photo\//);
  // the photo is served to signed-in staff only
  expect((await staff.request.get(src!)).status()).toBe(200);
  expect((await request.get(src!)).status()).toBe(401);
});

test("the dashboard and schedule reflect the work", async ({ page }) => {
  await login(page, "dispatch", /\/en\/admin$/);
  expect(Number(await page.getByTestId("stat-completed").innerText())).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId("stat-overdue")).toHaveText("1"); // the seeded overdue visit (Fatima)
  await expect(page.getByTestId("workload-Ilse Janssens")).toBeVisible();
  await page.goto("/en/admin/schedule");
  await expect(page.getByTestId("tech-column").first()).toBeVisible();
});

test("the owner manages services (with a checklist) and technicians; changes show on the public form", async ({ page, browser }) => {
  await login(page, "owner", /\/en\/admin$/);
  await page.goto("/en/admin/services");
  await page.locator("#s-name").fill(`E2E Service ${stamp}`);
  await page.locator("#s-chk").fill("First task\nSecond task");
  await page.getByTestId("btn-create-service").click();
  await expect(page.getByTestId("service-row").filter({ hasText: `E2E Service ${stamp}` })).toBeVisible();
  await page.goto("/en/admin/technicians");
  await page.locator("#t-name").fill(`E2E Tech ${stamp}`);
  await page.getByTestId("btn-create-tech").click();
  await expect(page.getByTestId("tech-row").filter({ hasText: `E2E Tech ${stamp}` })).toBeVisible();
  const visitor = await newPage(browser);
  await visitor.goto("/en");
  await expect(visitor.locator("#service")).toContainText(`E2E Service ${stamp}`);
});
