export interface Worktree {
  path: string;
  head: string;
  branch?: string;
  locked: boolean;
}

export interface PullRequest {
  headRefName: string;
  headRefOid: string;
  state: "OPEN" | "MERGED" | "CLOSED";
}

export interface Facts {
  dirty: boolean;
  inMain: boolean;
  busy: boolean;
  pullRequests: PullRequest[];
}

export type Verdict = { remove: true } | { remove: false; reason: string };

export const BUILD_OUTPUT = [".next", ".sandbox/next"];

export const parseWorktrees = (porcelain: string): Worktree[] =>
  porcelain
    .trim()
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const fields = new Map(
        block.split("\n").map((line) => {
          const space = line.indexOf(" ");
          return space === -1
            ? [line, ""]
            : [line.slice(0, space), line.slice(space + 1)];
        }),
      );
      return {
        path: fields.get("worktree") ?? "",
        head: fields.get("HEAD") ?? "",
        branch: fields.get("branch")?.replace(/^refs\/heads\//, ""),
        locked: fields.has("locked"),
      };
    });

export const judge = (
  worktree: Worktree,
  facts: Facts,
  keep: { main: string; self: string },
): Verdict => {
  if (worktree.path === keep.main) {
    return { remove: false, reason: "main checkout" };
  }
  if (worktree.path === keep.self) {
    return { remove: false, reason: "this worktree" };
  }
  if (worktree.locked) return { remove: false, reason: "locked" };
  if (facts.busy) return { remove: false, reason: "a process runs in it" };
  if (facts.dirty) return { remove: false, reason: "uncommitted changes" };
  if (worktree.branch === "main") {
    return { remove: false, reason: "default branch" };
  }
  if (!worktree.branch) {
    return facts.inMain
      ? { remove: true }
      : { remove: false, reason: "detached, not in main" };
  }

  const prs = facts.pullRequests.filter(
    ({ headRefName }) => headRefName === worktree.branch,
  );
  if (prs.some(({ state }) => state === "OPEN")) {
    return { remove: false, reason: "PR open" };
  }
  const finished = prs.filter(({ state }) => state !== "OPEN");
  if (!facts.inMain && finished.length === 0) {
    return { remove: false, reason: "not merged" };
  }
  const landed =
    facts.inMain ||
    finished.some(({ headRefOid }) => headRefOid === worktree.head);
  if (!landed) return { remove: false, reason: "commits after the PR" };
  return { remove: true };
};
