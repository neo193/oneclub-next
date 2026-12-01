# Supabase Auth email templates

Branded (black and gold) versions of the emails Supabase Auth sends itself. They match the layout used by the
`send-emails` Edge Function. Supabase does not read these files: paste each one into the dashboard by hand, in
**both** the dev and live projects, whenever a file here changes.

**Where:** Supabase Dashboard → Authentication → Emails (Templates tab; security notifications may be on a separate
"Notifications" or "Security" tab). For each template, set the **Subject** and replace the **Body** (switch the
editor to source/HTML if it offers a choice).

| Dashboard template | File | Subject |
|---|---|---|
| Confirm signup | `confirm-signup.html` | Confirm your email for One Club |
| Reset password | `reset-password.html` | Reset your One Club password |
| Change email address | `change-email.html` | Confirm your new email address |
| Magic link | `magic-link.html` | Your One Club sign-in link |
| Invite user | `invite-user.html` | You have been invited to One Club |
| Password changed (notification) | `notification-password-changed.html` | Your One Club password was changed |
| Email address changed (notification) | `notification-email-changed.html` | Your One Club email address was changed |

Notes:
- Links use `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…&next={{ .RedirectTo }}`, the format the app
  expects (`src/app/auth/confirm/route.ts`). **Before replacing Confirm signup and Reset password, compare the link in
  the existing dashboard template with this one; if the existing one differs and works, keep its link.**
- `{{ .SiteURL }}` is Authentication → URL Configuration → Site URL, so it must be the dev site in the dev project and
  the live site in the live project. The footer links there instead of a contact address.
- Magic link, Invite user and Change email address are not used by the app today (members cannot change their email
  in the portal, and nobody signs in by magic link); they are branded so any dashboard-initiated email still looks
  right.
- The notification templates only use `{{ .Email }}` (password changed). If the dashboard lists other variables for a
  notification (for example the old and new address), they can be added.
- Keep the sender name in SMTP Settings as **One Club** so these match the `send-emails` emails.
