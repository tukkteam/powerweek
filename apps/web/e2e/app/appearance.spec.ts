import type { Page } from "@playwright/test";
import { expect, frameOf, resizeCard, startWith, test } from "./session";

const receipt = (page: Page) => page.locator('[data-receipt="panel"]');
const look = (page: Page, name: string) =>
  page.getByRole("dialog", { name: `Cambiar el aspecto de ${name}` });

/** Open a module's look from the bar of its card. */
async function openLook(page: Page, name: string) {
  const frame = frameOf(page, name);
  await frame.focus();
  await page.keyboard.press("Enter");
  await expect(frame).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: `Cambiar el aspecto de ${name}` }).click();
  await expect(look(page, name)).toBeVisible();
}

/** The colour a module is drawn in, as the page computes it. */
const toneOf = (page: Page, module: string) =>
  page.locator(`#module-${module}`).evaluate((node) => {
    const probe = node.ownerDocument.createElement("i");
    probe.style.color = "var(--tone)";
    node.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });

test.describe("how a module looks", () => {
  test("gives a module another name, colour and icon, everywhere, as one change", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Hábitos"]);
    const card = page.locator("#module-habits");
    const teal = await toneOf(page, "habits");
    await openLook(page, "Hábitos");
    const dialog = look(page, "Hábitos");
    await expect(dialog.getByRole("radio", { name: "Turquesa" })).toBeChecked();
    await expect(dialog.getByRole("radio", { name: "Repetir" })).toBeChecked();
    // Nothing to restore: it looks the way it came.
    await expect(dialog.getByRole("button", { name: "Restaurar" })).toBeHidden();

    // Every choice shows at once on the module's own card, and nothing is saved yet.
    await dialog.getByLabel("Nombre").fill("  Mis   rutinas ");
    await dialog.getByRole("radio", { name: "Rosa" }).check();
    await dialog.getByRole("radio", { name: "Brote" }).check();
    const preview = dialog.locator("[data-preview]");
    await expect(preview).toContainText("Mis rutinas");
    await expect(preview.locator("svg.lucide-sprout")).toBeVisible();
    await expect(card).not.toContainText("Mis rutinas");
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(receipt(page)).toHaveText(/^Mis rutinas, con otro aspecto/);

    await expect(card).toContainText("Mis rutinas");
    await expect(card.locator("svg.lucide-sprout").first()).toBeVisible();
    expect(await toneOf(page, "habits")).not.toBe(teal);
    // The card is still the one in hand, under its new name.
    await expect(frameOf(page, "Mis rutinas")).toHaveAttribute("aria-pressed", "true");
    // It is part of the plan: there after a reload.
    await page.reload();
    await expect(card).toContainText("Mis rutinas");
    await expect(page.getByRole("button", { name: "Abrir Mis rutinas entero" })).toBeVisible();

    // One change, one undo. (A reload lets go of the last receipt: make another change.)
    await openLook(page, "Mis rutinas");
    await look(page, "Mis rutinas").getByRole("radio", { name: "Azul" }).check();
    // Only what was touched is sent: the rest may have been changed from another device.
    const saving = page.waitForRequest(/\/rpc\/save_plan/);
    await page.getByRole("button", { name: "Guardar" }).click();
    expect((await saving).postDataJSON().p_operations).toEqual([
      { op: "look.set", module: "habits", tone: "blue" },
    ]);
    await expect(receipt(page)).toHaveText(/^Mis rutinas, en azul/);
    const blue = await toneOf(page, "habits");
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(() => toneOf(page, "habits")).not.toBe(blue);
    await expect(card).toContainText("Mis rutinas");

    // And back to how it came: all of it, whatever another device may have changed meanwhile.
    await openLook(page, "Mis rutinas");
    await page.getByRole("button", { name: "Restaurar" }).press("Enter");
    await expect(page.getByLabel("Nombre")).toHaveValue("Hábitos");
    // The button has gone, and the focus is on the one that comes next.
    await expect(page.getByRole("button", { name: "Guardar" })).toBeFocused();
    const restoring = page.waitForRequest(/\/rpc\/save_plan/);
    await page.keyboard.press("Enter");
    expect((await restoring).postDataJSON().p_operations).toEqual([
      { op: "look.reset", module: "habits" },
    ]);
    await expect(receipt(page)).toHaveText(/^Hábitos, como venía/);
    await expect.poll(() => toneOf(page, "habits")).toBe(teal);
  });

  test("puts something behind a card, and takes it away", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const behind = page.locator("#module-notes [data-drawn]");
    await openLook(page, "Notas");
    const dialog = look(page, "Notas");
    const choice = dialog.getByRole("group", { name: "Fondo" }).getByRole("radio");
    await expect(choice).toHaveCount(12);
    await expect(dialog.getByRole("radio", { name: "Ninguno" })).toBeChecked();
    // Each one as it is seen, in the colour the module has at that moment.
    const wash = () =>
      dialog
        .locator('label [data-drawn="waves"]')
        .evaluate((node) => getComputedStyle(node).getPropertyValue("--wash"));
    const sand = await wash();
    await dialog.getByRole("radio", { name: "Azul" }).check();
    await expect.poll(wash).not.toBe(sand);
    await dialog.getByRole("radio", { name: "Ondas" }).check();
    await expect(dialog.locator('[data-preview] [data-drawn="waves"]')).toBeVisible();
    await expect(behind).toHaveCount(0);

    const operations = async () => {
      const saving = page.waitForRequest(/\/rpc\/save_plan/);
      await dialog.getByRole("button", { name: "Guardar" }).click();
      const sent = (await saving).postDataJSON().p_operations;
      await expect(page.getByRole("dialog")).toHaveCount(0);
      return sent;
    };
    expect(await operations()).toEqual([
      { op: "look.set", module: "notes", tone: "blue", background: "waves" },
    ]);
    await expect(receipt(page)).toHaveText(/^Notas, con otro aspecto/);
    await expect(behind).toHaveAttribute("data-drawn", "waves");
    await page.reload();
    await expect(behind).toHaveAttribute("data-drawn", "waves");
    // The whole module is a sheet to read, not a card.
    await page.getByRole("button", { name: "Abrir Notas entero" }).click();
    await expect(page.getByRole("dialog", { name: "Notas, entero" })).toBeVisible();
    await expect(page.locator("dialog [data-drawn]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Another one, by itself, and none: each a change that can be undone.
    await openLook(page, "Notas");
    await dialog.getByRole("radio", { name: "Puntos" }).check();
    expect(await operations()).toEqual([{ op: "look.set", module: "notes", background: "dots" }]);
    await expect(receipt(page)).toHaveText(/^Notas, con el fondo «Puntos»/);
    // The card is still in hand, with its bar.
    await page.getByRole("button", { name: "Cambiar el aspecto de Notas" }).click();
    await dialog.getByRole("radio", { name: "Ninguno" }).check();
    expect(await operations()).toEqual([{ op: "look.set", module: "notes", background: null }]);
    await expect(receipt(page)).toHaveText(/^Notas, sin fondo/);
    await expect(behind).toHaveCount(0);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(behind).toHaveAttribute("data-drawn", "dots");

    // Asked for more contrast, a card is plain, with its colour on its edge.
    await page.emulateMedia({ contrast: "more" });
    await expect(behind).toBeHidden();
  });

  test("two modules never share a name", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await openLook(page, "Notas");
    const name = page.getByLabel("Nombre");
    const save = page.getByRole("button", { name: "Guardar" });
    // Another module's, however it is written, on screen or not.
    for (const taken of ["Agenda", "agenda ", "HABITOS"]) {
      await name.fill(taken);
      await expect(page.getByText("Ese nombre ya es de otro módulo.")).toBeVisible();
      await expect(save).toBeDisabled();
    }
    // Left blank, it is the module's own.
    await name.fill("");
    await expect(page.locator("[data-preview]")).toContainText("Notas");
    await expect(save).toBeEnabled();
    // Saving it as it was is no change at all.
    await save.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(receipt(page)).toHaveCount(0);
  });

  test("goes by its name in the answer to a voice request, and off the screen", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Hábitos"]);
    await openLook(page, "Hábitos");
    await look(page, "Hábitos").getByLabel("Nombre").fill("Rutinas");
    await look(page, "Hábitos").getByRole("radio", { name: "Rosa" }).check();
    const saving = page.waitForResponse(/\/rpc\/save_plan/);
    await page.getByRole("button", { name: "Guardar" }).click();
    const saved = await saving;
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // What the server would answer to "haz más grandes las rutinas".
    await page.route("**/api/assistant", async (route) =>
      route.fulfill({
        json: {
          status: "ok",
          doc: saved.request().postDataJSON().p_doc,
          version: await saved.json(),
          changes: [{ kind: "update", module: "app", scope: "app", label: "habits" }],
          rejected: [],
          dropped: 0,
          reply: "Hecho.",
        },
      }),
    );
    await page.getByLabel("Escribe un cambio para tu semana").fill("haz más grandes las rutinas");
    await page.keyboard.press("Enter");
    const line = page.getByRole("status").getByRole("listitem");
    await expect(line).toContainText("Rutinas");
    const dot = await line
      .locator(".bg-tone")
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(dot).toBe(await toneOf(page, "habits"));

    // Taken off the screen, it keeps the name in the list of what can be added.
    await frameOf(page, "Rutinas").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Quitar Rutinas" }).click();
    await page.getByRole("button", { name: "Añadir módulo" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Añadir Rutinas" }).click();
    await expect(page.locator("#module-habits")).toContainText("Rutinas");
  });

  test("Escape leaves it as it was, with the card still in hand", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await openLook(page, "Notas");
    await page.getByLabel("Nombre").fill("Diario");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(frameOf(page, "Notas")).toHaveAttribute("aria-pressed", "true");
    // Opened again, it starts from what is saved.
    await page.getByRole("button", { name: "Cambiar el aspecto de Notas" }).click();
    await expect(page.getByLabel("Nombre")).toHaveValue("Notas");
  });

  test("a press outside does not lose what was chosen", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const plain = await toneOf(page, "notes");
    await openLook(page, "Notas");
    const dialog = look(page, "Notas");
    const other = dialog.getByRole("radio", { name: "Rosa" });
    await expect(other).not.toBeChecked();
    await other.click();
    await page.mouse.click(8, 8);
    await page.waitForTimeout(400);
    await expect(other).toBeChecked();
    // As it came again, there is nothing to lose.
    await dialog.getByRole("button", { name: "Restaurar" }).click();
    await page.mouse.click(8, 8);
    await expect(dialog).toHaveCount(0);
    expect(await toneOf(page, "notes")).toBe(plain);
  });

  test("is also reached from the whole module, and shows on the week board", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda"]);
    await page.getByRole("button", { name: "Añadir a Agenda" }).click();
    await page.getByLabel("Qué").fill("Dentista");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Abrir Agenda entero" }).click();
    const sheet = page.getByRole("dialog", { name: "Agenda, entero" });
    await sheet.getByRole("button", { name: "Cambiar el aspecto de Agenda" }).click();
    await look(page, "Agenda").getByLabel("Nombre").fill("Citas");
    await look(page, "Agenda").getByRole("button", { name: "Guardar" }).click();
    // Back in the whole module, which already goes by its new name.
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(page.getByRole("dialog", { name: "Citas, entero" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("link", { name: "Semana" }).click();
    await expect(page).toHaveURL(/\/es\/app\/week$/);
    await expect(page.getByRole("button", { name: /^Citas del / }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^Agenda del / })).toHaveCount(0);
  });

  test("the bar of the smallest card stays on the screen, at either edge", async ({
    app: page,
  }) => {
    await startWith(page, ["Notas"]);
    // One cell, which on a phone is narrower than the bar.
    await resizeCard(page, "Notas", -1, -1);
    const width = page.viewportSize()!.width;
    const frame = frameOf(page, "Notas");
    await frame.focus();
    await page.keyboard.press("Enter");
    for (const key of ["Home", "ArrowRight", "ArrowRight", "ArrowRight"]) {
      await page.keyboard.press(key);
      for (const name of ["Abrir Notas entero", "Cambiar el aspecto de Notas", "Quitar Notas"]) {
        const button = page.locator("[data-panel-control]").getByRole("button", { name });
        // It arrives on a spring: wait until it is where it stays.
        await expect
          .poll(async () => {
            const box = (await button.boundingBox())!;
            return box.x >= 0 && box.x + box.width <= width;
          })
          .toBe(true);
      }
    }
  });
});
