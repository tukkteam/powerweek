import type { Page } from "@playwright/test";
import { expect, startWith, test } from "./session";

async function setup(page: Page) {
  await startWith(page, ["Agenda"]);
  const sent: string[] = [];
  await page.route("**/api/assistant", async (route) => {
    sent.push(route.request().postDataJSON().input);
    // Keep requests in the browser and exercise recovery after a failed send.
    await route.fulfill({ status: 503, json: { error: "assistant_unavailable" } });
  });
  await page.addInitScript(() => {
    window.PowerWeekNative = {
      speech: {
        start(_, callbacks) {
          callbacks.onPartial("pádel el martes");
          return {
            stop() {
              callbacks.onFinal("pádel el jueves");
              callbacks.onEnd();
            },
            abort() {
              callbacks.onEnd();
            },
          };
        },
      },
    };
  });
  await page.reload();
  return sent;
}

test("a dictation extends the draft and only the corrected text is submitted", async ({ app }) => {
  const sent = await setup(app);
  const field = app.locator("#pw-dock-input");
  await field.fill("Añade");
  await app.getByRole("button", { name: "Hablar", exact: true }).click();
  await app.getByRole("button", { name: "Terminar y revisar" }).click();
  await expect(field).toHaveValue("Añade pádel el jueves");
  expect(sent).toEqual([]);

  await field.fill("Añade pádel el viernes");
  await app.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect.poll(() => sent).toEqual(["Añade pádel el viernes"]);
  await expect(field).toHaveValue("Añade pádel el viernes");
});

test("automatic sending persists across pages and respects cancellation", async ({ app }) => {
  const sent = await setup(app);
  await app.goto("/es/app/settings");
  const toggle = app.getByRole("switch", { name: "Enviar al terminar de dictar" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await app.goto("/es/app");
  const field = app.locator("#pw-dock-input");
  await field.fill("Añade");
  const mic = app.getByRole("button", { name: "Hablar", exact: true });
  await mic.click();
  await app.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(field).toHaveValue("Añade");
  expect(sent).toEqual([]);

  await mic.click();
  await app.getByRole("button", { name: "Terminar y enviar" }).click();
  await expect.poll(() => sent).toEqual(["Añade pádel el jueves"]);
  await expect(field).toHaveValue("Añade pádel el jueves");
});
