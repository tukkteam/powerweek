import type { Page } from "@playwright/test";
import { expect, startWith, test, touchOn } from "./session";

/** Where the dialog on top is on the screen; null when none is open. */
const dialogAt = (page: Page) =>
  page.evaluate(() => {
    const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
    if (!dialog) return null;
    const { top, width } = dialog.getBoundingClientRect();
    return { top, width, pulled: dialog.hasAttribute("data-pulled") };
  });

/** The same, once it has arrived and stopped. */
async function atRest(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await dialogAt(page));
      const still = now !== "null" && now === last;
      last = now;
      return still;
    })
    .toBe(true);
  return (await dialogAt(page))!;
}

/** A quick, short pull down: 64 pixels at a pixel per millisecond, however slow the machine. */
async function flick(page: Page, touch: Awaited<ReturnType<typeof touchOn>>, x: number, y: number) {
  const start = Date.now();
  await touch("touchStart", x, y, start);
  for (const far of [16, 32, 48, 64]) {
    await page.waitForTimeout(16);
    await touch("touchMove", x, y + far, start + far);
  }
  await touch("touchEnd", 0, 0, start + 72);
}

async function addToAgenda(page: Page, title: string) {
  await page.getByRole("button", { name: "Añadir a Agenda" }).click();
  await page.getByRole("dialog").getByRole("textbox").first().fill(title);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const wholeAgenda = (page: Page) => page.getByRole("button", { name: "Abrir Agenda entero" });

const middleOf = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** Presses a place on the screen the moment the open dialog is on its way out. */
const pressAsItLeaves = (page: Page, { x, y }: { x: number; y: number }) =>
  page.evaluate(
    ([x, y]) =>
      new Promise<void>((done) => {
        const look = () => {
          if (!document.querySelector("dialog[data-closing]")) return requestAnimationFrame(look);
          const click = { bubbles: true, cancelable: true, clientX: x, clientY: y };
          document.elementFromPoint(x!, y!)!.dispatchEvent(new MouseEvent("click", click));
          done();
        };
        look();
      }),
    [x, y],
  );

test.describe("a finger on a dialog", () => {
  test.skip(({ isMobile }) => !isMobile, "touch only");

  test("pulls it along, and it comes home or leaves", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    const touch = await touchOn(page);
    await wholeAgenda(page).tap();
    const home = await atRest(page);

    // The page behind stays where it is, whichever way there is more of it to scroll.
    const { width, height } = page.viewportSize()!;
    const scrolled = () => page.evaluate(() => scrollY);
    const was = await scrolled();
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
    ).toBeGreaterThan(100);
    for (const [from, step] of [
      [height - 12, -20],
      [12, 20],
    ] as const) {
      await touch("touchStart", width / 2, from);
      for (let i = 1; i <= 10; i += 1) await touch("touchMove", width / 2, from + i * step);
      await touch("touchEnd");
    }
    await page.waitForTimeout(300);
    expect(await scrolled()).toBe(was);
    expect(await dialogAt(page)).toEqual(home);

    // It goes with the finger, pixel for pixel, down and back up. (The browser may keep the
    // first pixels of a touch to itself, so the first moves only take hold of it.)
    const [x, y] = [120, home.top + 30];
    await touch("touchStart", x, y);
    for (const far of [10, 20]) await touch("touchMove", x, y + far);
    const apart: number[] = [];
    for (const far of [35, 50, 70, 90, 60, 30]) {
      await touch("touchMove", x, y + far);
      apart.push((await dialogAt(page))!.top - far);
    }
    expect(Math.max(...apart) - Math.min(...apart)).toBeLessThan(1);
    expect((await dialogAt(page))!.pulled).toBe(true);

    // Let go of near its place, and still: it goes back to it.
    await page.waitForTimeout(150);
    await touch("touchEnd");
    await expect.poll(() => dialogAt(page)).toEqual(home);

    // A second finger is not a pull: it lets go of it.
    await touch("touchStart", x, y);
    for (const far of [10, 20, 60, 90]) await touch("touchMove", x, y + far);
    expect((await dialogAt(page))!.top).toBeGreaterThan(home.top + 40);
    await touch("touchStart", x, y + 90, undefined, { x: x + 90, y: y + 90 });
    await expect.poll(() => dialogAt(page)).toEqual(home);
    await touch("touchEnd");

    // Thrown, though not far: it leaves, and the focus goes back to what opened it.
    await flick(page, touch, x, y);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(wholeAgenda(page)).toBeFocused();
  });

  test("does not take away what was written in it", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    const touch = await touchOn(page);
    await page.getByRole("button", { name: "Añadir a Agenda" }).tap();
    const title = page.getByRole("dialog").getByRole("textbox").first();
    await title.fill("Dentista");
    const home = await atRest(page);

    // It gives way less and less, and comes back.
    const [x, y] = [120, home.top + 30];
    await touch("touchStart", x, y);
    for (let i = 1; i <= 10; i += 1) await touch("touchMove", x, y + i * 30);
    const followed = (await dialogAt(page))!.top - home.top;
    expect(followed).toBeGreaterThan(20);
    expect(followed).toBeLessThan(110);
    await touch("touchEnd");
    await expect.poll(() => dialogAt(page)).toEqual(home);

    // Nor does a tap outside.
    await page.touchscreen.tap(x, 8);
    await page.waitForTimeout(400);
    await expect(title).toHaveValue("Dentista");

    // Back as it was there is nothing to lose, and the tap closes it.
    await title.fill("");
    await page.touchscreen.tap(x, 8);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("presses what is under it while the dialog is still coming home", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    const touch = await touchOn(page);
    await page.getByRole("button", { name: "Añadir a Agenda" }).tap();
    await page.getByRole("dialog").getByRole("textbox").first().fill("Dentista");
    const home = await atRest(page);
    const save = middleOf((await page.getByRole("button", { name: "Guardar" }).boundingBox())!);
    await touch("touchStart", 120, home.top + 30);
    for (let i = 1; i <= 10; i += 1) await touch("touchMove", 120, home.top + 30 + i * 30);
    expect((await dialogAt(page))!.pulled).toBe(true);
    await touch("touchEnd");
    // Near enough to press the button where it is going to be, and still on its way.
    await page.waitForFunction(() => {
      const dialog = document.querySelector<HTMLElement>("dialog[open]")!;
      const away = parseFloat(dialog.style.translate.split(" ")[1] ?? "0");
      return Math.abs(away) < 8;
    });
    await page.touchscreen.tap(save.x, save.y);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Editar «Dentista»" })).toBeVisible();
  });

  test("scrolls what is inside before it pulls", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    const touch = await touchOn(page);
    // A window so low that the editor does not fit in it.
    await page.setViewportSize({ width: 412, height: 360 });
    await page.getByRole("button", { name: "Añadir a Agenda" }).tap();
    const home = await atRest(page);
    const scrolled = () =>
      page.evaluate(() => Math.round(document.querySelector("dialog[open]")!.scrollTop));
    const slide = async (from: number, by: number) => {
      await touch("touchStart", 60, from);
      const seen: (boolean | undefined)[] = [];
      for (let i = 1; i <= 8; i += 1) {
        await touch("touchMove", 60, from + (by * i) / 8);
        await page.waitForTimeout(16);
        seen.push((await dialogAt(page))?.pulled);
      }
      await page.waitForTimeout(150);
      await touch("touchEnd");
      return seen;
    };
    await slide(300, -200);
    await expect.poll(scrolled).toBeGreaterThan(40);
    const down = await scrolled();
    // Down again: the finger brings back what was scrolled, and the dialog stays.
    expect(await slide(80, 60)).not.toContain(true);
    await expect.poll(scrolled).toBeLessThan(down);
    expect((await dialogAt(page))!.top).toBeCloseTo(home.top, 0);
  });

  test("is left to the browser when it is not pulling", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    const touch = await touchOn(page);
    await wholeAgenda(page).tap();
    const home = await atRest(page);
    const [x, y] = [120, home.top + 30];

    // A press drifts a little, and Safari gives it up at the first move it is told not to follow.
    const told = await page.evaluate(
      ([x, y]) => {
        const on = document.elementFromPoint(x!, y!)!;
        const send = (type: string, down: number) => {
          const at = { identifier: 1, target: on, clientX: x!, clientY: y! + down };
          const touches = type === "touchend" ? [] : [new Touch(at)];
          const event = new TouchEvent(type, {
            touches,
            changedTouches: [new Touch(at)],
            bubbles: true,
            cancelable: true,
          });
          on.dispatchEvent(event);
          return event.defaultPrevented;
        };
        send("touchstart", 0);
        return [send("touchmove", 0.4), send("touchmove", 9), send("touchend", 9)];
      },
      [x, y],
    );
    expect(told).toEqual([false, false, false]);

    // Not far enough to take it away on any day: with nothing in it, on a Sunday, it is short.
    const pull = async () => {
      await touch("touchStart", x, y);
      for (const far of [10, 20, 30, 40]) await touch("touchMove", x, y + far);
      const { pulled } = (await dialogAt(page))!;
      await page.waitForTimeout(150);
      await touch("touchEnd");
      return pulled;
    };
    // Text that is selected in it is dragged on, not away.
    await page.evaluate(() => {
      const text = document.querySelector("dialog[open] h2, dialog[open] h3, dialog[open] p");
      getSelection()!.selectAllChildren(text!);
    });
    expect(await pull()).toBe(false);
    await page.evaluate(() => getSelection()!.removeAllRanges());

    // Zoomed in, a finger moves the view.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBe(2);
    expect(await pull()).toBe(false);
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
    await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBe(1);

    expect(await pull()).toBe(true);
    await expect.poll(() => dialogAt(page)).toEqual(home);
  });

  test("sends the week's peek back into its box", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await addToAgenda(page, "Dentista");
    await page.getByRole("link", { name: "Semana", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tu semana" })).toBeVisible();
    const touch = await touchOn(page);
    const cell = page.getByRole("button", { name: /^Agenda del / }).first();
    // A trial waits until it is still and on screen, and does not press it.
    await cell.tap({ trial: true });
    const box = (await cell.boundingBox())!;
    await touch("touchStart", box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("dialog")).toBeVisible();
    await touch("touchEnd");
    const home = await atRest(page);
    await flick(page, touch, 120, home.top + 24);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(cell).toBeFocused();
    await expect(page).toHaveURL(/\/app\/week$/);
  });
});

test("an editor opened inside a whole module goes back into the row pressed", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda"]);
  for (const title of ["Dentista", "Compra", "Correr"]) await addToAgenda(page, title);
  await wholeAgenda(page).click();
  await atRest(page);
  const row = page
    .getByRole("dialog")
    .getByRole("button", { name: /^Editar «/ })
    .first();
  const from = middleOf((await row.boundingBox())!);
  await row.click();
  const editor = page.getByRole("dialog", { name: "Editar actividad" });
  await atRest(page);
  const home = middleOf((await editor.boundingBox())!);
  // It is not where a dialog that came from nowhere goes: a little below its own place.
  expect(Math.hypot(from.x - home.x, from.y - home.y - 32)).toBeGreaterThan(50);
  // Where it is drawn last.
  await editor.evaluate((dialog) => {
    const see = () => {
      const { x, y, width, height } = dialog.getBoundingClientRect();
      if (width > 0) Object.assign(window, { last: { x: x + width / 2, y: y + height / 2 } });
    };
    new MutationObserver(see).observe(dialog, { attributes: true, attributeFilter: ["style"] });
  });
  await editor.getByRole("button", { name: "Cerrar" }).click();
  await expect(editor).toHaveCount(0);
  const last = await page.evaluate(
    () => (window as unknown as { last: { x: number; y: number } }).last,
  );
  expect(Math.hypot(last.x - from.x, last.y - from.y)).toBeLessThan(25);
  await expect(row).toBeFocused();
});

test("a dialog goes back to what opened it when only the click told of it", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda"]);
  // As from a finger that lands beside the button, or from a screen reader.
  await wholeAgenda(page).dispatchEvent("click");
  await atRest(page);
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(wholeAgenda(page)).toBeFocused();
});

test("a dialog on its way out turns round when what opened it is pressed", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda"]);
  const opener = middleOf((await wholeAgenda(page).boundingBox())!);
  await wholeAgenda(page).click();
  const home = await atRest(page);
  const pressed = pressAsItLeaves(page, opener);
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await pressed;
  await expect.poll(() => dialogAt(page)).toEqual(home);
  // For good: the way out it had begun does not close it later.
  await page.waitForTimeout(400);
  expect(await dialogAt(page)).toEqual(home);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a dialog does not come back once what it was for is done", async ({ app: page }) => {
  await startWith(page, ["Agenda"]);

  // Saved, and the button to add pressed at once.
  const add = page.getByRole("button", { name: "Añadir a Agenda" });
  const at = middleOf((await add.boundingBox())!);
  await add.click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Dentista");
  let pressed = pressAsItLeaves(page, at);
  await page.getByRole("button", { name: "Guardar" }).click();
  await pressed;
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar «Dentista»" })).toHaveCount(1);

  // A module chosen, and the button under the list pressed at once.
  const more = page.getByRole("button", { name: "Añadir módulo" });
  await more.click();
  const under = middleOf((await more.boundingBox())!);
  pressed = pressAsItLeaves(page, under);
  await page.getByRole("dialog").getByRole("button", { name: "Añadir Notas" }).click();
  await pressed;
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#module-notes")).toBeVisible();
});

test("a press outside closes a dialog that has arrived with nothing written", async ({
  app: page,
}) => {
  await startWith(page, ["Comidas"]);
  const dialog = page.getByRole("dialog");
  const outside = () => page.mouse.click(8, 8);

  // The second press of a double click on what opened it is not one, nor one on what is there.
  await page.getByRole("button", { name: "Añadir a Comidas" }).dblclick();
  await atRest(page);
  await expect(dialog).toHaveAccessibleName("Nueva comida");

  // Its form changes for another one, which is as it came too.
  await dialog.getByRole("button", { name: /opciones/ }).click();
  await expect(dialog.getByRole("textbox")).toHaveCount(1);
  await outside();
  await expect(dialog).toHaveCount(0);
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("a dialog fades, and nothing grows or slides", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await page.evaluate(() => {
      const boxes = new Set<string>();
      const fades = new Set<number>();
      const look = () => {
        const dialog = document.querySelector("dialog[open]");
        if (dialog) {
          const { x, y, width } = dialog.getBoundingClientRect();
          boxes.add([x, y, width].map(Math.round).join());
          for (const animation of dialog.getAnimations())
            fades.add(Number(animation.effect?.getTiming().duration));
        }
        requestAnimationFrame(look);
      };
      look();
      Object.assign(window, { seen: () => ({ boxes: [...boxes], fades: [...fades] }) });
    });
    await wholeAgenda(page).click();
    await atRest(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const seen = await page.evaluate(() =>
      (window as unknown as { seen: () => { boxes: string[]; fades: number[] } }).seen(),
    );
    expect(seen.boxes).toHaveLength(1);
    expect(seen.fades.length).toBeGreaterThan(0);
    expect(Math.max(...seen.fades)).toBeLessThanOrEqual(150);
  });
});
