export interface BulkConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
}

export function approveDeliverablesConfirm(
  count: number,
  autoRelease: boolean,
): BulkConfirmCopy {
  return {
    title: `Approve ${count} deliverable${count === 1 ? "" : "s"}?`,
    description: autoRelease
      ? "Creators on auto-payout are released immediately, and a fired transfer can't be undone."
      : "You can undo each until its payout transfer fires.",
    confirmLabel: `Approve ${count}`,
  };
}

export function releasePayoutsConfirm(
  count: number,
  sumLabel: string,
  creatorNames: string[],
): BulkConfirmCopy {
  return {
    title: `Release ${count} payout${count === 1 ? "" : "s"}?`,
    description: `This transfers ${sumLabel} to ${creatorNames.join(", ")} via Stripe. This action cannot be undone.`,
    confirmLabel: "Release now",
  };
}
