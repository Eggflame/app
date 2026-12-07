import { RecordNotFound } from "@/components/shared/admin/shared/record-not-found";

export default function NotFound() {
  return (
    <RecordNotFound
      record="Campaign"
      href="/admin/campaigns"
      back="Back to campaigns"
    />
  );
}
