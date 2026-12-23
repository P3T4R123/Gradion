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
