import type { Page } from "@playwright/test";
import { expect, resizeCard, startWith, test } from "./session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function startCard(page: Page, name: string) {
  await button(page, "Añadir módulo").click();
  await page.getByRole("button", { name: /Crear módulo/ }).click();
  const dialog = page.getByRole("dialog", { name: "Crear módulo" });
  await dialog.getByLabel("Nombre del módulo").fill(name);
  await expect(dialog.getByLabel("Título", { exact: true })).toHaveCount(0);
  await expect(dialog).toContainText("pulsa +");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
}
async function builder(page: Page, name: string) {
  await startCard(page, name);
  const card = personal(page).filter({ hasText: name });
  await card.getByRole("button", { name: "Añadir el primer elemento" }).click();
  return page.getByRole("dialog", { name: "Añadir elemento" });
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
  await expect(button(page, "Añadir el primer elemento")).toBeVisible();
  await startCard(page, "Otra tarjeta");
  await expect(personal(page)).toHaveCount(3);
  await button(page, "Deshacer").click();
  await expect(personal(page)).toHaveCount(2);
  await expect(personal(page).filter({ hasText: "Otra tarjeta" })).toHaveCount(0);
  await expect(card.first()).toContainText("1/20");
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

test("activities keep one reading order, with their own fields alongside or underneath", async ({
  app: page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1360, height: 900 });
  await startWith(page, ["Agenda"]);
  await startCard(page, "Guitarra");
  const card = personal(page);
  const items = ["Escalas en grupos de dos, tres y cuatro", "Improvisación", "Cover"];
  const add = async (label: string, owner?: string) => {
    await card.getByRole("button", { name: /^Añadir (el primer elemento|a Guitarra)$/ }).click();
    const dialog = page.getByRole("dialog", { name: "Añadir elemento" });
    if (owner) {
      await dialog.getByLabel("Propiedad de").selectOption({ label: owner });
      await dialog.getByLabel("Unidad").fill("BPM");
    }
    await dialog.getByLabel("Título", { exact: true }).fill(label);
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
  };
  for (const name of items) {
    await add(name);
    if (name !== "Cover") await add("BPM máx.", name);
  }
  const aligned = async (beside: boolean) => {
    await expect(card.locator("ol > li")).toHaveCount(3);
    const box = (name: string) =>
      button(page, name).evaluate((el) => {
        const { x, y, right, bottom, height } = el.getBoundingClientRect();
        return { x, y, right, bottom, height };
      });
    const owners = await Promise.all(items.map(box));
    expect(owners[0]!.x).toBe(owners[2]!.x);
    expect(owners[2]!.y).toBeGreaterThan(owners[1]!.y);
    const fields = await Promise.all(
      items.slice(0, 2).map((name) => box("Registrar · " + name + " · BPM máx.")),
    );
    expect(fields[0]!.x).toBe(fields[1]!.x);
    for (const [index, field] of fields.entries()) {
      const owner = owners[index]!;
      expect(field.height).toBeGreaterThanOrEqual(44);
      expect(field.bottom).toBeLessThanOrEqual(owners[index + 1]!.y);
      if (beside) {
        expect(Math.abs(field.y - owner.y)).toBeLessThan(2);
        expect(field.x).toBeGreaterThan(owner.right);
      } else {
        expect(field.y).toBeGreaterThanOrEqual(owner.bottom);
      }
    }
  };
  await resizeCard(page, "Guitarra", -2, 1);
  await expect(() => aligned(true)).toPass({ timeout: 5000 });
  await resizeCard(page, "Guitarra", -1, 0);
  await expect(() => aligned(false)).toPass({ timeout: 5000 });
  await add("Pulso", "Improvisación");
  await button(page, "Propiedades · Improvisación").click();
  const sheet = page.getByRole("dialog", { name: "Guitarra, entero" });
  await expect(
    sheet.getByRole("button", { name: "Registrar · Improvisación · Pulso" }),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Cerrar" }).click();
  await expect(sheet).toBeHidden();
  await add("Pulso", items[0]!);
  await resizeCard(page, "Guitarra", 1, 0);
  await expect(card.getByRole("button", { name: /Registrar · .* · Pulso/ })).toHaveCount(2);
  await resizeCard(page, "Guitarra", 2, 0);
  await expect(() => aligned(true)).toPass({ timeout: 5000 });
  await expect(button(page, "Registrar · Improvisación · Pulso")).toBeVisible();
});

test("start empty, attach a measurement and correct a maximum without changing the check", async ({
  app: page,
}) => {
  test.setTimeout(60_000);
  await startWith(page, ["Agenda"]);
  await startCard(page, "Estudio");
  await page.reload();
  const card = personal(page);
  await card.getByRole("button", { name: "Añadir el primer elemento" }).click();
  const add = page.getByRole("dialog", { name: "Añadir elemento" });
  await add.getByLabel("Título", { exact: true }).fill("Escalas");
  const save = async (dialog: ReturnType<typeof personal>) => {
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
  };
  await save(add);
  await button(page, "Añadir a Estudio").click();
  await add.getByLabel("Propiedad de").selectOption({ label: "Escalas" });
  await add.getByLabel("Título", { exact: true }).fill("Tempo");
  await add.getByLabel("Unidad").fill("BPM");
  await add.getByLabel("Valor a guardar").selectOption("max");
  await save(add);
  const action = button(page, "Registrar · Escalas · Tempo");
  await expect(action).toContainText("— BPM");
  await action.click();
  const log = page.getByRole("dialog", { name: "Escalas · Tempo" });
  const value = log.getByRole("spinbutton");
  const store = async () => {
    const wait = page.waitForResponse(
      (r) => r.url().includes("/rest/v1/entries") && r.request().method() === "POST",
    );
    await save(log);
    expect((await wait).ok()).toBe(true);
  };
  await value.fill("112");
  await store();
  await page.reload();
  await expect(action).toContainText("112 BPM");
  // A narrow card stacks label and reading, leaving the full unit visible.
  await resizeCard(page, "Estudio", -2, 0);
  const reading = action.getByText("112 BPM", { exact: true });
  await expect(reading).toBeVisible();
  await expect
    .poll(() => reading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    .toBe(true);
  await resizeCard(page, "Estudio", 2, 0);
  await expect(button(page, "Escalas")).toHaveAttribute("aria-pressed", "false");
  await action.click();
  await expect(log.getByRole("region", { name: "Evolución" })).toContainText("112 BPM");
  await value.fill("102");
  expect(await value.evaluate((e: HTMLInputElement) => e.validity.rangeUnderflow)).toBe(true);
  await log.getByLabel("Corregir el máximo guardado").check();
  await store();
  await expect(action).toContainText("102 BPM");
  await button(page, "Abrir Estudio entero").click();
  const all = page.locator("summary").filter({ hasText: "Todos los elementos" }).last();
  await expect(all).toContainText("1");
  await all.click();
  await button(page, "Añadir propiedad · Escalas").click();
  const field = page.getByRole("dialog", { name: "Añadir propiedad" });
  await expect(field.getByLabel("Propiedad de")).toHaveValue("Escalas");
  await field.getByLabel("Título", { exact: true }).fill("Observaciones");
  await field.getByRole("combobox", { name: "Tipo" }).selectOption("note");
  await save(field);
  const note = { name: "Registrar · Escalas · Observaciones", exact: true };
  const full = page.getByRole("dialog", { name: "Estudio, entero" });
  await expect(full.getByRole("button", note)).toBeVisible();
  await page.reload();
  await expect(card.getByRole("button", note)).toBeVisible();
  await expect(action).toContainText("102 BPM");
});

test("compares a minimum with real earlier weeks, then hides comparison while keeping the entry", async ({
  app: page,
}) => {
  test.setTimeout(75_000);
  // Exercise the reduced motion path while the wall clock jumps between weeks.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await startWith(page, ["Agenda"]);
  const add = await builder(page, "Piscina");
  const save = async (dialog: ReturnType<typeof personal>) => {
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
  };
  await add.getByLabel("Título", { exact: true }).fill("50 m");
  await save(add);
  await button(page, "Añadir a Piscina").click();
  await add.getByLabel("Propiedad de").selectOption({ label: "50 m" });
  await add.getByLabel("Título", { exact: true }).fill("Tiempo");
  await add.getByLabel("Unidad").fill("s");
  await add.getByLabel("Valor a guardar").selectOption("min");
  await add.locator("summary").click();
  await expect(add.getByRole("combobox", { name: "Mejora" })).toHaveValue("lower");
  await add.getByLabel("Comparar con").selectOption("best");
  await add.getByLabel("Diferencia").selectOption("percent");
  await add.getByLabel("Mostrar como").selectOption("trend");
  await add.getByLabel("Mostrar el historial").uncheck();
  await save(add);
  const action = button(page, "Registrar · 50 m · Tiempo");
  const log = page.getByRole("dialog", { name: "50 m · Tiempo" });
  const enter = async (value: string) => {
    await action.click();
    await log.getByRole("spinbutton").fill(value);
    const stored = page.waitForResponse(
      (r) => r.url().includes("/rest/v1/entries") && r.request().method() === "POST",
    );
    await save(log);
    expect((await stored).ok()).toBe(true);
    await expect(action).toContainText(value + " s");
  };
  // Two real entries beyond the chart window. The best isn't the most recent.
  for (const [days, value] of [
    [84, "40"],
    [56, "45"],
    [0, "36"],
  ] as const) {
    await page.clock.setFixedTime(new Date(Date.now() - days * 86400000));
    await page.reload();
    await expect(action).toContainText("— s");
    await enter(value);
  }
  await expect(action).toHaveAccessibleDescription(/Récord anterior 40 s · -10% · Mejora/);
  await action.click();
  await expect(log.getByRole("region", { name: "Evolución" })).toHaveCount(0);
  const value = log.getByRole("spinbutton");
  await value.fill("39");
  expect(await value.evaluate((e: HTMLInputElement) => e.validity.rangeOverflow)).toBe(true);
  await log.getByLabel("Corregir el mínimo guardado").check();
  await save(log);
  await expect(action).toHaveAccessibleDescription(/-2,5%/);
  await button(page, "Abrir Piscina entero").click();
  const full = page.getByRole("dialog", { name: "Piscina, entero" });
  await full.getByRole("button", { name: "Editar «50 m · Tiempo»" }).press("Enter");
  const edit = page.getByRole("dialog", { name: "Editar propiedad" });
  await edit.locator("summary").click();
  await edit.getByLabel("Comparar con").selectOption("none");
  await edit.getByLabel("Mostrar el historial").check();
  await edit.getByLabel("Mostrar como").selectOption("indicator");
  await edit.getByLabel(/Objetivo/).fill("40");
  await save(edit);
  await page.reload();
  await expect(action).toHaveAccessibleDescription("39 s · Meta alcanzada ≤ 40 s");
  await action.click();
  await expect(log.getByRole("region", { name: "Evolución" })).toContainText("Mínimo 39 s");
});

test("adds amounts to a goal bar and explicitly corrects its total", async ({ app: page }) => {
  test.setTimeout(60_000);
  await startWith(page, ["Agenda"]);
  const add = await builder(page, "Lectura");
  const save = async (dialog: ReturnType<typeof personal>) => {
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
  };
  await add.getByLabel("Título", { exact: true }).fill("Novela");
  await save(add);
  await button(page, "Añadir a Lectura").click();
  await add.getByLabel("Propiedad de").selectOption({ label: "Novela" });
  await add.getByLabel("Título", { exact: true }).fill("Páginas");
  await add.getByLabel("Valor a guardar").selectOption("sum");
  await add.locator("summary").click();
  await add.getByLabel("Mostrar como").selectOption("bar");
  await add.getByLabel(/Objetivo/).fill("40");
  await save(add);
  const action = button(page, "Registrar · Novela · Páginas");
  const log = page.getByRole("dialog", { name: "Novela · Páginas" });
  for (const [amount, total] of [
    ["15", "15"],
    ["25", "40"],
  ] as const) {
    await action.click();
    const input = log.getByLabel("Cantidad que añadir");
    await expect(input).toHaveValue("");
    await input.fill(amount);
    await save(log);
    await expect(action).toContainText(total);
  }
  await expect(action).toHaveAccessibleDescription(/Meta alcanzada/);
  await action.click();
  await log.getByLabel("Corregir el total guardado").check();
  const input = log.getByRole("spinbutton");
  await expect(input).toHaveValue("40");
  await input.fill("34");
  await save(log);
  await expect(action).toHaveAccessibleDescription(/34 · Meta pendiente/);
  await expect(button(page, "Novela")).toHaveAttribute("aria-pressed", "false");
});
