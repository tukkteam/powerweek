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

test("an editor opened inside a whole module grows out of the row pressed", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda"]);
  await addToAgenda(page, "Dentista");
  await wholeAgenda(page).click();
  const row = page.getByRole("dialog").getByRole("button", { name: "Editar «Dentista»" });
  await atRest(page);
  const from = (await row.boundingBox())!;
  // The middle of the editor, the first time it is drawn.
  const first = page.evaluate(
    () =>
      new Promise<number>((done) => {
        const look = () => {
          const box = document.querySelector("dialog[open] dialog[open]")?.getBoundingClientRect();
          if (box) done(box.x + box.width / 2);
          else requestAnimationFrame(look);
        };
        look();
      }),
  );
  await row.click();
  expect(Math.abs((await first) - (from.x + from.width / 2))).toBeLessThan(40);

  const editor = page.getByRole("dialog", { name: "Editar actividad" });
  await editor.getByRole("button", { name: "Cerrar" }).click();
  await expect(editor).toHaveCount(0);
  await expect(row).toBeFocused();
});

test("a dialog on its way out turns round when what opened it is pressed", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda"]);
  const opener = (await wholeAgenda(page).boundingBox())!;
  await wholeAgenda(page).click();
  const home = await atRest(page);
  await page.evaluate(
    ([x, y]) =>
      new Promise<void>((done) => {
        document.querySelector<HTMLElement>('dialog[open] [aria-label="Cerrar"]')!.click();
        setTimeout(() => {
          const click = { bubbles: true, cancelable: true, clientX: x, clientY: y };
          document.elementFromPoint(x!, y!)!.dispatchEvent(new MouseEvent("click", click));
          done();
        }, 80);
      }),
    [opener.x + opener.width / 2, opener.y + opener.height / 2],
  );
  await expect.poll(() => dialogAt(page)).toEqual(home);
  // For good: the way out it had begun does not close it later.
  await page.waitForTimeout(400);
  expect(await dialogAt(page)).toEqual(home);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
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
