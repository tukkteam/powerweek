import type { Page } from "@playwright/test";
import { atRest, cardBoxes, expect, frameOf, handOn, inHand, startWith, test } from "./session";

/*
 * How things feel when they are moved by hand (components/app/use-drag.ts), on the panel. What is
 * checked are the frames the browser is told to play, not how many of them it had time for.
 */

const card = (page: Page, module: string) => page.locator(`li:has(> * #module-${module})`);

/** Where a card is drawn, in the window. */
const drawn = (page: Page, module: string) =>
  card(page, module).evaluate((node) => {
    const { left, top, width } = node.getBoundingClientRect();
    return { left, top, width };
  });

/** An empty part of a card, at the top of it, wherever it is drawn now. */
async function emptySpot(page: Page, module: string) {
  const { left, top, width } = await drawn(page, module);
  return { x: left + width / 2, y: top + 7 };
}

/** Agenda, and Notas under it, both to be seen and at rest. */
async function twoCards(page: Page) {
  await startWith(page, ["Agenda", "Notas"]);
  await page.locator("#module-notes").scrollIntoViewIfNeeded();
  await atRest(page);
}

/** The way a card is going, frame by frame, in pixels from its place; empty when it is not. */
const wayOf = (page: Page, module: string) =>
  card(page, module).evaluate((node) =>
    node
      .getAnimations()
      .flatMap((one) => (one.effect as KeyframeEffect).getKeyframes())
      .map(({ transform }) => new DOMMatrix(String(transform)))
      .map(({ e, f }) => ({ x: e, y: f })),
  );

/** Everything on its way hangs in the air, or goes on: a hand can then catch it for certain. */
async function pace(page: Page, playbackRate: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate });
}
const HANGING = 0.0001;

test.describe("a card moved by hand", () => {
  test("rises, follows the hand, and goes home at the speed it was let go of", async ({
    app: page,
    isMobile,
  }) => {
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const { x, y } = await emptySpot(page, "notes");
    const home = await drawn(page, "notes");
    const scale = () =>
      card(page, "notes").evaluate((node) => getComputedStyle(node.firstElementChild!).scale);
    expect(await scale()).toBe("none");

    await hand.pick(x, y);
    await expect.poll(scale).toBe("1.02");
    // From where it is: what told this from a click is not made up for in one jump.
    const raised = await card(page, "notes").evaluate(
      (node) => new DOMMatrix(node.style.transform).e,
    );
    expect(Math.abs(raised)).toBeLessThanOrEqual(2);
    await pace(page, HANGING);
    // Less than half a column, so that its place is still the one it had.
    const start = Date.now();
    for (const far of [10, 20, 30, 40]) await hand.move(x + far, y, start + far);
    // Pixel for pixel, but for the few that told a drag from a click.
    const gone = async () => (await drawn(page, "notes")).left - home.left;
    await expect.poll(async () => Math.abs((await gone()) - 40)).toBeLessThanOrEqual(8);
    const held = await drawn(page, "notes");
    await hand.release(start + 42);

    // A pixel per millisecond to the right: it goes on that way, stops, and comes home.
    const way = await wayOf(page, "notes");
    expect(way[0]!.x).toBeCloseTo(held.left - home.left, 0);
    expect(Math.max(...way.map((at) => at.x))).toBeGreaterThan(way[0]!.x + 5);
    expect(way.at(-1)).toEqual({ x: 0, y: 0 });
    await pace(page, 1);
    await expect.poll(scale).toBe("none");
    await expect.poll(async () => (await drawn(page, "notes")).left).toBe(home.left);
  });

  test("caught on its way home, it is in the hand at once", async ({ app: page, isMobile }) => {
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const { x, y } = await emptySpot(page, "notes");
    await hand.pick(x, y);
    await hand.carry(x + 90, y - 30);
    await pace(page, HANGING);
    await hand.release();
    expect(await wayOf(page, "notes")).not.toEqual([]);

    // No resting on it, and no first pixels lost. The page does not scroll under the finger.
    const { left, top } = await drawn(page, "notes");
    const scrolled = await page.evaluate(() => scrollY);
    const from = await emptySpot(page, "notes");
    await hand.press(from.x, from.y);
    for (const far of [20, 40, 60]) {
      await hand.move(from.x + far, from.y + far);
      const behind = async () => {
        const now = await drawn(page, "notes");
        return Math.max(Math.abs(now.left - left - far), Math.abs(now.top - top - far));
      };
      await expect.poll(behind).toBeLessThanOrEqual(2);
    }
    expect(await inHand(page)).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);
    await pace(page, 1);
    await hand.release();
  });

  test("what makes room for it turns round without stopping", async ({ app: page, isMobile }) => {
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const { x, y } = await emptySpot(page, "notes");
    const above = await drawn(page, "agenda");
    const below = await drawn(page, "notes");
    await hand.pick(x, y);
    await pace(page, HANGING);
    // Over the agenda, which goes down to make room.
    await hand.carry(x, y - (below.top - above.top));
    await expect.poll(async () => (await wayOf(page, "agenda")).length).toBeGreaterThan(0);
    await card(page, "agenda").evaluate((node) => {
      node.getAnimations()[0]!.currentTime = 90;
    });
    const met = await drawn(page, "agenda");
    expect(met.top).toBeGreaterThan(above.top + 5);

    // And back: it goes on down a little before it goes up again, from where it was met.
    await hand.carry(x, y);
    await expect.poll(async () => (await cardBoxes(page)).agenda).toBe("1,1,4,3");
    const way = await wayOf(page, "agenda");
    expect(Math.abs(way[0]!.y - (met.top - above.top))).toBeLessThanOrEqual(3);
    expect(way[1]!.y).toBeGreaterThan(way[0]!.y);
    expect(way.at(-1)!.y).toBe(0);
    await pace(page, 1);
    await hand.release();
  });

  test("a corner let go of settles at the speed of the hand, and can be taken again", async ({
    app: page,
    isMobile,
  }) => {
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const shell = card(page, "notes").locator("> div");
    const spot = await emptySpot(page, "notes");
    await page.mouse.click(spot.x, spot.y);
    await expect(frameOf(page, "Notas")).toHaveAttribute("aria-pressed", "true");
    const corner = page.locator("li:has(> * #module-notes) [data-resize]");
    const middle = async () => {
      const { x, y, width, height } = (await corner.boundingBox())!;
      return { x: x + width / 2, y: y + height / 2 };
    };
    await atRest(page);
    const { x, y } = await middle();
    await hand.press(x, y);
    await pace(page, HANGING);
    const wide = () => shell.evaluate((node) => node.getBoundingClientRect().width);
    const pulled = (await wide()) + 32;
    const start = Date.now();
    for (const far of [8, 16, 24, 32]) await hand.move(x + far, y, start + far);
    await expect.poll(async () => Math.abs((await wide()) - pulled)).toBeLessThan(0.5);
    await hand.release(start + 34);
    const widths = await shell.evaluate((node) =>
      node
        .getAnimations()
        .flatMap((one) => (one.effect as KeyframeEffect).getKeyframes())
        .filter(({ width }) => width !== undefined)
        .map(({ width }) => Number.parseFloat(String(width))),
    );
    expect(widths[0]).toBeCloseTo(pulled, 0);
    expect(widths[1]!).toBeGreaterThan(widths[0]!);

    // Still on its way: it stays as wide as it is, and goes on with the hand from there.
    const again = await middle();
    await hand.press(again.x, again.y);
    await hand.move(again.x + 6, again.y);
    await expect.poll(async () => Math.abs((await wide()) - pulled - 6)).toBeLessThanOrEqual(2);
    await pace(page, 1);
    await hand.release();
  });

  test("nothing on the page can be selected while it is in the hand", async ({
    app: page,
    isMobile,
  }) => {
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const { x, y } = await emptySpot(page, "notes");
    // Safari selects whatever is closest to a finger that rests, and only Safari does. What can be
    // seen in every browser is whether there is anything to select.
    const selects = () =>
      page.locator("#main").evaluate((node) => getComputedStyle(node).userSelect);
    expect(await selects()).toBe("auto");
    await hand.pick(x, y);
    await expect.poll(selects).toBe("none");
    await hand.release();
    await expect.poll(selects).toBe("auto");

    // Put back, too.
    await atRest(page);
    await hand.pick(x, y);
    await expect.poll(selects).toBe("none");
    await page.keyboard.press("Escape");
    await expect.poll(selects).toBe("auto");
    await hand.release();
  });

  test("is let go of when the button comes up outside the window", async ({
    app: page,
    isMobile,
  }) => {
    test.skip(isMobile, "mouse only");
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const { x, y } = await emptySpot(page, "notes");
    await hand.pick(x, y);
    // Nobody told the page: the mouse comes back with nothing pressed.
    await page.mouse.move(x + 20, y);
    await expect.poll(() => inHand(page)).toBe(false);
  });

  test("with less motion it neither rises nor glides, and lands all the same", async ({
    app: page,
    isMobile,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await twoCards(page);
    const hand = await handOn(page, isMobile);
    const { x, y } = await emptySpot(page, "notes");
    const { width } = await drawn(page, "notes");
    await hand.pick(x, y);
    await hand.carry(x + width + 12, y);
    await expect.poll(async () => (await cardBoxes(page)).notes).toBe("3,4,2,2");
    const scale = await card(page, "notes").evaluate(
      (node) => new DOMMatrix(`scale(${getComputedStyle(node.firstElementChild!).scale})`).a,
    );
    expect(scale).toBe(1);
    await hand.release();
    expect(await wayOf(page, "notes")).toEqual([]);
    expect(await wayOf(page, "agenda")).toEqual([]);
    expect((await cardBoxes(page)).notes).toBe("3,4,2,2");
  });
});
