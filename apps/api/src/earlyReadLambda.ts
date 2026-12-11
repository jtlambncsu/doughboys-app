import type { S3Event } from 'aws-lambda';
import { apiKeyFromSsm } from './chains/claude.js';
import { storeFromEnv } from './config.js';
import { S3TranscriptSource, SnsAlerts } from './early/aws.js';
import { ClaudeScoreReader } from './early/claude.js';
import { DynamoEarlyStore } from './early/dynamo.js';
import { readScoresOrRecordFailure } from './early/read.js';
import { transcriptKey } from './early/types.js';

/**
 * Runs when the transcriber saves a transcript to S3: Claude reads the scores from it. Also
 * takes {"slugs": ["…"]} to read saved transcripts again (the starter does this after a
 * failure; you can too, from CloudShell).
 */
export async function handler(event: Partial<S3Event> & { slugs?: string[] }) {
  const env = process.env;
  const deps = {
    transcripts: new S3TranscriptSource(env.TRANSCRIPTS_BUCKET!),
    episodes: storeFromEnv(),
    early: new DynamoEarlyStore(env.EARLY_TABLE!),
    reader: new ClaudeScoreReader(apiKeyFromSsm(env.ANTHROPIC_KEY_PARAMETER!)),
    alerts: new SnsAlerts(env.ALERTS_TOPIC_ARN),
    readBacklog: env.EARLY_READ_BACKLOG === 'true',
  };
  const keys = [
    // S3 event keys are URL-encoded, with "+" for spaces.
    ...(event.Records ?? []).map((r) => decodeURIComponent(r.s3.object.key.replace(/\+/g, ' '))),
    ...(event.slugs ?? []).map(transcriptKey),
  ];
  for (const key of keys) {
    console.log(JSON.stringify(await readScoresOrRecordFailure(deps, key)));
  }
}
