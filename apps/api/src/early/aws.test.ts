import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DescribeTasksCommand, ECSClient, RunTaskCommand } from '@aws-sdk/client-ecs';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { HeadObjectCommand, NotFound, S3Client } from '@aws-sdk/client-s3';
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { EcsTranscriptionRunner, LambdaReadTrigger, S3TranscriptSource } from './aws.js';
import { DynamoEarlyStore } from './dynamo.js';

const dynamo = mockClient(DynamoDBDocumentClient);
const ecs = mockClient(ECSClient);
const s3 = mockClient(S3Client);
const lambda = mockClient(LambdaClient);

beforeEach(() => {
  dynamo.reset();
  ecs.reset();
  s3.reset();
  lambda.reset();
});

describe('S3TranscriptSource.exists', () => {
  it('is true for a saved transcript and false for a missing one', async () => {
    s3.on(HeadObjectCommand)
      .resolvesOnce({})
      .rejectsOnce(new NotFound({ message: 'nope', $metadata: {} }));
    const source = new S3TranscriptSource('bucket', new S3Client({}));
    expect(await source.exists('transcripts/a.json')).toBe(true);
    expect(await source.exists('transcripts/b.json')).toBe(false);
  });
});

describe('LambdaReadTrigger', () => {
  it('invokes the reading Lambda without waiting, with the slug', async () => {
    lambda.on(InvokeCommand).resolves({ StatusCode: 202 });
    await new LambdaReadTrigger('ReadFn', new LambdaClient({})).reread('TMNT Pizzeria');
    expect(lambda.commandCalls(InvokeCommand)[0]!.args[0].input).toMatchObject({
      FunctionName: 'ReadFn',
      InvocationType: 'Event',
      Payload: JSON.stringify({ slugs: ['TMNT Pizzeria'] }),
    });
  });
});

describe('DynamoEarlyStore', () => {
  const store = () =>
    new DynamoEarlyStore('Early', DynamoDBDocumentClient.from(new DynamoDBClient({})));

  it('claims minutes atomically, refusing past the cap', async () => {
    dynamo
      .on(UpdateCommand)
      .resolvesOnce({})
      .rejectsOnce(new ConditionalCheckFailedException({ message: 'no', $metadata: {} }));
    expect(await store().claimMinutes('2026-11', 150, 2400)).toBe(true);
    expect(await store().claimMinutes('2026-11', 150, 2400)).toBe(false);
    expect(dynamo.commandCalls(UpdateCommand)[0]!.args[0].input).toMatchObject({
      Key: { slug: 'usage#2026-11' },
      UpdateExpression: 'ADD minutes :minutes',
      ConditionExpression: 'attribute_not_exists(minutes) OR minutes <= :room',
      ExpressionAttributeValues: { ':minutes': 150, ':room': 2250 },
    });
  });

  it('gives minutes back without a condition', async () => {
    dynamo.on(UpdateCommand).resolves({});
    await store().releaseMinutes('2026-11', 150);
    expect(dynamo.commandCalls(UpdateCommand)[0]!.args[0].input).toMatchObject({
      Key: { slug: 'usage#2026-11' },
      ExpressionAttributeValues: { ':minutes': -150 },
    });
  });

  it('lists episode records without the monthly usage items', async () => {
    dynamo.on(ScanCommand).resolves({
      Items: [
        { slug: 'usage#2026-11', minutes: 300 },
        { slug: 'Episode 1', status: 'done' },
      ],
    });
    expect((await store().all()).map((r) => r.slug)).toEqual(['Episode 1']);
  });
});

describe('EcsTranscriptionRunner', () => {
  const runner = () =>
    new EcsTranscriptionRunner(
      {
        cluster: 'cluster',
        taskDefinition: 'transcriber',
        container: 'Transcriber',
        subnets: ['subnet-a', 'subnet-b'],
        securityGroup: 'sg-1',
      },
      new ECSClient({}),
    );

  it('starts a Fargate Spot task with the episode in its environment', async () => {
    ecs.on(RunTaskCommand).resolves({ tasks: [{ taskArn: 'arn' }], failures: [] });
    expect(
      await runner().start({
        slug: 'Ep',
        audioUrl: 'https://a/b.mp3',
        outputKey: 'transcripts/ep.json',
        capacity: 'spot',
      }),
    ).toEqual({ taskArn: 'arn' });
    expect(ecs.commandCalls(RunTaskCommand)[0]!.args[0].input).toMatchObject({
      capacityProviderStrategy: [{ capacityProvider: 'FARGATE_SPOT', weight: 1 }],
      networkConfiguration: {
        awsvpcConfiguration: { subnets: ['subnet-a', 'subnet-b'], assignPublicIp: 'ENABLED' },
      },
      overrides: {
        containerOverrides: [
          {
            name: 'Transcriber',
            environment: [
              { name: 'EPISODE_SLUG', value: 'Ep' },
              { name: 'AUDIO_URL', value: 'https://a/b.mp3' },
              { name: 'OUTPUT_KEY', value: 'transcripts/ep.json' },
            ],
          },
        ],
      },
    });
  });

  it('uses regular Fargate when asked', async () => {
    ecs.on(RunTaskCommand).resolves({ tasks: [{ taskArn: 'arn' }], failures: [] });
    await runner().start({ slug: 'Ep', audioUrl: 'u', outputKey: 'k', capacity: 'regular' });
    expect(ecs.commandCalls(RunTaskCommand)[0]!.args[0].input.capacityProviderStrategy).toEqual([
      { capacityProvider: 'FARGATE', weight: 1 },
    ]);
  });

  it('reports which tasks stopped, whether they started, and why', async () => {
    ecs.on(DescribeTasksCommand).resolves({
      tasks: [
        { taskArn: 'a', lastStatus: 'RUNNING', startedAt: new Date() },
        {
          taskArn: 'b',
          lastStatus: 'STOPPED',
          stopCode: 'SpotInterruption',
          stoppedReason: 'Your Spot Task was interrupted.',
        },
        {
          taskArn: 'c',
          lastStatus: 'STOPPED',
          startedAt: new Date(),
          containers: [{ reason: 'OutOfMemoryError', exitCode: 137 }],
        },
      ],
      failures: [{ arn: 'd', reason: 'MISSING' }],
    });
    expect(await runner().check(['a', 'b', 'c', 'd'])).toEqual([
      { arn: 'a', stopped: false, started: true },
      {
        arn: 'b',
        stopped: true,
        started: false,
        reason: 'SpotInterruption; Your Spot Task was interrupted.',
      },
      { arn: 'c', stopped: true, started: true, reason: 'OutOfMemoryError; exit code 137' },
      { arn: 'd', stopped: true, started: true, reason: 'ECS no longer has this task (MISSING)' },
    ]);
  });

  it('fails loudly when ECS reports a failure', async () => {
    ecs.on(RunTaskCommand).resolves({ tasks: [], failures: [{ reason: 'RESOURCE:MEMORY' }] });
    await expect(
      runner().start({ slug: 'Ep', audioUrl: 'u', outputKey: 'k', capacity: 'spot' }),
    ).rejects.toThrow(/RESOURCE:MEMORY/);
  });
});
