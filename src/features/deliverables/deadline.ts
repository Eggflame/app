import type { DeliverableStatus } from "@/features/deliverables/status";
import { utcMidnight } from "@/features/deliverables/tracked-link-daily-clicks";

export const UTC_DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
};

export function isDeliverableOverdue(
  deliverable: {
    deadline: Date | string | null | undefined;
    publishedUrl: string | null | undefined;
    status?: DeliverableStatus | null;
  },
  today: Date = new Date(),
): boolean {
  if (!deliverable.deadline) return false;
  if (deliverable.status === "approved") return false;
  if (
    typeof deliverable.publishedUrl === "string" &&
    deliverable.publishedUrl.trim().length > 0
  ) {
    return false;
  }
  const deadlineDate =
    deliverable.deadline instanceof Date
      ? deliverable.deadline
      : new Date(deliverable.deadline);
  return utcMidnight(today) > utcMidnight(deadlineDate);
}
