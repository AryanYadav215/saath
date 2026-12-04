# Saath

**A community board where neighbours turn local ideas into shared projects.**

Post something you want to do for your community, list the help you need, and let people volunteer for a specific role. Saath gives each idea a place to gather offers and track progress through completion.

![Illustration of an Indian mela at dusk, with glowing stalls and a Ferris wheel](./public/mela.jpg)

## How it works

1. **Create an account.** Enter your name and email, then use the one-time link to verify your address and log in. Returning members use a fresh link to sign in.
2. **Post an idea.** Describe the project, choose a category, add a location and optional event date, and set the number of spots for each role. Start from scratch or adapt a template for a book swap, park cleanup, or digital help desk.
3. **Save an idea or offer to help.** Bookmark a project for later or choose an open role and share a way for the organizer to reach you. You can withdraw your offer while the project is open.
4. **Confirm attendance.** Organizers can see offers and contact details for their own projects. After marking a project complete, they confirm the volunteers they saw at the event. Saath awards 10 points per person per event, including when someone helped in multiple roles. Organizers can undo an incorrect confirmation.

Use **Activity** to find your projects, volunteer offers, and saved ideas. **Profile** shows your points and activity totals. Add your location and opt in if you want to appear on the **Leaderboard**. Area, state, and country rankings use your profile location.

Try **A day at the mela** on the board. In this sample idea, a local care home leads a fair outing for children, and neighbours can try offering to coordinate transport, arrange tickets, or prepare activity kits. Sample offers reset when you reload the page.

## Quick start

You’ll need **Node.js 24 or later** and **Git**. In PowerShell or the VS Code terminal, run:

```powershell
git clone https://github.com/AryanYadav215/saath.git
cd saath
npm run dev
```

If the repository is already open in VS Code, run `npm run dev` in its terminal. Open [http://127.0.0.1:3000/signup](http://127.0.0.1:3000/signup), enter a test email such as `organizer@example.test`, and open the verification link printed in the terminal. Confirm the same email on the verification page. Local development prints the link to your terminal so you can test the complete flow without an email service. Keep that terminal private while testing.

The server stores accounts, ideas, offers, and points in `saath-local.sqlite`. Press **Ctrl+C** to stop it, and restart it after editing the code.

### Try it as a volunteer

Post an idea with a volunteer role. In a private browser window, sign up with a second test email and use its verification link in that same window. Offer to help on the idea. Back in the organizer’s browser window, refresh the idea, mark it complete, and confirm attendance. The volunteer’s profile will show the points.

For debugging data created by the previous local demo, start the server with `$env:SAATH_DEV_USER = 'local-organizer'`. Remove the variable with `Remove-Item Env:SAATH_DEV_USER` and restart to return to the normal login flow.

## Project structure

| Path | What it contains |
| --- | --- |
| [`public/`](./public/) | Separate account and community pages, with shared styles |
| [`worker.js`](./worker.js) | The Worker that serves the site and handles ideas, roles, and offers |
| [`auth.js`](./auth.js) | One-time email links and session management |
| [`dev.mjs`](./dev.mjs) | The local Node.js server and SQLite adapter |
| [`drizzle/`](./drizzle/) | SQL schema and migration metadata |
| [`build.mjs`](./build.mjs) | Build script that packages the frontend into the Worker |

Run `npm run build` to generate `dist/server/index.js`. Pending SQLite migrations apply when the local server starts. Git ignores the local database and build output.

## Production email

Bind Cloudflare D1 as `DB`, apply the migrations in order, and configure `SAATH_ORIGIN` with the HTTPS site origin. Set `SAATH_MAIL_FROM` to an address on a verified sender domain and store `RESEND_API_KEY` as a hosting secret. The app sends sign-up and login links through the [Resend email API](https://resend.com/docs/api-reference/emails/send-email). The deployment’s audience settings determine who can reach the account pages.

When migrating a Sites deployment that previously used ChatGPT identity for its member data, `SAATH_TRUST_PLATFORM=1` lets a signed-in visitor retain that identity by signing up with their matching email. Set this only behind the Sites authentication gateway. For a standalone deployment, leave it unset.
