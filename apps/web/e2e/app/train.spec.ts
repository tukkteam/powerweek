import { expect, startWith, test } from "./session";

test.describe("training", () => {
  test("an exercise's drawing stays inside its box on the tile", async ({ app: page }) => {
    await startWith(page, ["Entreno"]);
    for (const name of ["Press de banca con barra", "Extensión de tríceps con mancuerna"]) {
      await page.getByRole("button", { name: "Añadir a Entreno" }).click();
      await page.getByLabel("Ejercicio").fill(name);
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByRole("button", { name: `Ver «${name}»` })).toBeVisible();
      // The editor is gone, not only closing: pressing "add" in between loses the press.
      await expect(page.getByLabel("Ejercicio")).toHaveCount(0);
    }

    for (const name of ["Press de banca con barra", "Extensión de tríceps con mancuerna"]) {
      const tile = page.getByRole("button", { name: `Ver «${name}»` });
      const box = tile.locator("> span").first();
      const art = box.locator("svg").first();
      await expect(art).toBeVisible();
      const [outer, inner] = await Promise.all([box.boundingBox(), art.boundingBox()]);
      if (!outer || !inner) throw new Error("not on screen");
      // The box keeps its 4:3 shape: the drawing fits it, it doesn't stretch to fit the drawing.
      expect(outer.width / outer.height).toBeCloseTo(4 / 3, 1);
      expect(inner.y).toBeGreaterThanOrEqual(outer.y);
      expect(inner.x).toBeGreaterThanOrEqual(outer.x);
      expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
      expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    }
  });
});
