import { RecordNotFound } from "@/components/shared/admin/shared/record-not-found";

export default function NotFound() {
  return (
    <RecordNotFound
      record="Invoice"
      href="/admin/invoices"
      back="Back to invoices"
    />
  );
}
