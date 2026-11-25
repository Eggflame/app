import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { TeamSettings } from "@/features/team/components/team-settings";
import type { TeamMemberRow } from "@/features/team/members";

function renderTeam(members: TeamMemberRow[]) {
  return renderToString(<TeamSettings members={members} locale="en-US" />);
}

describe("TeamSettings", () => {
  it("renders the invite form, pending cancel control, self label, and remove control", () => {
    const html = renderTeam([
      {
        id: "mem_1",
        userId: "usr_maya",
        name: "Maya Hoffmann",
        email: "maya@vectorbase.dev",
        initials: "MH",
        isCurrentUser: true,
        isPending: false,
        invitedAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: "mem_2",
        userId: "usr_lena",
        name: "",
        email: "lena@vectorbase.dev",
        initials: "L",
        isCurrentUser: false,
        isPending: true,
        invitedAt: new Date("2026-11-22T00:00:00.000Z"),
      },
      {
        id: "mem_3",
        userId: "usr_alex",
        name: "",
        email: "alex@vectorbase.dev",
        initials: "A",
        isCurrentUser: false,
        isPending: false,
        invitedAt: new Date("2026-11-20T00:00:00.000Z"),
      },
    ]);

    expect(html).toContain("Invite teammate");
    expect(html).toContain("Send invite");
    expect(html).toMatch(/<form[^>]*novalidate/i);
    expect(html).toMatch(/>invited<\/span>/i);
    expect(html).toContain("Cancel");
    expect(html).toContain("Remove");
    expect(html).toContain(">You</span>");
    expect(html).not.toContain("You are the only member on this account.");
    expect(html.match(/alex@vectorbase\.dev/g)).toHaveLength(1);
  });

  it("shows the solo member note when only one member exists", () => {
    const html = renderTeam([
      {
        id: "mem_1",
        userId: "usr_maya",
        name: "Maya Hoffmann",
        email: "maya@vectorbase.dev",
        initials: "MH",
        isCurrentUser: true,
        isPending: false,
        invitedAt: new Date("2026-10-01T00:00:00.000Z"),
      },
    ]);

    expect(html).toContain("You are the only member on this account.");
    expect(html).not.toContain(">Remove<");
    expect(html).not.toContain(">Cancel<");
  });
});
