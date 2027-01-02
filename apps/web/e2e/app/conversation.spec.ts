import { test, expect } from "./session";
import type { Page } from "@playwright/test";

async function mockHistory(page: Page) {
  const rows: {
    id: string;
    undone: boolean;
    user_id: string;
    thread_id: string;
    created_at: string;
    payload: object;
  }[] = [];
  await page.context().route("**/rest/v1/assistant_turns*", async (route) => {
    expect(route.request().method()).toBe("GET");
    await route.fulfill({ json: rows });
  });
  return {
    add(
      body: { owner: string; input: string; requestId: string; thread?: string; today: string },
      answer: string,
      actions: string[] = [],
    ) {
      rows.push({
        id: body.requestId,
        thread_id: body.thread ?? body.requestId,
        user_id: body.owner,
        created_at: new Date().toISOString(),
        undone: false,
        payload: {
          version: null,
          skipped: 0,
          actions,
          answer,
          context: { date: body.today, input: body.input, reply: "", applied: [] },
        },
      });
    },
    undo(id: string) {
      rows.find((t) => t.id === id)!.undone = true;
    },
  };
}

test("retry after a lost response keeps the original request ID", async ({ app: page }) => {
  const ids: string[] = [];
  await page.route("**/api/assistant", async (route) => {
    ids.push(route.request().postDataJSON().requestId);
    if (ids.length === 1) await route.abort();
    else
      await route.fulfill({
        json: {
          doc: { schemaVersion: 3, layout: [], modules: {} },
          version: 1,
          changes: [],
          reply: "Listo",
        },
      });
  });
  const quick = page.locator("#pw-dock-input");
  await quick.fill("Correr");
  await quick.press("Enter");
  await expect(page.getByText(/No se pudo confirmar/).filter({ visible: true })).toBeVisible();
  await quick.press("Enter");
  await expect(page.getByRole("button", { name: "Seguir conversando" })).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBeTruthy();
  expect(ids[1]).toBe(ids[0]);
});

test("an interrupted first chat keeps both IDs when history cannot confirm the commit", async ({
  app: page,
}) => {
  const calls: { thread: string; requestId: string }[] = [];
  await page.route("**/api/assistant", async (route) => {
    calls.push(route.request().postDataJSON());
    if (calls.length === 1) await route.abort();
    else
      await route.fulfill({
        json: {
          doc: { schemaVersion: 3, layout: [], modules: {} },
          version: 1,
          changes: [],
          reply: "Listo",
        },
      });
  });
  await page.getByRole("button", { name: "Abrir conversación" }).click();
  const dialog = page.getByRole("dialog", { name: "Conversación" });
  const input = dialog.getByRole("textbox");
  await input.fill("Correr");
  await input.press("Enter");
  await expect(dialog).toContainText("No se pudo confirmar");
  await expect(input).toHaveValue("Correr");
  await input.press("Enter");
  await expect(dialog).toContainText("Listo");
  expect(calls).toHaveLength(2);
  expect(calls[0]?.thread).toBeTruthy();
  expect(calls[0]?.requestId).toBeTruthy();
  expect(calls[1]).toEqual(calls[0]);
});

test("continue a quick request, restore without replay, and keep new requests separate", async ({
  app: page,
}) => {
  const store = await mockHistory(page);
  const calls: { input: string; thread?: string; history?: unknown }[] = [];
  await page.route("**/api/assistant", async (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    store.add(body, body.input === "Hábitos" ? "Dato privado" : "¿Qué día?");
    await route.fulfill({
      json: {
        status: "no_changes",
        doc: { schemaVersion: 3, layout: [], modules: {} },
        version: 1,
        changes: [],
        rejected: [],
        dropped: 0,
        reply: body.input === "Hábitos" ? "Dato privado" : "¿Qué día?",
        report:
          body.input === "Hábitos"
            ? JSON.stringify({ op: "modules.report", module: "habits" })
            : undefined,
      },
    });
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const quick = page.locator("#pw-dock-input");
  await quick.fill("Correr");
  await quick.press("Enter");
  await button("Seguir conversando").click();
  const dialog = page.getByRole("dialog", { name: "Conversación" });
  const input = dialog.getByRole("textbox");
  await expect(dialog).toContainText("¿Qué día?");
  await input.fill("El jueves");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await button("Abrir conversación").click();
  await expect(input).toHaveValue("El jueves");
  await input.press("Enter");
  await expect(dialog).toContainText("El jueves");
  expect(calls[1]?.thread).toBeTruthy();
  expect(calls[1]?.history).toBeUndefined();
  await button("Nueva conversación").click();
  await input.fill("Hábitos");
  await input.press("Enter");
  await expect(dialog).toContainText("Dato privado");
  expect(calls[2]?.thread).not.toBe(calls[1]?.thread);
  await page.reload();
  await button("Abrir conversación").click();
  await button("Historial").click();
  await dialog.getByRole("button", { name: /Correr/ }).click();
  await expect(dialog).toContainText("El jueves");
  expect(calls).toHaveLength(3);
  await input.fill("A las seis");
  await input.press("Enter");
  await expect(dialog).toContainText("A las seis");
  expect(calls[3]?.thread).toBe(calls[1]?.thread);
  await button("Ocultar conversación").click();
  await expect(dialog).toBeHidden();
  await quick.fill("Otro mensaje");
  await quick.press("Enter");
  await expect(button("Seguir conversando")).toBeVisible();
  await expect.poll(() => calls[4]?.input).toBe("Otro mensaje");
  expect(calls[4]?.thread).toBeUndefined();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Dato privado");
});

test("a lost undo response reconciles the original receipt before queued follow-ups", async ({
  app: page,
}) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const first = { id: "runner", title: "Correr", time: "18:00" };
  const doc = {
    schemaVersion: 3,
    layout: [{ module: "agenda", x: 0, y: 0, w: 4, h: 3 }],
    modules: {
      agenda: {
        v: 1,
        data: { days: { mon: [], tue: [first], wed: [], thu: [], fri: [], sat: [], sun: [] } },
      },
    },
  };
  const store = await mockHistory(page);
  const calls: { thread?: string; requestId: string; last?: string; undos: number }[] = [];
  await page.route("**/api/assistant", async (route) => {
    calls.push(route.request().postDataJSON());
    store.add(
      route.request().postDataJSON(),
      calls.length === 1 ? "Creado" : "Sin cambios",
      calls.length === 1 ? ["Añadido · Martes · Correr"] : [],
    );
    const changes =
      calls.length === 1 ? [{ module: "agenda", kind: "add", day: "tue", label: "Correr" }] : [];
    await route.fulfill({
      json: { doc, version: 2, changes, reply: changes.length ? "Creado" : "Sin cambios" },
    });
  });
  const quick = page.locator("#pw-dock-input");
  await quick.fill("Correr el martes");
  await quick.press("Enter");
  await button("Seguir conversando").click();
  const dialog = page.getByRole("dialog", { name: "Conversación" });
  await expect(dialog).toContainText("Añadido");
  const other = await page.context().newPage();
  try {
    await other.goto("/es/app");
    await other.getByRole("button", { name: "Abrir conversación" }).click();
    const gate = Promise.withResolvers<void>();
    await page.route("**/rpc/undo_assistant_turn*", async (route) => {
      await gate.promise;
      const id = route.request().postDataJSON().p_id;
      store.undo(id);
      await route.abort();
    });
    const undo = page.waitForRequest(/rpc\/undo_assistant_turn/);
    await dialog.getByRole("button", { name: "Deshacer" }).click();
    await undo;
    await button("Ocultar conversación").click();
    await expect(dialog).toBeHidden();
    await button("Vale").click();
    await button("Abrir conversación").click();
    const input = dialog.getByRole("textbox");
    await input.fill("¿Qué día?");
    await input.press("Enter");
    expect(calls).toHaveLength(1);
    gate.resolve();
    await expect(dialog).toContainText("Sin cambios");
    expect(calls[1]?.thread).toBe(calls[0]?.requestId);
    expect(calls[1]?.last).toBe(calls[0]?.requestId);
    expect(calls[1]?.undos).toBe(1);
    await expect(dialog).toContainText("Se deshicieron");
    await expect(other.getByRole("dialog", { name: "Conversación" })).toContainText(
      "Se deshicieron",
    );
  } finally {
    await other.close();
  }
});
