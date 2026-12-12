import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';

/**
 * Hands episodes to the starter (ADR 0027), the same as its test-run command: it queues them
 * and starts the first at once if there's room. `force` queues failed ones again.
 */
export type QueueEarly = (numbers: string[], force: boolean) => Promise<void>;

/** In AWS: invokes the starter Lambda without waiting for it. */
export function lambdaQueue(functionName: string, client = new LambdaClient({})): QueueEarly {
  return async (numbers, force) => {
    await client.send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: 'Event',
        Payload: JSON.stringify({ numbers, ...(force && { force: true }) }),
      }),
    );
  };
}

/** How the starter is set up, from the same settings it reads, for the admin page. */
export function earlySettingsFromEnv(env: NodeJS.ProcessEnv = process.env) {
  const capMinutes = Number(env.EARLY_AUDIO_CAP_HOURS ?? 52) * 60;
  const reserveMinutes = Number(env.EARLY_NEW_EPISODE_RESERVE_HOURS ?? 12) * 60;
  return {
    capMinutes,
    backlogCapMinutes: Math.max(0, capMinutes - reserveMinutes),
    maxRunning: Math.max(1, Number(env.EARLY_MAX_RUNNING ?? 1) || 1),
    backlog: env.EARLY_BACKLOG === 'true',
    readBacklog: env.EARLY_READ_BACKLOG === 'true',
    transcriptsRepo: env.EARLY_TRANSCRIPTS_REPO || undefined,
  };
}
