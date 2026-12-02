import { expect, startWith, test } from "./session";

test.describe("on a phone", () => {
  test("the week board fits the screen, whatever the titles", async ({ app: page }, info) => {
    test.skip(info.project.name !== "mobile", "a phone's width");
    await startWith(page, ["Agenda"]);
    await page.getByRole("button", { name: "Añadir a Agenda" }).click();
    await page
      .getByRole("dialog")
      .getByRole("textbox")
      .first()
      .fill("Reunión larguísima de planificación trimestral con todo el equipo de producto");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("link", { name: "Semana", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tu semana" })).toBeVisible();
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
    // The page clips what spills sideways, so nothing scrolls: measure every box instead.
    const outside = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return [...document.querySelectorAll("#main *")]
        .filter((node) => node.getBoundingClientRect().right > width + 0.5)
        .map((node) => node.tagName);
    });
    expect(outside).toEqual([]);
  });
});

test("the tabs' pill slides sideways however far the page is scrolled", async ({ app: page }) => {
  await startWith(page, ["Agenda", "Notas"]);
  await page.getByRole("link", { name: "Semana", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tu semana" })).toBeVisible();
  for (const tab of ["Hoy", "Semana"]) {
    await page.evaluate(() => window.scrollTo(0, 600));
    const path = await page.evaluate(async (tab) => {
      const nav = document.querySelector("header nav")!;
      const pill = nav.querySelector(".pw-tab-pill")!;
      const link = [...nav.querySelectorAll("a")].find((a) => a.textContent?.trim() === tab)!;
      const seen: { top: number; left: number }[] = [];
      link.click();
      const end = performance.now() + 800;
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        const [box, frame] = [pill.getBoundingClientRect(), nav.getBoundingClientRect()];
        const inset =
          getComputedStyle(pill)
            .clipPath.match(/-?[\d.]+px/g)
            ?.map(parseFloat) ?? [];
        seen.push({ top: box.top - frame.top, left: inset[3] ?? Number.NaN });
      }
      return seen;
    }, tab);
    // It stays in the tabs' row, and it moves.
    expect(new Set(path.map((step) => Math.round(step.top))).size).toBe(1);
    expect(path.every((step) => Number.isFinite(step.left))).toBe(true);
    expect(new Set(path.map((step) => Math.round(step.left))).size).toBeGreaterThan(2);
  }
});
