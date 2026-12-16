import { db } from "@/lib/prisma";
import { indexTask } from "@/scripts/index-task";

export default indexTask(
  "invoice_recipient_email",
  {
    key: { invoiceId: 1, email: 1 },
    name: "invoice_recipient_email_invoiceId_email_key",
    unique: true,
  },
  async () => {
    const duplicates = (await db.invoiceRecipientEmail.aggregateRaw({
      pipeline: [
        {
          $group: {
            _id: { invoiceId: "$invoiceId", email: "$email" },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ],
    })) as unknown as unknown[];
    return {
      blocked: duplicates.length > 0,
      message: `${duplicates.length} invoice and address pairs hold more than one email claim. Delete the extra InvoiceRecipientEmail documents.`,
    };
  },
);
