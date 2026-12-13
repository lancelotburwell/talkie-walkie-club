# Talkie Walkie Club

Sign-up site for small group walks with strangers in Zürich, run by Lancelot Burwell.
Live at https://talkiewalkie.club (Vercel, auto-deploys every push to `main`).

## Files

- `index.html` — the whole site: one page, inline CSS and JS, no build step.
- `impressum.html` — legal notice (name, legal form, address, contact, short terms, privacy). Required by Swiss law (UWG Art. 3 lit. s) and for TWINT. Keep the full name. The house number was removed on purpose (Dec 2026, privacy); replace with a business (c/o) address once Lancelot has one.
- `walk.ics` — calendar file for the current walk ("Apple / Outlook" link).
- `og.png` — link preview image (1200 × 630), `favicon.svg` — tab icon.
- Links with `?s=<channel>` (e.g. `?s=reddit`) add `_src_<channel>` to the Stripe client reference, to see where payers came from.

## Settings

Everything that changes per walk is in `CONFIG` near the top of the `<script>` in `index.html`:

- `stripeLink` — live Stripe Payment Link. The page appends `client_reference_id=roles_<ids>` (chosen roles) and `locale=de` for German.
- `email` — contact address (talkiewalkieclub@gmail.com).
- `listForm` — MailerLite embedded-form endpoint for the "Notify me" email field (reCAPTCHA and double opt-in are off on that form).
- `full` — set to `true` when the walk is full: hides "count me in", shows "This walk is full", keeps the next-date button. Let up to about 8 sign up (no-shows), then set it.
- `walk.when`, `walk.short` — date texts (EN/DE).
- `walk.start`, `walk.end` — UTC times for the Google Calendar link. Leave empty to hide the calendar links (while the day is still open).
- `walk.days` — days people can tick (e.g. Fri / Sat / Sun, always 14:00). Lancelot fixes the day once enough people can make one. Empty list = one fixed date; then also empty `DAYS` in `api/signup.js` and `api/list.js`, and set `CAP` back to 8.

## Checklist: new walk date

1. `CONFIG.walk` (`when`, `short`, `start`, `end`). Zürich is UTC+1 in winter, UTC+2 in summer.
2. `walk.ics`: `UID`, `DTSTART`, `DTEND` (UTC). Keep CRLF line endings.
3. Confirmation deadline in `mailnote` (EN and DE), e.g. "by Friday 18:00". The How steps just say "the night before".
4. "Can't make Saturday?" in `nextd` (EN and DE, unused key) if the weekday changes.
5. `<meta name="description">` and `og:description` in `<head>`.
6. Set `full: false` again. Update `CONFIG.walk.id`, the sign-up email in MailerLite, and add a segment for the new walk.
7. Remind Lancelot to update the Stripe product name, the payment limit, and the "walk is full" message on the Payment Link.

## Content and voice

- First person singular ("I'll confirm…"), friendly, short. No "we/our".
- Every user-facing string exists in English and German (`T.en`, `T.de`, applied via `data-t`). German uses "du" and Swiss spelling (no ß).
- Roles: Wanderer, Navigator, Welcomer, Local, Newcomer, Patron (buys the first round of coffee). Names stay English in both languages. No Photographer (people shouldn't be photographed by strangers before saying hello).
- Don't name the exact meeting place on the site; it's sent by email. Don't promise balanced groups.
- Walk: about 1 hour, small groups of up to six, goes ahead with 3+, CHF 10 incl. one coffee after, full refund if it doesn't go ahead.

## Design

The page is one Swiss hiking signpost, built after the ASTRA "Handbuch Signalisation Wanderwege" (2013):

- One galvanised pole runs down the middle of the page on every screen size; signs branch left and right (under 700 px signs are `calc(50% + 14px)` wide with smaller text). JS `fitPole()` trims it to start above the top plate and end under the sign-up plate.
- Header: white plate "Talkie Walkie Club" (the "you are here" plate, always the club), then one yellow city arrow per city ("Zürich … 1 h", destination left, time right). New cities = new arrows under it; clicking an arrow scrolls to the roles.
- Other white plates with two bolts on the pole: the invitation plate, "Which roles suit you?", and the sign-up plate.
- Role signs: yellow RAL 1007 (`#f0a900`) arrow signs, proportions 615 × 150 mm, divider lines at 130 mm and before the 60 mm tip. A selected sign gets a white-red-white tip (Wanderer, Local, Newcomer) or white-blue-white tip (Navigator, Welcomer), set by `tip` in `ROLES`.
- Pink (`#e5508f`) for the "How it works" plate, the confirmation note and the painted down-arrows on the pole.
- Fonts: Fira Sans Condensed (stand-in for ASTRA-Frutiger) and Barlow / Barlow Condensed.
- Three full-screen sections with scroll snapping: invitation, roles, sign-up.
- All text is lowercase (CSS `text-transform:lowercase` on body and buttons); only the TALKIE WALKIE CLUB plate is in caps. Typed input stays as typed.
- How / Why: one pink sign pointing both ways, centred on the pole, "+ how" left and "why +" right; the open one's text drops down full width below. Why text is Lancelot's own words.
- Lancelot dislikes over-designed changes: change only what's asked, keep the signage look real, no invented sign types.

## Checking changes

Open `index.html` locally in a browser, or check at 390 × 844 and 1280 × 800. Each section should fit one screen. Push to `main` to deploy.

## Workflow

- `git pull` first (work also happens elsewhere), then edit, commit and push to `main` straight away. Don't ask before pushing.
- Keep checks quick: one phone + desktop look when layout changes. Never commit the ASTRA handbook PDF.

## Sign-up and emails (MailerLite, since 9 Dec 2026)

- The first walk is free. One form (first name, email) with two buttons: "count me in" and "i can't make it, i'd love to join the next one".
- Both go to `api/signup.js` (Vercel function, env vars `MAILERLITE_API_KEY` and `NTFY_TOPIC` set in Vercel). If the function answers 503 (no key) the page falls back to the MailerLite form "stay posted" (`CONFIG.listForm`).
- Limit: `CAP` in `api/signup.js` (8 for one fixed date, 18 while people pick days). The first `CAP` go to group "19 dec: in", later ones to "19 dec: waitlist"; everyone also joins "walk updates". When full, the page shows "this walk is full" and the button becomes "put me on the waitlist".
- Fields: `name`, `roles`, `key` (random personal code; emails can link to `talkiewalkie.club/?k={$key}` and the page then knows who it is, also remembered on the device), `days` (ticked days, e.g. `fri, sat`; counted per day at the top of the private list), `about` (optional "one sentence about you", shared only with the others on the walk; shown in the private list), `language` (`en`/`de`), `walk` (`2026-12-18/20`, or `2026-12-18/20 waitlist`).
- Automations (each EN/DE by `language`): "19 dec: you're in", "19 dec: waitlist", "notify me: next date" (walk not set). The old "welcome emails (sign-up / notify me, en / de)" is off.
- Each sign-up sends a push to Lancelot's phone via ntfy (topic in `NTFY_TOPIC`).
- Private overview: `/api/list?k=<LIST_KEY or NTFY_TOPIC>` (`api/list.js`, reads MailerLite live): people per day (and whether a day can go ahead, 3+), sign-ups, not answered yet, sentences, last email opens/clicks, roles, tables and copyable emails per day.
- New walk: update `WALK` and the group ids in `api/signup.js` (new "in"/"waitlist" groups), `CONFIG.walk.id`, and the dates in the MailerLite emails.
- The day before a walk: the invite with the meeting point goes out as one MailerLite campaign per role group (wanderer, navigator). Template and style notes: `emails/walk-invite.md` (kept off the live site by `.vercelignore`). Every sign-up first gets the welcome email ("you're in"); late sign-ups also get the invite at 18:00 the evening before (or at once if they join after that) from a separate automation ("12 dec: invite for late sign-ups"). Switch that off after the walk.
- The paid Stripe version is saved as git tag `stripe-version`.
- Claude can reach MailerLite through the MailerLite connector.
