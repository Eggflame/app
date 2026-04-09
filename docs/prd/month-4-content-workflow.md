# PRD: Month 4 — Content Workflow & Notifications

> **Implementation notes (April 2026):**
>
> - Not yet implemented. The `features/comments/`, `features/notifications/`, and `features/webhooks/` directories are planned but do not exist yet.
> - GCS integration (`src/lib/gcs.ts`) is not yet built.
> - Tiptap is listed in the tech stack for rich text comments but has not been integrated.

## Problem Statement

Campaign deliverable management is entirely manual — creators send drafts via email, brands provide feedback in scattered threads, the founder tracks approval status in spreadsheets, and deadline reminders are sent by hand. There is no structured content review process, no centralized comment history, and no automated notifications. This is the founder's biggest daily time sink.

## Solution

Build the full content workflow within the platform, threaded commenting on deliverables, and a comprehensive notification system:

1. **Draft submission** — creators upload links or files for each deliverable
2. **Review workflow** — brands review, request revisions, or approve deliverables
3. **Publication tracking** — creators submit live links, admin confirms publication
4. **Threaded comments** — all parties (admin, brand, creator) can discuss each deliverable with rich text
5. **Email notifications** — automated emails for status changes, approaching deadlines, and new comments
6. **In-app notification system** — bell icon with dropdown, persistent notification history, per-user preferences

## User Stories

1. As a creator, I want to upload a draft for a deliverable (link or file), so that I can submit my work for review
2. As a creator, I want to move a deliverable from Pending to Draft status when I start working on it, so that the brand knows I'm on it
3. As a creator, I want to submit my draft for review (Draft → Submitted), so that the brand can evaluate my work
4. As a creator, I want to see revision feedback and resubmit after making changes, so that I can address the brand's concerns
5. As a creator, I want to submit the live published link after posting (Approved → pending Published), so that the admin can confirm publication
6. As a brand, I want to review a submitted deliverable (view the link or file), so that I can evaluate the creator's work
7. As a brand, I want to request a revision with comments explaining what needs to change (Submitted → Revision), so that the creator knows what to fix
8. As a brand, I want to approve a deliverable (Submitted → Approved), so that the creator can proceed to publish
9. As an admin, I want to confirm publication of a deliverable (mark as Published), so that the campaign record is accurate
10. As an admin, I want to override any deliverable status, so that I can handle edge cases and corrections
11. As an admin, I want approval status to be informational for payout decisions (not a hard gate), so that I retain discretion over when to release payments
12. As a creator, I want to comment on my deliverables with rich text, so that I can provide context or ask questions about the brief
13. As a brand, I want to comment on deliverables with rich text, so that I can give detailed feedback
14. As an admin, I want to comment on any deliverable, so that I can mediate between brands and creators
15. As a user, I want to see a threaded comment history on each deliverable, so that I can follow the full conversation
16. As a creator, I want to receive email notifications when a deliverable deadline is approaching, so that I don't miss deadlines
17. As a creator, I want to receive email notifications when a brand requests a revision or approves my work, so that I can take action promptly
18. As a brand, I want to receive email notifications when a creator submits a draft for review, so that I can review it timely
19. As a brand, I want to receive email notifications when a deliverable is published, so that I know my content is live
20. As a user, I want to receive email notifications when someone comments on my deliverable, so that I can respond
21. As an admin, I want to configure deadline reminder timing per campaign (how many days before deadline), so that reminders match the campaign's urgency
22. As a user, I want to see a bell icon in the top bar with an unread notification count, so that I know there's activity requiring my attention
23. As a user, I want to click the bell icon and see a dropdown of recent notifications, so that I can quickly check what happened
24. As a user, I want to mark notifications as read, so that I can track what I've already seen
25. As a user, I want to view my full notification history, so that I can find past notifications
26. As a user, I want to configure my notification preferences (which events trigger notifications), so that I only receive relevant alerts
27. As a user, I want notifications for: status changes, deadline reminders, new comments, and payout updates, so that I'm informed about everything relevant to me

## Implementation Decisions

### Deliverable Workflow

Status flow with actors:

- `Pending` → `Draft`: **Creator** starts working
- `Draft` → `Submitted`: **Creator** submits for review (attaches link or file)
- `Submitted` → `Revision`: **Brand** requests changes (with comment explaining why)
- `Submitted` → `Approved`: **Brand** approves the deliverable
- `Revision` → `Submitted`: **Creator** resubmits after addressing feedback
- `Approved` → `Published`: **Creator** submits live link → **Admin** confirms publication
- **Admin** can override any status at any time

### Draft Submission

- Creators can submit a **link** (URL to draft content) or **file upload** (images, PDFs, documents)
- File storage: Google Cloud Storage (GCS) — consistent with Google Cloud Run deployment
- Each submission is associated with a deliverable and has a timestamp
- Multiple submissions allowed (revision history)

### Threaded Comments

- All parties (admin, brand, creator) can comment on any deliverable they have access to
- Rich text support (bold, italic, links, lists)
- File attachments on comments deferred to future roadmap
- Comments are displayed in chronological order within each deliverable
- Each comment shows author, role, timestamp, and content

### Approval and Payouts

- Deliverable approval is **informational** — it does not automatically gate payouts
- Admin retains full discretion over when to release payouts
- The admin can see approval status as a signal but is not blocked by it

### Notification System

#### Email Notifications

Triggered by:

- **Status changes**: Draft submitted, revision requested, approved, published
- **Deadline approaching**: Configurable per campaign (e.g., 7 days, 3 days, 1 day before)
- **New comments**: When someone comments on a deliverable

Recipients:

- Creator: deadline reminders, revision requests, approvals, comments on their deliverables
- Brand: draft submissions, publication confirmations, comments on their campaign deliverables
- Admin: publication submissions (for confirmation), failed payouts (from Month 2)

#### In-App Notifications

- **Bell icon** in the top bar with unread count badge
- **Dropdown** showing recent notifications with links to the relevant deliverable/campaign
- **Persistent storage** in the database — full notification history viewable
- **Mark as read**: Individual and bulk
- **User preferences**: Per-user settings for which notification types they want to receive (both email and in-app independently configurable)

### Deadline Reminders

- Admin configures reminder timing when creating or editing a campaign
- Configurable: number of days before deadline to send reminders
- Implemented via a scheduled job (cron) that checks for upcoming deadlines daily

### File Storage

- Google Cloud Storage for draft file uploads
- Signed URLs for secure file access (files are not publicly accessible)
- Store file metadata (name, type, size, GCS path) in the database

## Testing Decisions

### Modules to test:

1. **Content workflow**: Full lifecycle — creator uploads draft (link + file) → submits → brand reviews → requests revision → creator resubmits → brand approves → creator submits published link → admin confirms. Test status transitions and access control per role.
2. **Comments**: Create comments as different roles (admin, brand, creator) on a deliverable → verify threaded display → verify rich text rendering
3. **Notifications**: Verify bell icon appears with count → trigger a status change → verify notification appears in dropdown → mark as read → verify notification preferences affect delivery

## Out of Scope

- File attachments on comments (future roadmap)
- Automatic deliverable status transitions based on rules
- Payout auto-release on approval
- @mentions in comments
- Comment editing or deletion
- Real-time comment updates (page refresh to see new comments is acceptable)
- Bulk deliverable status management
- Deliverable templates or presets

## Further Notes

- The deadline reminder system requires a scheduled job (cron). Consider using Google Cloud Scheduler or a simple cron job within the deployment.
- Rich text for comments can use a lightweight editor like Tiptap (which works well with React) or a Markdown input with preview.
- The notification preferences model should be designed with extensibility in mind — Month 5+ may add more notification types.
- Consider rate-limiting comment creation to prevent spam or accidental double-posts.
- The "Published" status has a two-step confirmation (creator submits link → admin confirms) to ensure quality control before marking a deliverable as complete.
