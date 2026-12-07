export type WebhookSubscription = {
  url: string;
  status: string;
  enabledEvents: string[];
  eventsFrom: string[];
};

export function findWebhookGaps(
  path: string,
  handledEvents: readonly string[],
  subscriptions: WebhookSubscription[],
) {
  const reports = subscriptions
    .filter(
      ({ url, status }) =>
        status === "enabled" && new URL(url).pathname === path,
    )
    .map(({ url, enabledEvents, eventsFrom }) => {
      const enabled = new Set(
        eventsFrom.includes("@self") ? enabledEvents : [],
      );
      return {
        url: url as string | null,
        missing: enabled.has("*")
          ? []
          : handledEvents.filter((event) => !enabled.has(event)),
      };
    });

  return reports.length > 0
    ? reports
    : [{ url: null, missing: [...handledEvents] }];
}
