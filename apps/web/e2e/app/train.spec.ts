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

  test("shows more of the workout as its card grows, and never scrolls inside it", async ({
    app: page,
  }) => {
    await startWith(page, ["Entreno"]);
    const names = ["Sentadilla goblet", "Remo con mancuerna", "Zancada hacia delante", "Plancha"];
    for (const name of names) {
      await page.getByRole("button", { name: "Añadir a Entreno" }).click();
      await page.getByLabel("Ejercicio").fill(name);
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByRole("button", { name: `Ver «${name}»` })).toBeVisible();
      await expect(page.getByLabel("Ejercicio")).toHaveCount(0);
    }
    const card = page.locator("#module-train");
    const scrolls = () =>
      card.locator("header + div").evaluate((body) => body.scrollHeight > body.clientHeight + 1);
    const seen = () => card.getByRole("button", { name: /^Ver «/ }).count();

    // At its default size every exercise shows.
    expect(await seen()).toBe(4);
    expect(await scrolls()).toBe(false);

    // As small as it goes (two columns by two rows): the first ones, and a count of the rest,
    // with nothing to scroll.
    await page.getByRole("button", { name: "Organizar" }).click();
    const corner = page.getByRole("button", { name: /^Cambiar el tamaño de Entreno/ });
    await corner.focus();
    // Each arrow keeps the other side: shorter to 4×2 first, then narrower to 2×2.
    for (let i = 0; i < 6; i += 1) await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft");
    await page.getByRole("button", { name: "Listo" }).click();
    expect(await seen()).toBeLessThan(4);
    await expect(
      card.getByRole("button", { name: /ejercicios? más|\d ejercicios$/ }),
    ).toBeVisible();
    expect(await scrolls()).toBe(false);

    // Taller again: all of them.
    await page.getByRole("button", { name: "Organizar" }).click();
    await corner.focus();
    await page.keyboard.press("ArrowRight");
    for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowDown");
    await page.getByRole("button", { name: "Listo" }).click();
    await expect.poll(seen).toBe(4);
    expect(await scrolls()).toBe(false);
  });
});
