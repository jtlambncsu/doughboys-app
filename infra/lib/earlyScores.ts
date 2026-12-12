import { CfnOutput, Duration, RemovalPolicy, Stack } from 'aws-cdk-lib';
import type { TableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { AttributeType, Billing, TableV2 as Table } from 'aws-cdk-lib/aws-dynamodb';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import { SecurityGroup, SubnetType, Vpc } from 'aws-cdk-lib/aws-ec2';
import {
  Cluster,
  ContainerImage,
  CpuArchitecture,
  FargateTaskDefinition,
  LogDrivers,
  OperatingSystemFamily,
} from 'aws-cdk-lib/aws-ecs';
import { Rule, Schedule } from 'aws-cdk-lib/aws-events';
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets';
import {
  OidcProviderNative,
  OpenIdConnectPrincipal,
  PolicyStatement,
  Role,
} from 'aws-cdk-lib/aws-iam';
import type { Function as LambdaFunctionResource } from 'aws-cdk-lib/aws-lambda';
import { S3EventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { NodejsFunction, type NodejsFunctionProps } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { BlockPublicAccess, Bucket, BucketEncryption, EventType } from 'aws-cdk-lib/aws-s3';
import type { ITopic } from 'aws-cdk-lib/aws-sns';
import type { IStringParameter } from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

export interface EarlyScoresProps {
  episodes: TableV2;
  anthropicKey: IStringParameter;
  anthropicKeyName: string;
  /** The API function: it reads early scores when they're switched on. */
  apiFn: LambdaFunctionResource;
  /** Show early scores on the site. Off until test runs show they're accurate. */
  public: boolean;
  /** Show the extra details read from the audio (ADR 0019). Off until reviewed. */
  insightsPublic?: boolean;
  /** Most hours of audio transcribed per calendar month. */
  capHours: number;
  /** Also transcribe the back catalogue, newest first (ADR 0026). Default off. */
  backlog?: boolean;
  /**
   * Send back-catalogue transcripts to Claude's API too. Default false: they're kept as
   * `transcribed`, to be read outside the API and imported (ADR 0026).
   */
  readBacklog?: boolean;
  /** Transcriptions running at once (default 1). More need a larger Fargate Spot quota. */
  maxRunning?: number;
  /**
   * The private repo (`owner/repo`, plus its numeric IDs) whose workflows on `main` may export
   * kept transcripts and import reads (ADR 0026). Omit for no such role.
   */
  transcriptsRepo?: { repo: string; ids?: { owner: number; repo: number } };
  alertsTopic?: ITopic;
  functionDefaults: Partial<NodejsFunctionProps>;
  entry: (file: string) => string;
}

/**
 * Early scores from episode audio (ADR 0016). A daily Lambda starts a Fargate Spot task per
 * new episode; the task transcribes the MP3 with Whisper and saves the transcript to S3; that
 * triggers a Lambda where Claude reads each person's score.
 *
 * Costs are bounded three ways: Spot pricing (a few cents per episode), a monthly audio cap
 * enforced in the starter, and no NAT gateway (tasks get a public IP in a public subnet
 * instead, with a security group that lets nothing in).
 */
export class EarlyScores extends Construct {
  constructor(scope: Construct, id: string, props: EarlyScoresProps) {
    super(scope, id);
    const { functionDefaults: defaults, entry } = props;

    // Each episode's progress and scores, plus monthly audio totals. Re-creatable, but kept
    // (house rule for stateful resources), and it carries the month's spend counter.
    const table = new Table(this, 'Table', {
      partitionKey: { name: 'slug', type: AttributeType.STRING },
      billing: Billing.onDemand(),
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // Transcripts, so scores can be re-read without transcribing again. Private.
    const bucket = new Bucket(this, 'Transcripts', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // Public subnets only: no NAT gateway, which would cost ~$32 a month just to exist.
    const vpc = new Vpc(this, 'Vpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [{ name: 'Public', subnetType: SubnetType.PUBLIC, cidrMask: 24 }],
    });
    const securityGroup = new SecurityGroup(this, 'TaskSecurityGroup', {
      vpc,
      description: 'Transcriber tasks: outbound only (audio download, S3); nothing can connect in',
      allowAllOutbound: true,
    });

    const cluster = new Cluster(this, 'Cluster', { vpc, enableFargateCapacityProviders: true });

    // 4 vCPUs and 8 GB: Whisper small.en runs ~2.7x faster than real time on this.
    const task = new FargateTaskDefinition(this, 'Transcriber', {
      cpu: 4096,
      memoryLimitMiB: 8192,
      runtimePlatform: {
        cpuArchitecture: CpuArchitecture.X86_64,
        operatingSystemFamily: OperatingSystemFamily.LINUX,
      },
    });
    const container = task.addContainer('Transcriber', {
      image: ContainerImage.fromAsset(entry('transcriber'), { platform: Platform.LINUX_AMD64 }),
      environment: { TRANSCRIPTS_BUCKET: bucket.bucketName },
      logging: LogDrivers.awsLogs({
        streamPrefix: 'transcriber',
        logGroup: new LogGroup(this, 'TranscriberLogs', {
          retention: RetentionDays.ONE_MONTH,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      }),
    });
    bucket.grantPut(task.taskRole, 'transcripts/*');

    const logs = (name: string) =>
      new LogGroup(this, name, {
        retention: RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      });
    const alerts: Record<string, string> = props.alertsTopic
      ? { ALERTS_TOPIC_ARN: props.alertsTopic.topicArn }
      : {};

    // --- When a transcript lands: Claude reads the scores. ---
    const readFn = new NodejsFunction(this, 'ReadFunction', {
      ...defaults,
      entry: entry('apps/api/src/earlyReadLambda.ts'),
      // Claude reads up to ~3.5 hours of transcript (streamed); the most Lambda allows.
      timeout: Duration.minutes(15),
      memorySize: 1024,
      retryAttempts: 1,
      environment: {
        ...defaults.environment,
        EARLY_TABLE: table.tableName,
        TRANSCRIPTS_BUCKET: bucket.bucketName,
        ANTHROPIC_KEY_PARAMETER: props.anthropicKeyName,
        EARLY_READ_BACKLOG: String(props.readBacklog ?? false),
        ...alerts,
      },
      logGroup: logs('ReadLogs'),
    });
    bucket.grantRead(readFn, 'transcripts/*');
    props.episodes.grantReadData(readFn);
    table.grantReadWriteData(readFn);
    props.anthropicKey.grantRead(readFn);
    readFn.addEventSource(
      new S3EventSource(bucket, {
        events: [EventType.OBJECT_CREATED],
        filters: [{ prefix: 'transcripts/', suffix: '.json' }],
      }),
    );

    // --- Hourly: queue new, unscored episodes; start the next one when none is running. ---
    const startFn = new NodejsFunction(this, 'StartFunction', {
      ...defaults,
      entry: entry('apps/api/src/earlyStartLambda.ts'),
      timeout: Duration.minutes(2),
      environment: {
        ...defaults.environment,
        EARLY_TABLE: table.tableName,
        ECS_CLUSTER: cluster.clusterArn,
        ECS_TASK_DEFINITION: task.taskDefinitionArn,
        ECS_CONTAINER: container.containerName,
        ECS_SUBNETS: vpc.publicSubnets.map((subnet) => subnet.subnetId).join(','),
        ECS_SECURITY_GROUP: securityGroup.securityGroupId,
        EARLY_AUDIO_CAP_HOURS: String(props.capHours),
        // To read a saved transcript again instead of transcribing again after a failure.
        TRANSCRIPTS_BUCKET: bucket.bucketName,
        READ_FUNCTION: readFn.functionName,
        // One at a time by default: fits any account's Fargate allowance.
        EARLY_MAX_RUNNING: String(props.maxRunning ?? 1),
        EARLY_BACKLOG: String(props.backlog ?? false),
        ...alerts,
      },
      logGroup: logs('StartLogs'),
    });
    props.episodes.grantReadData(startFn);
    table.grantReadWriteData(startFn);
    bucket.grantRead(startFn, 'transcripts/*');
    readFn.grantInvoke(startFn);
    // Only this task definition, only in this cluster, and only its two roles.
    startFn.addToRolePolicy(
      new PolicyStatement({
        actions: ['ecs:RunTask'],
        resources: [task.taskDefinitionArn],
        conditions: { ArnEquals: { 'ecs:cluster': cluster.clusterArn } },
      }),
    );
    // To notice a task that stopped without saving a transcript (e.g. Spot reclaimed it).
    startFn.addToRolePolicy(
      new PolicyStatement({
        actions: ['ecs:DescribeTasks'],
        resources: [
          Stack.of(this).formatArn({
            service: 'ecs',
            resource: 'task',
            resourceName: `${cluster.clusterName}/*`,
          }),
        ],
      }),
    );
    startFn.addToRolePolicy(
      new PolicyStatement({
        actions: ['iam:PassRole'],
        resources: [task.taskRole.roleArn, task.obtainExecutionRole().roleArn],
      }),
    );
    // Every 5 minutes, so the next queued episode starts soon after one finishes (the back
    // catalogue's short early episodes take ~20 minutes each); new episodes arrive with the
    // daily import (15:17 UTC) and start at 15:22.
    new Rule(this, 'Hourly', {
      description: 'Transcribe Doughboys episodes for early scores, a few at a time',
      schedule: Schedule.cron({ minute: '2/5' }),
      targets: [new LambdaFunction(startFn)],
    });

    if (props.alertsTopic) {
      props.alertsTopic.grantPublish(startFn);
      props.alertsTopic.grantPublish(readFn);
    }

    // The API shows early scores only when switched on (EARLY_SCORES_PUBLIC).
    props.apiFn.addEnvironment('EARLY_TABLE', table.tableName);
    props.apiFn.addEnvironment('EARLY_SCORES_PUBLIC', String(props.public));
    props.apiFn.addEnvironment('AUDIO_INSIGHTS_PUBLIC', String(props.insightsPublic ?? false));
    table.grantReadData(props.apiFn);
    // The admin page (ADR 0027) shows the starter's settings and queues episodes through it.
    props.apiFn.addEnvironment('EARLY_START_FUNCTION', startFn.functionName);
    props.apiFn.addEnvironment('EARLY_AUDIO_CAP_HOURS', String(props.capHours));
    props.apiFn.addEnvironment('EARLY_MAX_RUNNING', String(props.maxRunning ?? 1));
    props.apiFn.addEnvironment('EARLY_BACKLOG', String(props.backlog ?? false));
    props.apiFn.addEnvironment('EARLY_READ_BACKLOG', String(props.readBacklog ?? false));
    startFn.grantInvoke(props.apiFn);

    // --- The private transcripts repo's workflows: export kept transcripts, import reads. ---
    if (props.transcriptsRepo) {
      const issuer = 'token.actions.githubusercontent.com';
      const { repo, ids } = props.transcriptsRepo;
      // For the admin page's links to the repo's pull requests of reads (ADR 0027).
      props.apiFn.addEnvironment('EARLY_TRANSCRIPTS_REPO', repo);
      const [owner, name] = repo.split('/');
      const subjects = [`repo:${repo}:ref:refs/heads/main`];
      if (ids) {
        subjects.unshift(`repo:${owner}@${ids.owner}/${name}@${ids.repo}:ref:refs/heads/main`);
      }
      const stack = Stack.of(this);
      // The account's GitHub OIDC provider (Puzzle Log made it; the deploy role uses it too).
      const provider = OidcProviderNative.fromOidcProviderArn(
        this,
        'GithubOidc',
        `arn:${stack.partition}:iam::${stack.account}:oidc-provider/${issuer}`,
      );
      const transfer = new Role(this, 'TransferRole', {
        roleName: 'doughboys-github-transcripts',
        description: `Back-catalogue transcript export and read import for ${repo} (main only)`,
        assumedBy: new OpenIdConnectPrincipal(provider, {
          StringEquals: { [`${issuer}:aud`]: 'sts.amazonaws.com', [`${issuer}:sub`]: subjects },
        }),
      });
      bucket.grantRead(transfer, 'transcripts/*');
      table.grantReadWriteData(transfer);
      props.episodes.grantReadData(transfer);
      // To find the bucket and tables from the stack's outputs.
      transfer.addToPolicy(
        new PolicyStatement({
          actions: ['cloudformation:DescribeStacks'],
          resources: [stack.stackId],
        }),
      );
      new CfnOutput(this, 'TransferRoleArn', {
        value: transfer.roleArn,
        description: 'Save as the AWS_ROLE_ARN variable in the private transcripts repo',
      });
    }
    new CfnOutput(this, 'TranscriptsBucketName', { value: bucket.bucketName });
    new CfnOutput(this, 'TableName', { value: table.tableName });

    new CfnOutput(this, 'ReadFunctionName', {
      value: readFn.functionName,
      description: 'Invoke with {"slugs": ["…"]} to read saved transcripts again',
    });
    new CfnOutput(this, 'StartFunctionName', {
      value: startFn.functionName,
      description: 'Invoke with {"numbers": ["561"]} to queue a test run on past episodes',
    });
  }
}
