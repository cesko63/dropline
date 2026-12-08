import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { cleanFeedback, cleanOfflineMatch, cleanSession } from '@dropline/shared';
import { renderPage } from './page';
import type { StatsRecord, StatsStore } from './store';
import { summarize } from './summary';

/**
 * The stats over HTTP, beside the game server:
 *
 *   POST /api/feedback   what a player wrote in the feedback form
 *   POST /api/session    how a visit went (sent by the page as it closes)
 *   POST /api/match      a practice match against bots (online ones the room records itself)
 *   GET  /stats          the stats page, with ?key=STATS_KEY
 *   GET  /stats.json     the same numbers as JSON
 *
 * Bodies are JSON sent as plain text, so a browser posts them without asking
 * first. Each kind is limited per address per hour; addresses are not kept.
 */

const MAX_BODY = 16 * 1024;
const PER_HOUR = { feedback: 12, session: 240, match: 120 } as const;
type Kind = keyof typeof PER_HOUR;

export interface StatsOptions {
  /** The page's password; without one the page only opens on this machine. */
  key: string;
  log: (line: string) => void;
}

/** The player's address: the one Caddy forwards, else the socket's. */
const addressOf = (req: IncomingMessage): string =>
  String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || '';

const local = (req: IncomingMessage): boolean => !req.headers['x-forwarded-for'] && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');

function sameKey(given: string, key: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((done) => {
    let size = 0;
    const parts: Buffer[] = [];
    // Past the limit the rest is read and thrown away, so the sender still gets an answer.
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) parts.push(chunk);
    });
    req.on('end', () => done(size > MAX_BODY ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', () => done(null));
  });
}

export function statsRoutes(store: StatsStore, opts: StatsOptions): (req: IncomingMessage, res: ServerResponse) => boolean {
  let hour = 0;
  const used = new Map<string, number>();
  const allowed = (req: IncomingMessage, kind: Kind): boolean => {
    const now = Math.floor(Date.now() / 3600000);
    if (now !== hour) {
      hour = now;
      used.clear();
    }
    const id = `${kind} ${addressOf(req)}`;
    const n = (used.get(id) ?? 0) + 1;
    used.set(id, n);
    return n <= PER_HOUR[kind];
  };

  const send = (res: ServerResponse, status: number, type: string, body: string): void => {
    res.statusCode = status;
    res.setHeader('Content-Type', type);
    res.end(body);
  };

  const receive = async (req: IncomingMessage, res: ServerResponse, kind: Kind): Promise<void> => {
    if (!allowed(req, kind)) return send(res, 429, 'text/plain', 'too many, try again later\n');
    const body = await readBody(req);
    let data: unknown;
    try {
      data = body === null ? undefined : JSON.parse(body);
    } catch {
      data = undefined;
    }
    if (data === undefined) return send(res, 400, 'text/plain', 'expected a JSON body under 16 KB\n');
    const at = new Date().toISOString();
    const record: StatsRecord | null = kind === 'feedback' ? cleanFeedback(data, at) : kind === 'session' ? cleanSession(data, at) : cleanOfflineMatch(data, at);
    if (!record) return send(res, 400, 'text/plain', 'nothing to keep\n');
    store.add(record);
    if (kind === 'feedback') opts.log(`feedback from ${(record as { name: string }).name || 'someone'}`);
    res.statusCode = 204;
    res.end();
  };

  const page = async (req: IncomingMessage, res: ServerResponse, url: URL, json: boolean): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store');
    const key = url.searchParams.get('key') ?? '';
    const ok = opts.key ? sameKey(key, opts.key) : local(req);
    if (!ok) return send(res, 403, 'text/plain', opts.key ? 'Wrong or missing key: open the link the deploy script printed.\n' : 'Set STATS_KEY to open this page from elsewhere.\n');
    const summary = summarize(await store.all());
    if (json) return send(res, 200, 'application/json', JSON.stringify(summary, null, 2));
    send(res, 200, 'text/html; charset=utf-8', renderPage(summary, `/stats.json${key ? `?key=${encodeURIComponent(key)}` : ''}`));
  };

  return (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const kind = path.startsWith('/api/') ? (path.slice(5) as Kind) : null;
    if (kind && kind in PER_HOUR) {
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'POST');
        res.statusCode = 204;
        res.end();
      } else if (req.method === 'POST') {
        void receive(req, res, kind).catch((err: Error) => {
          opts.log(`stats: ${err.message}`);
          send(res, 500, 'text/plain', 'could not save\n');
        });
      } else {
        send(res, 405, 'text/plain', 'POST only\n');
      }
      return true;
    }
    if (req.method === 'GET' && (path === '/stats' || path === '/stats.json')) {
      void page(req, res, url, path === '/stats.json').catch((err: Error) => {
        opts.log(`stats page: ${err.message}`);
        send(res, 500, 'text/plain', `the stats could not be read: ${err.message}\n`);
      });
      return true;
    }
    return false;
  };
}
