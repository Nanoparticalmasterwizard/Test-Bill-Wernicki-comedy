# Show portal

A private page for adding shows to the site without touching code. You sign in
with Google, tap the venue, pick the date and time, add Bill's role, price,
ticket link or flyer if there are any, and press **Add show**. The show is
added to `content.js` and is on the site's Shows list in about a minute.

It runs on Google Apps Script (free, part of any Google account), not on the
website, so it has its own private link and nothing on the site links to it.
The files here are its source:

- `Code.gs`: signs people in, reads the shows list, saves new shows to GitHub
- `Portal.html`: the page itself
- `NoAccess.html`: what someone sees if sign-ins are locked and they aren't on the list

## Who can get in

Anyone with a Google account who has the link can sign in and add shows.
Every account that signs in is recorded. The owner (`OWNER_EMAIL`) gets an
**Accounts** tab listing them, with one switch: **Lock sign-ins**. While it's
on, only the accounts already on that list (and the owner) get in. To let
someone new in later, turn the lock off, have them sign in once, and turn it
back on. **Remove** takes an account off the list.

No email address is written in these files. The owner's address lives in the
Apps Script project's settings (below).

## Setting it up (about 10 minutes, once)

1. **GitHub token.** In GitHub: Settings → Developer settings → Personal access
   tokens → Fine-grained tokens → Generate new token. Repository access: only
   `Test-Bill-Wernicki-comedy`. Permissions: **Contents: Read and write**.
   Pick an expiry you're happy to renew. Copy the token.
2. **Apps Script project.** Signed in to the Google account that should own the
   portal, go to script.google.com → New project. Name it "Show portal".
   - Replace the contents of `Code.gs` with this folder's `Code.gs`.
   - File → New → HTML, name it `Portal`, paste `Portal.html`.
   - File → New → HTML, name it `NoAccess`, paste `NoAccess.html`.
3. **Settings.** Project Settings (gear) → Script properties → add:
   - `GITHUB_TOKEN`: the token from step 1
   - `OWNER_EMAIL`: the Google address that should see the Accounts tab
4. **Deploy.** Deploy → New deployment → type **Web app**.
   - Execute as: **User accessing the web app** (this is what lets the portal
     know who signed in)
   - Who has access: **Anyone with Google account**
   - Deploy, then copy the web app link (it ends in `/exec`). That link is the
     portal. Bookmark it, share it only with the people who add shows.

The first time each person opens the link, Google asks them to allow the
portal to see their email address and connect to an external service (GitHub).
Because it's a private script, Google may show "Google hasn't verified this
app" first: tap **Advanced**, then **Go to Show portal**.

## Changing it later

Edit the code in the Apps Script editor, then Deploy → Manage deployments →
edit (pencil) → Version: **New version** → Deploy. The link stays the same.
Changes to Script properties (token, owner) work right away, no redeploy.

## What a saved show looks like

The portal writes one line in the same layout as the hand-written ones, in date
order with the other upcoming shows, for example:

```js
{ date: "2026-12-09", venue: "Koncrete Gardens",               city: "Hartford, CT", note: "Host & feature", time: "19:30", price: "$10", tickets: false, setMinutes: 10 },  // added from the show portal
```

A flyer goes to `img/flyers/` (phone photos are shrunk to 1600px first).
The calendar workflow then builds the show's "Remind me" file as usual.
The portal won't add a show that's already on the list (same date and venue)
or one whose date has passed. Fixing or removing a show is still done in
`content.js`.
