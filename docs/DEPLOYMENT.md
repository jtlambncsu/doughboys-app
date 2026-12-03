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

New episodes are transcribed automatically (one at a time, hourly checks), and Claude reads
the scores from the transcript. Each result is emailed to `ALERT_EMAIL`. Nothing shows on the
site until you switch it on.

**Test it on past episodes first.** This queues episodes the wiki already scored; each one
emails a scorecard (people found, exact matches) as it finishes, about an hour apart:

```bash
FN=$(aws cloudformation describe-stacks --stack-name DoughboysApi --query "Stacks[0].Outputs[?starts_with(OutputKey,'EarlyScoresStartFunctionName')].OutputValue" --output text)
aws lambda invoke --function-name "$FN" --cli-binary-format raw-in-base64-out --payload '{"numbers":["561","560","559","558","557","556","555","554","553","552","551","550"]}' /dev/stdout
```

**If an episode failed** (you'll get an email): reading failures retry once on their own. To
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
