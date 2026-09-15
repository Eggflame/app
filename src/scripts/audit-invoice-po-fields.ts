import "dotenv/config";
import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@/config/stripe-api-version";

/**
 * Read-only audit: scans all platform (brand) invoices on Stripe and reports
 * which already carry an invoice custom field (e.g. a manually-added "PO Number").
 * Run with: `pnpm tsx src/scripts/audit-invoice-po-fields.ts`
 */

const stripe = new Stripe(`${process.env.STRIPE_API_KEY}`, {
  apiVersion: STRIPE_API_VERSION,
});

async function main() {
  const key = `${process.env.STRIPE_API_KEY}`;
  process.stdout.write(
    `Using key mode: ${key.startsWith("sk_live") ? "LIVE" : key.startsWith("sk_test") ? "TEST" : "UNKNOWN"}\n\n`,
  );

  let total = 0;
  let withCustomFields = 0;
  let withPoNumber = 0;

  for await (const invoice of stripe.invoices.list({ limit: 100 })) {
    total++;
    const fields = invoice.custom_fields ?? [];
    if (fields.length === 0) continue;
    withCustomFields++;
    const po = fields.find((f) => f.name.toLowerCase().includes("po"));
    if (po) withPoNumber++;
    process.stdout.write(
      `${invoice.id} | ${invoice.number ?? "(no number)"} | status=${invoice.status} | ` +
        `${fields.map((f) => `${f.name}=${f.value}`).join(", ")}\n`,
    );
  }

  process.stdout.write(
    `\nScanned ${total} invoices | ${withCustomFields} with any custom field | ${withPoNumber} with a PO-like field\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
