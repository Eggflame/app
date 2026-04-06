import { setupServer } from "msw/node";
import { stripeHandlers } from "./stripe-handlers";

console.log("[msw/server] module loaded, creating server with", stripeHandlers.length, "handlers");

export const mswServer = setupServer(...stripeHandlers);

/** Start MSW with strict mode — unmocked Stripe requests fail immediately */
export function startStripeMock() {
  console.log("[msw/server] startStripeMock() called");
  mswServer.listen({
    onUnhandledRequest(request, print) {
      const url = new URL(request.url);
      console.log("[msw/server] request:", request.method, request.url, "-> handled:", url.hostname !== "api.stripe.com" ? "passthrough" : "UNMOCKED");
      if (url.hostname === "api.stripe.com") {
        throw new Error(
          `[MSW] Unmocked Stripe request: ${request.method} ${request.url}`,
        );
      }
      // Let non-Stripe requests pass through
    },
  });
  console.log("[msw/server] ✅ mswServer.listen() complete");
}

export function stopStripeMock() {
  mswServer.close();
}
