import { describe, expect, it } from "vitest";
import { type Facts, judge, parseWorktrees, type Worktree } from "./worktrees";

const keep = { main: "/repo", self: "/wt/self" };

const worktree: Worktree = {
  path: "/wt/feature",
  head: "abc",
  branch: "feature",
  locked: false,
};

const facts = (overrides: Partial<Facts> = {}): Facts => ({
  dirty: false,
  unpushed: true,
  inMain: false,
  busy: false,
  pullRequests: [
    { headRefName: "feature", headRefOid: "abc", state: "MERGED" },
  ],
  ...overrides,
});

describe("judge", () => {
  it("removes a clean worktree whose PR merged at its HEAD", () => {
    expect(judge(worktree, facts(), keep)).toEqual({ remove: true });
  });

  it("removes a clean worktree whose PR was closed at its HEAD", () => {
    const closed = facts({
      pullRequests: [
        { headRefName: "feature", headRefOid: "abc", state: "CLOSED" },
      ],
    });
    expect(judge(worktree, closed, keep)).toEqual({ remove: true });
  });

  it("removes a clean branch that main already contains", () => {
    expect(
      judge(worktree, facts({ inMain: true, pullRequests: [] }), keep),
    ).toEqual({ remove: true });
  });

  it.each([
    ["main checkout", { ...worktree, path: "/repo" }, facts()],
    ["this worktree", { ...worktree, path: "/wt/self" }, facts()],
    ["locked", { ...worktree, locked: true }, facts()],
    ["detached, not in main", { ...worktree, branch: undefined }, facts()],
    ["a process runs in it", worktree, facts({ busy: true })],
    ["uncommitted changes", worktree, facts({ dirty: true })],
    [
      "PR open",
      worktree,
      facts({
        pullRequests: [
          { headRefName: "feature", headRefOid: "old", state: "CLOSED" },
          { headRefName: "feature", headRefOid: "abc", state: "OPEN" },
        ],
      }),
    ],
    ["not merged", worktree, facts({ pullRequests: [] })],
    [
      "unpushed commits",
      { ...worktree, head: "newer" },
      facts({ unpushed: true }),
    ],
  ])("keeps it when: %s", (reason, tree, known) => {
    expect(judge(tree, known, keep)).toEqual({ remove: false, reason });
  });

  it("removes a merged branch with local commits that are on a remote", () => {
    expect(
      judge({ ...worktree, head: "newer" }, facts({ unpushed: false }), keep),
    ).toEqual({ remove: true });
  });

  it("removes a clean detached HEAD that main contains", () => {
    expect(
      judge({ ...worktree, branch: undefined }, facts({ inMain: true }), keep),
    ).toEqual({ remove: true });
  });

  it("keeps a dirty detached HEAD that main contains", () => {
    expect(
      judge(
        { ...worktree, branch: undefined },
        facts({ inMain: true, dirty: true }),
        keep,
      ),
    ).toEqual({ remove: false, reason: "uncommitted changes" });
  });

  it("ignores PRs of other branches", () => {
    const other = facts({
      pullRequests: [
        { headRefName: "other", headRefOid: "abc", state: "MERGED" },
      ],
    });
    expect(judge(worktree, other, keep)).toEqual({
      remove: false,
      reason: "not merged",
    });
  });
});

describe("parseWorktrees", () => {
  it("reads git worktree list --porcelain", () => {
    const porcelain = [
      "worktree /repo",
      "HEAD 111",
      "branch refs/heads/main",
      "",
      "worktree /wt/a",
      "HEAD 222",
      "branch refs/heads/feat/a",
      "locked reason here",
      "",
      "worktree /wt/b",
      "HEAD 333",
      "detached",
      "",
    ].join("\n");

    expect(parseWorktrees(porcelain)).toEqual([
      { path: "/repo", head: "111", branch: "main", locked: false },
      { path: "/wt/a", head: "222", branch: "feat/a", locked: true },
      { path: "/wt/b", head: "333", branch: undefined, locked: false },
    ]);
  });
});
