import type { Page } from "@playwright/test";
import { expect, handOn, startWith, test } from "./session";

async function setup(page: Page, mode: "Pulsar" | "Mantener" = "Pulsar") {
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
  await page.goto("/es/app/settings");
  const modeButton = page.getByRole("button", { name: mode, exact: true });
  await modeButton.click();
  await expect(modeButton).toHaveAttribute("aria-pressed", "true");
  await page.goto("/es/app");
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

test("hold records until release and sliding outside cancels only this take", async ({
  app,
  isMobile,
}) => {
  const sent = await setup(app, "Mantener");
  const field = app.locator("#pw-dock-input");
  await field.fill("Añade");
  const mic = app.getByRole("button", { name: "Mantén pulsado para hablar" });
  const hand = await handOn(app, isMobile);
  await expect(mic).toBeVisible();
  const box = (await mic.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await hand.press(x, y);
  await expect(app.getByText("Suelta para revisar")).toBeVisible();
  await hand.move(x + box.width * 2, y);
  await hand.release();
  await expect(field).toHaveValue("Añade");
  await hand.press(x, y);
  await expect(app.getByText("Suelta para revisar")).toBeVisible();
  await hand.release();
  await expect(field).toHaveValue("Añade pádel el jueves");
  expect(sent).toEqual([]);
});

test("profile controls edit only the chosen device", async ({ app }) => {
  await setup(app);
  await app.goto("/es/app/settings");
  const select = (name: string) => app.getByRole("button", { name, exact: true });
  const vibrate = app.getByRole("switch", { name: /Vibrar al empezar/ });
  await select("Móvil").click();
  await select("Mantener").click();
  await vibrate.click();
  await select("PC").click();
  await select("Pulsar").click();
  await expect(vibrate).toHaveAttribute("aria-checked", "true");
  await select("Móvil").click();
  await expect(select("Mantener")).toHaveAttribute("aria-pressed", "true");
  await expect(vibrate).toHaveAttribute("aria-checked", "false");
});
