# Notifications

In-app notifications stored in the `Notification` collection. Owners of an organisation receive role-targeted events; admin-targeted events route to the Platform organisation.

## Modules

- `src/features/notifications/schema.ts` — Zod schemas and the `NotificationType` enum.
- `src/features/notifications/emit.ts` — `emitNotification` (single user) and `emitNotificationToOrganizationOwners` (fan-out to all owners of an org).
- `src/features/notifications/admin.ts` — `emitAdminEvent`, the canonical helper for admin-bound events. Resolves the single `Platform` row and forwards to its `organizationId`.
- `src/features/notifications/db.ts` — read-side helpers (`getAdminNotificationsForUser` returns the most recent 30 rows + unread count; resolves `entity = "payout"` rows to their parent `campaignId` so the dropdown can deep-link). Also `markAdminNotificationRead` / `markAllAdminNotificationsRead`.
- `src/features/notifications/routing.ts` — `notificationHref(item)` maps a row to a destination URL. `self_billing_failed` resolves to `/admin/campaigns/<campaignId>?tab=payouts#payout-<payoutId>`.
- `src/features/notifications/actions/` — `adminListNotificationsAction` (bell poll), `adminMarkNotificationReadAction`, `adminMarkAllNotificationsReadAction`, `adminBulkMarkNotificationsReadAction`, `adminBulkDeleteNotificationsAction`.
- `src/features/notifications/components/notification-bell.tsx` — client bell + dropdown rendered in the admin shell topbar (`src/app/admin/layout.tsx`). Awaits the mark-read action before navigating so the row stays read after a reload. Polls on `window` focus and every 60s. Footer links to `/admin/notifications`.
- `src/features/notifications/components/notifications-list.tsx` — shared compact list used by the bell footer and the admin home widget.
- `src/features/notifications/components/admin/data-table.tsx` — full data table at `/admin/notifications` with row selection. Selection action bar exposes **Mark as read** and **Delete** (delete is hard — it removes the notification row only, not the underlying event).

## Admin events

Use `emitAdminEvent({ type, title, body, entity, entityId })` whenever a backend flow needs to alert the platform team (failed Stripe transfer, suspicious activity, etc.). Behaviour:

- Looks up the single `Platform` row via `getPlatform`.
- If found, calls `emitNotificationToOrganizationOwners` with the platform's `organizationId`.
- If no Platform row exists, logs a warning and returns `null` — the caller's primary work must not be blocked by the absence of an admin inbox.

This indirection means callers never need to know which organisation backs the admin role; only the Platform model does.

## Notification types

See `notificationTypeSchema` for the current enum. New event types are added there before being emitted from a flow.

### `self_billing_failed`

Emitted via `emitAdminEvent` from the manual payout-release flow (`adminReleaseSinglePayoutAction`) when the Stripe Transfer succeeds but the self-billed invoice issuance step fails. The notification carries `entity = "payout"` and `entityId = <payout.id>`. Admins resolve it from the campaign's payouts list using the "Retry self-billed invoice" button (which calls `adminRetrySelfBilledInvoiceAction`). See `docs/features/self-billed-invoices.md` for the retry flow.
