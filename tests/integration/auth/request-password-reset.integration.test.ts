import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestPasswordResetAction } from "@/features/auth/actions/request-password-reset";
import { auth } from "@/lib/auth";
import { email } from "@/lib/email";
import { setActor } from "@/test/actor";
import { seedBrandUser } from "../../helpers/brand-app";
import { seedCreator } from "../../helpers/seed";
import { captureLogs, logEntries } from "../logs";
import { setForwardedFor } from "../session";

const FAILED = "Failed to send reset link. Please try again in a moment.";

let block = 0;

beforeEach(() => {
  setActor({ signedIn: false });
  block += 1;
  setForwardedFor(`203.0.${block}.${Math.floor(Math.random() * 250) + 1}`);
});

async function seededUser() {
  const { organizationId } = await seedCreator();
  return await seedBrandUser(organizationId);
}

describe("requestPasswordResetAction", () => {
  it("answers an account whose reset email fails to send the same as an unknown email", async () => {
    const user = await seededUser();
    vi.spyOn(email, "send").mockRejectedValueOnce(
      new Error("SMTP relay 10.0.0.7 refused the connection"),
    );

    const known = await requestPasswordResetAction({ email: user.email });
    const unknown = await requestPasswordResetAction({
      email: "nobody@example.com",
    });

    expect(known).toEqual({ data: undefined });
    expect(known).toEqual(unknown);
  });

  it("answers fixed copy and logs the library's error when the auth library throws", async () => {
    const user = await seededUser();
    const internal = "MongoServerError: connection pool for 10.0.0.9 closed";
    const context = await auth.$context;
    vi.spyOn(context.internalAdapter, "findUserByEmail").mockRejectedValueOnce(
      new Error(internal),
    );
    const logged = captureLogs();

    const result = await requestPasswordResetAction({ email: user.email });

    expect(result).toEqual({ serverError: FAILED });
    expect(JSON.stringify(result)).not.toContain(internal);
    const failure = logEntries(logged).find(
      (entry) => entry.message === "Password reset request failed",
    );
    expect(failure?.severity).toBe("ERROR");
    expect(JSON.stringify(failure)).toContain(internal);
    expect(logged()).not.toMatch(new RegExp(user.email, "i"));
  });
});
