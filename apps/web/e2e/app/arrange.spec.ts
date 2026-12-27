import type { Page } from "@playwright/test";
import {
  atRest,
  cardBoxes,
  cardOrder,
  expect,
  frameOf,
  inHand,
  resizeCard,
  startWith,
  test,
  touchOn,
} from "./session";

const status = (page: Page) => page.locator("#panel-status");
const receipt = (page: Page) => page.locator('[data-receipt="panel"]');
const cornerOf = (page: Page, module: string) =>
  page.locator(`li:has(> * #module-${module}) [data-resize]`);

/** An empty part of a card: its bottom right corner, inside its margin. */
async function emptySpot(page: Page, module: string) {
  const card = page.locator(`#module-${module}`);
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + 7, box };
}

/** Select a card with a click on an empty part of it. */
async function select(page: Page, module: string, name: string) {
  const { x, y } = await emptySpot(page, module);
  await page.mouse.click(x, y);
  await expect(frameOf(page, name)).toHaveAttribute("aria-pressed", "true");
}

test.describe("the panel, arranged in place", () => {
  test("selects a card with a click on an empty part, and only there", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const frame = frameOf(page, "Agenda");
    await select(page, "agenda", "Agenda");
    await expect(page.getByRole("button", { name: "Quitar Agenda" })).toBeVisible();
    // Another card's empty part takes over; Escape lets go.
    await select(page, "notes", "Notas");
    await expect(frame).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await expect(frameOf(page, "Notas")).toHaveAttribute("aria-pressed", "false");
    // So does a click outside the cards.
    await select(page, "agenda", "Agenda");
    await page.getByRole("heading", { level: 1 }).click();
    await expect(frame).toHaveAttribute("aria-pressed", "false");

    // What has its own action keeps it: it opens its editor, and selects nothing.
    await page.getByRole("button", { name: "Añadir a Agenda" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(frame).toHaveAttribute("aria-pressed", "false");

    // The whole module: from the bar, and with a double click.
    const sheet = page.getByRole("dialog", { name: "Agenda, entero" });
    await select(page, "agenda", "Agenda");
    await page
      .locator("[data-panel-control]")
      .getByRole("button", { name: /^Abrir/ })
      .click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    const { x, y } = await emptySpot(page, "agenda");
    await page.mouse.dblclick(x, y);
    await expect(sheet).toBeVisible();
  });

  test("moves a card cell by cell with the keyboard, saves it, and undoes it", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Comidas", "Notas"]);
    // Each module at its own size, one after the other: Notas is half the width.
    const start = { agenda: "1,1,4,3", fuel: "1,4,4,4", notes: "1,8,2,2" };
    expect(await cardBoxes(page)).toEqual(start);

    const frame = frameOf(page, "Notas");
    await frame.focus();
    await page.keyboard.press("Space");
    await expect(status(page)).toHaveText("Has cogido Notas. Está en la columna 1, fila 8.");
    await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Notas, columna 2, fila 8.");
    await page.keyboard.press("ArrowRight");
    // At the right edge the key does nothing more.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await expect(status(page)).toHaveText("Has dejado Notas en la columna 3, fila 8.");
    await expect(frame).toBeFocused();
    const moved = { ...start, notes: "3,8,2,2" };
    await expect(receipt(page)).toHaveText(/^Módulo movido/);
    expect(await cardBoxes(page)).toEqual(moved);

    await page.reload();
    await expect(frame).toBeAttached();
    expect(await cardBoxes(page)).toEqual(moved);

    // To the top left: what was there moves down to make room.
    await frame.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Home");
    await expect(status(page)).toHaveText(
      "Notas, columna 1, fila 1. Bajan para hacerle sitio: Agenda, Comidas.",
    );
    await page.keyboard.press("Enter");
    await expect.poll(() => cardOrder(page)).toEqual(["notes", "agenda", "fuel"]);
    await expect(frame).toBeFocused();
    expect(await cardBoxes(page)).toEqual({ notes: "1,1,2,2", agenda: "1,3,4,3", fuel: "1,6,4,4" });
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(() => cardBoxes(page)).toEqual(moved);
  });

  test("keeps in sight a card that the keys take out of the window", async ({ app: page }) => {
    await startWith(page, ["Notas", "Agenda", "Comidas"]);
    /** The page has stopped with all of the card between the header and the dock. */
    const inSight = async () => {
      const at = () => page.evaluate(() => scrollY);
      const was = await at();
      await page.waitForTimeout(100);
      const { y, height } = (await page.locator("#module-notes").boundingBox())!;
      return (await at()) === was && y >= 64 && y + height <= page.viewportSize()!.height - 104;
    };
    await frameOf(page, "Notas").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await expect.poll(inSight).toBe(true);
    await page.keyboard.press("Home");
    await expect.poll(inSight).toBe(true);
    // Back before the page has got there: it turns round too, though the card is in sight still.
    await page.evaluate(() => scrollBy(0, -150));
    await page.keyboard.press("End");
    await page.keyboard.press("Home");
    await expect.poll(inSight).toBe(true);
  });

  test("Escape puts back what the keys moved, then lets go", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const start = await cardBoxes(page);
    const frame = frameOf(page, "Notas");
    await frame.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowUp");
    expect(await cardBoxes(page)).not.toEqual(start);
    await page.keyboard.press("Escape");
    await expect(status(page)).toHaveText(
      "Cancelado: todo vuelve a su sitio y Notas a la columna 1, fila 4.",
    );
    expect(await cardBoxes(page)).toEqual(start);
    await expect(frame).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(frame).toHaveAttribute("aria-pressed", "false");
  });

  test("what the keys moved is saved by itself once they rest", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await frameOf(page, "Notas").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await expect(receipt(page)).toHaveText(/^Módulo movido/);
    await expect(frameOf(page, "Notas")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(frameOf(page, "Notas")).toBeAttached();
    expect((await cardBoxes(page)).notes).toBe("2,4,2,2");
  });

  test("adds a module at the bottom, and takes one off", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await page.getByRole("button", { name: "Añadir módulo" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Añadir Comidas" }).click();
    await expect.poll(() => cardOrder(page)).toEqual(["agenda", "fuel"]);
    // It comes selected, ready to be put in its place.
    await expect(frameOf(page, "Comidas")).toHaveAttribute("aria-pressed", "true");
    await expect(receipt(page)).toHaveText(/^Módulo Comidas en pantalla/);

    await select(page, "agenda", "Agenda");
    await page.getByRole("button", { name: "Quitar Agenda" }).click();
    // Comidas rises into the room Agenda took.
    await expect.poll(() => cardBoxes(page)).toEqual({ fuel: "1,1,4,4" });
    await expect(receipt(page)).toHaveText(/^Módulo Agenda fuera de pantalla/);

    // Taking every module off brings back the welcome.
    await select(page, "fuel", "Comidas");
    await page.getByRole("button", { name: "Quitar Comidas" }).click();
    await expect(page.getByRole("heading", { name: "¿Qué quieres organizar?" })).toBeVisible();
  });

  test("drags a card with the mouse to any cell, with an outline where it lands", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const from = await emptySpot(page, "notes");
    const agenda = (await page.locator("#module-agenda").boundingBox())!;
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // The card's top left corner to the third column of the first row.
    const third = agenda.x + agenda.width / 2 + 8;
    await page.mouse.move(third + from.x - from.box.x, agenda.y + from.y - from.box.y, {
      steps: 12,
    });
    await expect(page.locator("[data-landing]")).toHaveCount(1);
    // The last change's receipt leaves at once: on a phone it would cover the cards.
    await expect(receipt(page)).toHaveCount(0, { timeout: 1000 });
    await page.mouse.up();
    await expect(page.locator("[data-landing]")).toHaveCount(0);
    expect(await cardBoxes(page)).toEqual({ notes: "3,1,2,2", agenda: "1,3,4,3" });
    await expect(receipt(page)).toBeVisible();
    await expect(frameOf(page, "Notas")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(frameOf(page, "Notas")).toBeAttached();
    expect(await cardBoxes(page)).toEqual({ notes: "3,1,2,2", agenda: "1,3,4,3" });
  });

  test("dragged by a button, a card moves and the button does nothing", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const add = page.getByRole("button", { name: "Añadir a Agenda" });
    await add.scrollIntoViewIfNeeded();
    const grab = (await add.boundingBox())!;
    const notes = (await page.locator("#module-notes").boundingBox())!;
    await page.mouse.move(grab.x + 20, grab.y + grab.height / 2);
    await page.mouse.down();
    await page.mouse.move(grab.x + 20, notes.y + notes.height + 60, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => cardOrder(page)).toEqual(["notes", "agenda"]);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Nor when the drag is called off with the mouse still over it.
    await atRest(page);
    await add.scrollIntoViewIfNeeded();
    const again = (await add.boundingBox())!;
    const middle = { x: again.x + 20, y: again.y + again.height / 2 };
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x, middle.y + 24, { steps: 4 });
    await page.mouse.move(middle.x, middle.y, { steps: 4 });
    expect(await inHand(page)).toBe(true);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await atRest(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a finger lifts a card by resting on it, and scrolls the page otherwise", async ({
    app: page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "touch only");
    await startWith(page, ["Agenda", "Notas"]);
    const start = await cardBoxes(page);
    const touch = await touchOn(page);
    const slide = async (x: number, fromY: number, toY: number) => {
      for (let i = 1; i <= 10; i += 1) {
        await touch("touchMove", x, fromY + ((toY - fromY) * i) / 10);
        await page.waitForTimeout(16);
      }
    };

    // Moving at once: the page scrolls, and the card stays.
    await page.evaluate(() => scrollTo(0, 0));
    const agenda = (await page.locator("#module-agenda").boundingBox())!;
    const x = agenda.x + agenda.width / 2;
    const y = Math.min(agenda.y + 60, page.viewportSize()!.height - 160);
    await touch("touchStart", x, y);
    await slide(x, y, y - 200);
    await touch("touchEnd");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(60);
    expect(await cardBoxes(page)).toEqual(start);
    await expect(frameOf(page, "Agenda")).toHaveAttribute("aria-pressed", "false");

    // Resting on it first: it lifts, follows the finger, and lands where it is let go.
    await page.waitForTimeout(600);
    const notes = await emptySpot(page, "notes");
    await touch("touchStart", notes.x, notes.y);
    await expect(page.locator("[data-landing]")).toHaveCount(1);
    await touch("touchMove", notes.x + notes.box.width + 12, notes.y);
    await touch("touchEnd");
    await expect.poll(async () => (await cardBoxes(page)).notes).toBe("3,4,2,2");
    await expect(frameOf(page, "Notas")).toHaveAttribute("aria-pressed", "true");
  });

  test("a dragged card scrolls the page at its edges only, and never past its end", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const place = () =>
      page.evaluate(() => ({
        at: Math.round(scrollY),
        end: document.documentElement.scrollHeight - innerHeight,
        height: innerHeight,
      }));

    // The middle of the window: nothing scrolls.
    await page.locator("#module-agenda").evaluate((node) => {
      scrollBy(0, node.getBoundingClientRect().top - innerHeight * 0.55);
    });
    const box = (await page.locator("#module-agenda").boundingBox())!;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + 7);
    await page.mouse.down();
    const { at, height } = await place();
    await page.mouse.move(x, height / 2, { steps: 8 });
    await page.waitForTimeout(500);
    // Lifted, the card has the rows it could be dropped on below the others; from then on the
    // page keeps its length.
    const { at: still, end } = await place();
    expect(still).toBe(at);

    // Held at the bottom, the page goes to its end and stops there.
    await page.mouse.move(x, height - 4, { steps: 8 });
    await expect.poll(async () => (await place()).at).toBe(end);
    await page.waitForTimeout(700);
    expect((await place()).at).toBe(end);

    await page.keyboard.press("Escape");
    expect(await cardOrder(page)).toEqual(["agenda", "notes"]);
    await page.mouse.up();
    await expect(page.locator("[data-landing]")).toHaveCount(0);
  });

  test("resizes a card from the keyboard, a cell at a time, as one change", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Hábitos", "Notas"]);
    expect(await cardBoxes(page)).toEqual({
      agenda: "1,1,4,3",
      habits: "1,4,2,2",
      notes: "3,4,2,2",
    });
    const frame = frameOf(page, "Hábitos");
    await frame.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Shift+ArrowRight");
    await expect(status(page)).toHaveText("Hábitos, más anchura. Bajan para hacerle sitio: Notas.");
    await expect(frame).toBeFocused();
    await page.keyboard.press("Shift+ArrowRight");
    // Wider than the grid is not a size.
    await page.keyboard.press("Shift+ArrowRight");
    await expect(status(page)).toHaveText("Hábitos no tiene más tamaños en esa dirección.");
    await page.keyboard.press("Enter");
    await expect(receipt(page)).toHaveText(/^Hábitos, nuevo tamaño/);
    const resized = { agenda: "1,1,4,3", habits: "1,4,4,2", notes: "3,6,2,2" };
    expect(await cardBoxes(page)).toEqual(resized);
    await page.reload();
    await expect(frame).toBeAttached();
    expect(await cardBoxes(page)).toEqual(resized);

    await resizeCard(page, "Agenda", -1, 0);
    expect((await cardBoxes(page)).agenda).toBe("1,1,3,3");
  });

  test("pulls a card's corner to a bigger size, and Escape puts it back", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Hábitos", "Notas"]);
    const start = { agenda: "1,1,4,3", habits: "1,4,2,2", notes: "3,4,2,2" };
    const pull = async () => {
      await select(page, "habits", "Hábitos");
      const grab = (await cornerOf(page, "habits").boundingBox())!;
      const notes = (await page.locator("#module-notes").boundingBox())!;
      await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
      await page.mouse.down();
      // The corner to the right edge of Notes: four columns.
      await page.mouse.move(notes.x + notes.width + 10, grab.y + grab.height / 2, { steps: 10 });
    };

    await pull();
    expect((await cardBoxes(page)).habits).toBe("1,4,4,2");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await cardBoxes(page)).toEqual(start);

    await page.keyboard.press("Escape");
    await pull();
    await page.mouse.up();
    expect(await cardBoxes(page)).toEqual({ ...start, habits: "1,4,4,2", notes: "3,6,2,2" });
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(() => cardBoxes(page)).toEqual(start);

    // A card in the right column pulled to the grid's edge grows to the left as well.
    await select(page, "notes", "Notas");
    const grab = (await cornerOf(page, "notes").boundingBox())!;
    const agenda = (await page.locator("#module-agenda").boundingBox())!;
    await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
    await page.mouse.down();
    // Past the grid's edge, as far as the window goes.
    const edge = Math.min(agenda.x + agenda.width + 24, page.viewportSize()!.width - 1);
    await page.mouse.move(edge, grab.y + grab.height / 2, { steps: 10 });
    await page.mouse.up();
    expect((await cardBoxes(page)).notes).toBe("1,4,4,2");
  });

  test("a mouse pulls a card's corner without selecting it first", async ({ app: page }, info) => {
    test.skip(info.project.name === "mobile", "mouse only");
    await startWith(page, ["Agenda"]);
    await page.locator("#module-agenda").hover();
    const grab = (await cornerOf(page, "agenda").boundingBox())!;
    await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
    await page.mouse.down();
    await page.mouse.move(grab.x + grab.width / 2, grab.y - 80, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => cardBoxes(page)).toEqual({ agenda: "1,1,4,2" });
  });

  test("says once how it is done, and never again", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    const hint = page.getByText(/para moverla/).filter({ visible: true });
    await expect(hint).toBeVisible();
    await select(page, "agenda", "Agenda");
    await expect(hint).toHaveCount(0);
    await page.reload();
    await expect(frameOf(page, "Agenda")).toBeAttached();
    await expect(hint).toHaveCount(0);
  });
});
