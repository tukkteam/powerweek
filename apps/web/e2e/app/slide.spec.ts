import type { Page } from "@playwright/test";
import { expect, startWith, test } from "./session";

/** The seven days of the Week Pulse, Monday first. */
const days = (page: Page) =>
  page.locator('[aria-current="date"]').locator("xpath=..").getByRole("button");

/**
 * Presses something and reads, before anything else can happen, the slides it starts: where each
 * moving box begins, as a side (1 from the right, -1 from the left, 0 in place).
 */
async function slidesFrom(page: Page, press: () => Promise<void>, reach: "box" | "screen") {
  await page.evaluate(() => {
    const seen: { reach: string | null; from: number; ghost: boolean; duration: number }[] = [];
    Object.assign(window, { seen });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const first = Array.isArray(keyframes) ? keyframes[0] : undefined;
      const ghost = this.classList.contains("pw-ghost");
      const own = this.getAttribute("data-swap-slide");
      if (first && (own || ghost))
        seen.push({
          reach: own,
          from: "translate" in first ? Number.parseFloat(String(first.translate)) : 0,
          ghost,
          duration: Number((options as KeyframeAnimationOptions).duration),
        });
      return animate.call(this, keyframes, options);
    };
  });
  await press();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { seen: unknown[] }).seen.length))
    .toBeGreaterThan(0);
  const seen = await page.evaluate(
    () =>
      (
        window as unknown as {
          seen: { reach: string | null; from: number; ghost: boolean; duration: number }[];
        }
      ).seen,
  );
  const own = seen.filter((slide) => slide.reach === reach);
  return {
    sides: [...new Set(own.map((slide) => Math.sign(slide.from)))].filter((side) => side !== 0),
    count: own.length,
    longest: Math.max(...seen.map((slide) => slide.duration)),
  };
}

test.describe("days", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("a later day comes in from the right", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await days(page).nth(3).click();
    await expect(days(page).nth(3)).toHaveAttribute("aria-pressed", "true");
    const later = await slidesFrom(page, () => days(page).nth(5).click(), "box");
    expect(later.sides).toEqual([1]);
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
  });

  test("an earlier day comes in from the left", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    await days(page).nth(5).click();
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
    const earlier = await slidesFrom(page, () => days(page).nth(1).click(), "box");
    expect(earlier.sides).toEqual([-1]);
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
  });

  test("flicking through the days is answered at once and ends in place", async ({ app: page }) => {
    await startWith(page, ["Agenda", "Notas"]);
    for (const index of [1, 4, 2, 6, 0, 5]) {
      await days(page).nth(index).click();
      // The real day is there while the old one is still leaving.
      await expect(days(page).nth(index)).toHaveAttribute("aria-pressed", "true");
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sábado");
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
    await expect(page.locator('[id="module-agenda"]')).toHaveCount(1);
    await expect
      .poll(() =>
        page
          .locator('[data-swap-slide="box"]')
          .evaluateAll((all) => all.every((box) => getComputedStyle(box).translate === "none")),
      )
      .toBe(true);
  });

  test("the marker is on the chosen day, also when the screen comes back", async ({
    app: page,
  }) => {
    await startWith(page, ["Agenda"]);
    /** How far the marker is from the middle of the chosen day, in the direction they are laid. */
    const off = () =>
      page.evaluate(() => {
        const marker = document.querySelector(".pw-day-marker")!;
        const chosen = marker.parentElement!.querySelector('[aria-pressed="true"]')!;
        const [a, b] = [marker.getBoundingClientRect(), chosen.getBoundingClientRect()];
        const across = a.x + a.width / 2 - (b.x + b.width / 2);
        const row = getComputedStyle(marker.parentElement!).display === "grid";
        const down = row ? a.bottom - b.bottom : a.y + a.height / 2 - (b.y + b.height / 2);
        return Math.round(Math.hypot(across, down));
      });
    await days(page).nth(5).click();
    await expect.poll(off).toBe(0);
    await page.getByRole("link", { name: "Semana", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/week$/);
    await expect(page.getByRole("heading", { level: 1, name: "Tu semana" })).toBeVisible();
    // It doesn't fly in: it is there from the first frame.
    await page.evaluate(() => history.back());
    await expect(page.getByRole("list", { name: "En tu pantalla" })).toBeVisible();
    expect(await off()).toBe(0);
  });

  test("going back to today keeps the focus on the days", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await page.locator('[aria-pressed="false"]').first().click();
    await page.getByRole("button", { name: "Volver a hoy" }).press("Enter");
    await expect(page.locator('[aria-current="date"]')).toBeFocused();
  });
});

test.describe("days with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("only fade, and briefly", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await days(page).nth(3).click();
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
    const slides = await slidesFrom(page, () => days(page).nth(5).click(), "box");
    expect(slides.count).toBeGreaterThan(0);
    expect(slides.sides).toEqual([]);
    expect(slides.longest).toBeLessThanOrEqual(150);
  });
});

test.describe("the browser's back and forward", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("slide the screens the way the tabs go", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await page.getByRole("link", { name: "Semana", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/week$/);
    await expect(page.getByRole("heading", { level: 1, name: "Tu semana" })).toBeVisible();
    const back = await slidesFrom(page, () => page.evaluate(() => history.back()), "screen");
    expect(back.sides).toEqual([-1]);
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
    const forward = await slidesFrom(page, () => page.evaluate(() => history.forward()), "screen");
    expect(forward.sides).toEqual([1]);
    await expect(page).toHaveURL(/\/app\/week$/);
    await expect(page.locator(".pw-ghost")).toHaveCount(0);
  });

  test("don't slide when the browser already moved the page", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await page.getByRole("link", { name: "Semana", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/week$/);
    await page.evaluate(() => {
      const { NavigateEvent } = window as unknown as { NavigateEvent: { prototype: object } };
      Object.defineProperty(NavigateEvent.prototype, "hasUAVisualTransition", { get: () => true });
    });
    await page.evaluate(() => {
      const seen = { ghosts: 0 };
      Object.assign(window, { seen });
      new MutationObserver(() => {
        seen.ghosts += document.querySelectorAll(".pw-ghost").length;
      }).observe(document.body, { childList: true, subtree: true });
      history.back();
    });
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("list", { name: "En tu pantalla" })).toBeVisible();
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(() => (window as unknown as { seen: { ghosts: number } }).seen.ghosts),
    ).toBe(0);
  });
});

test.describe("focus", () => {
  test("goes to the new screen's heading when the old one takes it away", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    const heading = (name: string) => page.getByRole("heading", { level: 1, name });
    await page.getByRole("link", { name: "Semana", exact: true }).press("Enter");
    await expect(heading("Tu semana")).toBeVisible();
    // The tab is still there: it keeps the focus.
    await expect(page.getByRole("link", { name: "Semana", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Abrir el día: Jueves" }).press("Enter");
    await expect(heading("Jueves")).toBeFocused();
    await page.evaluate(() => history.back());
    await expect(heading("Tu semana")).toBeFocused();
    await page.evaluate(() => history.forward());
    await expect(heading("Jueves")).toBeFocused();
  });
});

/**
 * Follows a link and reads what the browser moves by itself while the screens slide: the modules
 * whose count has a place on both, and whether any of them travels.
 */
async function countsMovedBy(page: Page, link: string) {
  await page.evaluate(() => {
    const w = window as unknown as { moved?: { name: string; travels: boolean }[] };
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: never) => {
      const transition = start(update);
      void transition.ready.then(() => {
        const on = (kind: string) =>
          document
            .getAnimations()
            .map((animation) => (animation.effect as KeyframeEffect).pseudoElement ?? "")
            .filter((pseudo) => pseudo.startsWith(`::view-transition-${kind}(pw-count-`))
            .map((pseudo) => pseudo.replace(/^.*pw-count-(.*)\)$/, "$1"));
        const groups = new Set(on("group"));
        w.moved = [...new Set([...on("old"), ...on("new")])]
          .sort()
          .map((name) => ({ name, travels: groups.has(name) }));
      });
      return transition;
    }) as typeof document.startViewTransition;
  });
  await page.getByRole("link", { name: link, exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { moved?: unknown }).moved))
    .toBeTruthy();
  return page.evaluate(
    () => (window as unknown as { moved: { name: string; travels: boolean }[] }).moved,
  );
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`a module's count, motion: ${reducedMotion}`, () => {
    test.use({ contextOptions: { reducedMotion } });

    test("goes from Today to the week board and back", async ({ app: page }) => {
      await startWith(page, ["Hábitos", "Notas"]);
      await page.getByRole("button", { name: "Añadir a Hábitos" }).click();
      await page.getByRole("dialog").getByRole("textbox").first().fill("Meditar");
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByText("1 hábito").first()).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // Adding it scrolled down to its card, and what is out of sight doesn't move.
      await page.evaluate(() => window.scrollTo(0, 0));
      // Only what has something to count on both screens moves; with reduced motion it fades.
      const moves = [{ name: "habits", travels: reducedMotion === "no-preference" }];
      expect(await countsMovedBy(page, "Semana")).toEqual(moves);
      await expect(page.getByRole("heading", { level: 1, name: "Tu semana" })).toBeVisible();
      expect(await countsMovedBy(page, "Hoy")).toEqual(moves);
    });
  });
}
