import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createEmail: vi.fn(),
  createClient: vi.fn(() => ({ kind: "scw-client" })),
  render: vi.fn(async () => "<p>rendered</p>"),
  loggerInfo: vi.fn(),
  loggerError: vi.fn(),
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

vi.mock("@/lib/logger", () => ({
  logger: { info: mocks.loggerInfo, warn: vi.fn(), error: mocks.loggerError },
}));

function stubNoCreds() {
  vi.stubEnv("SCW_ACCESS_KEY", undefined);
  vi.stubEnv("SCW_SECRET_KEY", undefined);
  vi.stubEnv("SCW_DEFAULT_ORGANIZATION_ID", undefined);
  vi.stubEnv("SCW_DEFAULT_PROJECT_ID", undefined);
}

function stubFullCreds() {
  vi.stubEnv("SCW_ACCESS_KEY", "SCWACCESS");
  vi.stubEnv("SCW_SECRET_KEY", "scw-secret");
  vi.stubEnv("SCW_DEFAULT_ORGANIZATION_ID", "org-id");
  vi.stubEnv("SCW_DEFAULT_PROJECT_ID", "project-id");
}

async function loadEmail() {
  vi.resetModules();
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
    stubNoCreds();
    const email = await loadEmail();

    await email.send(OPTIONS);

    const lines = mocks.loggerInfo.mock.calls.map((c) => c[0]);
    expect(lines).toContain("📧 Sending Email to: creator@example.com");
    expect(lines).toContain("Subject: Welcome");
    expect(lines).toContain("<h1>Hi</h1>");
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createEmail).not.toHaveBeenCalled();
  });

  it("logs the Reply-To line only when replyTo is provided", async () => {
    stubNoCreds();
    const email = await loadEmail();

    await email.send(OPTIONS);
    expect(mocks.loggerInfo.mock.calls.flat()).not.toContain(
      "Reply-To: support@eggflame.com",
    );

    await email.send({ ...OPTIONS, replyTo: "support@eggflame.com" });
    expect(mocks.loggerInfo.mock.calls.flat()).toContain(
      "Reply-To: support@eggflame.com",
    );
  });

  it("still uses the logger when only some credentials are set (project id missing)", async () => {
    stubNoCreds();
    vi.stubEnv("SCW_ACCESS_KEY", "SCWACCESS");
    vi.stubEnv("SCW_SECRET_KEY", "scw-secret");
    const email = await loadEmail();

    await email.send(OPTIONS);

    expect(mocks.createEmail).not.toHaveBeenCalled();
    expect(mocks.loggerInfo).toHaveBeenCalled();
  });

  it("does not require the organization id for the Scaleway switch", async () => {
    stubFullCreds();
    vi.stubEnv("SCW_DEFAULT_ORGANIZATION_ID", undefined);
    const email = await loadEmail();

    await email.send(OPTIONS);

    expect(mocks.createEmail).toHaveBeenCalledTimes(1);
  });
});

describe("email.send with Scaleway credentials", () => {
  it("builds the client from env with the fr-par region and zone", async () => {
    stubFullCreds();
    const email = await loadEmail();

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

  it("sends the exact Scaleway payload, mirroring html into the text body", async () => {
    stubFullCreds();
    const email = await loadEmail();

    await email.send(OPTIONS);

    expect(mocks.createEmail).toHaveBeenCalledWith({
      from: { email: "noreply@eggflame.com", name: "Eggflame" },
      to: [{ email: "creator@example.com" }],
      subject: "Welcome",
      text: "<h1>Hi</h1>",
      html: "<h1>Hi</h1>",
    });
    expect(mocks.loggerInfo).not.toHaveBeenCalled();
  });

  it("adds a Reply-To additional header only when replyTo is provided", async () => {
    stubFullCreds();
    const email = await loadEmail();

    await email.send({ ...OPTIONS, replyTo: "support@eggflame.com" });

    expect(mocks.createEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        additionalHeaders: [{ key: "Reply-To", value: "support@eggflame.com" }],
      }),
    );
  });

  it("reuses one client across sends", async () => {
    stubFullCreds();
    const email = await loadEmail();

    await email.send(OPTIONS);
    await email.send({ ...OPTIONS, to: "other@example.com" });

    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.createEmail).toHaveBeenCalledTimes(2);
  });

  it("logs and rethrows a wrapped error naming the recipient when Scaleway fails", async () => {
    stubFullCreds();
    const email = await loadEmail();
    mocks.createEmail.mockRejectedValue(new Error("scw down"));

    await expect(email.send(OPTIONS)).rejects.toThrow(
      "Failed to send email to creator@example.com",
    );
    expect(mocks.loggerError).toHaveBeenCalledWith(
      "Failed to send email: Error: scw down",
    );
  });

  it("locks the provider choice at module load time", async () => {
    stubFullCreds();
    const email = await loadEmail();
    vi.unstubAllEnvs();

    await email.send(OPTIONS);

    expect(mocks.createEmail).toHaveBeenCalledTimes(1);
    expect(mocks.loggerInfo).not.toHaveBeenCalled();
  });
});

describe("email.render", () => {
  it("delegates to @react-email/render", async () => {
    stubNoCreds();
    const email = await loadEmail();
    const element = createElement("p", null, "hi");

    await expect(email.render(element)).resolves.toBe("<p>rendered</p>");
    expect(mocks.render).toHaveBeenCalledWith(element);
  });
});
