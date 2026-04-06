export async function register() {
  if (
    process.env.STRIPE_MOCK === "true" &&
    process.env.NEXT_RUNTIME === "nodejs"
  ) {
    const { startStripeMock } = await import("../e2e/mocks/server");
    startStripeMock();
    console.log("[instrumentation] ✅ MSW Stripe mock started");
  }
}
