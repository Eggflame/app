import { RecordNotFound } from "@/components/shared/admin/shared/record-not-found";

export default function NotFound() {
  return (
    <RecordNotFound
      record="Creator"
      href="/admin/creators"
      back="Back to creators"
    />
  );
}
