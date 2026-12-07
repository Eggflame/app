import { RecordNotFound } from "@/components/shared/admin/shared/record-not-found";

export default function NotFound() {
  return (
    <RecordNotFound record="Brand" href="/admin/brands" back="Back to brands" />
  );
}
