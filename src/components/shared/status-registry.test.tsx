import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CREATOR_STAGE_LABELS,
  CREATOR_STAGES,
} from "@/features/creators/stage";
import { StatusBadge } from "./status-badge";
import {
  findStatusDefinition,
  STATUS_REGISTRY,
  type StatusKind,
  statusLabel,
} from "./status-registry";

const kinds = Object.keys(STATUS_REGISTRY) as StatusKind[];

describe("STATUS_REGISTRY", () => {
  it("gives every status a label, a tone and a meaning", () => {
    for (const kind of kinds) {
      for (const [status, definition] of Object.entries(
        STATUS_REGISTRY[kind],
      )) {
        expect(definition.label, `${kind}.${status}`).not.toBe("");
        expect(definition.meaning, `${kind}.${status}`).toMatch(/\.$/);
      }
    }
  });

  it("gives the same word one look, apart from the solid fill for the reader who must act", () => {
    const withoutReader = (tone: string) =>
      tone === "yours-late" ? "late" : tone;
    const toneByLabel = new Map<string, string>();
    for (const kind of kinds) {
      for (const definition of Object.values(STATUS_REGISTRY[kind])) {
        const tone = withoutReader(definition.tone);
        const known = toneByLabel.get(definition.label);
        if (known) expect(tone, definition.label).toBe(known);
        toneByLabel.set(definition.label, tone);
      }
    }
  });

  it("never draws a draft like a cancelled or void thing", () => {
    expect(STATUS_REGISTRY.campaign.draft.tone).not.toBe(
      STATUS_REGISTRY.campaign.cancelled.tone,
    );
    expect(STATUS_REGISTRY.invoice.draft.tone).not.toBe(
      STATUS_REGISTRY.invoice.void.tone,
    );
  });

  it("uses one verb per actor: awaiting is the brand, needs is the admin", () => {
    expect(statusLabel("payout", "awaiting_payment")).toBe("Awaiting payment");
    expect(statusLabel("payout", "awaiting_sign_off")).toBe("Needs sign-off");
  });

  it("names a payout whose transfer Stripe reversed", () => {
    expect(statusLabel("payout", "reversed")).toBe("Reversed");
    expect(statusLabel("payout", "partly_reversed")).toBe("Partly reversed");
  });

  it("keeps Stripe's words out of the brand and creator apps", () => {
    const labels = [
      ...Object.values(STATUS_REGISTRY.brandInvoice),
      ...Object.values(STATUS_REGISTRY.post),
      ...Object.values(STATUS_REGISTRY.work),
    ].map((definition) => definition.label);
    for (const word of ["Open", "Void", "Uncollectible", "Stripe"]) {
      expect(labels.join(" ")).not.toContain(word);
    }
  });

  it("separates a payout that waits on the brand from one that waits on us", () => {
    expect(STATUS_REGISTRY.payout.awaiting_payment.tone).toBe("running");
    expect(STATUS_REGISTRY.payout.awaiting_sign_off.tone).toBe("yours");
    expect(STATUS_REGISTRY.payout.pending.tone).toBe("yours");
    expect(statusLabel("payout", "pending")).toBe("Ready to release");
  });

  it("does not draw an open invoice like an uncollectible or a void one", () => {
    const { open, uncollectible, void: voided } = STATUS_REGISTRY.invoice;
    expect(new Set([open.tone, uncollectible.tone, voided.tone]).size).toBe(3);
  });

  it("uses the creator stage labels the filter shows", () => {
    for (const stage of CREATOR_STAGES) {
      expect(statusLabel("creatorStage", stage)).toBe(
        CREATOR_STAGE_LABELS[stage],
      );
    }
  });

  it("finds a status whatever its case, and nothing without a kind", () => {
    expect(findStatusDefinition("invoice", "PAID")?.tone).toBe("done");
    expect(findStatusDefinition(undefined, "paid")).toBeUndefined();
  });
});

describe("StatusBadge with a kind", () => {
  it("reads the same word by the object it belongs to", () => {
    const payout = renderToString(
      <StatusBadge status="pending" kind="payout" />,
    );
    const work = renderToString(<StatusBadge status="pending" kind="work" />);
    const member = renderToString(
      <StatusBadge status="pending" kind="member" />,
    );
    expect(payout).toContain("Ready to release");
    expect(payout).toContain('data-variant="yours"');
    expect(work).toContain("Pending");
    expect(work).toContain('data-variant="not-started"');
    expect(member).toContain("Invited");
  });

  it("explains the status on hover", () => {
    const html = renderToString(
      <StatusBadge status="open" kind="brandInvoice" />,
    );
    expect(html).toContain("To pay");
    expect(html).toContain('title="Waiting on your payment."');
  });

  it("keeps the generic look for a status without a kind", () => {
    const html = renderToString(<StatusBadge status="overdue" />);
    expect(html).toContain("Overdue");
    expect(html).toContain('data-variant="late"');
    expect(html).toContain('data-status-icon="clock"');
  });
});
