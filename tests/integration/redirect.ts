/**
 * Runs an action that ends in a redirect to `<pathPrefix>/<id>` on success.
 * Returns the id from the redirect, or the action result when it did not redirect.
 */
export async function createdIdFromRedirect<R>(
  pathPrefix: string,
  run: () => Promise<R>,
): Promise<{ id: string | null; result: R | undefined }> {
  try {
    return { id: null, result: await run() };
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    const path = digest.startsWith("NEXT_REDIRECT;")
      ? digest.split(";")[2]
      : "";
    const match = new RegExp(`^${pathPrefix}/([0-9a-f]{24})$`).exec(path);
    if (!match) throw error;
    return { id: match[1], result: undefined };
  }
}
