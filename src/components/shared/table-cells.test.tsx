import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActiveCampaignsCell } from "./active-campaigns-cell";
import { IdentityCell } from "./identity-cell";
import { StateCell } from "./state-cell";
import { TextCell } from "./text-cell";

const LONG_EMAIL =
  "bartholomew.fitzgerald@northwind-industries-holdings.example.com";

describe("IdentityCell", () => {
  it("truncates a long name and keeps the full value readable", () => {
    const html = renderToString(<IdentityCell primary={LONG_EMAIL} />);
    expect(html).toContain("truncate");
    expect(html).toContain(`title="${LONG_EMAIL}"`);
  });

  it("puts the parent name on a muted second line", () => {
    const html = renderToString(
      <IdentityCell primary="Vectorbase 2.0 launch" secondary="Vectorbase" />,
    );
    expect(html).toContain("font-medium");
    expect(html).toContain("text-muted-foreground");
    expect(html).toContain('title="Vectorbase"');
  });

  it("renders one line when there is no parent", () => {
    const html = renderToString(
      <IdentityCell primary="Vectorbase" secondary={null} />,
    );
    expect(html).not.toContain("text-xs");
  });

  it("wraps instead of truncating when asked to", () => {
    const html = renderToString(
      <IdentityCell primary={LONG_EMAIL} overflow="wrap" />,
    );
    expect(html).toContain("wrap-anywhere");
    expect(html).not.toContain("truncate");
    expect(html).not.toContain("title=");
  });
});

describe("TextCell", () => {
  it("truncates with a title", () => {
    const html = renderToString(<TextCell>{LONG_EMAIL}</TextCell>);
    expect(html).toContain("truncate");
    expect(html).toContain(`title="${LONG_EMAIL}"`);
  });

  it("shows the placeholder for a missing value", () => {
    expect(renderToString(<TextCell>{null}</TextCell>)).toContain("–");
  });
});

describe("StateCell", () => {
  it("shows the badge alone without a detail", () => {
    const html = renderToString(<StateCell status="awaiting_payment" />);
    expect(html).toContain("Awaiting payment");
    expect(html).not.toContain("text-xs text-muted-foreground");
  });

  it("puts the detail next to the badge", () => {
    const html = renderToString(
      <StateCell status="released">Nov 30, 2026</StateCell>,
    );
    expect(html).toContain("Released");
    expect(html).toContain("Nov 30, 2026");
  });
});

describe("ActiveCampaignsCell", () => {
  it("is plain text with no icon", () => {
    const html = renderToString(<ActiveCampaignsCell count={2} />);
    expect(html).toContain("2 active");
    expect(html).not.toContain("<svg");
  });
});
