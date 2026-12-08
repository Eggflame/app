import { expect, test } from "@playwright/test";
import {
  CONTEXT_OPTIONS,
  DATABASE_URL,
  stackFor,
  WORKER_HEADER,
} from "../setup/sandbox";

test.describe("each worker reaches only its own stack", () => {
  test("the page, the request fixture and a new context hit this worker's app", async ({
    page,
    request,
    browser,
  }, testInfo) => {
    const worker = String(testInfo.parallelIndex);

    const navigation = await page.goto("/login");
    expect(navigation?.headers()[WORKER_HEADER]).toBe(worker);

    const api = await request.get("/login");
    expect(api.headers()[WORKER_HEADER]).toBe(worker);

    const context = await browser.newContext(CONTEXT_OPTIONS);
    const other = await (await context.newPage()).goto("/login");
    expect(other?.headers()[WORKER_HEADER]).toBe(worker);
    await context.close();

    expect(DATABASE_URL).toBe(stackFor(testInfo.parallelIndex).databaseUrl);
  });
});
