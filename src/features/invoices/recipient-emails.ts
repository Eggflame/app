import { InvoiceEmail } from "@/emails/invoice-email";
import { normalizeInvoiceRecipients } from "@/features/brands/schema";
import { email } from "@/lib/email";
import { formatCurrency, formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import { asCents, sumCents } from "@/lib/money";
import {
  claimInvoiceRecipientEmail,
  getInvoiceForRecipientEmail,
  releaseInvoiceRecipientEmail,
} from "./db";

const SENT_STATUSES = new Set(["open", "paid"]);

type RecipientInvoice = NonNullable<
  Awaited<ReturnType<typeof getInvoiceForRecipientEmail>>
>;

function recipientsOf(invoice: RecipientInvoice): string[] {
  const billingEmail = invoice.brand.billingEmail?.trim().toLowerCase();
  return normalizeInvoiceRecipients(invoice.brand.invoiceRecipients).filter(
    (recipient) => recipient !== billingEmail,
  );
}

async function renderInvoiceEmail(
  invoice: RecipientInvoice,
  hostedInvoiceUrl: string,
) {
  const invoiceNumber = invoice.stripeInvoiceNumber ?? invoice.id;
  const brandName = invoice.brand.organization.name;
  const total = formatCurrency(
    asCents(invoice.stripeInvoiceAmountDue) ?? sumCents(),
    invoice.stripeInvoiceCurrency ?? invoice.currency,
    "en-US",
  );
  const dueDate = invoice.stripeInvoiceDueDate
    ? formatDate(invoice.stripeInvoiceDueDate, {
        locale: "en-US",
        timeZone: "UTC",
      })
    : null;
  const html = await email.render(
    InvoiceEmail({
      invoiceNumber,
      brandName,
      campaignName: invoice.campaign.name,
      total,
      dueDate,
      hostedInvoiceUrl,
      invoicePdfUrl: invoice.stripeInvoicePdf,
    }),
  );
  const text = [
    `Invoice ${invoiceNumber} for ${brandName}`,
    `Campaign: ${invoice.campaign.name}`,
    `Total: ${total}`,
    ...(dueDate ? [`Due date: ${dueDate}`] : []),
    `View invoice: ${hostedInvoiceUrl}`,
    ...(invoice.stripeInvoicePdf ? [`PDF: ${invoice.stripeInvoicePdf}`] : []),
  ].join("\n");
  return {
    subject: `Invoice ${invoiceNumber} for ${brandName}`,
    html,
    text,
  };
}

async function sendOne(
  invoiceId: string,
  recipient: string,
  message: Awaited<ReturnType<typeof renderInvoiceEmail>>,
): Promise<"sent" | "skipped" | "failed"> {
  if (!(await claimInvoiceRecipientEmail(invoiceId, recipient))) {
    return "skipped";
  }
  try {
    await email.send({
      to: recipient,
      ...message,
      replyTo: "support@eggflame.com",
    });
    return "sent";
  } catch (error) {
    logger.error(
      { err: error, invoiceId },
      "Invoice email to an extra recipient failed; released its claim",
    );
    await releaseInvoiceRecipientEmail(invoiceId, recipient);
    return "failed";
  }
}

/**
 * Sends Eggflame's own invoice email to each extra recipient of the brand,
 * once per invoice and address. Stripe emails the billing email itself, and
 * the Stripe API cannot add recipients, so the recipients never reach Stripe.
 * Never throws: a failed address is logged and the others still get it.
 */
export async function sendInvoiceToExtraRecipients(invoiceId: string) {
  try {
    const invoice = await getInvoiceForRecipientEmail(invoiceId);
    if (!invoice) return;
    const hostedInvoiceUrl = invoice.stripeInvoiceHostedUrl;
    if (
      !hostedInvoiceUrl ||
      !SENT_STATUSES.has(invoice.stripeInvoiceStatus ?? "")
    ) {
      return;
    }
    const recipients = recipientsOf(invoice);
    if (recipients.length === 0) return;

    const message = await renderInvoiceEmail(invoice, hostedInvoiceUrl);
    const outcomes: Record<string, number> = { sent: 0, skipped: 0, failed: 0 };
    for (const recipient of recipients) {
      const outcome = await sendOne(invoiceId, recipient, message).catch(
        (error: unknown) => {
          logger.error(
            { err: error, invoiceId },
            "Could not claim or release an invoice email to an extra recipient",
          );
          return "failed" as const;
        },
      );
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    }
    logger.info({ invoiceId, ...outcomes }, "Sent invoice to extra recipients");
  } catch (error) {
    logger.error(
      { err: error, invoiceId },
      "Could not send the invoice to its extra recipients",
    );
  }
}
