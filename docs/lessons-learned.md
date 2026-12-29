# Lessons learned

Real problems hit while building this, how they were found, and the fix. Each one is a good
"tell me about a bug you debugged" story.

## Ratings in the wrong column

**Symptom:** on some episodes the parser read a person's order ("* 1/3 Lb Burger...") as
their rating, and their rating landed in an extra column.

**Cause:** the wiki table used `rowspan="2"` for an order Nick and Mitch shared. The first
row then has four cells and the second has two, so mapping cells to column headers shifts.

**Fix:** stop trusting column positions. The person is the first cell, the rating is
whichever cell reads like "N forks", and anything with bullets is the order. The real page
is now a test fixture (`als-beef.wiki`).

**Takeaway:** with hand-edited data, match by shape, not position, and keep the raw text.

## 125 main episodes with no ratings

**Symptom:** the first full import found ratings on only 441 of 566 main episodes.

**Cause:** listing the misses showed patterns: ice cream episodes have a "Little Pink Spoon
rating" section in spoons, some have "Fork and Dinner Plate rating" with two scores per
cell, and tournaments and specials have no ratings table at all.

**Fix:** accept any section with "rating" in its title, recognize spoons, and take the
first score in a multi-score cell. The remaining misses are genuinely unrated specials.

**Takeaway:** run the parser on the whole dataset early and look at the failures in bulk;
unit tests only cover the cases you already know about.

## Chains with a blank average

**Symptom:** the leaderboard showed some chains with no score, sorted at random.

**Cause:** episode scores come from the wiki's Restaurants list, which goes above 5 (bonus
scores). The chain average reused a helper that drops "joke" scores outside 0-5, so a chain
whose only score was 5.33 averaged nothing.

**Fix:** a plain mean for chains; the 0-5 filter only applies to individual ratings.

**Takeaway:** a helper with a hidden filter is a trap when it's reused for a different job.

## `import.meta` in a Lambda bundle

**Symptom:** a warning in the CDK tests' bundling output: `"import.meta" is not available
with the "cjs" output format`.

**Cause:** the API's config built a file path with `new URL('../data/...', import.meta.url)`.
CDK bundles Lambdas to CommonJS, where `import.meta.url` is empty, so `new URL` would have
thrown at startup and every request would have failed.

**Fix:** resolve the local-only path from `process.cwd()`, lazily. Checked by bundling both
Lambdas with esbuild and invoking them locally.

**Takeaway:** read bundler warnings; this one was a production outage waiting to happen.

## `ENOSPC` in AWS CloudShell

**Symptom:** `npm ci` in CloudShell failed with `npm error code ENOSPC` ("no space left on
device") partway through the first deploy step.

**Cause:** CloudShell's home folder is a persistent 1 GB volume. A full install of this
monorepo (Vite, CDK, test tools) plus npm's cache in `~/.npm` doesn't fit.

**Fix:** clone and install in `/tmp`, which is much larger but wiped when the session ends,
and point npm's cache there too (`npm ci --cache /tmp/npm-cache`). Fine for one-off deploy
commands; anything to keep belongs in git.

**Takeaway:** "free disk" on a cloud shell isn't one number. Know which volume persists and
how big it is.

## A missing colon that failed a deploy

**Symptom:** the deploy after setting the `ALLOWED_ORIGINS` GitHub variable failed with
`Invalid format for origin https//www.doughboysapp.com` from API Gateway. CloudFormation
rolled back, so the live API kept working.

**Cause:** a typo in the variable (`https//` instead of `https://`), typed on a phone. Nothing
checked the value before it reached AWS, so the failure came halfway through a deploy.

**Fix:** `assertOrigins` in `infra/lib/config.ts` checks every origin when the CDK app starts
and fails with a message saying exactly which value is wrong and what shape it needs.

**Takeaway:** validate configuration at the edge, as early as possible, especially values a
human types into a settings page.

## The one chain Claude "skipped"

**Symptom:** after the first classification run, 392 of 393 chains had a category. Sweetfin
Poké had none, and the import reported no error.

**Cause:** the wiki writes that name with a non-breaking space (U+00A0). Claude's answer
used a normal space, and the classifier drops any name it didn't ask about (a guard against
made-up entries), so the answer was discarded silently.

**Fix:** collapse all whitespace in restaurant names when parsing the wiki, so stored names
are plain text. The next import sees "Sweetfin Poké" as a new chain and classifies it.

**Takeaway:** a strict equality check across a system boundary needs both sides
normalized, and "silently dropped" deserves a log line.

## "Which Wich?" had no page

**Symptom:** after chain pages shipped, every chain page loaded on the live site except
"Which Wich?", which said "Chain not found". The tests, including one for that exact name,
passed.

**Cause:** the page's URL held the chain's name, encoded: `/api/chains/Which%20Wich%3F`.
Express decodes `%3F` correctly, so tests passed. But in AWS, API Gateway decodes the path
before handing it to Lambda, so Express saw `/api/chains/Which Wich?`, read the `?` as the
start of a query string, and looked up "Which Wich".

**Fix:** chains now have URL-safe slugs (`which-wich`, `a-and-w-canada`). As a bonus, the
slug merges spelling variants on the wiki: "Papa Johns" and "Papa John's" were two
leaderboard rows and are now one chain with four visits.

**Takeaway:** keep user-facing text out of URL paths, and test against the real gateway:
local tests can't see what the proxy in front of the app does to a request.

## The import that wasn't allowed to read

**Symptom:** the first import after adding the podcast feed failed in AWS with
`AccessDeniedException ... not authorized to perform: dynamodb:Scan`. Nothing was saved,
though every test passed.

**Cause:** the import Lambda had only `grantWriteData` on the episodes table: it used to only
write. The new clean-up step (removing feed-only episodes the wiki now covers) lists the
table first, which is a read. Tests use the in-memory store, which has no permissions, and
the CDK tests only checked the API's role. Worse, the clean-up ran before saving, so its
failure blocked all new data.

**Fix:** `grantReadWriteData` for the import, a CDK test that asserts the import role can
Scan, BatchWrite and Delete, and the clean-up now runs after saving and only logs a failure.

**Takeaway:** when a job gains a new kind of database call, check its IAM grant too: fakes
can't catch permissions. And order steps so optional work can't block essential work.

## The passkey domain that didn't exist yet

**Symptom:** the first deploy with fan accounts failed creating the Cognito user pool:
`RelyingPartyId cannot be reserved domain other than User Pool's prefix domain`. CloudFormation
rolled back; the site was unaffected.

**Cause:** to allow passkeys, I set the pool's passkey relying party ID to its Cognito domain
(`doughboys-app-….auth.us-east-1.amazoncognito.com`). But that domain is created after the
pool, so when the pool was created it named an `amazoncognito.com` domain the pool didn't
own yet, which Cognito rejects. CDK synthesis and the template tests can't know that.

**Fix:** leave `passkeyRelyingPartyId` unset. With only a prefix domain, Cognito uses that
domain for passkeys by default. The setting is only needed with a custom domain.

**Side effect:** the new tables are `RETAIN` (user data), so the rollback skipped deleting
them: "DELETE_SKIPPED" in the log. Empty leftovers are harmless (the next deploy creates
new ones with new names) and can be deleted by hand.

**Takeaway:** a template that synthesizes isn't a template that deploys. For resources
with ordering rules between them, read the service's docs on defaults before setting
something explicitly.

## An email address in public deploy logs

**Symptom:** reading the deploy log after turning on alerts, the owner's email address was
right there: `Ops/Alerts/<address> (OpsAlerts<address>…)`. The repo is public, so its
GitHub Actions logs are too.

**Cause:** `topic.addSubscription(new EmailSubscription(email))` names the subscription
resource after the address, and CloudFormation prints every resource name as it deploys.
The address was kept out of the code (a GitHub variable), but not out of the logs.

**Fix:** create the subscription with a fixed ID (`new Subscription(this, 'AlertEmail', …)`).
A CDK test now checks that no resource name contains the address. The old log was deleted
by hand (GitHub: the workflow run → ⋯ → Delete all logs).

**Takeaway:** "not in the repo" isn't "private" when CI logs are public. Check what your tools
print, not just what you commit.

## A test that only failed in CI

**Symptom:** CI's check step failed on "asks signed-out fans to sign in": `Unable to find
role="button" and name "Sign in to rate"`. It passed locally, every time, and the deploy
(the sign-in page branding) was skipped.

**Cause:** it's the first test in its file, so it's the one that loads the chain page's
code, including the chart library, for the first time. On GitHub's slower runners that took
1.2 seconds, and Testing Library's `findBy…` queries give up after 1 second by default.

**Fix:** `configure({ asyncUtilTimeout: 3000 })` in `setupTests.ts`. Passing tests aren't
slowed down: `findBy…` returns as soon as the element appears.

**Takeaway:** a test that times out only in CI is usually measuring the machine, not the
code. Read the duration next to the failure (here 1194 ms against a 1000 ms limit).

## Cognito rejected the sign-in page images (and buttons we never added)

**Symptom:** The first branding deploy failed with "Invalid assets provided": button icons for
Google, Apple, Facebook and Amazon "not found", the logo's ratio (300×64) out of range, and the
favicon (24×44) not square.

**Cause:** Two things. Reading the style with merged resources returns Cognito's default
sign-in provider buttons, but saving them back fails for a pool without those providers. And
Cognito checks image shapes: logos must be between 1:1 and 4:1, favicons exactly square.

**Fix:** Drop assets that have a `ResourceId` (provider buttons) before saving, widen the SVG
canvases (logo 300×80, favicon 44×44) without changing the drawing, and add an infra test that
checks the ratios so the next logo tweak fails in CI instead of in CloudFormation.

## Shared links showed Vercel's 404 page

**Symptom:** The home page worked, and clicking around worked, but opening any other address
directly (a shared chain link, a refresh, `/privacy`) showed Vercel's "404: NOT_FOUND".

**Cause:** The app is a single-page app: there's only one real file, `index.html`, and the
router draws each page in the browser. Vercel looked for a file called `/chains/taco-bell`,
found none and returned 404. Puzzle Log has an `apps/web/vercel.json` that sends every path
to `index.html`; this repo never got one. No test catches it because it's hosting config.

**Fix:** Added the same `apps/web/vercel.json` rewrite. Real files (JS, CSS, images) are still
served first; everything else gets the app, which shows its own "not found" page.

## Leaderboard scores above 5 forks

**Symptom:** The top of the leaderboard showed Zankou Chicken at 5.67 forks.

**Cause:** The wiki's Restaurants list has a fan-calculated average per episode, which we
prefer over our own. For Zankou it averaged in joke scores ("6 pitchforks"). Our own average
already skipped those; the list's didn't.

**Fix:** List averages outside 0-5 are ignored, so our in-range average is used instead.

## Episodes credited to the wrong restaurant

**Symptom:** "Movita Juice Bar" showed under Domino's (with a 5-fork score), "Willie Mae's
Scotch House" under Cletus' Chicken Shack, and "The Pie Hole" counted as a Taco Bell visit.

**Cause:** The wiki's Restaurants list maps episodes to places, and an episode can have several
rows (places mentioned, score revisions, side trips). We took the first row with a score. That
picked a side mention or a revised score over the place the episode is about. The list also has
plain mistakes: Movita's row says "Domino's", and Steak 'n Shake 5 lists eight places but not
Steak 'n Shake.

**Fix:** Prefer the row whose place the episode is named after (after any theme, ignoring visit
numbers), then a rated row, then the first. Plain mistakes go in `wiki/overrides.ts` with a note.
Compared against the real list page: 23 of 729 episodes changed, each checked by hand.

## Whisper failed on every file after a routine install

**Symptom:** faster-whisper crashed opening any MP3:
`TypeError: open() got an unexpected keyword argument 'metadata_errors'`.

**Cause:** faster-whisper 1.2.1 passes an option to PyAV (its audio decoder) that PyAV 16
removed, and `pip install faster-whisper` pulled the newest PyAV (19).

**Fix:** pin `av==15.1.0` (and everything else) in `transcriber/requirements.txt`, with a note.
Lesson: an unpinned transitive dependency can break a working library overnight; pin images.

## Hugging Face downloads hung behind a strict network

**Symptom:** downloading the Whisper model stalled at 2.6 MB, then failed with a "CAS Client
Error".

**Cause:** Hugging Face now serves large files through its Xet storage, which talks to extra
hosts (`cas-server.xethub.hf.co`, …) that the sandbox's network allowlist didn't include.

**Fix:** `HF_HUB_DISABLE_XET=1` uses plain HTTPS downloads from one CDN host. The Dockerfile
sets it too, and bakes the model into the image so tasks never download it at run time.

## Long episodes silently never got early scores

**Symptom:** Early scores worked for every ~2-hour episode, but TMNT Pizzeria (2 h 53 min) sat
"transcribing" and was started three times; BHC Chicken (2 h 46 min) got stuck too. No error
email, because nothing caught the failure.

**Cause:** faster-whisper computes audio features for the whole file at once. Measured locally
on TMNT's audio: **10.5 GB peak**, while the Fargate task has 8 GB, so ECS killed it for running
out of memory before any transcript was saved. Two-hour episodes peak around 7 GB, just under,
which is why the test run looked perfect. Then the starter treated the lost task like a Spot
interruption and transcribed again (and again).

**Fix:**

- The transcriber splits the audio into ~20-minute pieces, cut in pauses found by the voice
  detector, and offsets the timestamps. Memory stays around 3 GB for any length.
- A lost step never transcribes again if a transcript exists: the starter only re-runs Claude's
  reading, which now streams (no 10-minute SDK cap), has a bigger budget and 15 minutes.
- Failures are recorded (`read_failed`, `transcribe_failed`) and emailed instead of looking
  "in progress" forever.

**Lesson:** test with the extremes, not the typical case: the longest episode, not the median.
And make every failure loud and recorded, especially when a retry costs money.

## The audio was right and the wiki parser was wrong

**Symptom:** An early-scores test run on Panera 5 scored 0 of 3: the audio heard Nick 2,
Mitch 3.75 and David Wain 2; the app's wiki data said 1, 2.75 and 2.5.

**Cause:** That episode's wiki table has two score columns, "Salad Stuffer rating" and
"overall rating". The parser deliberately ignores column names (merged cells shift columns),
so it took the first cell that looked like a score: the menu item's. A scan of all 1,087 pages
found 6 tables like this; in every one, the last score column is the one that counts, and the
wiki's own episode averages agree with it (Panera 5's 2.58 = (2 + 3.75 + 2) / 3).

**Fix:** When a row has several score cells, use the last; keep the others out of "ordered".
Checked against the whole wiki: exactly those 6 pages changed, all now matching the wiki's
averages.

**Lesson:** An independent second source (here, the audio) is a great test of the first. When
a check fails, find out which side is wrong before "fixing" the new one.

## Episodes with "?" in the title said "That page doesn't exist"

**Symptom:** "White Sauces Part 1: Is It White?" showed the not-found page. So did about 30
other episodes, all with a "?" or "/" in the title (like "Which Wich? with Josh Gondelman"
or "Carl's Jr./Hardee's 4").

**Cause:** Episode ids are wiki titles, and the web app asked for
`/api/episodes/<title, URL-encoded>`. API Gateway (HTTP API) decodes `%3F` and `%2F` in the
path before Lambda sees it, so the title came apart at the "?" or "/" and nothing matched.
Tests use Express directly, so they never saw it. Chains didn't have this problem because
their ids are slugs (`which-wich`); the comment on `chainSlug` already warned about it.

**Fix:** The web app asks for `/api/episode?slug=<title>` instead. Query strings reach the
app as sent. The old path route stays for titles without those characters.

**Lesson:** Anything between the browser and your code can rewrite a URL. Keep free text
out of URL paths, and test real data's awkward cases (here: every title with punctuation)
against the deployed API, not just the local server.

## The leaderboard went down because a fake store was too generous

**Symptom:** Right after the plate clubs deployed, `/api/episodes` and `/api/chains` returned
500s. Every test had passed.

**Cause:** Working out an episode's plate needs its ratings. The DynamoDB store's list query
asks for a fixed set of fields (a projection, to keep the big list small), and `ratings` wasn't
one of them, so the plate code got `undefined`. The in-memory fake the API tests use returns
whole episodes, so the tests had the ratings and passed.

**Fix:** Add `ratings` to the projection (they're dropped before the response), with a store
test that checks it's requested. Found within minutes by checking the live API after the
deploy, as the conventions say.

**Lesson:** A fake should behave like the real thing where it matters: if the real store
returns partial records, so should the fake (or its contract should say so). And always hit
the live API after a deploy, even when the change "only" adds a field.

## A new episode waited behind test runs

**Symptom:** A new episode was "queued" for hours and never started.

**Cause:** The monthly audio cap was one pool. Test runs on past episodes (queued in bulk to
check accuracy) used all of December's 40 hours by the 3rd. New episodes go to the front of
the queue, but that doesn't help when there's nothing left to claim.

**Fix:** Keep part of the cap for new episodes: test runs stop 12 hours short of it, and the
default cap went from 40 to 52 so test runs keep what they had.

**Lesson:** When one budget serves a must-have job and a nice-to-have one, give the must-have
its own share; priority order alone doesn't protect it.

## Trader Joe's got a Platinum Plate for 7.5 out of 10

**Symptom:** Trader Joe's and Albertsons showed Platinum Plates while averaging 3.81 and 3
forks.

**Cause:** Grocery Store Month was scored out of 10 carts, not 5 forks. The parser looked
for "forks" or "spoons", treated anything else as forks, and the plate rule capped "joke"
scores above 5 at 5, so 7s became 5s. "7 carts and 1 basket" also lost its half cart.
Listing every score on the wiki turned up about 70 different theme units ("jugs", "Harolds",
"Twisted Metal on PS1 Discs"), all of which the app showed as "forks".

**Fix:** Keep the unit as written (`parseScore`), add the basket, and give no plate when every
score is above 5. A fixture from the real Trader Joe's page covers it.

**Lesson:** A rule for odd values ("cap joke scores at 5") hides data from a different
scale. Before writing a rule like that, list the real values; here one script over every
page showed the whole range in a minute.

## Signed out every time the app was opened

**Symptom:** Opening the app usually showed "Sign in", even though tokens were saved in
`localStorage` and Cognito's refresh tokens last 30 days.

**Cause:** Access tokens last an hour. `automaticSilentRenew` in `oidc-client-ts` renews a
token shortly before it expires, but only on a timer while the page is open. Opened after more
than an hour, the saved token is already expired: the library cancels its timers, and
`react-oidc-context` reports `isAuthenticated: false` without ever trying the refresh token.

**Fix:** `useResumeSession` (`apps/web/src/auth/resume.ts`) calls `signinSilent()` once on
load when the saved user is expired but has a refresh token, and reports "loading" meanwhile
so no "Sign in" button flashes. If the refresh token is no longer good, it forgets the user.

**Lesson:** "Silent renew" libraries usually mean "renew while running". Test a session the
way people use the app: close it, come back the next day.
