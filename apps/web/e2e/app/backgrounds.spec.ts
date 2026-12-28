import type { Page } from "@playwright/test";
import { FIXTURES } from "@/modules/fixtures";
import { expect, startWith, test } from "./session";

/*
 * What a card has behind it never makes it hard to read. The build checks the colours (every tone
 * on its own wash, `packages/design-tokens/scripts/tones.mjs`); this looks at the cards: that
 * nothing on them is drawn any fainter than what was checked.
 */

/** The five cards, each big enough for everything it can draw, as full as in the card gallery. */
const PLAN = {
  schemaVersion: 3,
  layout: [
    { module: "agenda", x: 0, y: 0, w: 4, h: 8 },
    { module: "fuel", x: 0, y: 8, w: 4, h: 8 },
    { module: "habits", x: 0, y: 16, w: 4, h: 6 },
    { module: "train", x: 0, y: 22, w: 4, h: 8 },
    { module: "notes", x: 0, y: 30, w: 4, h: 3 },
  ],
  modules: Object.fromEntries(
    Object.entries(FIXTURES).map(([module, { full }]) => [module, { v: 1, data: full }]),
  ),
};
const MODULES = Object.keys(PLAN.modules);

/** Shows this plan, whatever the account has: what is stored is not touched. */
async function show(page: Page, looks: Record<string, object>) {
  await page.unroute("**/rpc/my_plan*");
  await page.route("**/rpc/my_plan*", async (route) => {
    const response = await route.fetch();
    const [row] = await response.json();
    await route.fulfill({ response, json: [{ ...row, doc: { ...PLAN, looks } }] });
  });
  await page.reload();
  await expect(page.locator("#module-notes")).toContainText("Preparar la maleta");
  // Out of the way: the bar at the foot, which floats over the cards.
  await page.addStyleTag({ content: ".fixed { visibility: hidden !important }" });
}

/** Every text, icon and tick of the cards that reads worse than it should on what is under it. */
async function hardToRead(page: Page) {
  const marks = await page.evaluate(() => {
    const found: {
      what: string;
      needs: number;
      colour: string;
      strength: number;
      box: number[];
    }[] = [];
    const add = (what: string, needs: number, of: Element, colour: string, box: DOMRect) => {
      let strength = 1;
      for (let el: Element | null = of; el; el = el.parentElement)
        strength *= Number(getComputedStyle(el).opacity);
      const { left, top, right, bottom } = box;
      if (box.width > 1 && box.height > 1 && getComputedStyle(of).visibility === "visible")
        found.push({
          what,
          needs,
          colour,
          strength,
          box: [left, top + scrollY, right, bottom + scrollY],
        });
    };
    for (const card of document.querySelectorAll('[id^="module-"]')) {
      const { left, right, top, bottom } = card.getBoundingClientRect();
      const inside = (box: DOMRect) =>
        box.left >= left && box.right <= right && box.top >= top && box.bottom <= bottom;
      const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = texts.currentNode as Text;
        const of = text.parentElement!;
        if (!text.data.trim() || of.closest(".sr-only")) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const box of range.getClientRects())
          if (inside(box)) add(text.data.trim(), 4.5, of, getComputedStyle(of).color, box);
      }
      for (const icon of card.querySelectorAll("svg.lucide")) {
        const box = icon.getBoundingClientRect();
        if (inside(box)) add(String(icon.classList), 3, icon, getComputedStyle(icon).color, box);
      }
      for (const ring of card.querySelectorAll(".rounded-full.border-2")) {
        const { x, y, width, height } = ring.getBoundingClientRect();
        // What is under it, seen through its middle.
        const box = new DOMRect(x + width * 0.3, y + height * 0.3, width * 0.4, height * 0.4);
        if (inside(box))
          add("the ring of a tick", 3, ring, getComputedStyle(ring).borderTopColor, box);
      }
    }
    return found;
  });
  // The same picture without them is what is under them.
  const hidden = await page.addStyleTag({
    content: `[id^="module-"] * { color: transparent !important; transition: none !important }
      [id^="module-"] svg { visibility: hidden !important }`,
  });
  const picture = await page.screenshot({ fullPage: true, scale: "css", animations: "disabled" });
  await hidden.evaluate((node) => (node as Element).remove());
  const read = await page.evaluate(
    async ([picture, marks]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const paint = canvas.getContext("2d", { willReadFrequently: true })!;
      paint.drawImage(image, 0, 0);
      const luminance = (rgb: number[]) => {
        const [r, g, b] = rgb.map((c) =>
          c <= 0.04045 * 255 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const contrast = (a: number[], b: number[]) => {
        const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
        return (high! + 0.05) / (low! + 0.05);
      };
      const spot = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
      const channels = (colour: string) => {
        spot.clearRect(0, 0, 1, 1);
        spot.fillStyle = colour;
        spot.fillRect(0, 0, 1, 1);
        return [...spot.getImageData(0, 0, 1, 1).data];
      };
      return marks.map(({ what, needs, colour, strength, box }) => {
        const [left, top, right, bottom] = box.map(Math.round) as [number, number, number, number];
        const under = paint.getImageData(left, top, right - left, bottom - top).data;
        const [r, g, b, a] = channels(colour) as [number, number, number, number];
        const alpha = (a / 255) * strength;
        let worst = Infinity;
        for (let i = 0; i < under.length; i += 4) {
          const ground = [...under.slice(i, i + 3)];
          const seen = [r, g, b].map((c, k) => c * alpha + ground[k]! * (1 - alpha));
          worst = Math.min(worst, contrast(seen, ground));
        }
        return { what, needs, reads: Math.round(worst * 100) / 100 };
      });
    },
    [picture.toString("base64"), marks] as const,
  );
  // Were the cards to be drawn another way, this would be looking at nothing.
  expect(read.filter((one) => one.needs === 4.5).length).toBeGreaterThan(25);
  expect(read.filter((one) => one.what === "the ring of a tick").length).toBeGreaterThan(4);
  return read.filter((one) => one.reads < one.needs);
}

/** That there is no such thing, once everything has arrived at its place. */
const expectReadable = (page: Page, when: string) =>
  expect(async () => expect(await hardToRead(page), when).toEqual([])).toPass({ timeout: 10_000 });

test("the Agenda marker clears the 06 label before the strip starts", async ({
  app: page,
  isMobile,
}) => {
  test.skip(isMobile, "The compact card has no day strip");
  await startWith(page, ["Agenda"]);
  // Keep the session date, but pin the marker to the start of the strip.
  await page.clock.setFixedTime(await page.evaluate(() => new Date().setHours(0, 0, 0, 0)));
  await show(page, {});
  const agenda = page.locator("#module-agenda");
  await expect(agenda.getByText("06", { exact: true })).toBeVisible();
  await expectReadable(page, "at the start of the Agenda strip");
});

for (const theme of ["dark", "light"] as const)
  test(`everything on a card reads, whatever is behind it (${theme})`, async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    // As the settings do; `show` loads the page again.
    await page.evaluate((theme) => localStorage.setItem("pw-theme", theme), theme);
    // Each card in another tone, the ones that leave the least room among them.
    const tones = ["orange", "volt", "teal", "violet", "blue"];
    const wear = (background?: string) =>
      Object.fromEntries(
        MODULES.map((module, i) => [module, { tone: tones[i], ...(background && { background }) }]),
      );
    await show(page, wear());
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expectReadable(page, "with nothing behind");

    await show(page, wear("aurora"));
    await expect(page.locator('[data-drawn="aurora"]')).toHaveCount(MODULES.length);
    const meal = page.locator("#module-fuel .pw-quiet-meal.bg-box").first();
    await expect(meal).toHaveCSS(
      "background-color",
      theme === "dark" ? "rgb(11, 11, 12)" : "rgb(255, 254, 251)",
    );
    await expect(meal).not.toHaveCSS("box-shadow", "none");
    await expectReadable(page, "on an aurora");

    // As strong as any can be: all of the wash, everywhere.
    await page.addStyleTag({
      content: ".pw-background { background: var(--wash) !important; mask: none !important }",
    });
    await expectReadable(page, "on the whole wash");
  });
