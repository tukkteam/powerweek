import type { Page } from "@playwright/test";
import { expect, startWith, test } from "./session";

/**
 * Whether anything scrolls inside a card on the panel: nothing ever should, once it has settled.
 * (While a card changes form its header changes height, and its body is measured again a frame
 * later.)
 */
const anyScrolls = (page: Page) =>
  page
    .locator("main .pw-card-body")
    .evaluateAll((bodies) => bodies.some((body) => body.scrollHeight > body.clientHeight + 1));

/** Resize a module's card by its corner, from the keyboard: so many cells wider and taller. */
async function resize(page: Page, name: string, wider: number, taller: number) {
  await page.getByRole("button", { name: "Organizar" }).click();
  await page.getByRole("button", { name: new RegExp(`^Cambiar el tamaño de ${name}`) }).focus();
  const press = async (key: string, times: number) => {
    for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
  };
  await press(wider < 0 ? "ArrowLeft" : "ArrowRight", Math.abs(wider));
  await press(taller < 0 ? "ArrowUp" : "ArrowDown", Math.abs(taller));
  await page.getByRole("button", { name: "Listo" }).click();
}

test.describe("cards at every size", () => {
  test("a card's title opens the whole module, and so does a glance", async ({ app: page }) => {
    await startWith(page, ["Hábitos"]);
    for (const name of ["Meditar", "Leer", "Estirar"]) {
      await page.getByRole("button", { name: "Añadir a Hábitos" }).click();
      await page.getByRole("dialog").getByRole("textbox").first().fill(name);
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    const card = page.locator("#module-habits");
    const sheet = page.getByRole("dialog", { name: "Hábitos, entero" });

    // At two by two the card is compact: it ticks, and leaves editing to the whole module,
    // which its title opens.
    await card.getByRole("button", { name: "Abrir Hábitos entero" }).click();
    await expect(sheet.getByRole("button", { name: "Editar «Estirar»" })).toBeVisible();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    await expect(sheet).toBeHidden();
    await expect.poll(() => anyScrolls(page)).toBe(false);

    // One cell: a glance, one button, which opens the whole module too.
    await resize(page, "Hábitos", -1, -1);
    const glance = card.getByRole("button", { name: /^Hábitos: .*\. Abrir Hábitos entero$/ });
    await expect(glance).toBeVisible();
    await glance.click();
    await expect(sheet.getByRole("button", { name: "Editar «Meditar»" })).toBeVisible();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    await expect(sheet).toBeHidden();
  });

  test("a tap on the day's timeline reaches a glance's item, in the whole module", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda"]);
    await page.getByRole("button", { name: "Añadir a Agenda" }).click();
    await page.getByRole("dialog").getByRole("textbox").first().fill("Dentista");
    await page.getByRole("dialog").getByLabel("Hora").fill("12:00");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // One cell: a glance, with no editors of its own.
    await resize(page, "Agenda", -3, -2);
    const card = page.locator("#module-agenda");
    await expect(
      card.getByRole("button", { name: /^Agenda: .*Abrir Agenda entero$/ }),
    ).toBeVisible();

    // The tap opens the whole module, and the item's editor in it.
    await page.getByRole("button", { name: /^Dentista, 12:00/ }).click();
    const sheet = page.getByRole("dialog", { name: "Agenda, entero" });
    await expect(sheet).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar" })).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("textbox").first()).toHaveValue("Dentista");

    // Closing the editor leaves the whole module open.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Guardar" })).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Editar «Dentista»" })).toBeVisible();
  });

  test("shows more as a card grows, and never scrolls inside it", async ({ app: page }, info) => {
    await startWith(page, ["Agenda"]);
    const titles = ["Trabajo", "Gimnasio", "Comprar pan", "Llamar a casa", "Leer"];
    for (const title of titles) {
      await page.getByRole("button", { name: "Añadir a Agenda" }).click();
      await page.getByRole("dialog").getByRole("textbox").first().fill(title);
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    const card = page.locator("#module-agenda");
    const shown = card.getByRole("button", { name: /^Editar «/ });
    const more = card.getByRole("button", { name: /^\d+ más\. Abrir Agenda entero$/ });

    // Two rows high, and narrow (two columns of a phone, one of a desktop): room for three
    // lines, so the first ones and a count of the rest.
    const narrower = info.project.name === "mobile" ? 2 : 3;
    await resize(page, "Agenda", -narrower, -1);
    await expect(more).toBeVisible();
    const few = await shown.count();
    expect(few).toBeLessThan(titles.length);
    await expect.poll(() => anyScrolls(page)).toBe(false);

    // Taller, it shows more rather than larger.
    await resize(page, "Agenda", 0, 3);
    await expect.poll(() => shown.count()).toBeGreaterThan(few);
    await expect.poll(() => anyScrolls(page)).toBe(false);

    // As large as it goes: every one of them, and no count.
    await resize(page, "Agenda", narrower, 3);
    await expect(more).toHaveCount(0);
    await expect(shown).toHaveCount(titles.length);
    await expect.poll(() => anyScrolls(page)).toBe(false);
  });
});

test("the wheel scrolls the page, also over a card", async ({ app: page, isMobile }) => {
  test.skip(isMobile, "A phone has no wheel.");
  await startWith(page, ["Comidas", "Agenda"]);
  for (const id of ["fuel", "agenda"]) {
    const card = page.locator(`#module-${id}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await card.hover({ position: { x: 60, y: 120 } });
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 60);
  }
});
