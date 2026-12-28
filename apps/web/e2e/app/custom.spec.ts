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
test("changes propagate across three modules without overwriting their sources", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda"]);
  const save = async (dialog: ReturnType<typeof personal>) => {
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
  };
  const songs = await builder(page, "Repertorio");
  await songs.getByLabel("Título").fill("Bruma");
  await songs.getByLabel("Prioridad").fill("5");
  await save(songs);
  const practice = await builder(page, "Ensayo");
  await practice.getByLabel("Conectar con").selectOption({ label: "Repertorio" });
  await practice.getByLabel("Título").fill("Practicar");
  await practice.getByRole("combobox", { name: "Tipo" }).selectOption("counter");
  await practice.getByLabel("Objetivo").fill("1");
  await practice.getByLabel("Unidad").fill("min");
  await practice.getByLabel("Priorizar por dificultad", { exact: false }).check();
  await save(practice);
  const recording = await builder(page, "Grabación");
  await recording.getByLabel("Conectar con").selectOption({ label: "Ensayo" });
  await recording.getByLabel("Estado de origen").selectOption("done");
  await recording.getByLabel("Título").fill("Grabar");
  await save(recording);
  const cards = personal(page);
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(2)).toContainText("Todavía no hay coincidencias");
  const tick = () => cards.nth(2).getByRole("button", { name: "Bruma", exact: true });
  await button(page, "+1 · Bruma").click();
  await expect(tick()).toBeVisible();
  const write = page.waitForResponse(
    (r) =>
      r.url().includes("/rest/v1/entries") &&
      r.request().method() === "POST" &&
      r.request().postData()?.includes("true") === true,
  );
  await tick().click();
  expect((await write).ok()).toBe(true);
  await page.reload();
  await expect(tick()).toHaveAttribute("aria-pressed", "true");
  await expect(cards.nth(0).getByRole("button", { name: "Bruma", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await button(page, "Añadir a Repertorio").click();
  const add = page.getByRole("dialog", { name: "Añadir elemento" });
  await expect(
    add.getByLabel("Conectar con").locator("option").filter({ hasText: "Ensayo" }),
  ).toHaveCount(0);
  await add.getByLabel("Título").fill("Faro");
  await save(add);
  await expect(cards.nth(1)).toContainText("Faro");
  await expect(cards.nth(2)).not.toContainText("Faro");
});
