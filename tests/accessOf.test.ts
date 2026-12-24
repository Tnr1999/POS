import { describe, expect, it } from "vitest";
import { accessOf } from "@/lib/accessOf";

const fd = (o: Record<string, string>) => (k: string) => o[k] ?? "";
describe("A4 staff access field", () => {
  it("takes role and area from the one visible select", () => {
    expect(accessOf(fd({ access: "STAFF:EVENT", role: "OWNER", area: "ALL" }))).toEqual({ role: "STAFF", area: "EVENT" });
    expect(accessOf(fd({ access: "OWNER:ALL" }))).toEqual({ role: "OWNER", area: "ALL" });
  });
  it("falls back to the old two fields", () => {
    expect(accessOf(fd({ role: "STAFF", area: "SHOP" }))).toEqual({ role: "STAFF", area: "SHOP" });
  });
});
