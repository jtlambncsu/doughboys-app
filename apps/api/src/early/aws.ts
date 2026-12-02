import { ECSClient, RunTaskCommand } from '@aws-sdk/client-ecs';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { GetObjectCommand, HeadObjectCommand, NotFound, S3Client } from '@aws-sdk/client-s3';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import {
  transcriptSchema,
  type Alerts,
  type ReadTrigger,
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

  async start({ slug, audioUrl, outputKey }: Parameters<TranscriptionRunner['start']>[0]) {
    const { cluster, taskDefinition, container, subnets, securityGroup } = this.config;
    const result = await this.client.send(
      new RunTaskCommand({
        cluster,
        taskDefinition,
        count: 1,
        capacityProviderStrategy: [{ capacityProvider: 'FARGATE_SPOT', weight: 1 }],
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
    if (result.failures?.length || !result.tasks?.length) {
      throw new Error(`Couldn't start transcription: ${JSON.stringify(result.failures)}`);
    }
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
