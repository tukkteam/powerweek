import type { Page } from "@playwright/test";
import { expect, startWith, test } from "./session";

/** Every save is refused with this SQLSTATE, as `save_plan` does. */
const refuse = (page: Page, code: string) =>
  page.route("**/rpc/save_plan*", (route) =>
    route.fulfill({ status: 400, json: { code, message: "refused", details: null, hint: null } }),
  );

/** Add something by hand: a change that has to be saved. */
async function change(page: Page) {
  await page.getByRole("button", { name: "Añadir a Agenda" }).click();
  await page.getByLabel("Qué").fill("Dentista");
  await page.getByRole("button", { name: "Guardar" }).click();
}

test.describe("a change that cannot be saved", () => {
  // `PW001` is also what a stale copy of the plan gets, from a page that is not old at all.
  for (const code of ["40001", "PW001"])
    test(`catches up with the other device's and asks to repeat it (${code})`, async ({
      app: page,
    }) => {
      await startWith(page, ["Agenda"]);
      await refuse(page, code);
      const again = page.waitForResponse(/\/rpc\/my_plan/);
      await change(page);
      await again;
      await expect(page.getByText(/^Tu semana cambió en otro dispositivo/)).toBeVisible();
      await expect(page.locator("#module-agenda")).not.toContainText("Dentista");
    });

  test("asks for a reload when a newer build wrote what is stored", async ({ app: page }) => {
    await startWith(page, ["Agenda"]);
    await refuse(page, "40001");
    await page.route("**/rpc/my_plan*", async (route) => {
      const [row] = await (await route.fetch()).json();
      await route.fulfill({ json: [{ ...row, doc: { ...row.doc, notYet: {} } }] });
    });
    await change(page);
    // Every time, and never that the plan was brought up to date.
    for (const round of [1, 2]) {
      await expect(page.getByText(/Recarga la página para seguir/), `${round}`).toBeVisible();
      await expect(page.getByText(/^Tu semana cambió/)).toHaveCount(0);
      await page.getByRole("button", { name: "Guardar" }).click();
    }
    await page.unroute("**/rpc/my_plan*");
  });
});
