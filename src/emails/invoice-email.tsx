import { Button, Heading, Link, Section, Text } from "react-email";
import { EmailLayout } from "./components/email-layout";

export interface InvoiceEmailProps {
  invoiceNumber: string;
  brandName: string;
  campaignName: string;
  total: string;
  dueDate: string | null;
  hostedInvoiceUrl: string;
  invoicePdfUrl: string | null;
}

const rowLabel = "text-caption leading-5 text-muted m-0";
const rowValue = "text-body leading-6 text-foreground m-0 mb-3";

export const InvoiceEmail = ({
  invoiceNumber,
  brandName,
  campaignName,
  total,
  dueDate,
  hostedInvoiceUrl,
  invoicePdfUrl,
}: InvoiceEmailProps) => {
  return (
    <EmailLayout previewText={`Invoice ${invoiceNumber} for ${brandName}`}>
      <Heading className="text-title font-semibold text-foreground m-0 mb-4">
        Invoice {invoiceNumber}
      </Heading>
      <Text className="text-body leading-6 text-foreground m-0 mb-6">
        Eggflame sent a new invoice to {brandName}. You get a copy because{" "}
        {brandName} added you as an invoice recipient.
      </Text>
      <Section className="mb-6">
        <Text className={rowLabel}>Brand</Text>
        <Text className={rowValue}>{brandName}</Text>
        <Text className={rowLabel}>Campaign</Text>
        <Text className={rowValue}>{campaignName}</Text>
        <Text className={rowLabel}>Total</Text>
        <Text className={`${rowValue} font-semibold`}>{total}</Text>
        {dueDate ? (
          <>
            <Text className={rowLabel}>Due date</Text>
            <Text className={rowValue}>{dueDate}</Text>
          </>
        ) : null}
      </Section>
      <Button
        className="bg-brand rounded-md text-brand-foreground text-body font-semibold no-underline text-center px-6 py-3 w-full box-border"
        href={hostedInvoiceUrl}
      >
        View invoice
      </Button>
      {invoicePdfUrl ? (
        <Text className="text-small leading-6 text-foreground m-0 mt-6">
          Or{" "}
          <Link href={invoicePdfUrl} className="text-brand-text underline">
            download the PDF
          </Link>
          .
        </Text>
      ) : null}
    </EmailLayout>
  );
};

InvoiceEmail.PreviewProps = {
  invoiceNumber: "EF-0042",
  brandName: "Vectorbase",
  campaignName: "Spring launch",
  total: "€1,210.00",
  dueDate: "Jan 15, 2027",
  hostedInvoiceUrl: "https://invoice.stripe.com/i/acct_test/test_abc123",
  invoicePdfUrl: "https://pay.stripe.com/invoice/acct_test/test_abc123/pdf",
} satisfies InvoiceEmailProps;

export default InvoiceEmail;
