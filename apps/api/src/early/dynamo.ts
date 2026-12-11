import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  paginateScan,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { EarlyRecord, EarlyStore } from './types.js';

/** Monthly audio totals share the table, under keys like "usage#2026-11". */
const USAGE_PREFIX = 'usage#';

/** One item per episode, keyed by slug, plus one usage item per month. */
export class DynamoEarlyStore implements EarlyStore {
  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    }),
  ) {}

  async get(slug: string) {
    const result = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: { slug } }),
    );
    return result.Item as EarlyRecord | undefined;
  }

  async all() {
    const records: EarlyRecord[] = [];
    for await (const page of paginateScan({ client: this.client }, { TableName: this.tableName })) {
      for (const item of page.Items ?? []) {
        if (!String(item.slug).startsWith(USAGE_PREFIX)) records.push(item as EarlyRecord);
      }
    }
    return records;
  }

  async put(record: EarlyRecord) {
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: record }));
  }

  async claimMinutes(month: string, minutes: number, cap: number) {
    try {
      await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { slug: `${USAGE_PREFIX}${month}` },
          UpdateExpression: 'ADD minutes :minutes',
          ConditionExpression: 'attribute_not_exists(minutes) OR minutes <= :room',
          ExpressionAttributeValues: { ':minutes': minutes, ':room': cap - minutes },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async releaseMinutes(month: string, minutes: number) {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { slug: `${USAGE_PREFIX}${month}` },
        UpdateExpression: 'ADD minutes :minutes',
        ExpressionAttributeValues: { ':minutes': -minutes },
      }),
    );
  }

  async minutesUsed(month: string) {
    const result = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: { slug: `${USAGE_PREFIX}${month}` } }),
    );
    return Number(result.Item?.minutes ?? 0);
  }
}
