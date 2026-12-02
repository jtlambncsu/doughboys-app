import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, paginateScan, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { StoredMatch, TournamentStore } from './types.js';

/** One item per tournament episode, keyed by slug (about 100 in all). */
export class DynamoTournamentStore implements TournamentStore {
  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    }),
  ) {}

  async all() {
    const matches: StoredMatch[] = [];
    for await (const page of paginateScan({ client: this.client }, { TableName: this.tableName })) {
      matches.push(...((page.Items ?? []) as StoredMatch[]));
    }
    return matches;
  }

  async put(match: StoredMatch) {
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: match }));
  }
}
