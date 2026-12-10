import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createEmail: vi.fn(),
  createClient: vi.fn(() => ({ kind: "scw-client" })),
  render: vi.fn(async () => "<p>rendered</p>"),
}));

vi.mock("@scaleway/sdk-tem/v1alpha1", () => ({
  API: class {
    createEmail = mocks.createEmail;
  },
}));

vi.mock("@scaleway/sdk-client", () => ({
  createClient: mocks.createClient,
}));

vi.mock("react-email", () => ({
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

  it("still uses the logger when only some credentials are set (project id missing)", async () => {
    const email = await loadEmail({
      SCW_ACCESS_KEY: FULL.SCW_ACCESS_KEY,
      SCW_SECRET_KEY: FULL.SCW_SECRET_KEY,
    });

    await email.send(OPTIONS);

    expect(mocks.createEmail).not.toHaveBeenCalled();
    expect(loggerInfo).toHaveBeenCalled();
  });
});

describe("email.send with Scaleway credentials", () => {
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

  it("never names the recipient in the thrown error or the log message when Scaleway fails", async () => {
    const email = await loadEmail(FULL);

    await fc.assert(
      fc.asyncProperty(
        fc.emailAddress(),
        fc.string({ maxLength: 30 }),
        fc.string({ maxLength: 30 }),
        async (to, before, after) => {
          const cause = new Error(`${before}${to}${after}`);
          mocks.createEmail.mockRejectedValueOnce(cause);
          loggerError.mockClear();

          const error = await email
            .send({ ...OPTIONS, to })
            .catch((caught: unknown) => caught);

          expect(error).toBeInstanceOf(Error);
          expect((error as Error).message).not.toContain(to);
          expect((error as Error).cause).toBe(cause);
          expect(loggerError).toHaveBeenCalledTimes(1);
          const [fields, message] = loggerError.mock.calls[0];
          expect(fields).toEqual({ err: cause });
          expect(String(message)).not.toContain(to);
        },
      ),
      { numRuns: 100 },
    );
  });
});
