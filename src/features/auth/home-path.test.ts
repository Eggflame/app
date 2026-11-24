import { describe, expect, it } from "vitest";
import { homePathFor } from "./home-path";

describe("homePathFor", () => {
  it("routes admins to /admin regardless of organization kind", () => {
    expect(homePathFor("admin")).toBe("/admin");
    expect(homePathFor("admin", "brand")).toBe("/admin");
  });

  it("routes brand users to /brand", () => {
    expect(homePathFor("user", "brand")).toBe("/brand");
    expect(homePathFor(null, "brand")).toBe("/brand");
  });

  it("routes creator users to /creator", () => {
    expect(homePathFor("user", "creator")).toBe("/creator");
  });

  it("routes users without a known organization kind to /login", () => {
    expect(homePathFor("user", null)).toBe("/login");
    expect(homePathFor("user")).toBe("/login");
  });
});
