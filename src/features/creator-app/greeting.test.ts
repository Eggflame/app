import { describe, expect, it } from "vitest";
import { greetingFor } from "./greeting";

describe("greetingFor", () => {
  it.each([
    ["Sam Rivera", "Welcome back, Sam"],
    ["  Sam  ", "Welcome back, Sam"],
    ["sam@example.com", "Welcome"],
    ["", "Welcome"],
  ])("greets %j as %j", (name, expected) => {
    expect(greetingFor(name)).toBe(expected);
  });
});
