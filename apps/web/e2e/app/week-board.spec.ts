import type { Page } from "@playwright/test";
import { FIXTURES } from "@/modules/fixtures";
import { expect, startWith, test } from "./session";

async function crowded(page: Page) {
  await startWith(page, ["Agenda"]);
  const layout = Object.keys(FIXTURES).map((module, i) => ({ module, x: 0, y: i * 4, w: 4, h: 4 }));
  const doc = {
    schemaVersion: 3,
    layout,
    layouts: { sat: layout.filter((p) => p.module !== "agenda"), sun: [] },
    modules: Object.fromEntries(
      Object.entries(FIXTURES).map(([id, f]) => [id, { v: 1, data: f.full }]),
    ),
    looks: {
      agenda: { name: "Trabajo", icon: "briefcase", tone: "rose", background: "waves" },
      notes: { background: "dots" },
    },
  };
  // Substitute just the document after the real request. Cross-origin route
  // interception can miss this request in WebKit.
  await page.addInitScript((plan) => {
    const request = window.fetch;
    window.fetch = async (...args) => {
      const response = await request(...args);
      if (!response.ok || !response.url.includes("/rpc/my_plan")) return response;
      const [row] = await response.json();
      return Response.json([{ ...row, doc: plan }]);
    };
  }, doc);
  await page.goto("/es/app/week");
  await expect(page.getByRole("heading", { name: "Tu semana" })).toBeVisible();
}

test("both views use the day’s cards, custom look and a local preference", async ({
  app: page,
}) => {
  await crowded(page);
  const monday = page.getByRole("button", { name: "Trabajo del lunes" });
  const overview = page.getByRole("button", { name: "Resumen", exact: true });
  for (const compact of [false, true]) {
    if (compact) await overview.click();
    await expect(overview).toHaveAttribute("aria-pressed", String(compact));
    await expect(monday.locator("svg.lucide-briefcase")).toBeVisible();
    await expect(monday.locator('[data-drawn="waves"]')).toBeVisible();
    expect(await monday.evaluate((el) => el.style.getPropertyValue("--tone"))).toContain(
      "--tone-rose",
    );
    await expect(page.getByRole("button", { name: "Trabajo del sábado" })).toHaveCount(0);
    await expect(page.locator("#day-sun")).toContainText("Día libre");
    if (!compact) await expect(monday).toContainText("Dentista");
  }
  await page.reload();
  await expect(overview).toHaveAttribute("aria-pressed", "true");
  await monday.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("Dentista");
  await sheet.getByRole("button", { name: "Cerrar" }).click();
  await expect(sheet).not.toBeVisible();
  await expect(page).toHaveURL(/\/app\/week$/);
  await page.getByRole("button", { name: "Abrir el día: Lunes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lunes" })).toBeVisible();
});

test("preview and keyboard inspection leave the week in place", async ({ app: page }) => {
  await crowded(page);
  const cell = page.getByRole("button", { name: "Trabajo del lunes" });
  await page.getByRole("heading", { name: "Tu semana" }).hover();
  await cell.hover();
  // A late scroll notification without any further movement (Firefox).
  await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
  await expect(page.getByRole("tooltip")).toContainText("Dentista");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await cell.press("Space");
  await expect(page.getByRole("dialog")).toContainText("Dentista");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(cell).toBeFocused();
  await expect(page).toHaveURL(/\/app\/week$/);
});

test("at phone width overview keeps five targets in a single row", async ({ app: page }) => {
  await crowded(page);
  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const boxes = await page
      .locator("#day-mon .pw-press")
      .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect()));
    expect(boxes).toHaveLength(5);
    expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
    expect(boxes.every((box) => box.width >= 44 && box.right <= width)).toBe(true);
  }
});
