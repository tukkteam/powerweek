import { expect, frameOf, startWith, test } from "./session";

test("a day can keep its own panel, share it, return to the default and undo", async ({
  app: page,
}) => {
  await startWith(page, ["Agenda", "Notas"]);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const pulse = (name: string) => page.getByRole("button", { name: new RegExp("^" + name + ",") });
  const receipt = page.locator('[data-receipt="panel"]');
  const agenda = frameOf(page, "Agenda");
  await pulse("Sábado").click();
  await agenda.focus();
  await page.keyboard.press("Enter");
  await button("Quitar Agenda").click();
  await receipt.getByRole("button", { name: "Solo los sábados" }).click();
  const title = page.getByRole("heading", { name: "Solo los sábados" });
  await expect(title).toBeVisible();
  await expect(agenda).toHaveCount(0);
  await receipt.getByRole("button", { name: "Deshacer" }).click();
  await expect(agenda).toBeVisible();
  await expect(title).toHaveCount(0);
  await agenda.focus();
  await page.keyboard.press("Enter");
  await button("Quitar Agenda").click();
  await receipt.getByRole("button", { name: "Solo los sábados" }).click();
  await title.click();
  await button("Domingo").click();
  await expect(page.getByRole("heading", { name: "Fines de semana" })).toBeVisible();
  await expect(receipt).toContainText("Panel compartido");
  await page.reload();
  await pulse("Lunes").click();
  await expect(agenda).toBeVisible();
  await pulse("Domingo").click();
  await expect(agenda).toHaveCount(0);
  await button("Volver al panel habitual").click();
  await expect(agenda).toBeVisible();
  await receipt.getByRole("button", { name: "Solo los domingos" }).click();
  await expect(pulse("Sábado")).toHaveAccessibleName(/propio panel/);
  await expect(pulse("Domingo")).not.toHaveAccessibleName(/propio panel/);
  await receipt.getByRole("button", { name: "Deshacer" }).click();
  await expect(agenda).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fines de semana" })).toBeVisible();
});

test("the week board omits hidden content and reset brings it back", async ({ app: page }) => {
  await startWith(page, ["Agenda", "Notas"]);
  await page.getByRole("button", { name: /^Sábado,/ }).click();
  await page.getByRole("button", { name: "Añadir a Agenda" }).click();
  await page.getByLabel("Qué").fill("Dentista");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await frameOf(page, "Agenda").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Quitar Agenda" }).click();
  await page.getByRole("button", { name: "Solo los sábados" }).click();
  await expect(page.getByRole("heading", { name: "Solo los sábados" })).toBeVisible();
  await page.getByRole("link", { name: "Semana" }).click();
  const saturday = page.locator("#day-sat");
  await expect(saturday).toBeVisible();
  await expect(saturday.getByRole("button", { name: /^Agenda del / })).toHaveCount(0);
  await page.getByRole("link", { name: "Hoy", exact: true }).click();
  await page.getByRole("button", { name: /^Sábado,/ }).click();
  await page.getByRole("button", { name: "Volver al panel habitual" }).click();
  await expect(page.locator("#module-agenda")).toContainText("Dentista");
  await page.getByRole("link", { name: "Semana" }).click();
  await expect(saturday.getByRole("button", { name: /^Agenda del / })).toBeVisible();
});
