import type { Page } from "@playwright/test";
import { expect, startWith, test } from "./session";

/** Four columns by six rows: room for the day whole, with its options open. */
async function enlarge(page: Page) {
  await page.getByRole("button", { name: "Organizar" }).click();
  await page.getByRole("button", { name: /^Cambiar el tamaño de Comidas/ }).focus();
  for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowDown"])
    await page.keyboard.press(key);
  await page.getByRole("button", { name: "Listo" }).click();
}

/**
 * Whatever time it is, somewhere it is just past noon: these run there, so that lunch is next.
 * (A made-up clock would do too, but the session would look expired.) In these names of zones
 * the sign is the other way round.
 */
const ahead = 12 - new Date().getUTCHours();
test.use({ timezoneId: `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}` });

test("the next meal asks, its options open, and choosing one makes it the meal", async ({
  app: page,
}) => {
  await startWith(page, ["Comidas"]);
  await enlarge(page);
  const card = page.locator("#module-fuel");
  const dialog = page.getByRole("dialog");

  // Several options to choose from, written by hand.
  await card.getByRole("button", { name: "Añadir a Comidas" }).click();
  await dialog.getByLabel("Momento").selectOption("lunch");
  await dialog.getByRole("button", { name: "Mejor varias opciones para elegir" }).click();
  await dialog.getByRole("textbox").fill("Lentejas\nPollo al curry\nEnsalada de garbanzos");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);

  // Lunch is next and nothing is chosen, so its options are open already.
  const options = card.getByRole("radiogroup", { name: "Comida" });
  await expect(options.getByRole("radio")).toHaveCount(3);
  await options.getByRole("radio", { name: /Pollo al curry/ }).click();
  await expect(options).toHaveCount(0);
  const bar = card.getByRole("button", { name: "Comida: Pollo al curry" });
  await expect(bar).toBeVisible();

  // The bar opens them again; another choice takes its place.
  await bar.click();
  await expect(options.getByRole("radio", { name: /Pollo al curry/ })).toBeChecked();
  await options.getByRole("radio", { name: /Lentejas/ }).click();
  await expect(card.getByRole("button", { name: "Comida: Lentejas" })).toBeVisible();

  // Eaten: it is ticked, still there after a reload.
  const saved = page.waitForResponse((response) => response.url().includes("/entries"));
  await card.getByRole("checkbox", { name: /Lentejas/ }).click();
  await expect(card.getByRole("checkbox", { name: /Lentejas/ })).toBeChecked();
  await saved;
  await page.reload();
  await expect(card.getByRole("checkbox", { name: /Lentejas/ })).toBeChecked();
});

test("every meal's tick is the same size and in the same column, the next one's too", async ({
  app: page,
}) => {
  await startWith(page, ["Comidas"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await enlarge(page);
  const card = page.locator("#module-fuel");
  const dialog = page.getByRole("dialog");
  for (const [slot, dish] of [
    ["breakfast", "Avena con plátano"],
    ["lunch", "Lentejas con verduras"],
    ["dinner", "Salmón al horno con patatas y ensalada"],
  ] as const) {
    await card.getByRole("button", { name: "Añadir a Comidas" }).click();
    await dialog.getByLabel("Momento").selectOption(slot);
    await dialog.getByLabel("Qué comes").fill(dish);
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
  }
  const ticks = card.getByRole("checkbox");
  await expect(ticks).toHaveCount(3);
  await expect
    .poll(async () => {
      const boxes = await ticks.evaluateAll((all) =>
        all.map((one) => {
          const { x, width, height } = one.getBoundingClientRect();
          return [x, width, height].map(Math.round).join(" ");
        }),
      );
      return new Set(boxes).size;
    })
    .toBe(1);
});

test("a meal has a time only if someone sets it, and it can differ by day", async ({
  app: page,
}) => {
  await startWith(page, ["Comidas"]);
  await enlarge(page);
  const card = page.locator("#module-fuel");
  const dialog = page.getByRole("dialog");
  const settings = card.getByRole("button", { name: "Horas de las comidas" });
  await expect(card.getByText(/\d\d:\d\d/)).toHaveCount(0);

  await settings.click();
  await dialog.getByLabel("Comida", { exact: true }).fill("14:00");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText("14:00")).toBeVisible();

  // Another time at the weekend: the rest of the week keeps its own.
  await settings.click();
  await dialog.getByRole("button", { name: "Sábado" }).click();
  await dialog.getByRole("button", { name: "Domingo" }).click();
  await dialog.getByLabel("Comida", { exact: true }).fill("15:30");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
  await settings.click();
  await expect(dialog.getByText("14:00 lun mar mié jue vie · 15:30 sáb dom")).toBeVisible();

  // Gone from every day.
  await dialog.getByRole("button", { name: "Quitar la hora de comida" }).click();
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText(/\d\d:\d\d/)).toHaveCount(0);
});
