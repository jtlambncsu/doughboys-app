import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { ECSClient, RunTaskCommand } from '@aws-sdk/client-ecs';
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { EcsTranscriptionRunner } from './aws.js';
import { DynamoEarlyStore } from './dynamo.js';

const dynamo = mockClient(DynamoDBDocumentClient);
const ecs = mockClient(ECSClient);

beforeEach(() => {
  dynamo.reset();
  ecs.reset();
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
    await runner().start({
      slug: 'Ep',
      audioUrl: 'https://a/b.mp3',
      outputKey: 'transcripts/ep.json',
    });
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

  it('fails loudly when ECS reports a failure', async () => {
    ecs.on(RunTaskCommand).resolves({ tasks: [], failures: [{ reason: 'RESOURCE:MEMORY' }] });
    await expect(runner().start({ slug: 'Ep', audioUrl: 'u', outputKey: 'k' })).rejects.toThrow(
      /RESOURCE:MEMORY/,
    );
  });
});
