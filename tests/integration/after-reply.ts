const pending: Promise<unknown>[] = [];

/** Stands in for `after` from `next/server`: the work starts once the caller yields, and nobody awaits it. */
export function after(work: () => unknown): void {
  pending.push(Promise.resolve().then(work));
}

/** Waits until every piece of work queued after a reply has finished. */
export async function afterReplySettled(): Promise<void> {
  while (pending.length > 0) {
    await Promise.allSettled(pending.splice(0));
  }
}
