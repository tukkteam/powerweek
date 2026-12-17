import { cardBoxes, cardOrder, expect, startWith, test } from "./session";

test.describe("arranging the panel in place", () => {
  test("moves a card cell by cell with the keyboard, saves on Done as one change, and undoes it", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Comidas", "Notas"]);
    // Each module at its own size, one after the other: Notas is half the width.
    const start = { agenda: "1,1,4,3", fuel: "1,4,4,4", notes: "1,8,2,2" };
    expect(await cardBoxes(page)).toEqual(start);

    await page.getByRole("button", { name: "Organizar" }).click();
    // The real cards stay on screen while arranging, in their real boxes.
    expect(await cardBoxes(page)).toEqual(start);
    const live = page.locator("#panel-arranger-status");

    const handle = page.getByRole("button", { name: "Mover Notas", exact: true });
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(live).toHaveText("Has cogido Notas. Está en la columna 1, fila 8.");
    await page.keyboard.press("ArrowRight");
    await expect(live).toHaveText("Notas, columna 2, fila 8.");
    await page.keyboard.press("ArrowRight");
    // At the right edge the key does nothing more.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await expect(live).toHaveText("Has dejado Notas en la columna 3, fila 8.");
    await expect(handle).toBeFocused();
    const moved = { ...start, notes: "3,8,2,2" };
    expect(await cardBoxes(page)).toEqual(moved);

    await page.getByRole("button", { name: "Listo" }).click();
    await expect(page.getByRole("button", { name: "Organizar" })).toBeFocused();
    expect(await cardBoxes(page)).toEqual(moved);
    await expect(page.getByText("1 cambio en tu semana")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Organizar" })).toBeVisible();
    expect(await cardBoxes(page)).toEqual(moved);

    // To the top left: what was there moves down to make room.
    await page.goto("/es/app");
    await page.getByRole("button", { name: "Organizar" }).click();
    await page.getByRole("button", { name: "Mover Notas", exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Home");
    await expect(live).toHaveText(
      "Notas, columna 1, fila 1. Bajan para hacerle sitio: Agenda, Comidas.",
    );
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Listo" }).click();
    expect(await cardOrder(page)).toEqual(["notes", "agenda", "fuel"]);
    expect(await cardBoxes(page)).toEqual({ notes: "1,1,2,2", agenda: "1,3,4,3", fuel: "1,6,4,4" });
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(() => cardBoxes(page)).toEqual(moved);
  });

  test("Escape puts a held card back, and Cancel leaves without saving", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await page.getByRole("button", { name: "Organizar" }).click();

    await page.getByRole("button", { name: "Mover Notas", exact: true }).focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowUp");
    expect(await cardOrder(page)).toEqual(["notes", "agenda"]);
    await page.keyboard.press("Escape");
    await expect(page.locator("#panel-arranger-status")).toHaveText(
      "Cancelado: todo vuelve a su sitio y Notas a la columna 1, fila 4.",
    );
    // Escape only put the card back: the panel is still being arranged.
    expect(await cardOrder(page)).toEqual(["agenda", "notes"]);
    await expect(page.getByRole("button", { name: "Listo" })).toBeVisible();

    const up = page.getByRole("button", { name: "Subir Notas una fila" });
    await up.click();
    expect(await cardOrder(page)).toEqual(["notes", "agenda"]);
    await up.click();
    await up.click();
    // Notas is on the top row now, so its "up" button is off: the focus moves to its handle.
    await expect(up).toBeDisabled();
    await expect(page.getByRole("button", { name: "Mover Notas", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(await cardOrder(page)).toEqual(["agenda", "notes"]);
    await expect(page.getByText("1 cambio en tu semana")).toHaveCount(0);
  });

  test("adds and removes modules in place, at their real size", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await page.getByRole("button", { name: "Añadir módulo" }).click();
    // Opened to add: the list of modules to bring on has the focus.
    await expect(page.getByRole("button", { name: "Añadir Comidas" })).toBeFocused();
    await page.getByRole("button", { name: "Añadir Comidas" }).click();
    expect(await cardOrder(page)).toEqual(["agenda", "fuel"]);
    await expect(page.getByRole("button", { name: "Mover Comidas", exact: true })).toBeFocused();

    await page.getByRole("button", { name: "Quitar Agenda" }).click();
    expect(await cardOrder(page)).toEqual(["fuel"]);
    await page.getByRole("button", { name: "Listo" }).click();
    // The room Agenda took stays free: nothing moves up to fill it.
    expect(await cardBoxes(page)).toEqual({ fuel: "1,4,4,4" });

    // Taking every module off brings back the welcome.
    await page.getByRole("button", { name: "Organizar" }).click();
    await page.getByRole("button", { name: "Quitar Comidas" }).click();
    await page.getByRole("button", { name: "Listo" }).click();
    await expect(page.getByRole("heading", { name: "¿Qué quieres organizar?" })).toBeVisible();
  });

  test("the last change's receipt leaves, so it never covers the cards", async ({ app: page }) => {
    const receipt = page.getByText(/^\d+ cambios? en tu semana$/);
    await startWith(page, ["Agenda", "Notas"]);
    await page.getByRole("button", { name: "Organizar" }).click();
    // At once, not when its own five seconds are up.
    await expect(receipt).toHaveCount(0, { timeout: 1000 });

    await page.getByRole("button", { name: "Subir Notas una fila" }).click();
    await page.getByRole("button", { name: "Listo" }).click();
    await expect(receipt).toBeVisible();
    await page.getByRole("button", { name: "Añadir módulo" }).click();
    await expect(receipt).toHaveCount(0, { timeout: 1000 });
  });

  test("drags a card with the mouse to any cell, with an outline where it lands", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await page.getByRole("button", { name: "Organizar" }).click();
    const handle = page.getByRole("button", { name: "Mover Notas", exact: true });
    await handle.hover();
    // Measured after the hover, which scrolls the page when the handle is out of reach.
    const grab = (await handle.boundingBox())!;
    const card = (await page.locator("#module-notes").boundingBox())!;
    const agenda = (await page.locator("#module-agenda").boundingBox())!;
    const from = { x: grab.x + grab.width / 2, y: grab.y + grab.height / 2 };
    await page.mouse.down();
    // The card's top left corner to the third column of the first row.
    const third = agenda.x + agenda.width / 2 + 8;
    await page.mouse.move(third + from.x - card.x, agenda.y + from.y - card.y, { steps: 12 });
    await expect(page.locator("[data-landing]")).toHaveCount(1);
    await page.mouse.up();
    expect(await cardBoxes(page)).toEqual({ notes: "3,1,2,2", agenda: "1,3,4,3" });
    await page.getByRole("button", { name: "Listo" }).click();
    expect(await cardOrder(page)).toEqual(["notes", "agenda"]);
    expect(await cardBoxes(page)).toEqual({ notes: "3,1,2,2", agenda: "1,3,4,3" });
  });

  test("a dragged card scrolls the page at its edges only, and never past its end", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await page.getByRole("button", { name: "Organizar" }).click();
    const handle = page.getByRole("button", { name: "Mover Agenda", exact: true });
    await handle.hover();
    const place = () =>
      page.evaluate(() => ({
        at: Math.round(scrollY),
        end: document.documentElement.scrollHeight - innerHeight,
        height: innerHeight,
      }));

    // The middle of the window, with the toolbar still down the page: nothing scrolls.
    await handle.evaluate((node) => {
      scrollBy(0, node.getBoundingClientRect().top - innerHeight * 0.65);
    });
    const box = await handle.boundingBox();
    const x = box!.x + box!.width / 2;
    await page.mouse.move(x, box!.y + box!.height / 2);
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
  });

  test("resizes a card from the keyboard, a cell at a time, as one change", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda", "Hábitos", "Notas"]);
    const start = { agenda: "1,1,4,3", habits: "1,4,2,2", notes: "3,4,2,2" };
    expect(await cardBoxes(page)).toEqual(start);
    await page.getByRole("button", { name: "Organizar" }).click();
    const live = page.locator("#panel-arranger-status");

    const corner = page.getByRole("button", { name: /^Cambiar el tamaño de Hábitos/ });
    await corner.focus();
    await page.keyboard.press("ArrowRight");
    await expect(live).toHaveText(
      "Hábitos, 3 columnas por 2 filas. Bajan para hacerle sitio: Notas.",
    );
    await expect(corner).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(live).toHaveText(/^Hábitos, 4 columnas por 2 filas\./);
    // Wider than the grid is not a size.
    await page.keyboard.press("ArrowRight");
    await expect(live).toHaveText(
      "Hábitos no tiene un tamaño más en esa dirección: sigue en 4 columnas por 2 filas.",
    );
    // Shift and the arrows do the same on a card's handle.
    await page.getByRole("button", { name: "Mover Agenda", exact: true }).focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(live).toHaveText("Agenda, 3 columnas por 3 filas.");
    await expect(page.getByRole("button", { name: "Mover Agenda", exact: true })).toBeFocused();
    const resized = { agenda: "1,1,3,3", habits: "1,4,4,2", notes: "3,6,2,2" };
    expect(await cardBoxes(page)).toEqual(resized);

    await page.getByRole("button", { name: "Listo" }).click();
    await expect(page.getByText("2 cambios en tu semana")).toBeVisible();
    await expect(page.getByText("Hábitos, a 4 × 2 celdas")).toBeVisible();
    expect(await cardBoxes(page)).toEqual(resized);
    await page.reload();
    await expect(page.getByRole("button", { name: "Organizar" })).toBeVisible();
    expect(await cardBoxes(page)).toEqual(resized);

    await page.goto("/es/app");
    await page.getByRole("button", { name: "Organizar" }).click();
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(await cardBoxes(page)).toEqual(resized);
  });

  test("pulls a card's corner to a bigger size, and Escape puts it back", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Hábitos", "Notas"]);
    await page.getByRole("button", { name: "Organizar" }).click();
    const corner = page.getByRole("button", { name: /^Cambiar el tamaño de Hábitos/ });
    const pull = async () => {
      await corner.hover();
      // Measured after the hover, which scrolls the page when the corner is out of reach.
      const grab = (await corner.boundingBox())!;
      const notes = (await page.locator("#module-notes").boundingBox())!;
      await page.mouse.down();
      // The corner to the right edge of Notes: four columns.
      await page.mouse.move(notes.x + notes.width + 10, grab.y + grab.height / 2, { steps: 10 });
    };

    await pull();
    expect((await cardBoxes(page)).habits).toBe("1,4,4,2");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await cardBoxes(page)).toEqual({
      agenda: "1,1,4,3",
      habits: "1,4,2,2",
      notes: "3,4,2,2",
    });

    await pull();
    await page.mouse.up();
    await page.getByRole("button", { name: "Listo" }).click();
    expect(await cardBoxes(page)).toEqual({
      agenda: "1,1,4,3",
      habits: "1,4,4,2",
      notes: "3,6,2,2",
    });
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect
      .poll(() => cardBoxes(page))
      .toEqual({ agenda: "1,1,4,3", habits: "1,4,2,2", notes: "3,4,2,2" });

    // A card in the right column pulled to the grid's edge grows to the left as well.
    await page.getByRole("button", { name: "Organizar" }).click();
    const right = page.getByRole("button", { name: /^Cambiar el tamaño de Notas/ });
    await right.hover();
    const grab = (await right.boundingBox())!;
    const agenda = (await page.locator("#module-agenda").boundingBox())!;
    await page.mouse.down();
    // Past the grid's edge, as far as the window goes.
    const edge = Math.min(agenda.x + agenda.width + 24, page.viewportSize()!.width - 1);
    await page.mouse.move(edge, grab.y + grab.height / 2, { steps: 10 });
    await page.mouse.up();
    expect((await cardBoxes(page)).notes).toBe("1,4,4,2");
  });
});
