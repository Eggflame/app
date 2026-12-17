export type StatusTone =
  | "not-started"
  | "running"
  | "done"
  | "stopped"
  | "late"
  | "failed"
  | "yours"
  | "yours-late";

export type StatusIcon =
  | "dashed"
  | "half"
  | "check"
  | "slash"
  | "archive"
  | "clock"
  | "alert"
  | "arrow";

export interface StatusDefinition {
  label: string;
  tone: StatusTone;
  meaning: string;
  icon?: StatusIcon;
}

/**
 * One word can mean different things per object ("pending" is a payout to
 * release, unapproved work, or an unconfirmed email), so a status is always
 * read together with the kind of thing it belongs to.
 *
 * A badge follows three rules. The icon is the stage: not started, running,
 * done, stopped. Red is a problem: late or failed. A solid pill waits on the
 * person reading it, so the tone depends on the reader: an overdue invoice is
 * "yours-late" for the brand that has to pay it.
 */
export const STATUS_REGISTRY = {
  campaign: {
    draft: {
      label: "Draft",
      tone: "not-started",
      meaning: "Not activated yet.",
    },
    active: {
      label: "Active",
      tone: "running",
      meaning: "Running.",
    },
    completed: {
      label: "Completed",
      tone: "done",
      meaning:
        "Invoice paid, every deliverable approved, every payout released.",
    },
    cancelled: {
      label: "Cancelled",
      tone: "stopped",
      meaning: "Stopped before it finished.",
    },
    archived: {
      label: "Archived",
      tone: "stopped",
      meaning: "Hidden from the default list.",
      icon: "archive",
    },
  },
  invoice: {
    draft: {
      label: "Draft",
      tone: "not-started",
      meaning: "Not sent to the brand yet.",
    },
    open: {
      label: "Open",
      tone: "running",
      meaning: "Sent. Waiting on the brand to pay.",
    },
    paid: {
      label: "Paid",
      tone: "done",
      meaning: "The brand paid.",
    },
    void: {
      label: "Void",
      tone: "stopped",
      meaning: "Cancelled in Stripe. Nothing is owed.",
    },
    uncollectible: {
      label: "Uncollectible",
      tone: "failed",
      meaning: "Marked in Stripe as not collectable.",
    },
  },
  brandInvoice: {
    open: {
      label: "To pay",
      tone: "yours",
      meaning: "Waiting on your payment.",
    },
    overdue: {
      label: "Overdue",
      tone: "yours-late",
      meaning: "Past its due date. Waiting on your payment.",
    },
    paid: {
      label: "Paid",
      tone: "done",
      meaning: "Paid in full.",
    },
    uncollectible: {
      label: "Closed",
      tone: "stopped",
      meaning: "This invoice is closed.",
    },
  },
  payout: {
    awaiting_payment: {
      label: "Awaiting payment",
      tone: "running",
      meaning: "Waiting on the brand to pay the invoice.",
    },
    awaiting_sign_off: {
      label: "Needs sign-off",
      tone: "yours",
      meaning: "The invoice is paid. Approve the deliverable to release.",
    },
    pending: {
      label: "Ready to release",
      tone: "yours",
      meaning: "The invoice is paid and the deliverable is approved.",
    },
    blocked: {
      label: "Blocked",
      tone: "failed",
      meaning: "The brand invoice was refunded or credited.",
    },
    cancelled: {
      label: "Cancelled",
      tone: "stopped",
      meaning: "The campaign is cancelled. This payout is not released.",
    },
    archived: {
      label: "Archived",
      tone: "stopped",
      meaning: "The campaign is archived. Unarchive it to release this payout.",
      icon: "archive",
    },
    released: {
      label: "Released",
      tone: "done",
      meaning: "Transferred to the creator.",
    },
    reversed: {
      label: "Reversed",
      tone: "failed",
      meaning: "Stripe took the full transfer back from the creator.",
    },
    partly_reversed: {
      label: "Partly reversed",
      tone: "late",
      meaning: "Stripe took part of the transfer back from the creator.",
    },
  },
  post: {
    in_progress: {
      label: "In progress",
      tone: "running",
      meaning: "The creator is working on it.",
    },
    published: {
      label: "Published",
      tone: "done",
      meaning: "The post is live.",
    },
    overdue: {
      label: "Overdue",
      tone: "late",
      meaning: "Past its deadline and not published.",
    },
  },
  work: {
    pending: {
      label: "Pending",
      tone: "not-started",
      meaning: "Not approved yet.",
    },
    processing: {
      label: "Processing",
      tone: "running",
      meaning: "Approved. The payout is not sent yet.",
    },
    paid: {
      label: "Paid",
      tone: "done",
      meaning: "The payout is sent.",
    },
  },
  creatorStage: {
    invited: {
      label: "Invited",
      tone: "not-started",
      meaning: "Has not set a password yet.",
    },
    onboarding: {
      label: "Onboarding",
      tone: "running",
      meaning: "Signed in. No Stripe account yet.",
    },
    stripe_pending: {
      label: "Stripe pending",
      tone: "running",
      meaning: "Has a Stripe account that is not verified yet.",
    },
    verified: {
      label: "Verified",
      tone: "done",
      meaning: "Verified on Stripe. Can be booked and paid.",
    },
  },
  selfBilling: {
    agreed: {
      label: "Agreed",
      tone: "done",
      meaning: "The creator accepted that Eggflame issues invoices for them.",
    },
    not_agreed: {
      label: "Not agreed",
      tone: "not-started",
      meaning: "No acceptance on record. Payouts are not blocked.",
    },
  },
  member: {
    active: {
      label: "Joined",
      tone: "done",
      meaning: "Can sign in.",
    },
    pending: {
      label: "Invited",
      tone: "not-started",
      meaning: "Has not confirmed the email yet.",
    },
    invited: {
      label: "Invited",
      tone: "not-started",
      meaning: "Has not accepted the invitation yet.",
    },
    expired: {
      label: "Expired",
      tone: "late",
      meaning: "The invitation ran out. Send a new one.",
    },
    canceled: {
      label: "Cancelled",
      tone: "stopped",
      meaning: "The invitation was withdrawn.",
    },
  },
} as const satisfies Record<string, Record<string, StatusDefinition>>;

export type StatusKind = keyof typeof STATUS_REGISTRY;

export function findStatusDefinition(
  kind: StatusKind | undefined,
  status: string,
): StatusDefinition | undefined {
  if (!kind) return undefined;
  const definitions: Record<string, StatusDefinition> = STATUS_REGISTRY[kind];
  return definitions[status.toLowerCase()];
}

export function statusLabel(kind: StatusKind, status: string): string {
  return findStatusDefinition(kind, status)?.label ?? status;
}
