import { RecordNotFound } from "@/components/shared/admin/shared/record-not-found";

export default function NotFound() {
  return (
    <RecordNotFound
      record="Payout"
      href="/admin/payouts"
      back="Back to payouts"
    />
  );
}
