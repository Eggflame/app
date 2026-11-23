import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createEmail: vi.fn(),
  createClient: vi.fn(() => ({ kind: "scw-client" })),
  render: vi.fn(async () => "<p>rendered</p>"),
}));

vi.mock("@scaleway/sdk", () => ({
  Tem: {
    v1alpha1: {
      API: class {
        createEmail = mocks.createEmail;
      },
    },
  },
}));

vi.mock("@scaleway/sdk-client", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@react-email/render", () => ({
  render: mocks.render,
}));

vi.mock("@/lib/logger");

let loggerInfo: ReturnType<typeof vi.fn>;
let loggerError: ReturnType<typeof vi.fn>;

const FULL = {
  SCW_ACCESS_KEY: "SCWACCESS",
  SCW_SECRET_KEY: "scw-secret",
  SCW_DEFAULT_ORGANIZATION_ID: "org-id",
  SCW_DEFAULT_PROJECT_ID: "project-id",
};

async function loadEmail(env: Partial<typeof FULL> = {}) {
  vi.stubEnv("SCW_ACCESS_KEY", env.SCW_ACCESS_KEY);
  vi.stubEnv("SCW_SECRET_KEY", env.SCW_SECRET_KEY);
  vi.stubEnv("SCW_DEFAULT_ORGANIZATION_ID", env.SCW_DEFAULT_ORGANIZATION_ID);
  vi.stubEnv("SCW_DEFAULT_PROJECT_ID", env.SCW_DEFAULT_PROJECT_ID);
  vi.resetModules();
  const { logger } = await import("./logger");
  loggerInfo = vi.mocked(logger.info);
  loggerError = vi.mocked(logger.error);
  const { email } = await import("./email");
  return email;
}

const OPTIONS = {
  to: "creator@example.com",
  subject: "Welcome",
  html: "<h1>Hi</h1>",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createEmail.mockResolvedValue({ id: "email_1" });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("email.send with no Scaleway credentials", () => {
  it("logs the message instead of calling Scaleway", async () => {
    const email = await loadEmail();

    await email.send(OPTIONS);

    const lines = loggerInfo.mock.calls.map((c) => c[0]);
    expect(lines).toContain("📧 Sending Email to: creator@example.com");
    expect(lines).toContain("Subject: Welcome");
    expect(lines).toContain("<h1>Hi</h1>");
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createEmail).not.toHaveBeenCalled();
  });

  it("logs the Reply-To line only when replyTo is provided", async () => {
    const email = await loadEmail();

    await email.send(OPTIONS);
    expect(loggerInfo.mock.calls.flat()).not.toContain(
      "Reply-To: support@eggflame.com",
    );

    await email.send({ ...OPTIONS, replyTo: "support@eggflame.com" });
    expect(loggerInfo.mock.calls.flat()).toContain(
      "Reply-To: support@eggflame.com",
    );
  });

  it("logs the text line only when text is provided", async () => {
    const email = await loadEmail();

    await email.send(OPTIONS);
    expect(loggerInfo.mock.calls.flat()).not.toContain("Sign in: url");

    await email.send({ ...OPTIONS, text: "Sign in: url" });
    expect(loggerInfo.mock.calls.flat()).toContain("Sign in: url");
  });

  it("still uses the logger when only some credentials are set (project id missing)", async () => {
    const email = await loadEmail({
      SCW_ACCESS_KEY: FULL.SCW_ACCESS_KEY,
      SCW_SECRET_KEY: FULL.SCW_SECRET_KEY,
    });

    await email.send(OPTIONS);

    expect(mocks.createEmail).not.toHaveBeenCalled();
    expect(loggerInfo).toHaveBeenCalled();
  });

  it("does not require the organization id for the Scaleway switch", async () => {
    const email = await loadEmail({
      ...FULL,
      SCW_DEFAULT_ORGANIZATION_ID: undefined,
    });

    await email.send(OPTIONS);

    expect(mocks.createEmail).toHaveBeenCalledTimes(1);
  });
});

describe("email.send with Scaleway credentials", () => {
  it("builds the client from env with the fr-par region and zone", async () => {
    const email = await loadEmail(FULL);

    await email.send(OPTIONS);

    expect(mocks.createClient).toHaveBeenCalledWith({
      accessKey: "SCWACCESS",
      secretKey: "scw-secret",
      defaultOrganizationId: "org-id",
      defaultProjectId: "project-id",
      defaultRegion: "fr-par",
      defaultZone: "fr-par-1",
    });
  });

  it("sends the exact Scaleway payload, falling back to html for the text body when text is omitted", async () => {
    const email = await loadEmail(FULL);

    await email.send(OPTIONS);

    expect(mocks.createEmail).toHaveBeenCalledWith({
      from: { email: "noreply@eggflame.com", name: "Eggflame" },
      to: [{ email: "creator@example.com" }],
      subject: "Welcome",
      text: "<h1>Hi</h1>",
      html: "<h1>Hi</h1>",
    });
    expect(loggerInfo).not.toHaveBeenCalled();
  });

  it("sends the provided text as the plain-text body instead of the html", async () => {
    const email = await loadEmail(FULL);

    await email.send({ ...OPTIONS, text: "Hi there" });

    expect(mocks.createEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Hi there",
        html: "<h1>Hi</h1>",
      }),
    );
  });

  it("adds a Reply-To additional header only when replyTo is provided", async () => {
    const email = await loadEmail(FULL);

    await email.send({ ...OPTIONS, replyTo: "support@eggflame.com" });

    expect(mocks.createEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        additionalHeaders: [{ key: "Reply-To", value: "support@eggflame.com" }],
      }),
    );
  });

  it("reuses one client across sends", async () => {
    const email = await loadEmail(FULL);

    await email.send(OPTIONS);
    await email.send({ ...OPTIONS, to: "other@example.com" });

    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.createEmail).toHaveBeenCalledTimes(2);
  });

  it("logs and rethrows a wrapped error without the recipient when Scaleway fails", async () => {
    const email = await loadEmail(FULL);
    const cause = new Error("scw down");
    mocks.createEmail.mockRejectedValue(cause);

    const error = await email.send(OPTIONS).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Failed to send email");
    expect((error as Error).cause).toBe(cause);
    expect(loggerError).toHaveBeenCalledWith(
      { err: cause },
      "Failed to send email",
    );
  });

  it("locks the provider choice at module load time", async () => {
    const email = await loadEmail(FULL);
    vi.unstubAllEnvs();

    await email.send(OPTIONS);

    expect(mocks.createEmail).toHaveBeenCalledTimes(1);
    expect(loggerInfo).not.toHaveBeenCalled();
  });
});

describe("email.render", () => {
  it("delegates to @react-email/render", async () => {
    const email = await loadEmail();
    const element = createElement("p", null, "hi");

    await expect(email.render(element)).resolves.toBe("<p>rendered</p>");
    expect(mocks.render).toHaveBeenCalledWith(element);
  });
});
