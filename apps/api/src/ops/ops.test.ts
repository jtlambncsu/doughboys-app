import { CloudWatchClient, PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import {
  AdminLinkProviderForUserCommand,
  CognitoIdentityProviderClient,
  DescribeUserPoolCommand,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  ScanCommand,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { PreSignUpTriggerEvent } from 'aws-lambda';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSignupGuard,
  DynamoSignupCounter,
  SignupsPausedError,
  type SignupCounter,
} from './signupGuard.js';
import { publishStats } from './stats.js';
import {
  CognitoAccountLinker,
  providerOf,
  type AccountLinker,
  type Provider,
} from './accountLinking.js';

const event = (triggerSource: string) => ({ triggerSource }) as PreSignUpTriggerEvent;

/** An in-memory counter with the same rule as DynamoDB's conditional update. */
class FakeCounter implements SignupCounter {
  readonly days = new Map<string, number>();
  async tryCount(day: string, limit: number) {
    const n = this.days.get(day) ?? 0;
    if (n >= limit) return false;
    this.days.set(day, n + 1);
    return true;
  }
}

describe('sign-up guard', () => {
  it('allows sign-ups up to the daily limit, then refuses them', async () => {
    const counter = new FakeCounter();
    const guard = createSignupGuard(counter, 2, () => new Date('2026-12-01T10:00:00Z'));
    await expect(guard(event('PreSignUp_SignUp'))).resolves.toBeDefined();
    await expect(guard(event('PreSignUp_SignUp'))).resolves.toBeDefined();
    await expect(guard(event('PreSignUp_SignUp'))).rejects.toThrow(SignupsPausedError);
  });

  it('starts a fresh count each UTC day', async () => {
    const counter = new FakeCounter();
    let now = new Date('2026-12-01T23:59:00Z');
    const guard = createSignupGuard(counter, 1, () => now);
    await guard(event('PreSignUp_SignUp'));
    now = new Date('2026-12-02T00:01:00Z');
    await expect(guard(event('PreSignUp_SignUp'))).resolves.toBeDefined();
  });

  it('doesn’t count accounts an admin creates', async () => {
    const counter = new FakeCounter();
    const guard = createSignupGuard(counter, 0);
    await expect(guard(event('PreSignUp_AdminCreateUser'))).resolves.toBeDefined();
  });
});

describe('DynamoSignupCounter', () => {
  const ddb = mockClient(DynamoDBDocumentClient);
  beforeEach(() => ddb.reset());
  const counter = new DynamoSignupCounter(
    'SignupCounts',
    DynamoDBDocumentClient.from(new DynamoDBClient({})),
    () => 0,
  );

  it('counts atomically with a condition on the limit, and expires the day', async () => {
    ddb.on(UpdateCommand).resolves({});
    expect(await counter.tryCount('2026-12-01', 100)).toBe(true);
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input).toMatchObject({
      Key: { day: '2026-12-01' },
      ConditionExpression: 'attribute_not_exists(signups) OR signups < :limit',
      ExpressionAttributeValues: { ':one': 1, ':limit': 100, ':expires': 7 * 24 * 60 * 60 },
    });
  });

  it('reports a full day as false', async () => {
    ddb
      .on(UpdateCommand)
      .rejects(new ConditionalCheckFailedException({ message: 'full', $metadata: {} }));
    expect(await counter.tryCount('2026-12-01', 100)).toBe(false);
  });
});

describe('publishStats', () => {
  it('publishes accounts, fans and ratings to CloudWatch', async () => {
    const cognito = mockClient(CognitoIdentityProviderClient);
    const dynamo = mockClient(DynamoDBClient);
    const cloudwatch = mockClient(CloudWatchClient);
    cognito.on(DescribeUserPoolCommand).resolves({ UserPool: { EstimatedNumberOfUsers: 12 } });
    dynamo
      .on(ScanCommand, { TableName: 'Ratings' })
      .resolvesOnce({ Count: 5, LastEvaluatedKey: { chain: { S: 'x' } } })
      .resolves({ Count: 2 });
    dynamo.on(ScanCommand, { TableName: 'Profiles' }).resolves({ Count: 9 });
    cloudwatch.on(PutMetricDataCommand).resolves({});

    const stats = await publishStats({
      userPoolId: 'pool',
      ratingsTable: 'Ratings',
      profilesTable: 'Profiles',
      cognito: new CognitoIdentityProviderClient({}),
      dynamo: new DynamoDBClient({}),
      cloudwatch: new CloudWatchClient({}),
    });

    expect(stats).toEqual({ Accounts: 12, FansWithNames: 9, Ratings: 7 });
    expect(cloudwatch.commandCalls(PutMetricDataCommand)[0]!.args[0].input).toMatchObject({
      Namespace: 'DoughboysApp',
      MetricData: [
        { MetricName: 'Accounts', Value: 12 },
        { MetricName: 'FansWithNames', Value: 9 },
        { MetricName: 'Ratings', Value: 7 },
      ],
    });
  });
});

describe('Google and Apple sign-in (ADR 0023)', () => {
  const external = (userName: string, email: string, verified = 'true') =>
    ({
      triggerSource: 'PreSignUp_ExternalProvider',
      userPoolId: 'pool',
      userName,
      request: { userAttributes: { email, email_verified: verified } },
    }) as unknown as PreSignUpTriggerEvent;

  class FakeLinker implements AccountLinker {
    readonly links: [string, Provider][] = [];
    constructor(private readonly accounts: Record<string, string>) {}
    async findAccount(_pool: string, email: string) {
      return this.accounts[email];
    }
    async link(_pool: string, username: string, provider: Provider) {
      this.links.push([username, provider]);
    }
  }

  it('links a verified email to the existing account, without counting a sign-up', async () => {
    const counter = new FakeCounter();
    const linker = new FakeLinker({ 'fan@example.com': 'abc-123' });
    const guard = createSignupGuard(counter, 1, undefined, linker);
    await guard(external('google_1098', 'fan@example.com'));
    await guard(external('signinwithapple_001.ab', 'fan@example.com'));
    expect(linker.links).toEqual([
      ['abc-123', { name: 'Google', id: '1098' }],
      ['abc-123', { name: 'SignInWithApple', id: '001.ab' }],
    ]);
    expect(counter.days.size).toBe(0);
  });

  it('never links an unverified email', async () => {
    const linker = new FakeLinker({ 'fan@example.com': 'abc-123' });
    const guard = createSignupGuard(new FakeCounter(), 5, undefined, linker);
    await guard(external('google_1098', 'fan@example.com', 'false'));
    expect(linker.links).toEqual([]);
  });

  it('counts a brand-new Google or Apple account toward the daily cap', async () => {
    const guard = createSignupGuard(new FakeCounter(), 1, undefined, new FakeLinker({}));
    await expect(guard(external('google_1', 'a@example.com'))).resolves.toBeDefined();
    await expect(guard(external('google_2', 'b@example.com'))).rejects.toThrow(SignupsPausedError);
  });

  it('reads the provider from the username', () => {
    expect(providerOf('google_1098')).toEqual({ name: 'Google', id: '1098' });
    expect(providerOf('Facebook_1')).toBeUndefined();
    expect(providerOf('plainuser')).toBeUndefined();
  });
});

describe('CognitoAccountLinker', () => {
  const cognito = mockClient(CognitoIdentityProviderClient);
  beforeEach(() => cognito.reset());

  it('finds only a verified password/passkey account, and links by Cognito_Subject', async () => {
    cognito.on(ListUsersCommand).resolves({
      Users: [
        { Username: 'google_9', UserStatus: 'EXTERNAL_PROVIDER', Attributes: [] },
        {
          Username: 'abc-123',
          UserStatus: 'CONFIRMED',
          Attributes: [{ Name: 'email_verified', Value: 'true' }],
        },
      ],
    });
    const linker = new CognitoAccountLinker(new CognitoIdentityProviderClient({}));
    expect(await linker.findAccount('pool', 'fan@example.com')).toBe('abc-123');
    expect(cognito.commandCalls(ListUsersCommand)[0]!.args[0].input.Filter).toBe(
      'email = "fan@example.com"',
    );
    expect(await linker.findAccount('pool', 'odd"@example.com')).toBeUndefined();

    await linker.link('pool', 'abc-123', { name: 'Google', id: '1098' });
    expect(cognito.commandCalls(AdminLinkProviderForUserCommand)[0]!.args[0].input).toEqual({
      UserPoolId: 'pool',
      DestinationUser: { ProviderName: 'Cognito', ProviderAttributeValue: 'abc-123' },
      SourceUser: {
        ProviderName: 'Google',
        ProviderAttributeName: 'Cognito_Subject',
        ProviderAttributeValue: '1098',
      },
    });
  });
});
