# Saath

**A community board where neighbours turn local ideas into shared projects.**

Post something you want to do for your community, list the help you need, and let people volunteer for a specific role. Saath gives each idea a place to gather offers and track progress through completion.

![Illustration of an Indian mela at dusk, with glowing stalls and a Ferris wheel](./public/mela.jpg)

## How it works

1. **Create an account.** Enter your name and email, then choose a password of at least 12 characters. The hosted app verifies your email before activating your account. Returning members log in with their email and password.
2. **Post an idea.** Describe the project, choose a category, add a location and optional event date, and set the number of spots for each role. Start from scratch or adapt a template for a book swap, park cleanup, or digital help desk.
3. **Save an idea or offer to help.** Bookmark a project for later or choose an open role and share a way for the organizer to reach you. You can withdraw your offer while the project is open.
4. **Confirm attendance.** Organizers can see offers and contact details for their own projects. After marking a project complete, they confirm the volunteers they saw at the event. Saath awards 10 points per person per event, including when someone helped in multiple roles. Organizers can undo an incorrect confirmation.

Use **Activity** to find your projects, volunteer offers, and saved ideas. **Profile** shows your points and activity totals. Add your location and opt in if you want to appear on the **Leaderboard**. Area, state, and country rankings use your profile location.

## Local feed and paid roles

After login, **Feed** shows recent ideas, completed projects and approved updates near the location in your profile. Use **All areas** to browse farther afield. Organizers and volunteers with confirmed attendance can post a photo for their event. Members can also submit a help appeal with an optional short video. Each post goes to **Administration** for review. The feed displays a city and region, and offers of help go privately to the poster.

Members can view **Paid roles**, check the listed INR pay and points threshold, and send an application. An administrator activates a company’s organization plan from its pilot enquiry. Only active plans can publish roles. Applications are visible only to the listing organization, which handles selection and payment. Activation is manual and there is no checkout or payout processing.

Media is limited to a single JPEG, PNG, WebP, MP4 or WebM file up to 12 MB per post. The local server stores it in the ignored `.saath-media` directory. For production, bind a private Cloudflare R2 bucket as `MEDIA` and keep access through the authenticated Worker routes. Review identifying footage and consent before publishing, and keep help appeals to city-level information.

**View event** opens a shareable event page with the organizer’s bio and Saath activity, the venue and local start time, the schedule, what to bring, accessibility details, and available roles. Organizers can add or update these details on open events. Volunteers can opt in from **Profile** to show their display name, bio, and confirmed attendance count on events they volunteer for. The event’s organizer gets the contact information the volunteer provides with their offer. The [How Saath works](http://127.0.0.1:3000/about) page explains the process and how Saath records attendance.

Try **A day at the mela** on the board. In this sample idea, a local care home leads a fair outing for children, and neighbours can try offering to coordinate transport, arrange tickets, or prepare activity kits. Sample offers reset when you reload the page.

## Quick start

You’ll need **Node.js 24 or later** and **Git**. In PowerShell or the VS Code terminal, run:

```powershell
git clone https://github.com/AryanYadav215/saath.git
cd saath
npm ci
npm run dev
```

If the repository is already open in VS Code, run `npm ci` once after pulling these changes, then `npm run dev`. Open [http://127.0.0.1:3000/signup](http://127.0.0.1:3000/signup), enter a test email such as `organizer@example.test`, and choose a password. The loopback-only development server signs you in immediately. When testing **Forgot your password?** locally, the page displays a test reset link.

The server stores accounts, ideas, offers, and points in `saath-local.sqlite`. Press **Ctrl+C** to stop it, and restart it after editing the code.

### Try it as a volunteer

Post an idea with a volunteer role. In a private browser window, sign up with a second test email and offer to help. Back in the organizer’s browser window, refresh the idea, mark it complete, and confirm attendance. The volunteer’s profile will show the points.

For debugging data created by the previous local demo, start the server with `$env:SAATH_DEV_USER = 'local-organizer'`. Remove the variable with `Remove-Item Env:SAATH_DEV_USER` and restart to return to the normal login flow.

## Project structure

| Path | What it contains |
| --- | --- |
| [`public/`](./public/) | Separate account and community pages, with shared styles |
| [`worker.js`](./worker.js) | The Worker that serves the site and handles ideas, roles, and offers |
| [`auth.js`](./auth.js) | One-time email links and session management |
| [`operations.js`](./operations.js) | Abuse reports, moderation, and organization enquiries |
| [`dev.mjs`](./dev.mjs) | The local Node.js server and SQLite adapter |
| [`drizzle/`](./drizzle/) | SQL schema and migration metadata |
| [`build.mjs`](./build.mjs) | Build script that packages the frontend into the Worker |

Run `npm run build` to generate `dist/server/index.js`. Pending SQLite migrations apply when the local server starts. Git ignores the local database and build output.

## Production email

Bind Cloudflare D1 as `DB`, apply the migrations in order, and configure `SAATH_ORIGIN` with the HTTPS site origin. Set `SAATH_MAIL_FROM` to an address on a verified sender domain and store `RESEND_API_KEY` as a hosting secret. The [Resend email API](https://resend.com/docs/api-reference/emails/send-email) delivers account verification and password resets. Passwords are stored as salted Argon2id hashes. Existing passwordless accounts can set a password using **Forgot your password?**. The deployment’s audience settings determine who can reach the account and plan pages.

When migrating a Sites deployment that previously used ChatGPT identity for its member data, `SAATH_TRUST_PLATFORM=1` lets a signed-in visitor retain that identity by signing up with their matching email. Set this only behind the Sites authentication gateway. For a standalone deployment, leave it unset.

## Pilot enquiries and moderation

- `/pricing` presents a free community plan and an organization pilot by enquiry. Signed-in members can submit or update an enquiry. The workflow collects leads and does not charge a card.
- Members can report an idea for spam, unsafe activity, misleading information, or another issue. Administrators can dismiss reports and hide or restore ideas.
- Set `SAATH_ADMIN_EMAILS` to a comma-separated list of verified admin account emails. For a local admin, set `$env:SAATH_ADMIN_EMAILS = 'admin@example.test'` before `npm run dev`, then sign up using that test address. The admin link appears in **Profile**. A production administrator should check `/admin` to follow up on pilot enquiries.
- `GET /healthz` returns a database readiness result without exposing account or project data.
