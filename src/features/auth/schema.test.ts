import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  loginSchema,
  setPasswordSchema,
  strongPasswordSchema,
} from "./schema";

const VALID = "Password1!";

describe("strongPasswordSchema", () => {
  it("accepts a password with length, uppercase, digit, and special char", () => {
    expect(strongPasswordSchema.safeParse(VALID).success).toBe(true);
  });

  it("rejects passwords shorter than 8 characters", () => {
    const result = strongPasswordSchema.safeParse("Pa1!");
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(
      "Password must be at least 8 characters",
    );
  });

  it("rejects a password with no uppercase letter", () => {
    const result = strongPasswordSchema.safeParse("password1!");
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(
      "Must include an uppercase letter",
    );
  });

  it("rejects a password with no digit", () => {
    const result = strongPasswordSchema.safeParse("Password!");
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(
      "Must include a number",
    );
  });

  it("rejects a password with no special character", () => {
    const result = strongPasswordSchema.safeParse("Password1");
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(
      "Must include a special character",
    );
  });

  it.each([
    "!",
    "@",
    "#",
    "$",
    "%",
    "^",
    "&",
    "*",
    "(",
    ")",
    ",",
    ".",
    "?",
    '"',
    ":",
    "{",
    "}",
    "|",
    "<",
    ">",
    "-",
  ])("accepts %s as a special character", (char) => {
    expect(strongPasswordSchema.safeParse(`Password1${char}`).success).toBe(
      true,
    );
  });

  it.each([
    "_",
    "+",
    "=",
    "[",
    "]",
    ";",
    "'",
    "/",
    "\\",
    "~",
    "`",
  ])("does not count %s as a special character", (char) => {
    const result = strongPasswordSchema.safeParse(`Password1${char}`);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(
      "Must include a special character",
    );
  });

  it("reports every unmet rule at once", () => {
    const result = strongPasswordSchema.safeParse("abc");
    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(4);
  });
});

describe("loginSchema", () => {
  it("accepts a valid email plus a strong password and defaults rememberMe", () => {
    const result = loginSchema.safeParse({
      email: "admin@eggflame.com",
      password: VALID,
    });
    expect(result.success).toBe(true);
    expect(result.data?.rememberMe).toBe(false);
  });

  it("keeps an explicit rememberMe", () => {
    const result = loginSchema.safeParse({
      email: "admin@eggflame.com",
      password: VALID,
      rememberMe: true,
    });
    expect(result.data?.rememberMe).toBe(true);
  });

  it("rejects an invalid email", () => {
    const result = loginSchema.safeParse({
      email: "not-an-email",
      password: VALID,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["email"]);
  });

  it("applies the strong-password rules on sign-in, so a legacy weak password cannot be submitted", () => {
    const result = loginSchema.safeParse({
      email: "admin@eggflame.com",
      password: "hunter2",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.every((i) => i.path[0] === "password")).toBe(
      true,
    );
  });
});

describe("setPasswordSchema", () => {
  it("accepts matching strong passwords", () => {
    expect(
      setPasswordSchema.safeParse({
        password: VALID,
        confirmPassword: VALID,
      }).success,
    ).toBe(true);
  });

  it("reports a mismatch on the confirmPassword path", () => {
    const result = setPasswordSchema.safeParse({
      password: VALID,
      confirmPassword: "Password2!",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["confirmPassword"]);
    expect(result.error?.issues[0]?.message).toBe("Passwords do not match");
  });

  it("does not run the match refine when the password itself is weak", () => {
    const result = setPasswordSchema.safeParse({
      password: "weak",
      confirmPassword: "weak",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.every((i) => i.path[0] === "password")).toBe(
      true,
    );
  });
});

describe("changePasswordSchema", () => {
  it("accepts a current password plus matching strong new passwords", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "anything",
        newPassword: VALID,
        confirmPassword: VALID,
      }).success,
    ).toBe(true);
  });

  it("requires a non-empty current password", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "",
      newPassword: VALID,
      confirmPassword: VALID,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["currentPassword"]);
    expect(result.error?.issues[0]?.message).toBe(
      "Current password is required",
    );
  });

  it("reports a mismatch on the confirmPassword path", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "anything",
      newPassword: VALID,
      confirmPassword: "Password2!",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["confirmPassword"]);
    expect(result.error?.issues[0]?.message).toBe("Passwords do not match");
  });
});
