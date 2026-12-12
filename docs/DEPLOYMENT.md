# Deployment

The **API runs on AWS** (deployed by GitHub Actions) and the **web app runs on Vercel**.
Live at **https://doughboysapp.com**. These are the one-time steps used to set it up.

> **No laptop?** Everything works from **AWS CloudShell** in a phone browser ("Request
> desktop site" on, region `us-east-1`). CloudShell's home folder only holds 1 GB, which
> `npm ci` for this repo overflows (`ENOSPC`), so clone into `/tmp` instead, as below.

> **Same AWS account as Puzzle Log.** CDK is already bootstrapped there, and AWS allows only
> one GitHub OIDC provider per account, which Puzzle Log created. This app reuses both;
> nothing in Puzzle Log changes.

### 1. The repo ID

The repo's numeric ID is `1472501624` (from `https://api.github.com/repos/jtlambncsu/doughboys-app`).

### 2. Create the GitHub deploy role

```bash
cd /tmp && rm -rf doughboys-app
git clone https://github.com/jtlambncsu/doughboys-app
cd doughboys-app && npm ci --cache /tmp/npm-cache
OIDC=$(aws iam list-open-id-connect-providers --query "OpenIDConnectProviderList[?contains(Arn,'token.actions.githubusercontent.com')].Arn" --output text)
cd infra && npx cdk deploy DoughboysGithubDeploy \
  -c githubRepoId=1472501624 \
  -c existingOidcProviderArn="$OIDC"
```

It prints `DeployRoleArn`.

### 3. Tell GitHub about it

In the repo on GitHub: **Settings → Secrets and variables → Actions → Variables**, add:

| Variable              | Value                                                                          |
| --------------------- | ------------------------------------------------------------------------------ |
| `AWS_DEPLOY_ROLE_ARN` | The `DeployRoleArn` from step 2                                                |
| `ALLOWED_ORIGINS`     | `https://doughboysapp.com,https://www.doughboysapp.com` (set last, see step 5) |

The next push to `main` deploys `DoughboysApi`. Its outputs include `ApiUrl` and
`ImportFunctionName`.

### 4. Load the data once

The import runs daily at 15:17 UTC. To fill the table right away:

```bash
aws lambda invoke --function-name IMPORT_FUNCTION_NAME /dev/stdout
```

It prints how many episodes it imported (about 1,100).

### 5. Set up Vercel and the domain

1. Import the repo at vercel.com/new. **Root Directory:** `apps/web`.
2. Add the environment variable `VITE_API_URL` = the `ApiUrl` output.
3. Deploy. Then **Settings → Domains**: add `doughboysapp.com` (and `www`, redirecting to
   it), and create the DNS records Vercel shows at the domain's registrar.
4. Once the domain loads, set the `ALLOWED_ORIGINS` GitHub variable (above) and re-run the
   deploy, so the API only answers that site. After this, `*.vercel.app` URLs can't load
   data.

### Anthropic key (chain categories and websites)

The import asks Claude to classify new chains (ADR 0005). Create the key once in
console.anthropic.com, then store it in SSM from CloudShell. `read -s` keeps it out of the
screen and your shell history; paste the key and press Enter:

```bash
read -s KEY && aws ssm put-parameter --name /doughboys-app/anthropic-api-key \
  --type SecureString --value "$KEY" --overwrite && unset KEY && echo saved
```

Then run the import once (step 4) to classify every chain. Without the key, imports still
work and chains stay unclassified.

### Logo.dev token (logos)

Sign up at logo.dev, copy the **publishable** token (starts with `pk_`), and add it in
Vercel as `VITE_LOGO_DEV_TOKEN`, then redeploy the web app. Without it, chains show initials.

### Fan sign-in (Cognito)

The stack creates the user pool. After a deploy that adds or changes it, copy three outputs
of `DoughboysApi` (in the GitHub deploy log, or `aws cloudformation describe-stacks
--stack-name DoughboysApi --query "Stacks[0].Outputs"`) into Vercel's environment
variables, then redeploy the web app:

| Vercel variable          | Stack output       |
| ------------------------ | ------------------ |
| `VITE_COGNITO_AUTHORITY` | `CognitoAuthority` |
| `VITE_COGNITO_CLIENT_ID` | `CognitoClientId`  |
| `VITE_COGNITO_DOMAIN`    | `CognitoDomain`    |

Sign-in only redirects back to the `ALLOWED_ORIGINS` URLs and `http://localhost:5173`.

### The admin page (ADR 0027)

`/admin` shows where early scores and the back catalogue stand, and queues episodes. It's only
for members of the Cognito group `admins`, which the stack creates. Sign in to the app once,
then add yourself in CloudShell (the pool ID is the end of the `CognitoAuthority` output):

```bash
POOL=$(aws cloudformation describe-stacks --stack-name DoughboysApi --query "Stacks[0].Outputs[?OutputKey=='CognitoAuthority'].OutputValue" --output text | sed 's#.*/##')
aws cognito-idp list-users --user-pool-id "$POOL" --filter 'email = "you@example.com"' --query 'Users[].Username' --output text
aws cognito-idp admin-add-user-to-group --user-pool-id "$POOL" --group-name admins --username USERNAME
```

Then sign out and in again, so your token carries the group. **Admin** appears on your account
page. If you signed up with both email and Google or Apple, `list-users` shows each sign-in;
add the one you use (or all of them).

The **Reading schedule** panel links the last batch of reads to its pull request in the
transcripts repo. That needs the repo's copy of `docs/transcripts-repo/transfer.yml` to have the
`READS_PR` lookup in its import step (and `pull-requests: read`); reads imported before then show
without a link.

### Google and Apple sign-in (ADR 0023)

Each is optional and turns on when its GitHub variables are set. **Save the secret in
Secrets Manager first**, then set the variables, then redeploy (push to `main`, or re-run
the latest "CI" workflow). A variable without its secret makes the deploy fail. Each secret
costs $0.40 a month.

Both providers need the Cognito sign-in domain. In CloudShell:

```sh
aws cloudformation describe-stacks --stack-name DoughboysApi \
  --query "Stacks[0].Outputs[?OutputKey=='CognitoDomain'].OutputValue" --output text
```

It looks like `https://doughboys-app-1a2b3c4d.auth.us-east-1.amazoncognito.com`. Below,
`<domain>` is that URL and `<host>` is the same without `https://`.

**Google** (free):

1. In [Google Cloud Console](https://console.cloud.google.com), create a project (e.g.
   "Doughboys App"). Open **Google Auth Platform**.
2. **Branding**: app name "Doughboys App (unofficial fan app)", your support email, and
   authorized domains `amazoncognito.com` and `doughboysapp.com`.
3. **Audience**: External, then **Publish app**. With only the basic scopes (email,
   openid) Google doesn't need to review it.
4. **Clients** → Create client → Web application:
   - Authorized JavaScript origins: `<domain>`
   - Authorized redirect URIs: `<domain>/oauth2/idpresponse`
5. Save the client secret (it's read without showing it or keeping it in history):

   ```sh
   read -rsp "Google client secret: " SECRET && echo && \
     aws secretsmanager create-secret --name doughboys-app/google-client-secret \
     --secret-string "$SECRET"; unset SECRET
   ```

6. Set the GitHub variable `GOOGLE_CLIENT_ID` to the client ID (it ends in
   `.apps.googleusercontent.com`; it isn't secret), then redeploy.

**Apple** (needs the Apple Developer Program, $99 a year). In
[Certificates, IDs & Profiles](https://developer.apple.com/account/resources):

1. **Identifiers** → App IDs → +: e.g. `com.doughboysapp.web`, with **Sign in with Apple**
   ticked.
2. **Identifiers** → Services IDs → +: e.g. `com.doughboysapp.signin`. Tick **Sign in with
   Apple** → Configure: primary App ID from step 1, Domains `<host>`, Return URLs
   `<domain>/oauth2/idpresponse`.
3. **Keys** → +: tick **Sign in with Apple**, configure it with the App ID, and download
   the `.p8` file (Apple lets you download it once). Note the **Key ID**. Your **Team ID**
   is under Membership details.
4. Upload the `.p8` to CloudShell (Actions → Upload file), then:

   ```sh
   aws secretsmanager create-secret --name doughboys-app/apple-private-key \
     --secret-string file://AuthKey_XXXXXXXXXX.p8 && rm AuthKey_XXXXXXXXXX.p8
   ```

5. Set the GitHub variables `APPLE_SERVICES_ID` (from step 2), `APPLE_TEAM_ID` and
   `APPLE_KEY_ID`, then redeploy.

The sign-in page shows "Continue with Google" / "Continue with Apple" by itself; nothing
changes in Vercel. To check linking, sign in with Google using the same email as an existing
account: you should land on that account with its ratings.

### Guardrails and stats (ADR 0013)

Add these GitHub variables (**Settings → Secrets and variables → Actions → Variables**), then
re-run the deploy:

| Variable              | Value                                                           |
| --------------------- | --------------------------------------------------------------- |
| `ALERT_EMAIL`         | Where alarms and budget alerts go. Without it, no alerts.       |
| `MAX_SIGNUPS_PER_DAY` | Optional. Daily sign-up cap, default 50.                        |
| `MONTHLY_BUDGET_USD`  | Optional. Monthly budget for the whole AWS account, default 10. |

After the deploy, AWS emails `ALERT_EMAIL` a **subscription confirmation**: click the link,
or alarm emails won't arrive. Budget emails need no confirmation.

**Where to look:**

- **Dashboard:** the `DashboardUrl` stack output, or CloudWatch → Dashboards →
  `DoughboysApi-Fans`. Totals update hourly.
- **Every account:** Cognito → User pools → the `DoughboysApi` pool → Users.
- **Quick count in CloudShell:**
  `aws cognito-idp describe-user-pool --user-pool-id POOL_ID --query UserPool.EstimatedNumberOfUsers`
- **Spending:** Billing → Budgets, or Cost Explorer.

### Moderating reviews

Fans can report reviews (ADR 0014). Each report emails `ALERT_EMAIL` with the review, the
reason, its `chain` and `userId`. Three reports hide the review's text automatically.

In CloudShell, set the two values from the email, then pick an action:

```bash
TABLE=$(aws cloudformation describe-stack-resources --stack-name DoughboysApi --query "StackResources[?starts_with(LogicalResourceId,'Ratings')].PhysicalResourceId" --output text)
CHAIN=taco-bell
USERID=paste-user-id-from-the-email
KEY="{\"chain\":{\"S\":\"$CHAIN\"},\"userId\":{\"S\":\"$USERID\"}}"
```

**Keep it (the reports were wrong):** show it again and reset its report count.

```bash
aws dynamodb update-item --table-name "$TABLE" --key "$KEY" --update-expression "REMOVE hidden, reportCount"
```

**Remove it:** delete the review (the fan keeps their account and can rate again).

```bash
aws dynamodb delete-item --table-name "$TABLE" --key "$KEY"
```

For repeat offenders, also disable the account in Cognito → Users (it can be re-enabled).

### Early scores from audio (ADR 0016)

New episodes are transcribed automatically (one at a time by default, checked every 20 minutes), and Claude reads
the scores from the transcript. Each result is emailed to `ALERT_EMAIL`. Nothing shows on the
site until you switch it on.

**Test it on past episodes first.** This queues episodes the wiki already scored; each one
emails a scorecard (people found, exact matches) as it finishes, about an hour apart:

```bash
FN=$(aws cloudformation describe-stacks --stack-name DoughboysApi --query "Stacks[0].Outputs[?starts_with(OutputKey,'EarlyScoresStartFunctionName')].OutputValue" --output text)
aws lambda invoke --function-name "$FN" --cli-binary-format raw-in-base64-out --payload '{"numbers":["561","560","559","558","557","556","555","554","553","552","551","550"]}' /dev/stdout
```

**If an episode failed** (you'll get an email): reading failures retry once on their own, and a
transcription that gives up after 3 attempts gets one more round of 3 on regular capacity, with
the feed's current audio link (the email marks the ones failed for good). A failed
back-catalogue episode queued again stays back catalogue, so it's still read outside the API.
The transcripts repo's workflow lists every failed episode and why: run it with `status`. To
read saved transcripts again by hand, or to queue episodes again after a fix:

```bash
READ=$(aws cloudformation describe-stacks --stack-name DoughboysApi --query "Stacks[0].Outputs[?starts_with(OutputKey,'EarlyScoresReadFunctionName')].OutputValue" --output text)
aws lambda invoke --function-name "$READ" --cli-binary-format raw-in-base64-out --payload '{"slugs":["TMNT Pizzeria with Podcast: The Ride"]}' /dev/stdout
aws lambda invoke --function-name "$FN" --cli-binary-format raw-in-base64-out --payload '{"numbers":["570"],"force":true}' /dev/stdout
```

**Switch it on** once the scorecards look good: add the GitHub variable
`EARLY_SCORES_PUBLIC` = `true` and re-run the deploy. Set it to `false` to hide them again.

| Variable                | Value                                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `EARLY_SCORES_PUBLIC`   | `true` to show early scores on the site. Default off.                                                                                         |
| `AUDIO_INSIGHTS_PUBLIC` | `true` to show food verdicts, What to order, score changes.                                                                                   |
| `EARLY_AUDIO_CAP_HOURS` | Optional. Most hours of audio transcribed per month, default 52. 12 of them are kept for new episodes: test runs on past episodes stop at 40. |

**Details from the audio (ADR 0019):** the same Claude read also picks out what each person
thought of each item, Snack or Wack and score changes. They're listed at the bottom of each
email. Once they look right, add the GitHub variable `AUDIO_INSIGHTS_PUBLIC` = `true` and
re-run the deploy. Transcripts read before this change can be read again with the `READ`
command above (no new transcription, about $0.20 each).

**Costs:** a few cents of Fargate Spot per episode, plus about $0.20 of Claude. The monthly
cap stops new transcriptions (and emails you) once it's reached.

**The back catalogue (ADR 0026)** is transcribed on AWS and read outside Claude's API, through
a private transcripts repo (this repo is public, so transcripts never come here):

1. Create a private repo (e.g. `doughboys-transcripts`) and add
   `docs/transcripts-repo/transfer.yml` to it as `.github/workflows/transfer.yml`. Its numeric
   ID: `gh api repos/OWNER/doughboys-transcripts --jq .id`.
2. Here, add the GitHub variables below, then merge or re-run the deploy.
3. In the private repo, add the variable `AWS_ROLE_ARN` with the stack output
   `EarlyScoresTransferRoleArn…`:

   ```bash
   aws cloudformation describe-stacks --stack-name DoughboysApi --query "Stacks[0].Outputs[?starts_with(OutputKey,'EarlyScoresTransferRoleArn')].OutputValue" --output text
   ```

Every two hours the private repo's workflow copies new transcripts into its `transcripts/`;
reads merged into its `reads/` are stored as finished episodes (a read through the API is
never replaced unless you run the workflow by hand with `force`). The admin page shows how far
it has got.

| Variable                | Value                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `EARLY_BACKLOG`         | `true` to transcribe the back catalogue, newest first, after new episodes.                  |
| `EARLY_READ_BACKLOG`    | Leave unset (or `false`) to keep them for reading outside the API; `true` reads them there. |
| `EARLY_MAX_RUNNING`     | Transcriptions at once, default 1. Each takes 4 vCPUs of the account's Fargate Spot quota.  |
| `EARLY_AUDIO_CAP_HOURS` | Raise it for the back catalogue (about 500 hours in all), e.g. `600`.                       |
| `TRANSCRIPTS_REPO`      | The private repo, e.g. `jtlambncsu/doughboys-transcripts`.                                  |
| `TRANSCRIPTS_REPO_ID`   | Its numeric ID (step 1).                                                                    |

To pause it, set `EARLY_BACKLOG` to `false` and re-run the deploy: queued back-catalogue
episodes finish what's running and then wait.

**Stop it entirely** (e.g. while away):

```bash
RULE=$(aws events list-rules --query "Rules[?contains(Name,'EarlyScoresHourly')].Name" --output text)
aws events disable-rule --name "$RULE"   # enable-rule to turn it back on
```

**Logs:** CloudWatch → Log groups: `…EarlyScoresTranscriberLogs…` (the transcription task),
`…EarlyScoresStartLogs…` and `…EarlyScoresReadLogs…` (the Lambdas).

### Tournaments (ADR 0017)

The daily import has Claude read up to 40 tournament episodes per run, so the first fill takes
about three runs. To fill it now, run the import three times (a few minutes each):

```bash
FN=$(aws cloudformation describe-stacks --stack-name DoughboysApi --query "Stacks[0].Outputs[?OutputKey=='ImportFunctionName'].OutputValue" --output text)
aws lambda invoke --function-name "$FN" --cli-read-timeout 900 /dev/stdout
```

The output ends with `"tournaments":{"read":40,…,"waiting":…}`; repeat until `waiting` is 0.
Each March, add the new tournament to `packages/shared/src/tournaments.ts`.

### 6. Check the live API

```bash
API=https://xxxx.execute-api.us-east-1.amazonaws.com
curl -s $API/api/health                      # {"status":"ok"}
curl -s $API/api/chains | head -c 300        # the leaderboard
curl -s -o /dev/null -w '%{http_code}\n' -X OPTIONS $API/api/chains \
  -H 'Origin: https://doughboysapp.com' -H 'Access-Control-Request-Method: GET'  # 204
```
