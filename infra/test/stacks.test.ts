import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { ApiStack } from '../lib/api-stack.js';
import { GithubDeployStack } from '../lib/github-deploy-stack.js';

describe('ApiStack', () => {
  const template = Template.fromStack(
    new ApiStack(new App(), 'Test', { allowedOrigins: ['https://forks.example'] }),
  );

  it('keys episodes by slug and keeps the table if the stack is deleted', () => {
    template.hasResource('AWS::DynamoDB::GlobalTable', {
      Properties: Match.objectLike({ KeySchema: [{ AttributeName: 'slug', KeyType: 'HASH' }] }),
      DeletionPolicy: 'Retain',
    });
  });

  it('keeps tournament results, read by the import and only read by the API', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({ TOURNAMENTS_TABLE: Match.anyValue() }),
      },
      Timeout: 900,
    });
    const apiPolicies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('ApiFunction') }] },
      }),
    );
    expect(apiPolicies).toContain('Tournaments');
  });

  it('keeps draft boards (ADR 0021), written by the import and only read by the API', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: Match.objectLike({ DRAFTS_TABLE: Match.anyValue() }) },
      Timeout: 900,
    });
    const policies = (role: string) =>
      JSON.stringify(
        template.findResources('AWS::IAM::Policy', {
          Properties: { Roles: [{ Ref: Match.stringLikeRegexp(role) }] },
        }),
      );
    expect(policies('ApiFunction')).toContain('Drafts');
    expect(policies('ImportFunction')).toContain('Drafts');
    expect(Object.keys(template.findResources('AWS::DynamoDB::GlobalTable'))).toContainEqual(
      expect.stringMatching(/^Drafts/),
    );
  });

  it('keeps classified chains in their own table', () => {
    template.hasResource('AWS::DynamoDB::GlobalTable', {
      Properties: Match.objectLike({ KeySchema: [{ AttributeName: 'name', KeyType: 'HASH' }] }),
      DeletionPolicy: 'Retain',
    });
  });

  it('gives the Anthropic key to the jobs that call Claude, never to the API', () => {
    const importPolicies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('ImportFunction') }] },
      }),
    );
    const apiPolicies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('ApiFunction') }] },
      }),
    );
    expect(importPolicies).toContain('ssm:GetParameter');
    expect(apiPolicies).not.toContain('ssm:');
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          ANTHROPIC_KEY_PARAMETER: '/doughboys-app/anthropic-api-key',
        }),
      },
    });
  });

  it('allows the web app’s methods and headers in CORS', () => {
    // Keep in sync with apps/web/src/api/client.ts.
    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: Match.objectLike({
        AllowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
        AllowHeaders: ['authorization', 'content-type'],
        AllowOrigins: ['https://forks.example'],
      }),
    });
  });

  it('requires a Cognito token on every route that reads or changes a fan’s data', () => {
    for (const routeKey of [
      'GET /api/me',
      'PUT /api/me',
      'DELETE /api/me',
      'GET /api/me/ratings',
      'PUT /api/chains/{slug}/rating',
      'DELETE /api/chains/{slug}/rating',
      'POST /api/chains/{slug}/ratings/{id}/report',
      'GET /api/admin/early',
      'POST /api/admin/early/queue',
    ]) {
      template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
        RouteKey: routeKey,
        AuthorizationType: 'JWT',
      });
    }
    // Browsing stays public.
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
      RouteKey: '$default',
      AuthorizationType: 'NONE',
    });
  });

  it('lets fans sign up, but only after verifying their email', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: false },
      AutoVerifiedAttributes: ['email'],
      UsernameAttributes: ['email'],
      Policies: Match.objectLike({
        PasswordPolicy: Match.objectLike({ MinimumLength: 12 }),
        SignInPolicy: { AllowedFirstAuthFactors: ['PASSWORD', 'WEB_AUTHN'] },
      }),
      DeletionProtection: 'ACTIVE',
    });
  });

  it('uses the code flow with PKCE and only redirects to known web URLs', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      AllowedOAuthFlows: ['code'],
      GenerateSecret: false,
      PreventUserExistenceErrors: 'ENABLED',
      CallbackURLs: ['https://forks.example', 'http://localhost:5173'],
    });
  });

  it('keeps fans’ ratings and profiles, with point-in-time recovery', () => {
    template.hasResource('AWS::DynamoDB::GlobalTable', {
      Properties: Match.objectLike({
        KeySchema: [
          { AttributeName: 'chain', KeyType: 'HASH' },
          { AttributeName: 'userId', KeyType: 'RANGE' },
        ],
        GlobalSecondaryIndexes: [Match.objectLike({ IndexName: 'byUser' })],
        Replicas: [
          Match.objectLike({
            PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
          }),
        ],
      }),
      DeletionPolicy: 'Retain',
    });
  });

  it('brands the sign-in page with our logo and colors, with only the access it needs', () => {
    template.hasResourceProperties('AWS::CloudFormation::CustomResource', {
      settings: Match.stringLikeRegexp('bf4306ff'),
      assets: Match.stringLikeRegexp('FORM_LOGO'),
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: [
              'cognito-idp:DescribeManagedLoginBrandingByClient',
              'cognito-idp:UpdateManagedLoginBranding',
            ],
          }),
        ]),
      },
    });
  });

  it('lets the API delete Cognito users, and nothing else in Cognito', () => {
    const apiPolicies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('ApiFunction') }] },
      }),
    );
    expect(apiPolicies).toContain('cognito-idp:AdminDeleteUser');
    expect(apiPolicies.match(/cognito-idp:/g)).toHaveLength(1);
  });

  it('throttles the API to cap costs', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
    });
  });

  it('refreshes from the feed and the wiki daily', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'cron(17 15 * * ? *)',
    });
  });

  it('lets the import job read, write and delete episodes', () => {
    // It scans to find stale feed-only episodes; a write-only grant failed in production.
    const actions = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('ImportFunction') }] },
      }),
    );
    for (const action of ['dynamodb:Scan', 'dynamodb:BatchWriteItem', 'dynamodb:DeleteItem']) {
      expect(actions).toContain(action);
    }
  });

  it('gives the API read-only access to episodes and chains', () => {
    const policies = template.findResources('AWS::IAM::Policy', {
      Properties: { Roles: [{ Ref: Match.stringLikeRegexp('ApiFunction') }] },
    });
    type Statement = { Action: string | string[]; Resource: unknown };
    const statements = Object.values(policies).flatMap(
      (p) =>
        (p as { Properties: { PolicyDocument: { Statement: Statement[] } } }).Properties
          .PolicyDocument.Statement,
    );
    const on = (table: string) =>
      statements
        .filter((s) => JSON.stringify(s.Resource).includes(table))
        .flatMap((s) => [s.Action].flat());
    for (const table of ['Episodes', 'Chains']) {
      expect(on(table)).toContain('dynamodb:GetItem');
      expect(on(table)).not.toContain('dynamodb:PutItem');
      expect(on(table)).not.toContain('dynamodb:DeleteItem');
    }
  });
});

describe('guardrails (ADR 0013)', () => {
  const build = (props: Partial<ConstructorParameters<typeof ApiStack>[2]> = {}) =>
    Template.fromStack(
      new ApiStack(new App(), 'Test', { allowedOrigins: ['https://forks.example'], ...props }),
    );
  const withAlerts = build({ alertEmail: 'owner@example.com', maxSignupsPerDay: 50 });
  const withoutAlerts = build();

  it('caps sign-ups per day with a pre sign-up trigger', () => {
    withAlerts.hasResourceProperties('AWS::Cognito::UserPool', {
      LambdaConfig: { PreSignUp: Match.anyValue() },
    });
    withAlerts.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: Match.objectLike({ MAX_SIGNUPS_PER_DAY: '50' }) },
    });
    withAlerts.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
      KeySchema: [{ AttributeName: 'day', KeyType: 'HASH' }],
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
    });
  });

  it('publishes stats hourly, only into its own metric namespace', () => {
    withAlerts.hasResourceProperties('AWS::Events::Rule', { ScheduleExpression: 'rate(1 hour)' });
    withAlerts.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'cloudwatch:PutMetricData',
            Condition: { StringEquals: { 'cloudwatch:namespace': 'DoughboysApp' } },
          }),
        ]),
      },
    });
    withAlerts.resourceCountIs('AWS::CloudWatch::Dashboard', 1);
  });

  it('emails alerts for sign-up spikes, the cap, API errors and spending', () => {
    withAlerts.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: 'owner@example.com',
    });
    // The address must never appear in resource names: those are printed in public deploy logs.
    const names = Object.keys(withAlerts.toJSON().Resources as object).join(' ');
    expect(names.toLowerCase()).not.toContain('owner');
    expect(names.toLowerCase()).not.toContain('example');
    withAlerts.resourceCountIs('AWS::CloudWatch::Alarm', 3);
    withAlerts.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: Match.objectLike({ BudgetLimit: { Amount: 10, Unit: 'USD' }, TimeUnit: 'MONTHLY' }),
    });
  });

  it('lets the API email review reports through the alerts topic', () => {
    withAlerts.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: Match.objectLike({ ALERTS_TOPIC_ARN: Match.anyValue() }) },
    });
    withAlerts.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([Match.objectLike({ Action: 'sns:Publish' })]),
      },
    });
  });

  it('keeps reports, one per review per reporter, findable by reporter', () => {
    withAlerts.hasResource('AWS::DynamoDB::GlobalTable', {
      Properties: Match.objectLike({
        KeySchema: [
          { AttributeName: 'ratingId', KeyType: 'HASH' },
          { AttributeName: 'reporterId', KeyType: 'RANGE' },
        ],
        GlobalSecondaryIndexes: [Match.objectLike({ IndexName: 'byReporter' })],
      }),
      DeletionPolicy: 'Retain',
    });
  });

  it('creates no alerts without an email (and still caps sign-ups)', () => {
    withoutAlerts.resourceCountIs('AWS::SNS::Topic', 0);
    withoutAlerts.resourceCountIs('AWS::CloudWatch::Alarm', 0);
    withoutAlerts.resourceCountIs('AWS::Budgets::Budget', 0);
    withoutAlerts.hasResourceProperties('AWS::Cognito::UserPool', {
      LambdaConfig: { PreSignUp: Match.anyValue() },
    });
  });
});

describe('early scores from audio (ADR 0016)', () => {
  const build = (props: Partial<ConstructorParameters<typeof ApiStack>[2]> = {}) =>
    Template.fromStack(
      new ApiStack(new App(), 'Test', { allowedOrigins: ['https://forks.example'], ...props }),
    );
  const template = build({ alertEmail: 'owner@example.com' });
  const switchedOn = build({ earlyScoresPublic: true, earlyAudioCapHours: 20 });

  it('never creates a NAT gateway (they cost ~$32 a month just to exist)', () => {
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
    template.resourceCountIs('AWS::EC2::Subnet', 2);
    template.allResourcesProperties('AWS::EC2::Subnet', { MapPublicIpOnLaunch: true });
  });

  it('runs the transcriber on Fargate Spot with 4 vCPUs and 8 GB', () => {
    template.hasResourceProperties('AWS::ECS::ClusterCapacityProviderAssociations', {
      CapacityProviders: Match.arrayWith(['FARGATE_SPOT']),
    });
    template.hasResourceProperties('AWS::ECS::TaskDefinition', {
      Cpu: '4096',
      Memory: '8192',
      RequiresCompatibilities: ['FARGATE'],
    });
  });

  it('lets nothing connect in to the transcriber', () => {
    template.hasResourceProperties('AWS::EC2::SecurityGroup', {
      GroupDescription: Match.stringLikeRegexp('outbound only'),
      SecurityGroupIngress: Match.absent(),
    });
  });

  it('keeps transcripts private and the scores table if the stack is deleted', () => {
    template.hasResource('AWS::S3::Bucket', {
      Properties: Match.objectLike({
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
      }),
      DeletionPolicy: 'Retain',
    });
    template.hasResource('AWS::DynamoDB::GlobalTable', {
      Properties: Match.objectLike({
        KeySchema: [{ AttributeName: 'slug', KeyType: 'HASH' }],
        TableName: Match.absent(),
      }),
      DeletionPolicy: 'Retain',
    });
  });

  it('lets the starter run only the transcriber task, one at a time, with a monthly cap', () => {
    const policies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('EarlyScoresStartFunction') }] },
      }),
    );
    expect(policies).toContain('ecs:RunTask');
    expect(policies).toContain('ecs:DescribeTasks');
    expect(policies).toContain('ecs:cluster');
    expect(policies).toContain('iam:PassRole');
    // Re-reads saved transcripts instead of transcribing again.
    expect(policies).toContain('lambda:InvokeFunction');
    expect(policies).toContain('s3:GetObject');
    expect(policies).not.toContain('ssm:');
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          EARLY_AUDIO_CAP_HOURS: '52',
          EARLY_MAX_RUNNING: '1',
          EARLY_BACKLOG: 'false',
          ECS_CONTAINER: 'Transcriber',
        }),
      },
    });
    template.hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'cron(17,37,57 * * * ? *)',
    });
  });

  it('reads scores when a transcript lands, with the Anthropic key', () => {
    template.hasResourceProperties('Custom::S3BucketNotifications', {
      NotificationConfiguration: {
        LambdaFunctionConfigurations: [
          Match.objectLike({
            Events: ['s3:ObjectCreated:*'],
            Filter: {
              Key: {
                FilterRules: [
                  { Name: 'suffix', Value: '.json' },
                  { Name: 'prefix', Value: 'transcripts/' },
                ],
              },
            },
          }),
        ],
      },
    });
    const policies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('EarlyScoresReadFunction') }] },
      }),
    );
    expect(policies).toContain('ssm:GetParameter');
  });

  it('keeps early scores off the site until switched on', () => {
    const apiEnv = (t: Template) =>
      JSON.stringify(
        t.findResources('AWS::Lambda::Function', {
          Properties: {
            Handler: 'index.handler',
            Environment: { Variables: Match.objectLike({ USER_POOL_ID: Match.anyValue() }) },
          },
        }),
      );
    expect(apiEnv(template)).toContain('"EARLY_SCORES_PUBLIC":"false"');
    expect(apiEnv(template)).toContain('"AUDIO_INSIGHTS_PUBLIC":"false"');
    expect(apiEnv(switchedOn)).toContain('"EARLY_SCORES_PUBLIC":"true"');
    expect(JSON.stringify(switchedOn.toJSON())).toContain('"EARLY_AUDIO_CAP_HOURS":"20"');
  });

  it('gives the admin page (ADR 0027) an admins group and the starter to queue through', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'admins' });
    const [apiFn] = Object.values(
      template.findResources('AWS::Lambda::Function', {
        Properties: {
          Handler: 'index.handler',
          Environment: { Variables: Match.objectLike({ USER_POOL_ID: Match.anyValue() }) },
        },
      }),
    ) as {
      Properties: {
        Role: { 'Fn::GetAtt': [string, string] };
        Environment: { Variables: Record<string, unknown> };
      };
    }[];
    expect(apiFn!.Properties.Environment.Variables).toMatchObject({
      EARLY_START_FUNCTION: { Ref: expect.stringMatching(/StartFunction/) },
      EARLY_AUDIO_CAP_HOURS: '52',
      EARLY_MAX_RUNNING: '1',
      EARLY_BACKLOG: 'false',
      EARLY_READ_BACKLOG: 'false',
    });
    // The API's role may invoke the starter.
    const apiRole = apiFn!.Properties.Role['Fn::GetAtt'][0];
    const apiPolicies = JSON.stringify(
      template.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: apiRole }] },
      }),
    );
    expect(apiPolicies).toContain('"lambda:InvokeFunction"');
    expect(apiPolicies).toContain('EarlyScoresStartFunction');
  });

  describe('the back catalogue (ADR 0026)', () => {
    const backlog = build({
      earlyBacklog: true,
      earlyMaxRunning: 3,
      transcriptsRepo: { repo: 'owner/transcripts', ids: { owner: 1, repo: 2 } },
    });
    const variables = (t: Template) => JSON.stringify(t.toJSON());

    it('is off, and never sent to Claude’s API, unless switched on', () => {
      expect(variables(template)).toContain('"EARLY_READ_BACKLOG":"false"');
      expect(variables(template)).not.toContain('doughboys-github-transcripts');
      expect(variables(backlog)).toContain('"EARLY_BACKLOG":"true"');
      expect(variables(backlog)).toContain('"EARLY_MAX_RUNNING":"3"');
      expect(variables(backlog)).toContain('"EARLY_READ_BACKLOG":"false"');
      // The admin page links the repo's pull requests of reads (ADR 0027).
      expect(variables(template)).not.toContain('EARLY_TRANSCRIPTS_REPO');
      expect(variables(backlog)).toContain('"EARLY_TRANSCRIPTS_REPO":"owner/transcripts"');
    });

    it('lets only main of the private transcripts repo export transcripts and import reads', () => {
      backlog.hasResourceProperties('AWS::IAM::Role', {
        RoleName: 'doughboys-github-transcripts',
        AssumeRolePolicyDocument: {
          Statement: [
            Match.objectLike({
              Action: 'sts:AssumeRoleWithWebIdentity',
              Condition: {
                StringEquals: {
                  'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                  'token.actions.githubusercontent.com:sub': [
                    'repo:owner@1/transcripts@2:ref:refs/heads/main',
                    'repo:owner/transcripts:ref:refs/heads/main',
                  ],
                },
              },
            }),
          ],
        },
      });
      const policies = JSON.stringify(
        backlog.findResources('AWS::IAM::Policy', {
          Properties: { Roles: [{ Ref: Match.stringLikeRegexp('EarlyScoresTransferRole') }] },
        }),
      );
      expect(policies).toContain('s3:GetObject');
      expect(policies).not.toContain('s3:PutObject');
      expect(policies).toContain('dynamodb:PutItem');
      expect(policies).toContain('cloudformation:DescribeStacks');
      expect(policies).not.toContain('ssm:');
    });
  });
});

describe('GithubDeployStack', () => {
  it('only trusts main of this repo', () => {
    const template = Template.fromStack(
      new GithubDeployStack(new App(), 'Deploy', {
        githubRepo: 'jtlambncsu/doughboys-app',
        githubIds: { owner: 1, repo: 2 },
      }),
    );
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: [
          Match.objectLike({
            Condition: {
              StringEquals: Match.objectLike({
                'token.actions.githubusercontent.com:sub': [
                  'repo:jtlambncsu@1/doughboys-app@2:ref:refs/heads/main',
                  'repo:jtlambncsu/doughboys-app:ref:refs/heads/main',
                ],
              }),
            },
          }),
        ],
      }),
    });
  });
});

describe('Google and Apple sign-in (ADR 0023)', () => {
  const withProviders = Template.fromStack(
    new ApiStack(new App(), 'Federated', {
      allowedOrigins: ['https://forks.example'],
      google: { clientId: 'google-client.apps.googleusercontent.com' },
      apple: { servicesId: 'com.example.signin', teamId: 'TEAM123456', keyId: 'KEY1234567' },
    }),
  );

  it('is off until set up: only Cognito sign-in', () => {
    const plain = Template.fromStack(new ApiStack(new App(), 'Plain', {}));
    plain.resourceCountIs('AWS::Cognito::UserPoolIdentityProvider', 0);
    plain.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      SupportedIdentityProviders: ['COGNITO'],
    });
  });

  it('adds both providers, with secrets from Secrets Manager (never in the template)', () => {
    withProviders.hasResourceProperties('AWS::Cognito::UserPoolIdentityProvider', {
      ProviderName: 'Google',
      ProviderDetails: Match.objectLike({
        client_id: 'google-client.apps.googleusercontent.com',
        client_secret: Match.stringLikeRegexp(
          'resolve:secretsmanager:doughboys-app/google-client-secret',
        ),
      }),
      AttributeMapping: { email: 'email', email_verified: 'email_verified' },
    });
    withProviders.hasResourceProperties('AWS::Cognito::UserPoolIdentityProvider', {
      ProviderName: 'SignInWithApple',
      ProviderDetails: Match.objectLike({
        private_key: Match.stringLikeRegexp(
          'resolve:secretsmanager:doughboys-app/apple-private-key',
        ),
      }),
    });
    withProviders.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      SupportedIdentityProviders: ['COGNITO', 'Google', 'SignInWithApple'],
    });
  });

  it('lets the sign-up trigger find and link accounts, and nothing more in Cognito', () => {
    const policies = JSON.stringify(
      withProviders.findResources('AWS::IAM::Policy', {
        Properties: { Roles: [{ Ref: Match.stringLikeRegexp('SignupGuard') }] },
      }),
    );
    expect(policies).toContain('cognito-idp:ListUsers');
    expect(policies).toContain('cognito-idp:AdminLinkProviderForUser');
    expect(policies).not.toMatch(/cognito-idp:Admin(Delete|Create|Update)/);
  });
});
