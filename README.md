# Saath

Saath is a community board for turning local ideas into shared projects. Organizers post ideas with volunteer roles. Neighbours can offer to help, and organizers can see their offers and mark a project complete.

## Run it in VS Code

Open the `Saath` folder in VS Code, then open **Terminal → New Terminal**. With Node.js 24 or later, run:

```powershell
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The dev server signs you in as a local organizer and saves changes in `saath-local.sqlite`. Press Ctrl+C to stop the server. Restart it after editing files. The database and build output are ignored by Git.

### Try both organizer and volunteer roles

Post an idea in the first browser window. In a second VS Code PowerShell terminal, run:

```powershell
$env:SAATH_PORT = '3001'
$env:SAATH_DEV_USER = 'local-volunteer'
npm run dev
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001) and offer to help with a role on that idea. Refresh the organizer page to see the offer. Both local servers share the same SQLite file. The dev server is for local use and listens on the loopback address. The hosted Worker uses the hosting platform’s sign-in and D1 database.

## Publish from your GitHub account

To upload all the commits at once, run **Publish to GitHub** from the VS Code Command Palette (`Ctrl+Shift+P`), sign into your own account, and choose the repository name and visibility. See the [VS Code publishing guide](https://code.visualstudio.com/docs/sourcecontrol/repos-remotes#_publish-to-github).

To make three separate pushes for the three existing commits, first create an [empty repository on GitHub](https://github.com/new) under your personal account. Leave the README, `.gitignore`, and license boxes unchecked so the remote has no initial commit. Then run this in the VS Code PowerShell terminal, replacing `YOUR-USERNAME` and `Saath` with the actual repository owner and name:

```powershell
git remote add origin https://github.com/YOUR-USERNAME/Saath.git
$commits = git rev-list --reverse main
foreach ($commit in $commits) {
    git push origin "${commit}:refs/heads/main"
    if ($LASTEXITCODE -ne 0) { throw 'A push failed. Check the Git error before retrying.' }
}
git branch --set-upstream-to=origin/main main
```

Follow the browser sign-in prompt if Git asks. For future changes, commit them in Source Control, then choose **Push**. GitHub attributes qualifying commits to the email linked to your account and counts them on the repository’s default branch. Check the email in the existing commits before publishing with `git log --format="%h %an <%ae> %s"`. For a private repository, you can opt to show anonymized activity in your profile settings. [GitHub contribution rules](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference)
