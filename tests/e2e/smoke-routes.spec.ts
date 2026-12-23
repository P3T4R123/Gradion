import { expect, test } from "@playwright/test";

const protectedRoutes = [
  "/dashboard",
  "/projects",
  "/assets",
  "/expenses",
  "/income",
  "/workers",
  "/work-logs",
  "/receipts",
  "/export",
  "/accounting-export"
];

test("login page is reachable", async ({ page }) => {
  await page.goto("/login");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test.describe("protected routes redirect to login when unauthenticated", () => {
  for (const route of protectedRoutes) {
    test(`${route} redirects to /login`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
    });
  }
});

test("/billing redirects to /receipts", async ({ request }) => {
  const response = await request.get("/billing", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  const location = response.headers()["location"] ?? "";
  expect(location).toContain("/receipts");
});

test("worker settlement API returns 401 for a missing session", async ({ request }) => {
  const response = await request.get("/api/workers/settlements");
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: "Sign in again." });
});
