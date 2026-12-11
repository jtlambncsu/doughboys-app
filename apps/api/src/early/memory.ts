import type {
  Alerts,
  EarlyRecord,
  EarlyStore,
  ReadTrigger,
  TaskState,
  Transcript,
  TranscriptionRunner,
  TranscriptSource,
} from './types.js';

export class MemoryEarlyStore implements EarlyStore {
  readonly records = new Map<string, EarlyRecord>();
  readonly usage = new Map<string, number>();

  async get(slug: string) {
    return this.records.get(slug);
  }

  async all() {
    return [...this.records.values()];
  }

  async put(record: EarlyRecord) {
    this.records.set(record.slug, record);
  }

  async claimMinutes(month: string, minutes: number, cap: number) {
    const used = this.usage.get(month) ?? 0;
    if (used + minutes > cap) return false;
    this.usage.set(month, used + minutes);
    return true;
  }

  async releaseMinutes(month: string, minutes: number) {
    this.usage.set(month, (this.usage.get(month) ?? 0) - minutes);
  }

  async minutesUsed(month: string) {
    return this.usage.get(month) ?? 0;
  }
}

export class FakeRunner implements TranscriptionRunner {
  readonly jobs: Parameters<TranscriptionRunner['start']>[0][] = [];
  /** Set to make the next start fail (e.g. ECS out of capacity). */
  failNext = false;
  /** What check() reports, by task ARN; unknown tasks are still running. */
  readonly states = new Map<string, Omit<TaskState, 'arn'>>();
  async start(job: Parameters<TranscriptionRunner['start']>[0]) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('ECS said no');
    }
    this.jobs.push(job);
    return { taskArn: `task-${this.jobs.length}` };
  }
  async check(taskArns: string[]) {
    return taskArns.map((arn) => ({ arn, stopped: false, started: true, ...this.states.get(arn) }));
  }
}

export class FakeAlerts implements Alerts {
  readonly sent: { subject: string; message: string }[] = [];
  async send(subject: string, message: string) {
    this.sent.push({ subject, message });
  }
}

export class FakeTranscripts implements TranscriptSource {
  readonly saved = new Map<string, Transcript>();
  async get(key: string) {
    const transcript = this.saved.get(key);
    if (!transcript) throw new Error(`No transcript ${key}`);
    return transcript;
  }
  async exists(key: string) {
    return this.saved.has(key);
  }
}

export class FakeReadTrigger implements ReadTrigger {
  readonly slugs: string[] = [];
  async reread(slug: string) {
    this.slugs.push(slug);
  }
}
