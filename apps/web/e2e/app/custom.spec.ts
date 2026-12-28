import type { Page } from "@playwright/test";
import { expect, startWith, test } from "./session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function builder(page: Page, name: string) {
  await button(page, "Añadir módulo").click();
  await page.getByRole("button", { name: /Crear módulo/ }).click();
  const dialog = page.getByRole("dialog", { name: "Crear módulo" });
  await dialog.getByLabel("Nombre del módulo").fill(name);
  return dialog;
}
const personal = (page: Page) => page.locator('[id^="module-made-"]');

test("create, increment, reload and undo a personal reading tracker", async ({ app: page }) => {
  await startWith(page, ["Agenda"]);
  const dialog = await builder(page, "Lectura");
  await dialog.getByLabel("Título").fill("Páginas");
  await dialog.getByRole("combobox", { name: "Tipo" }).selectOption("counter");
  await dialog.getByLabel("Objetivo").fill("20");
  await dialog.getByLabel("Unidad").fill("páginas");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
  const card = personal(page);
  await expect(card).toContainText("Lectura");
  const save = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/entries") && r.request().method() === "POST",
  );
  await card.getByRole("button", { name: "+1 · Páginas" }).click();
  expect((await save).ok()).toBe(true);
  await expect(card).toContainText("1/20");
  await page.reload();
  await expect(card).toContainText("1/20");
  await page.goto("/es/app/week");
  await expect(page.getByText("Páginas · 1/20 páginas", { exact: false }).first()).toBeVisible();
  await page.goto("/es/app");
  const checklist = await builder(page, "Partituras");
  await checklist.getByLabel("Título").fill("Preparar atril");
  await checklist.getByRole("button", { name: "Guardar" }).click();
  await expect(personal(page)).toHaveCount(2);
  await button(page, "Deshacer").click();
  await expect(personal(page)).toHaveCount(1);
  await expect(card).toContainText("1/20");
});

test("a choice reveals its own task and the check survives a change of choice", async ({
  app: page,
}) => {
  await startWith(page, ["Notas"]);
  const dialog = await builder(page, "Ensayo");
  await dialog.getByLabel("Título").fill("Estilo");
  await dialog.getByRole("combobox", { name: "Tipo" }).selectOption("choice");
  await dialog.locator("textarea").fill("Jazz\nRock");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
  await button(page, "Añadir a Ensayo").click();
  const edit = page.getByRole("dialog", { name: "Añadir elemento" });
  await edit.getByLabel("Título").fill("Improvisar");
  await edit.getByRole("combobox", { name: "Mostrar al completar" }).selectOption("Estilo");
  await edit.getByRole("combobox", { name: "Solo si elige" }).selectOption("Jazz");
  await edit.getByRole("button", { name: "Guardar" }).click();
  await expect(edit).toHaveCount(0);
  const choose = async (style: string) => {
    await button(page, "Registrar · Estilo").click();
    const log = page.getByRole("dialog", { name: "Estilo" });
    await log.locator("select").selectOption(style);
    await log.getByRole("button", { name: "Guardar" }).click();
    await expect(log).toHaveCount(0);
  };
  const task = button(page, "Improvisar");
  await expect(task).toHaveCount(0);
  await choose("Jazz");
  await task.click();
  await expect(task).toHaveAttribute("aria-pressed", "true");
  await choose("Rock");
  await expect(task).toHaveCount(0);
  await choose("Jazz");
  await expect(task).toHaveAttribute("aria-pressed", "true");
});
