import { storeFromEnv } from './config.js';
import {
  EcsTranscriptionRunner,
  LambdaReadTrigger,
  S3TranscriptSource,
  SnsAlerts,
} from './early/aws.js';
import { DynamoEarlyStore } from './early/dynamo.js';
import { startTranscriptions } from './early/start.js';
import { PodcastFeedSource } from './feed/feed.js';

/**
 * Runs every 20 minutes (see infra): queues new, unscored episodes (and, with EARLY_BACKLOG,
 * the back catalogue) and starts the next transcriptions while there's room. Invoke it by hand with {"numbers": ["561", "560"]} to queue a test
 * run on episodes the wiki already covers; they then go one at a time.
 */
export async function handler(event: { numbers?: string[]; force?: boolean } = {}) {
  const env = process.env;
  const result = await startTranscriptions(
    {
      episodes: storeFromEnv(),
      feed: new PodcastFeedSource(),
      early: new DynamoEarlyStore(env.EARLY_TABLE!),
      runner: new EcsTranscriptionRunner({
        cluster: env.ECS_CLUSTER!,
        taskDefinition: env.ECS_TASK_DEFINITION!,
        container: env.ECS_CONTAINER!,
        subnets: env.ECS_SUBNETS!.split(','),
        securityGroup: env.ECS_SECURITY_GROUP!,
      }),
      alerts: new SnsAlerts(env.ALERTS_TOPIC_ARN),
      transcripts: new S3TranscriptSource(env.TRANSCRIPTS_BUCKET!),
      reader: new LambdaReadTrigger(env.READ_FUNCTION!),
    },
    {
      capMinutes: Number(env.EARLY_AUDIO_CAP_HOURS ?? 52) * 60,
      reserveMinutes: Number(env.EARLY_NEW_EPISODE_RESERVE_HOURS ?? 12) * 60,
      maxRunning: Number(env.EARLY_MAX_RUNNING ?? 1),
      backlog: env.EARLY_BACKLOG === 'true',
      ...(event.numbers && { numbers: event.numbers.map(String) }),
      ...(event.force && { force: true }),
    },
  );
  console.log(JSON.stringify(result));
  return result;
}
