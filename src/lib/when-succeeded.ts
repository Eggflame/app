type ActionResult = {
  data?: unknown;
  serverError?: unknown;
  validationErrors?: unknown;
};

/** Reports an action's success even if its refresh unmounted the caller. Failures are left to the hook's `onError`. */
export function whenSucceeded<Result extends ActionResult>(
  execution: Promise<Result | undefined>,
  report: (data: Result["data"]) => void,
): Promise<void> {
  return execution.then(
    (result) => {
      if (
        result?.serverError === undefined &&
        result?.validationErrors === undefined
      ) {
        report(result?.data);
      }
    },
    () => {},
  );
}
