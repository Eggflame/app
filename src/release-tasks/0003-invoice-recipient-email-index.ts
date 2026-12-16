import { indexTask } from "@/scripts/index-task";

export default indexTask(
  "invoice_recipient_email",
  {
    key: { invoiceId: 1, email: 1 },
    name: "invoice_recipient_email_invoiceId_email_key",
    unique: true,
  },
  async () => ({ blocked: false, message: "" }),
);
