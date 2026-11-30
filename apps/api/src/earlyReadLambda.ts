import type { S3Event } from 'aws-lambda';
import { apiKeyFromSsm } from './chains/claude.js';
import { storeFromEnv } from './config.js';
import { S3TranscriptSource, SnsAlerts } from './early/aws.js';
import { ClaudeScoreReader } from './early/claude.js';
import { DynamoEarlyStore } from './early/dynamo.js';
import { readScores } from './early/read.js';

/** Runs when the transcriber saves a transcript to S3: Claude reads the scores from it. */
export async function handler(event: S3Event) {
  const env = process.env;
  const deps = {
    transcripts: new S3TranscriptSource(env.TRANSCRIPTS_BUCKET!),
    episodes: storeFromEnv(),
    early: new DynamoEarlyStore(env.EARLY_TABLE!),
    reader: new ClaudeScoreReader(apiKeyFromSsm(env.ANTHROPIC_KEY_PARAMETER!)),
    alerts: new SnsAlerts(env.ALERTS_TOPIC_ARN),
  };
  for (const record of event.Records) {
    // S3 event keys are URL-encoded, with "+" for spaces.
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));
    console.log(JSON.stringify(await readScores(deps, key)));
  }
}
