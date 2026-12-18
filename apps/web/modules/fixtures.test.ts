import { describe, expect, it } from "vitest";
import { FIXTURES } from "./fixtures";
import { MODULES } from "./index";

describe("fixtures", () => {
  it("has every amount of every module, and each is data the module accepts", () => {
    for (const one of MODULES) {
      const samples = FIXTURES[one.id];
      expect(samples, one.id).toBeDefined();
      for (const [amount, data] of Object.entries(samples!)) {
        const checked = one.schema.safeParse(data);
        expect(checked.success, `${one.id} ${amount}: ${checked.error?.message}`).toBe(true);
      }
    }
  });
});
