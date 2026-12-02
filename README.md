# SortedbyV | Team Task Tracker

A private workspace for daily assignments, deadlines, deliverables, and approvals. All eight task views use one Supabase PostgreSQL `tasks` table. The Next.js App Router renders the authenticated shell, and Supabase Realtime keeps open views and task detail panels current.

## Deploy without installing anything on your Mac

1. Extract this archive and upload its contents to a **private GitHub repository** with the browser. Keep the folder structure and include the lockfile and `.env.example`. Do not upload a real `.env.local`.
2. Create a Supabase project. In **SQL Editor**, run `supabase/migrations/202612020001_workspace.sql` once. It creates the schema, indexes, policies, workflow triggers, Realtime publication entries, and private `task-files` bucket. It also seeds clients and categories when a workspace is created.
3. In Supabase Auth, **disable public sign-ups**. In **Authentication → Users**, manually create and confirm the first administrator with a strong temporary password. In `supabase/bootstrap.sql`, replace the example email with that user's email, then run the script once.
4. Import the GitHub repository in Vercel. Use the Next.js preset and Node 24. Add the environment variables below to the deployment environment, then deploy. Set `NEXT_PUBLIC_APP_URL` to the intended HTTPS base URL. Use separate Supabase projects for production and previews that require write access.
5. Set the Supabase Auth **Site URL** to your canonical production URL. Add exact callback URLs for production, local development, and any preview used for testing. For example, add `https://your-app.vercel.app/auth/callback` and the corresponding callback under `http://localhost:3000`. Repeat for a future custom domain and redeploy after updating environment variables. Vercel can provide a stable branch preview URL for testing.
6. In **Authentication → Email Templates**, configure the Invite user and Reset password link targets as shown below. Configure Supabase Auth SMTP for delivery to your teammate. Installation, email delivery and hosting are handled by Supabase and Vercel. The app itself sends assignment and review alerts in-app.
7. Sign in as the administrator, change the temporary password in **Settings → Personal profile**, and invite the second teammate under **Settings → Team members**. The teammate follows the invitation link, sets a password, and lands in My Tasks.

### Environment variables

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project API URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `NEXT_PUBLIC_APP_URL` | Canonical origin for the deployment |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key for team invitations |

The project uses the actual app origin for invite/reset redirects so preview and local sessions stay on the matching origin. For invite and recovery email templates use a token hash because the recipient may open the link in another browser. Example link target for the Invite user template:

```text
{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite
```

Example link target for Reset password:

```text
{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery
```

Supabase's server-side [Next.js Auth guide](https://supabase.com/docs/guides/getting-started/tutorials/with-nextjs) explains token-hash verification.

## Local development

Use Node 24 and npm in an environment with access to your Supabase project.

```sh
cp .env.example .env.local
npm ci
npm run dev
```

Fill in `.env.local` before signing in. Open [localhost:3000](http://localhost:3000). Production deployment uses `npm run build` and `npm start`.

## Preview workspace

Use a separate Supabase project for temporary demo data. Apply the migration, create the two confirmed accounts listed in `supabase/demo.sql`, and run that seed. Sign in with the accounts you created. This adds twelve assignments, comments, a revision, deadlines relative to the current date, and partially checked-off work. Remove the demo by discarding its project. The production bootstrap creates an empty task workspace.

## Architecture and operation

- Next.js App Router and TypeScript with Tailwind, a locally defined shadcn-style Sheet built on Radix Dialog, Geist, and Lucide icons.
- Supabase Auth uses SSR cookies and token refresh in `proxy.ts`. The protected layout verifies the user and requires active membership. The current installation is designed for one shared workspace per account.
- Row Level Security scopes tasks, settings, comments, notifications, and private file access by active membership. PostgreSQL triggers record workflow events and prevent bypassing approval rules through alternate update paths. Request Revision preserves feedback and changes status in one transaction.
- React Hook Form and Zod validate forms. Task details support Markdown for lists, headings, links, and basic emphasis. Task updates check the last saved version to avoid overwriting concurrent edits. The board supports pointer, touch and keyboard sensors, with status editing also available in the task panel.
- Realtime refreshes task and collaboration data across users. A periodic refresh and focus refresh cover transient connection loss. Kanban updates optimistically and rolls back on failed writes.
- Uploads accept common images, documents, spreadsheets, presentations and ZIP files up to 20 MB. Files are served with 60-second signed URLs. Deleting database records can leave unreferenced file objects. To reclaim storage, audit the bucket against `task_attachments.path` and remove confirmed orphan objects via the Storage UI or API.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The tests cover workspace dates, week boundaries, stacked filters, priority sorting, role gating, and PostgreSQL RLS including task data, approval, revision, comments and storage visibility. The database test applies the actual migration to an embedded PostgreSQL instance with Supabase interface stubs.

After deployment, verify the hosted services with two sessions, one per role:

1. Invite and sign in as the second user. Confirm that both sessions see the same workspace and that a user without membership cannot access it.
2. Assign a task to the member. In the member session check My Tasks, due-date views, notifications, and that reassignment and approval are restricted.
3. Add a checklist item, comment, mention and file. Verify updates appear in the other session and the file opens through the app.
4. Submit for review. Request changes as the admin. Confirm that feedback is preserved, the assignee is notified, and the member can resubmit. Approve, refresh both sessions, and check Completed and Activity.
5. Test password reset, mobile navigation, touch/keyboard Kanban interaction, and logout. Check that file links expire and that a deactivated teammate loses access.
