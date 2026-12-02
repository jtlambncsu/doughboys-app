import { DescribeTasksCommand, ECSClient, RunTaskCommand } from '@aws-sdk/client-ecs';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { GetObjectCommand, HeadObjectCommand, NotFound, S3Client } from '@aws-sdk/client-s3';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import {
  transcriptSchema,
  type Alerts,
  type ReadTrigger,
  type TaskState,
  type TranscriptionRunner,
  type TranscriptSource,
} from './types.js';

/** Transcripts the transcriber container saved to S3. */
export class S3TranscriptSource implements TranscriptSource {
  constructor(
    private readonly bucket: string,
    private readonly client = new S3Client({}),
  ) {}

  async get(key: string) {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const body = await result.Body?.transformToString();
    if (!body) throw new Error(`Empty transcript ${key}`);
    return transcriptSchema.parse(JSON.parse(body));
  }

  async exists(key: string) {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (error) {
      if (error instanceof NotFound) return false;
      throw error;
    }
  }
}

/** Runs the reading Lambda again for an episode, without waiting for it. */
export class LambdaReadTrigger implements ReadTrigger {
  constructor(
    private readonly functionName: string,
    private readonly client = new LambdaClient({}),
  ) {}

  async reread(slug: string) {
    await this.client.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        InvocationType: 'Event',
        Payload: JSON.stringify({ slugs: [slug] }),
      }),
    );
  }
}

export interface EcsRunnerConfig {
  cluster: string;
  taskDefinition: string;
  container: string;
  subnets: string[];
  securityGroup: string;
}

/**
 * Starts the transcriber as a Fargate Spot task: spare capacity at a steep discount, which
 * suits a job that can simply be retried if AWS takes the capacity back. Public subnets with a
 * public IP, so it can download audio without a (costly) NAT gateway; nothing can connect in.
 */
export class EcsTranscriptionRunner implements TranscriptionRunner {
  constructor(
    private readonly config: EcsRunnerConfig,
    private readonly client = new ECSClient({}),
  ) {}

  async start({
    slug,
    audioUrl,
    outputKey,
    capacity,
  }: Parameters<TranscriptionRunner['start']>[0]) {
    const { cluster, taskDefinition, container, subnets, securityGroup } = this.config;
    const result = await this.client.send(
      new RunTaskCommand({
        cluster,
        taskDefinition,
        count: 1,
        // Regular Fargate (about 3x the price, still cents) only after Spot failed an episode.
        capacityProviderStrategy: [
          { capacityProvider: capacity === 'regular' ? 'FARGATE' : 'FARGATE_SPOT', weight: 1 },
        ],
        networkConfiguration: {
          awsvpcConfiguration: {
            subnets,
            securityGroups: [securityGroup],
            assignPublicIp: 'ENABLED',
          },
        },
        overrides: {
          containerOverrides: [
            {
              name: container,
              environment: [
                { name: 'EPISODE_SLUG', value: slug },
                { name: 'AUDIO_URL', value: audioUrl },
                { name: 'OUTPUT_KEY', value: outputKey },
              ],
            },
          ],
        },
      }),
    );
    const taskArn = result.tasks?.[0]?.taskArn;
    if (result.failures?.length || !taskArn) {
      throw new Error(`Couldn't start transcription: ${JSON.stringify(result.failures)}`);
    }
    return { taskArn };
  }

  async check(taskArns: string[]): Promise<TaskState[]> {
    const states: TaskState[] = [];
    // DescribeTasks takes up to 100 at a time; there's normally one.
    for (let i = 0; i < taskArns.length; i += 100) {
      const result = await this.client.send(
        new DescribeTasksCommand({
          cluster: this.config.cluster,
          tasks: taskArns.slice(i, i + 100),
        }),
      );
      for (const task of result.tasks ?? []) {
        const container = task.containers?.[0];
        const reason = [task.stopCode, task.stoppedReason, container?.reason]
          .concat(container?.exitCode !== undefined ? [`exit code ${container.exitCode}`] : [])
          .filter(Boolean)
          .join('; ');
        states.push({
          arn: task.taskArn!,
          stopped: task.lastStatus === 'STOPPED',
          started: Boolean(task.startedAt),
          ...(reason && { reason }),
        });
      }
      // ECS forgets stopped tasks after about an hour: treat those as stopped.
      for (const failure of result.failures ?? []) {
        if (failure.arn) {
          states.push({
            arn: failure.arn,
            stopped: true,
            started: true,
            reason: `ECS no longer has this task (${failure.reason})`,
          });
        }
      }
    }
    return states;
  }
}

/** Emails through the alerts topic; a no-op without one. */
export class SnsAlerts implements Alerts {
  constructor(
    private readonly topicArn: string | undefined,
    private readonly client = new SNSClient({}),
  ) {}

  async send(subject: string, message: string) {
    if (!this.topicArn) return;
    await this.client.send(
      new PublishCommand({
        TopicArn: this.topicArn,
        // SNS email subjects are limited to 100 characters.
        Subject: subject.slice(0, 100),
        Message: message,
      }),
    );
  }
}
