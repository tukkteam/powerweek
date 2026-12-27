import { expect, test as base, type Page } from "@playwright/test";

/**
 * Tests of the signed-in app. Each test starts a new anonymous account, the way anyone tries
 * PowerWeek, and deletes it when it ends, so the database is left as it was found. They need a
 * real Supabase with the migrations applied: CI starts a local one (`supabase start`); see
 * docs/development.md to run them on your machine.
 */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, provide) => {
    await page.goto("/es/login");
    await page.getByRole("button", { name: "Empezar sin cuenta" }).click();
    await expect(page).toHaveURL(/\/es\/app$/);
    await provide(page);
    await deleteAccount(page);
  },
});

export { expect };

async function deleteAccount(page: Page) {
  await page.goto("/es/app/settings");
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  await page.getByRole("button", { name: "Sí, borrar todo" }).click();
  await expect(page).toHaveURL(/\/es$/);
}

/** On the welcome desk of a new account, choose these modules, in this order. */
export async function choose(page: Page, names: string[]) {
  await expect(page.getByRole("heading", { name: "¿Qué quieres organizar?" })).toBeVisible();
  for (const name of names) await page.getByRole("button", { name: `Añadir ${name}` }).click();
}

/** From the welcome desk of a new account, put these modules on screen, in this order. */
export async function startWith(page: Page, names: string[]) {
  await choose(page, names);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByRole("list", { name: "En tu pantalla" })).toBeVisible();
  // The receipt comes once the plan is saved.
  await expect(page.locator('[data-receipt="panel"]')).toBeVisible();
}

/** A card's frame: what the keyboard holds it by. */
export const frameOf = (page: Page, name: string) =>
  page.getByRole("button", { name: `Mover ${name}`, exact: true });

/** Resize a module's card with the keyboard: so many cells wider and taller. */
export async function resizeCard(page: Page, name: string, wider: number, taller: number) {
  const frame = frameOf(page, name);
  await frame.focus();
  await page.keyboard.press("Enter");
  await expect(frame).toHaveAttribute("aria-pressed", "true");
  const press = async (key: string, times: number) => {
    for (let i = 0; i < times; i += 1) await page.keyboard.press(`Shift+${key}`);
  };
  await press(wider < 0 ? "ArrowLeft" : "ArrowRight", Math.abs(wider));
  await press(taller < 0 ? "ArrowUp" : "ArrowDown", Math.abs(taller));
  await page.keyboard.press("Enter");
  await expect(frame).toHaveAttribute("aria-pressed", "false");
}

/** The modules on the Today screen, in the order their cards are drawn. */
export function cardOrder(page: Page): Promise<string[]> {
  return page
    .locator('[id^="module-"]')
    .evaluateAll((cards) => cards.map((card) => card.id.replace("module-", "")));
}

/** Each module's box on the Today grid, as "column,row,width,height", counted from 1. */
export function cardBoxes(page: Page): Promise<Record<string, string>> {
  return page.locator('[id^="module-"]').evaluateAll((cards) =>
    Object.fromEntries(
      cards.map((card) => {
        // The card sits in a list item that holds its box.
        const style = getComputedStyle(card.closest("li") ?? card);
        const span = (end: string) => Number(end.replace("span ", ""));
        const box = [
          Number(style.gridColumnStart),
          Number(style.gridRowStart),
          span(style.gridColumnEnd),
          span(style.gridRowEnd),
        ];
        return [card.id.replace("module-", ""), box.join(",")];
      }),
    ),
  );
}

/**
 * A finger on the screen, through the browser's own input: it presses and scrolls as a real one
 * does. `at` says when it happened, in milliseconds, for a gesture that goes by speed; `others`
 * are more fingers.
 */
export async function touchOn(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (
    type: "touchStart" | "touchMove" | "touchEnd",
    x = 0,
    y = 0,
    at?: number,
    ...others: { x: number; y: number }[]
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }, ...others],
      ...(at === undefined ? {} : { timestamp: at / 1000 }),
    });
}

/** Whether something is raised in the hand (components/app/use-drag.ts). */
export const inHand = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .some((one) => one.id === "pw-drag-rise" && one.effect?.getTiming().fill === "forwards"),
  );

/** Waits until everything let go of, or pushed aside, is in its place. */
export const atRest = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => document.getAnimations().some((one) => one.constructor === Animation)),
    )
    .toBe(false);

/**
 * What drags things on this device: a finger, which rests on a thing until it lifts, or a mouse,
 * which lifts it as it starts to move. `at` is when it happened, in milliseconds, as in `touchOn`:
 * how fast a hand goes must not depend on how fast the machine is.
 */
export async function handOn(page: Page, isMobile: boolean) {
  const touch = await touchOn(page);
  const cdp = await page.context().newCDPSession(page);
  const mouse = (
    type: "mousePressed" | "mouseMoved" | "mouseReleased",
    x: number,
    y: number,
    at?: number,
  ) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      ...(at === undefined ? {} : { timestamp: at / 1000 }),
    });
  const last = { x: 0, y: 0 };
  const hand = {
    async press(x: number, y: number, at?: number) {
      Object.assign(last, { x, y });
      await (isMobile ? touch("touchStart", x, y, at) : mouse("mousePressed", x, y, at));
    },
    async move(x: number, y: number, at?: number) {
      Object.assign(last, { x, y });
      await (isMobile ? touch("touchMove", x, y, at) : mouse("mouseMoved", x, y, at));
    },
    async release(at?: number) {
      await (isMobile ? touch("touchEnd", 0, 0, at) : mouse("mouseReleased", last.x, last.y, at));
    },
    /** Presses on a thing until it is in the hand. */
    async pick(x: number, y: number) {
      await hand.press(x, y);
      if (!isMobile) await hand.move(x + 7, y);
      await expect.poll(() => inHand(page)).toBe(true);
    },
    /** In a few steps, as a hand moves. */
    async carry(x: number, y: number) {
      const from = { ...last };
      for (let i = 1; i <= 8; i += 1)
        await hand.move(from.x + ((x - from.x) * i) / 8, from.y + ((y - from.y) * i) / 8);
    },
  };
  return hand;
}
