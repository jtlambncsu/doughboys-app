import { App } from 'aws-cdk-lib';
import { ApiStack } from '../lib/api-stack.js';
import {
  assertOrigins,
  federatedSignIn,
  listSetting,
  optionalEmail,
  positiveInt,
} from '../lib/config.js';
import { GithubDeployStack } from '../lib/github-deploy-stack.js';

const app = new App();

/**
 * The private repo for back-catalogue transcripts (ADR 0026), from the TRANSCRIPTS_REPO
 * (`owner/repo`) and TRANSCRIPTS_REPO_ID (its numeric ID) GitHub variables. Off until set.
 */
function transcriptsRepo(repo: string | undefined, id: string | undefined) {
  const name = repo?.trim();
  if (!name) return {};
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) {
    throw new Error(`TRANSCRIPTS_REPO: "${name}" isn't of the form owner/repo.`);
  }
  const repoId = positiveInt(id, 'TRANSCRIPTS_REPO_ID');
  return {
    transcriptsRepo: {
      repo: name,
      ...(repoId && { ids: { owner: 32425340, repo: repoId } }),
    },
  };
}

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1',
};

/**
 * Comma-separated origins allowed to call the API from a browser: the web app's URL once
 * it's hosted. Set the `allowedOrigins` context value or the ALLOWED_ORIGINS GitHub variable.
 * Until then any origin may call it (it's public, read-only data).
 */
const allowedOrigins = assertOrigins(
  listSetting(app.node.tryGetContext('allowedOrigins'), process.env.ALLOWED_ORIGINS),
  'ALLOWED_ORIGINS',
);

/**
 * Guardrails (ADR 0013), from GitHub variables in CI: where alerts go (ALERT_EMAIL; kept out
 * of the code), the daily sign-up cap and the monthly budget.
 */
new ApiStack(app, 'DoughboysApi', {
  env,
  allowedOrigins,
  webUrls: allowedOrigins,
  alertEmail: optionalEmail(process.env.ALERT_EMAIL, 'ALERT_EMAIL'),
  maxSignupsPerDay: positiveInt(process.env.MAX_SIGNUPS_PER_DAY, 'MAX_SIGNUPS_PER_DAY'),
  monthlyBudgetUsd: positiveInt(process.env.MONTHLY_BUDGET_USD, 'MONTHLY_BUDGET_USD'),
  // Early scores from audio (ADR 0016): shown only once EARLY_SCORES_PUBLIC is "true".
  earlyScoresPublic: process.env.EARLY_SCORES_PUBLIC === 'true',
  earlyAudioCapHours: positiveInt(process.env.EARLY_AUDIO_CAP_HOURS, 'EARLY_AUDIO_CAP_HOURS'),
  audioInsightsPublic: process.env.AUDIO_INSIGHTS_PUBLIC === 'true',
  // The back catalogue (ADR 0026): EARLY_BACKLOG=true transcribes it; it's read outside
  // Claude's API unless EARLY_READ_BACKLOG=true. EARLY_MAX_RUNNING needs the Fargate quota.
  earlyBacklog: process.env.EARLY_BACKLOG === 'true',
  earlyReadBacklog: process.env.EARLY_READ_BACKLOG === 'true',
  earlyMaxRunning: positiveInt(process.env.EARLY_MAX_RUNNING, 'EARLY_MAX_RUNNING'),
  ...transcriptsRepo(process.env.TRANSCRIPTS_REPO, process.env.TRANSCRIPTS_REPO_ID),
  // Google and Apple sign-in (ADR 0023), from GitHub variables once each is set up.
  ...federatedSignIn(process.env),
});

/**
 * One-time setup, deployed from your machine: lets GitHub Actions deploy DoughboysApi.
 * See docs/DEPLOYMENT.md for the exact command, including the repo's numeric ID and the
 * ARN of the GitHub OIDC provider (Puzzle Log already created one in this account).
 */
const repoId = app.node.tryGetContext('githubRepoId');
new GithubDeployStack(app, 'DoughboysGithubDeploy', {
  env,
  githubRepo: 'jtlambncsu/doughboys-app',
  githubIds: repoId ? { owner: 32425340, repo: Number(repoId) } : undefined,
  existingOidcProviderArn: app.node.tryGetContext('existingOidcProviderArn'),
});
