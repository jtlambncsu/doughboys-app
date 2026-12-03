import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, paginateScan, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { DraftStore, StoredDraft } from './types.js';

/** One item per draft episode, keyed by slug (a few dozen in all). */
export class DynamoDraftStore implements DraftStore {
  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    }),
  ) {}

  async all() {
    const drafts: StoredDraft[] = [];
    for await (const page of paginateScan({ client: this.client }, { TableName: this.tableName })) {
      drafts.push(...((page.Items ?? []) as StoredDraft[]));
    }
    return drafts;
  }

  async put(draft: StoredDraft) {
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: draft }));
  }
}
