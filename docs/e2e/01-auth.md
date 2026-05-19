# 01 — Auth

## Goal

Verify login, logout, forgot-password → reset-password loop, set-password page, and the non-admin guard all work end-to-end through the UI.

## Preconditions

- `pnpm dev` running on `http://localhost:3000`.
- You have an admin account you can log in with. Throughout this doc the placeholders **`<admin-email>`** and **`<admin-password>`** mean your actual credentials.
- You are starting **logged out**. If you have an existing session, sign out first or open an incognito window.

> ⚠️ Section E temporarily changes your admin password. If you only have **one** admin account, either skip section E or use a throwaway test admin instead. There is no seed script to restore your password automatically.

## Test data

| Placeholder | Use |
|---|---|
| `<admin-email>` | Your admin email |
| `<admin-password>` | Your current admin password |
| `<new-password>` | Anything that passes the password policy (8+ chars). Used only in section E. |

---

## A. Login — happy path

1. **Do:** Go to `http://localhost:3000/login`.
   **Expect:** A card titled "Welcome back" with Email and Password fields, a "Remember me" checkbox, a "Login" button, and a "Forgot your password?" link next to the Password label.
2. **Do:** Type `<admin-email>` in Email and `<admin-password>` in Password. Leave "Remember me" unchecked.
3. **Do:** Click **Login**.
   **Expect:** The button shows a tiny spinning circle for a fraction of a second. A green toast "Logged in successfully" appears in the bottom right. The browser navigates to `/admin`.
4. **Expect:** The admin layout renders — a left sidebar listing Brands, Creators, Campaigns, Invoices, Payouts, Users, Settings.

---

## B. Login — wrong password

1. **Do:** Sign out (see section H) or open an incognito window. Go to `/login`.
2. **Do:** Enter `<admin-email>` and a deliberately wrong password. Click **Login**.
   **Expect:** A red error toast appears (server-supplied message). You remain on `/login`. No redirect.

---

## C. Login — invalid email format

1. **Do:** On `/login`, enter `not-an-email` in Email, anything in Password, and click **Login**.
   **Expect:** A red inline error under the Email field: "Enter a valid email address". The form does not submit; no network request, no toast.

---

## D. Non-admin guard

1. **Do:** While logged out, type `http://localhost:3000/admin` directly in the URL bar.
   **Expect:** You land on `/login` (or see a 404 — record which behaviour the current build has).
2. **Do:** While logged out, visit `http://localhost:3000/`.
   **Expect:** A 404 page. (The root route only redirects authenticated admins; everyone else is treated as not-found.)

---

## E. Forgot password → reset password (optional — destructive)

Skip this section if you only have one admin and don't want to risk it. Otherwise:

1. **Do:** On `/login`, click the **Forgot your password?** link.
   **Expect:** Land on `/forgot-password`. A card titled "Reset your password" with an Email field and a "Send Reset Link" button.
2. **Do:** Enter `<admin-email>`. Click **Send Reset Link**.
   **Expect:** The card swaps to a "Check your email" panel showing a green "Reset link sent" row and a "← Back to login" link.
3. **Do:** Switch to the terminal running `pnpm dev`. Find the most recent log line containing the reset URL — it looks like `http://localhost:3000/reset-password?token=…`. Copy the full URL.
4. **Do:** Paste the URL into the browser.
   **Expect:** A reset-password form renders.
5. **Do:** Enter `<new-password>` (twice if a confirm field is shown). Submit.
   **Expect:** Success toast. Redirect to `/login`.
6. **Do:** Log in with `<admin-email>` / `<new-password>`.
   **Expect:** Redirected to `/admin`.
7. **Restore:** Repeat the forgot-password flow and set the password back to `<admin-password>` so you can continue using your normal credentials.

---

## F. Forgot password — unknown email (no account leak)

1. **Do:** On `/forgot-password`, enter `nobody-does-not-exist@example.com`. Submit.
   **Expect:** The **same** "Check your email" confirmation as in step E.2. The app must not reveal that the account doesn't exist.
2. **Do:** Check the `pnpm dev` terminal.
   **Expect:** No reset email was logged (no user exists). The UI lied harmlessly to the visitor — that's intentional.

---

## G. Set-password page renders

The full invited-user flow (admin invites a user → user follows link → sets initial password) is exercised in [08-admins-settings.md](08-admins-settings.md). Here we only confirm the page doesn't crash when reached without a token.

1. **Do:** Visit `/set-password` directly (no query string).
   **Expect:** The page renders an error state or redirects to `/login`. Record which. It must not throw a 500 or a client-side React error.

---

## H. Logout

1. **Do:** From `/admin`, find the user menu (avatar or initials, usually top right of the sidebar or top bar). Click it.
   **Expect:** A dropdown appears with a "Sign out" item.
2. **Do:** Click **Sign out**.
   **Expect:** A confirmation dialog appears ("Are you sure you want to log out?") with Cancel and Sign out buttons. This is intentional friction — sign-out is one click in most tools, but admins managing finance flows benefit from the extra tap.
3. **Do:** Click **Cancel**.
   **Expect:** Dialog closes; you remain signed in.
4. **Do:** Re-open the user menu and click **Sign out**, then confirm in the dialog.
   **Expect:** Redirected to `/login`.
5. **Do:** Type `/admin` in the URL bar and hit enter.
   **Expect:** Redirected back to `/login` — the session is gone.

---

## Failure modes covered above

- B — wrong password rejected.
- C — invalid email format caught client-side.
- D — non-admin can't reach `/admin`.
- F — forgot-password doesn't leak account existence.

## Cleanup

- If you ran section E, make sure your admin password is back to `<admin-password>`.
- No entities created; nothing else to clean up.

## Notes

- Toasts auto-dismiss after a few seconds. If you miss one, the action probably still succeeded — confirm by checking the URL and page state.
- The reset URL only appears in the terminal because dev uses a logger-based email mock (see `src/emails/`). In production, the email is sent via Scaleway.
