import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FeedbackRecord, MatchRecord, SessionReport } from '@dropline/shared';

/**
 * Where the stats live: three plain files of one JSON record a line, in
 * `STATS_DIR`. Lines are only ever added, so a file can be opened, copied or
 * read by hand at any time.
 */

export type StatsRecord = MatchRecord | SessionReport | FeedbackRecord;

const FILES = { match: 'matches.jsonl', session: 'sessions.jsonl', feedback: 'feedback.jsonl' } as const;

export interface AllRecords {
  matches: MatchRecord[];
  sessions: SessionReport[];
  feedback: FeedbackRecord[];
}

export class StatsStore {
  /** Writes run one after another, so lines never interleave. */
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly dir: string,
    private readonly log: (line: string) => void,
  ) {}

  add(r: StatsRecord): void {
    const line = `${JSON.stringify(r)}\n`;
    this.queue = this.queue
      .then(() => mkdir(this.dir, { recursive: true }))
      .then(() => appendFile(join(this.dir, FILES[r.kind]), line))
      .catch((err: Error) => this.log(`could not save a ${r.kind} record in ${this.dir}: ${err.message}`));
  }

  /** Everything saved so far. A line that does not read (cut off by a crash) is skipped. */
  async all(): Promise<AllRecords> {
    await this.queue;
    const read = async <T>(name: string): Promise<T[]> => {
      let text = '';
      try {
        text = await readFile(join(this.dir, name), 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw err;
      }
      const out: T[] = [];
      for (const line of text.split('\n')) {
        if (!line) continue;
        try {
          out.push(JSON.parse(line) as T);
        } catch {
          // A half-written last line.
        }
      }
      return out;
    };
    return {
      matches: await read<MatchRecord>(FILES.match),
      sessions: await read<SessionReport>(FILES.session),
      feedback: await read<FeedbackRecord>(FILES.feedback),
    };
  }
}
