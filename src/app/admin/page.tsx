import { formatDistanceToNow } from "date-fns";
import {
  ArrowRight,
  Banknote,
  Check,
  FileText,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { getRecentCampaigns } from "@/features/campaigns/db";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { NotificationsList } from "@/features/notifications/components/notifications-list";
import { getAdminNotificationsForUser } from "@/features/notifications/db";
import { countPendingPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";
import { getLocale } from "@/lib/locale";

type QueueRow = {
  title: string;
  meta: string;
  href: string;
  icon: LucideIcon;
  tone: "warning" | "info" | "muted";
  trailing: ReactNode;
};

async function AdminPage() {
  const [auth, locale] = await Promise.all([requireAdmin(), getLocale()]);

  const [invoices, pendingPayouts, recentCampaigns, notifications] =
    await Promise.all([
      getAllInvoices().then(toEnrichedInvoices),
      countPendingPayouts(),
      getRecentCampaigns(10),
      getAdminNotificationsForUser(auth.user.id),
    ]);
  const recentNotifications = notifications.items.slice(0, 5);

  const unpaidInvoices = invoices.filter(
    (inv) => inv.status !== "paid" && inv.status !== "void",
  );
  const unpaidTotal = unpaidInvoices.reduce(
    (sum, inv) => sum + inv.amountDue,
    0,
  );
  const currency = invoices[0]?.currency ?? "eur";

  const queue = buildQueue({
    unpaidCount: unpaidInvoices.length,
    unpaidTotal,
    pendingPayouts,
    currency,
  });

  const urgentCount = queue.filter((q) => q.tone !== "muted").length;
  const firstName = auth.user.name?.split(" ")[0] || "there";
  const now = new Date();
  const greeting = getGreeting(now);
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(now);

  return (
    <div className="container mx-auto space-y-10">
      <header className="flex items-end justify-between gap-4 pb-1">
        <div>
          <p className="text-[13px] text-muted-foreground">{dateLabel}</p>
          <h1 className="mt-0.5 text-[22px] font-semibold tracking-tight">
            {greeting}, {firstName}
          </h1>
        </div>
        {urgentCount === 0 ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-success">
            <Check className="size-3.5" />
            All clear
          </span>
        ) : (
          <span className="text-[13px] text-muted-foreground">
            {urgentCount} {urgentCount === 1 ? "thing needs" : "things need"}{" "}
            your attention
          </span>
        )}
      </header>

      <Section title="Your queue">
        <ul className="divide-y rounded-lg border">
          {queue.map((row) => (
            <li key={row.href}>
              <Link
                href={row.href}
                className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-muted/40"
              >
                <ToneIcon icon={row.icon} tone={row.tone} />
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium leading-tight ${
                      row.tone === "muted" ? "text-muted-foreground" : ""
                    }`}
                  >
                    {row.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {row.meta}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {row.trailing}
                  <ArrowRight className="size-4 text-muted-foreground/60 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-foreground" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Notifications"
        action={
          <Link
            href="/admin/notifications"
            className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
          >
            View all
            <ArrowRight className="size-3.5" />
          </Link>
        }
      >
        <NotificationsList
          items={recentNotifications}
          emptyLabel="No notifications yet."
        />
      </Section>

      <Section
        title="Recent campaigns"
        action={
          recentCampaigns.length > 0 ? (
            <Link
              href="/admin/campaigns"
              className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
            >
              View all
              <ArrowRight className="size-3.5" />
            </Link>
          ) : null
        }
      >
        {recentCampaigns.length === 0 ? (
          <EmptyRow>No campaigns yet.</EmptyRow>
        ) : (
          <ul className="divide-y rounded-lg border">
            {recentCampaigns.map((campaign) => (
              <li key={campaign.id}>
                <Link
                  href={`/admin/campaigns/${campaign.id}`}
                  className="group flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-muted/40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-[11px] font-semibold tracking-wide text-muted-foreground">
                      {campaign.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium leading-tight">
                        {campaign.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {campaign.brand.organization.name}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <StatusBadge status={campaign.status} />
                    <span className="hidden w-24 text-right text-xs text-muted-foreground tabular-nums sm:block">
                      {formatDistanceToNow(campaign.createdAt, {
                        addSuffix: true,
                      })}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ToneIcon({
  icon: Icon,
  tone,
}: {
  icon: LucideIcon;
  tone: "warning" | "info" | "muted";
}) {
  const styles =
    tone === "warning"
      ? "bg-warning/10 text-warning"
      : tone === "info"
        ? "bg-info/10 text-info"
        : "bg-muted text-muted-foreground";
  return (
    <div
      className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${styles}`}
    >
      <Icon className="size-4" />
    </div>
  );
}

function CountPill({
  value,
  tone,
}: {
  value: number;
  tone: "warning" | "info" | "muted";
}) {
  const styles =
    tone === "warning"
      ? "text-warning"
      : tone === "info"
        ? "text-info"
        : "text-muted-foreground";
  return (
    <span className={`text-sm font-semibold tabular-nums ${styles}`}>
      {value}
    </span>
  );
}

function EmptyRow({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function buildQueue({
  unpaidCount,
  unpaidTotal,
  pendingPayouts,
  currency,
}: {
  unpaidCount: number;
  unpaidTotal: number;
  pendingPayouts: number;
  currency: string;
}): QueueRow[] {
  const invoiceTone = unpaidCount > 0 ? "warning" : "muted";
  const payoutTone = pendingPayouts > 0 ? "info" : "muted";

  return [
    {
      title:
        unpaidCount === 0
          ? "No unpaid invoices"
          : `${unpaidCount} unpaid invoice${unpaidCount === 1 ? "" : "s"}`,
      meta:
        unpaidCount === 0
          ? "All invoices are settled."
          : `${formatCurrency(unpaidTotal, currency)} outstanding across brands`,
      href: "/admin/invoices?status=draft,open",
      icon: FileText,
      tone: invoiceTone,
      trailing: <CountPill value={unpaidCount} tone={invoiceTone} />,
    },
    {
      title:
        pendingPayouts === 0
          ? "No payouts pending release"
          : `${pendingPayouts} pending payout${pendingPayouts === 1 ? "" : "s"}`,
      meta:
        pendingPayouts === 0
          ? "Creators are up to date."
          : "Invoices paid — ready to release to creators.",
      href: "/admin/payouts?payoutStatus=pending",
      icon: Banknote,
      tone: payoutTone,
      trailing: <CountPill value={pendingPayouts} tone={payoutTone} />,
    },
  ];
}

export default AdminPage;
