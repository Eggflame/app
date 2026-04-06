# Plan: Month 4 — Content Workflow & Notifications

> Source PRD: `docs/prd/month-4-content-workflow.md`

## Architectural decisions

Durable decisions that apply across all phases:

- **Deliverable status flow**: Pending → Draft (creator) → Submitted (creator) → Revision (brand) or Approved (brand) → Published (creator submits link, admin confirms). Admin can override any status.
- **Draft submission**: Link (URL) or file upload. File storage on Google Cloud Storage with signed URLs for secure access.
- **Comments**: Threaded per deliverable, chronological order. Rich text (bold, italic, links, lists). All parties (admin, brand, creator) can comment. No file attachments on comments (future).
- **Approval and payouts**: Approval is informational — does not gate payouts. Admin retains full discretion.
- **Email notifications**: Triggered by status changes, approaching deadlines, new comments. Scaleway SDK in prod.
- **In-app notifications**: Bell icon in top bar, dropdown with recent notifications, persistent DB storage, per-user preferences.
- **Deadline reminders**: Configurable per campaign (days before deadline). Implemented via scheduled cron job (Google Cloud Scheduler or similar).
- **File metadata**: Stored in DB (name, type, size, GCS path). Files not publicly accessible.

---

## Phase 1: Draft Submission & Status Transitions

**User stories**: US 1, 2, 3, 4, 5, 10

### What to build

Creators can upload drafts for deliverables — either a link (URL) or a file upload to Google Cloud Storage. Status transitions are enforced: creators can move deliverables from Pending → Draft (start working), Draft → Submitted (submit for review), Revision → Submitted (resubmit after feedback), and Approved → pending Published (submit live link). Multiple submissions are allowed for revision history. Admin can override any status at any time.

### Acceptance criteria

- [ ] Creator can submit a draft via link (URL input)
- [ ] Creator can submit a draft via file upload (stored in GCS with signed URL)
- [ ] File metadata (name, type, size, GCS path) is stored in the database
- [ ] Creator can transition: Pending → Draft, Draft → Submitted, Revision → Submitted, Approved → submit live link
- [ ] Multiple submissions per deliverable are tracked (revision history)
- [ ] Admin can override any deliverable status
- [ ] Invalid status transitions are prevented for non-admin roles
- [ ] Uploaded files are only accessible via signed URLs (not public)

---

## Phase 2: Brand Review Workflow

**User stories**: US 6, 7, 8, 9

### What to build

Brands can review submitted deliverables — view the submitted link or download the file. Brands can request a revision (Submitted → Revision) with a comment explaining what needs to change, or approve the deliverable (Submitted → Approved). After a creator submits a live published link, the admin confirms publication (marking as Published). This completes the deliverable lifecycle.

### Acceptance criteria

- [ ] Brand can view submitted draft content (link or file download)
- [ ] Brand can request revision (Submitted → Revision) with required comment
- [ ] Brand can approve a deliverable (Submitted → Approved)
- [ ] Creator can submit live published link after approval
- [ ] Admin can confirm publication (mark as Published)
- [ ] Status transitions enforce correct actor permissions (brand reviews, admin confirms publication)

---

## Phase 3: Threaded Comments

**User stories**: US 12, 13, 14, 15, 11

### What to build

All parties (admin, brand, creator) can comment on deliverables they have access to. Comments support rich text (bold, italic, links, lists) via a lightweight editor. Comments display in chronological order within each deliverable, showing author, role, timestamp, and content. Deliverable approval status is visible but informational — it does not gate payouts.

### Acceptance criteria

- [ ] Admin, brand, and creator can post comments on deliverables they have access to
- [ ] Rich text editor supports bold, italic, links, and lists
- [ ] Comments display chronologically with author name, role badge, timestamp, and content
- [ ] Comments are scoped to the correct deliverable
- [ ] Access control ensures users only see/comment on deliverables they're associated with
- [ ] Approval status is displayed as informational (no payout gating)

---

## Phase 4: Email Notifications

**User stories**: US 16, 17, 18, 19, 20, 21

### What to build

Automated email notifications for key events. Creators receive emails for: approaching deadlines, revision requests, approvals, and new comments on their deliverables. Brands receive emails for: draft submissions, publication confirmations, and new comments. Admin receives emails for publication submissions (for confirmation). Deadline reminder timing is configurable per campaign (e.g., 7, 3, 1 days before). A scheduled cron job checks for upcoming deadlines daily.

### Acceptance criteria

- [ ] Creator receives email on: deadline approaching, revision requested, approved, new comment
- [ ] Brand receives email on: draft submitted, deliverable published, new comment
- [ ] Admin receives email on: publication submission for confirmation
- [ ] Deadline reminder timing is configurable per campaign (number of days before)
- [ ] Cron job runs daily to check for upcoming deadlines and send reminders
- [ ] Email templates created in `src/emails/` using existing email infrastructure
- [ ] Emails are not sent in dev (logger mock)

---

## Phase 5: In-App Notification System

**User stories**: US 22, 23, 24, 25, 26, 27

### What to build

A full in-app notification system. Bell icon in the top bar shows an unread count badge. Clicking it opens a dropdown with recent notifications, each linking to the relevant deliverable/campaign. Users can mark notifications as read (individual and bulk) and view their full notification history. Per-user notification preferences allow configuring which event types trigger email and/or in-app notifications independently.

### Acceptance criteria

- [ ] Bell icon in top bar shows unread notification count
- [ ] Dropdown shows recent notifications with links to relevant content
- [ ] Notifications are stored persistently in the database
- [ ] Users can mark individual notifications as read
- [ ] Users can bulk mark notifications as read
- [ ] Full notification history page is accessible
- [ ] Per-user notification preferences: configure which events trigger email vs in-app notifications
- [ ] Notification types cover: status changes, deadline reminders, new comments, payout updates
