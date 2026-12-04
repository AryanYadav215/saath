# Saath

**A community board where neighbours turn local ideas into shared projects.**

Post something you want to do for your community, list the help you need, and let people volunteer for a specific role. Saath gives each idea a place to gather offers and track progress through completion.

![Illustration of an Indian mela at dusk, with glowing stalls and a Ferris wheel](./public/mela.jpg)

## How it works

1. **Post an idea.** Describe the project, choose a category, add the location, and set the number of spots for each volunteer role.
2. **Offer to help.** Browse or search ideas, pick an open role, and share a way for the organizer to reach you. You can withdraw your offer while the project is open.
3. **Bring it together.** Organizers see who offered to help and can mark their own projects complete. Volunteer contact details are visible only to the organizer of that project.

Try **A day at the mela** on the board. In this sample idea, a local care home leads a fair outing for children, and neighbours can try offering to coordinate transport, arrange tickets, or prepare activity kits. Sample offers reset when you reload the page.

## Quick start

You’ll need **Node.js 24 or later** and **Git**. In PowerShell or the VS Code terminal, run:

```powershell
git clone https://github.com/AryanYadav215/saath.git
cd saath
npm run dev
```

If you already have the repository open in VS Code, run `npm run dev` in its terminal. Open [http://127.0.0.1:3000](http://127.0.0.1:3000) to use the board. The local server signs you in as `local-organizer` and saves posts and offers in `saath-local.sqlite`. Press **Ctrl+C** to stop it, and restart it after making code changes.

### Try it as a volunteer

Post an idea with a volunteer role at port 3000. In a second PowerShell terminal opened in the same folder, run:

```powershell
$env:SAATH_PORT = '3001'
$env:SAATH_DEV_USER = 'local-volunteer'
npm run dev
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001), find the idea you posted, and offer to help. Refresh the organizer’s page at port 3000 to see the offer. Both servers use the same local database.

## Project structure

| Path | What it contains |
| --- | --- |
| [`public/`](./public/) | HTML, CSS, browser JavaScript, and the mela illustration |
| [`worker.js`](./worker.js) | The Worker that serves the site and handles ideas, roles, and offers |
| [`dev.mjs`](./dev.mjs) | The local Node.js server and SQLite adapter |
| [`drizzle/`](./drizzle/) | SQL schema and migration metadata |
| [`build.mjs`](./build.mjs) | Build script that packages the frontend into the Worker |

Run `npm run build` to generate `dist/server/index.js`. The hosted app uses Cloudflare D1 for data and relies on the hosting platform for sign-in. Local development uses SQLite and fixed test identities on the loopback address. Git ignores the local database and build output.
