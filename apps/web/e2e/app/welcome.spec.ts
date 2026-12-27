import type { Page } from "@playwright/test";
import {
  atRest,
  cardOrder,
  choose,
  expect,
  handOn,
  inHand,
  startWith,
  test,
  touchOn,
} from "./session";

/** The modules on the desk, in the order of the page: what a screen reader goes through. */
const pageOrder = (page: Page) =>
  page.locator("li:has(> * [aria-pressed]) .type-heading").allTextContents();

/** The same, in the order they are drawn. */
const deskOrder = (page: Page) =>
  page.locator("li:has(> * [aria-pressed])").evaluateAll((tiles) =>
    tiles
      .map((tile) => tile as HTMLElement)
      .sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)
      .map((tile) => tile.querySelector(".type-heading")!.textContent),
  );
const status = (page: Page) => page.locator("#desk-status");
const gripOf = (page: Page, name: string) =>
  page.getByRole("button", { name: `Mover ${name}`, exact: true });
const tileOf = (page: Page, name: string) => page.locator("li", { has: gripOf(page, name) });

/** The middle of a tile, where there is nothing to press, once it is in its place. */
async function middleOf(page: Page, name: string) {
  await atRest(page);
  const { x, y, width, height } = (await tileOf(page, name).boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
}

test.describe("a new account", () => {
  test("chooses its modules on the welcome desk and finds them after a reload", async ({
    app: page,
  }) => {
    await startWith(page, ["Notas", "Agenda"]);
    expect(await cardOrder(page)).toEqual(["notes", "agenda"]);
    await expect(page.locator('[data-receipt="panel"]')).toHaveText(/^2 módulos en pantalla/);

    await page.reload();
    await expect(page.getByRole("list", { name: "En tu pantalla" })).toBeVisible();
    expect(await cardOrder(page)).toEqual(["notes", "agenda"]);
  });

  test("puts its tiles in order by hand", async ({ app: page, isMobile }) => {
    await choose(page, ["Agenda", "Comidas", "Notas"]);
    const hand = await handOn(page, isMobile);
    await page.evaluate(() => scrollTo(0, 0));
    const [first, last] = [await middleOf(page, "Agenda"), await middleOf(page, "Notas")];

    // The others make room while it is still in the hand.
    await hand.pick(first.x, first.y);
    await expect(status(page)).toHaveText("Has cogido Agenda. Está en la posición 1 de 3.");
    await hand.carry(last.x, last.y);
    await expect(status(page)).toHaveText("Agenda, posición 3 de 3.");
    expect(await deskOrder(page)).toEqual(["Comidas", "Notas", "Agenda"]);
    expect(await pageOrder(page)).toEqual(["Agenda", "Comidas", "Notas"]);
    // Escape puts it back, and then letting go does nothing.
    await page.keyboard.press("Escape");
    await expect(status(page)).toHaveText(/^Cancelado: .* Agenda a la posición 1 de 3\.$/);
    expect(await deskOrder(page)).toEqual(["Agenda", "Comidas", "Notas"]);
    await hand.release();

    await atRest(page);
    await hand.pick(first.x, first.y);
    await hand.carry(last.x, last.y);
    await hand.release();
    await expect(status(page)).toHaveText("Has dejado Agenda en la posición 3 de 3.");
    expect(await pageOrder(page)).toEqual(["Comidas", "Notas", "Agenda"]);
    expect(await inHand(page)).toBe(false);
    // What is pressed next is pressed, however soon.
    await page.getByRole("button", { name: "Empezar" }).click();
    await expect(page.getByRole("list", { name: "En tu pantalla" })).toBeVisible();
    expect(await cardOrder(page)).toEqual(["fuel", "notes", "agenda"]);
  });

  test("lets a finger scroll over the tiles, and lifts one by resting on it", async ({
    app: page,
    isMobile,
  }) => {
    test.skip(!isMobile, "touch only");
    await choose(page, ["Agenda", "Comidas", "Entreno", "Notas", "Hábitos"]);
    const touch = await touchOn(page);
    const scrolled = () => page.evaluate(() => scrollY);
    const all = await deskOrder(page);
    const { width, height } = page.viewportSize()!;

    await page.evaluate(() => scrollTo(0, 0));
    const { x, y } = await middleOf(page, "Entreno");
    await touch("touchStart", x, y);
    for (let i = 1; i <= 10; i += 1) {
      await touch("touchMove", x, y - i * 20);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd");
    await expect.poll(scrolled).toBeGreaterThan(60);
    expect(await inHand(page)).toBe(false);
    expect(await deskOrder(page)).toEqual(all);

    // In hand, the page scrolls only at its edges.
    await page.waitForTimeout(600);
    await page.evaluate(() => scrollTo(0, 0));
    const hand = await handOn(page, isMobile);
    const from = await middleOf(page, "Agenda");
    await hand.pick(from.x, from.y);
    await hand.carry(width / 2, height / 2);
    expect(await scrolled()).toBe(0);
    await hand.carry(width / 2, height - 60);
    await expect.poll(scrolled).toBeGreaterThan(60);
    await hand.release();
    expect(await deskOrder(page)).not.toEqual(all);

    // The grip needs no resting: it is there to be dragged.
    await page.evaluate(() => scrollTo(0, 0));
    await atRest(page);
    const grip = (await gripOf(page, "Notas").boundingBox())!;
    await hand.press(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await hand.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 30);
    expect(await inHand(page)).toBe(true);
    await hand.release();
  });

  test("picks a tile up with a press on its grip, and puts it down with another", async ({
    app: page,
    isMobile,
  }) => {
    await choose(page, ["Agenda", "Notas"]);
    await page.evaluate(() => scrollTo(0, 0));
    const grip = gripOf(page, "Agenda");
    await atRest(page);
    const { x, y, width, height } = (await grip.boundingBox())!;
    const middle = [x + width / 2, y + height / 2] as const;
    // The tiles never stop wobbling, so it is pressed where it is.
    const press = () => (isMobile ? page.touchscreen.tap(...middle) : page.mouse.click(...middle));

    await press();
    await expect(grip).toHaveAttribute("aria-pressed", "true");
    await expect(grip).toBeFocused();
    await press();
    await expect(grip).toHaveAttribute("aria-pressed", "false");
    await expect(status(page)).toHaveText("Has dejado Agenda en la posición 1 de 2.");

    // The press itself leaves the focus where it is. Safari would take it from the grip, and what
    // the keys hold is put down when they go elsewhere: the click would then pick it up again.
    const later = page.getByRole("button", { name: "Mover Agenda después" });
    await later.focus();
    await page.mouse.move(...middle);
    await page.mouse.down();
    await expect(later).toBeFocused();
    await page.mouse.up();
    await expect(grip).toBeFocused();
  });

  test("puts its tiles in order from the keyboard, and hears where each one goes", async ({
    app: page,
  }) => {
    await choose(page, ["Agenda", "Comidas", "Notas"]);
    const grip = gripOf(page, "Agenda");
    await grip.focus();
    // Nothing is in hand yet: the arrows are the page's.
    await page.keyboard.press("ArrowRight");
    expect(await deskOrder(page)).toEqual(["Agenda", "Comidas", "Notas"]);

    await page.keyboard.press("Space");
    await expect(grip).toHaveAttribute("aria-pressed", "true");
    await expect(status(page)).toHaveText("Has cogido Agenda. Está en la posición 1 de 3.");
    await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Agenda, posición 2 de 3.");
    await page.keyboard.press("End");
    await expect(status(page)).toHaveText("Agenda, posición 3 de 3.");
    await page.keyboard.press("Escape");
    await expect(status(page)).toHaveText(/^Cancelado: .* Agenda a la posición 1 de 3\.$/);
    expect(await deskOrder(page)).toEqual(["Agenda", "Comidas", "Notas"]);
    await expect(grip).toBeFocused();

    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText("Has dejado Agenda en la posición 2 de 3.");
    await expect(grip).toHaveAttribute("aria-pressed", "false");
    await expect(grip).toBeFocused();
    expect(await deskOrder(page)).toEqual(["Comidas", "Agenda", "Notas"]);
    expect(await inHand(page)).toBe(false);

    // Held down, the key picks it up once.
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(grip).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");

    // Leaving it is letting go of it.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Home");
    await page.keyboard.press("Tab");
    await expect(status(page)).toHaveText("Has dejado Agenda en la posición 1 de 3.");

    // The buttons beside it do the same a place at a time, and keep the focus.
    const later = page.getByRole("button", { name: "Mover Agenda después" });
    await later.focus();
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText("Agenda, posición 2 de 3.");
    await expect(later).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText("Agenda, posición 3 de 3.");
    // It can go no further that way.
    await expect(later).toBeDisabled();
    await expect(grip).toBeFocused();
  });

  test("hears the same in English", async ({ app: page }) => {
    await page.goto("/en/app");
    await page.getByRole("button", { name: "Add Agenda" }).click();
    await page.getByRole("button", { name: "Add Notes" }).click();
    await page.getByRole("button", { name: "Move Agenda", exact: true }).focus();
    await page.keyboard.press("Space");
    await expect(status(page)).toHaveText("Picked up Agenda. It is at position 1 of 2.");
    await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Agenda, position 2 of 2.");
    await page.keyboard.press("Space");
    await expect(status(page)).toHaveText("Dropped Agenda at position 2 of 2.");
  });
});
