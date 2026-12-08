import { PROTOCOL_VERSION, type FeedbackRecord, type MatchRecord, type SessionReport } from '@dropline/shared';

/**
 * The numbers the game sends home by itself, for the stats page: how a visit
 * went (load time, frame rate, ping, which menus were used, errors) and every
 * practice match. Nothing names the player: an id made up at random and kept
 * in this browser ties visits together. Sending never gets in the way of play:
 * if the server cannot be reached, the numbers are simply not counted.
 */

const PLAYER_KEY = 'dropline.player';
const MAX_ERRORS = 5;
/** A frame this long is a stall, not just a slow frame (seconds). */
const HITCH = 0.1;

const randomId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);

/** This browser's id: made once and kept. Without storage, a new one per visit. */
function playerId(): string {
  try {
    let id = localStorage.getItem(PLAYER_KEY) ?? '';
    if (!/^[a-z0-9]{8,32}$/.test(id)) {
      id = randomId();
      localStorage.setItem(PLAYER_KEY, id);
    }
    return id;
  } catch {
    return randomId();
  }
}

/** The game server's web address, from its WebSocket one: `wss://host/ws` gives `https://host`. */
export function apiBase(serverUrl: string): string {
  try {
    const u = new URL(serverUrl);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    return u.origin;
  } catch {
    return '';
  }
}

/** Browser and system by name and major version, not the whole user agent. */
export function describeBrowser(ua: string): { browser: string; os: string } {
  const v = (re: RegExp): string => re.exec(ua)?.[1] ?? '';
  const browser = /Edg\//.test(ua)
    ? `Edge ${v(/Edg\/(\d+)/)}`
    : /OPR\//.test(ua)
      ? `Opera ${v(/OPR\/(\d+)/)}`
      : /Firefox\//.test(ua)
        ? `Firefox ${v(/Firefox\/(\d+)/)}`
        : /Chrome\//.test(ua)
          ? `Chrome ${v(/Chrome\/(\d+)/)}`
          : /Safari\//.test(ua)
            ? `Safari ${v(/Version\/(\d+)/)}`
            : 'Other';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Android/.test(ua)
          ? 'Android'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'Other';
  return { browser: browser.trim(), os };
}

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3060". */
export function cardName(raw: string): string {
  const angle = /^ANGLE \((.*)\)$/.exec(raw);
  const card = angle ? (angle[1].split(', ')[1] ?? angle[1]) : raw;
  return card
    .replace(/ \(0x[0-9a-f]+\)/i, '')
    .replace(/ Direct3D.*$/, '')
    .trim()
    .slice(0, 120);
}

/** The graphics card's name as the browser gives it (some only say the maker). */
export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return cardName(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
  } catch {
    return '';
  }
}

export class Telemetry {
  readonly pid = playerId();
  readonly sid = randomId();
  /** What the report says about the menus and the hangar; `main.ts` keeps these up to date. */
  readonly counts = { joins: 0, practices: 0, hangar: 0, settings: 0, feedback: 0 };
  side = 0;
  frame = '';
  graphics = '';
  gpu = '';
  loadMs = 0;
  /** Read once a second: the ping while online, else 0. */
  pingOf: () => number = () => 0;
  /** True while a match is being played (not behind a menu, tab in view). */
  playingOf: () => boolean = () => false;

  private seq = 0;
  private readonly opened = performance.now();
  private playSeconds = 0;
  private frames = 0;
  private slow = 0;
  private hitches = 0;
  private pingSum = 0;
  private pingN = 0;
  private pingMax = 0;
  private readonly drops: Record<string, number> = {};
  private readonly errors: string[] = [];

  constructor(private readonly base: string) {
    window.setInterval(() => {
      const ping = this.pingOf();
      if (ping <= 0) return;
      this.pingSum += ping;
      this.pingN++;
      this.pingMax = Math.max(this.pingMax, ping);
    }, 1000);
    // The report goes when the tab is hidden or closed: the last moment a page is sure to get.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.sendReport();
    });
    window.addEventListener('pagehide', () => this.sendReport());
  }

  /** Every drawn frame, with its length in seconds. */
  countFrame(dt: number): void {
    if (!this.playingOf() || dt <= 0 || dt >= 1) return;
    this.playSeconds += dt;
    this.frames++;
    if (dt > 1 / 30) this.slow++;
    if (dt > HITCH) this.hitches++;
  }

  drop(reason: string): void {
    this.drops[reason] = (this.drops[reason] ?? 0) + 1;
  }

  error(text: string): void {
    if (this.errors.length < MAX_ERRORS) this.errors.push(text.split('\n')[0].slice(0, 200));
  }

  report(): SessionReport {
    const { browser, os } = describeBrowser(navigator.userAgent);
    return {
      kind: 'session',
      pid: this.pid,
      sid: this.sid,
      seq: ++this.seq,
      at: new Date().toISOString(),
      build: `${import.meta.env.MODE} · protocol ${PROTOCOL_VERSION}`,
      browser,
      os,
      gpu: this.gpu,
      screen: `${screen.width}x${screen.height}@${Math.round(devicePixelRatio * 100) / 100}`,
      graphics: this.graphics,
      loadMs: Math.round(this.loadMs),
      seconds: Math.round((performance.now() - this.opened) / 1000),
      playSeconds: Math.round(this.playSeconds),
      fps: this.playSeconds > 0 ? Math.round(this.frames / this.playSeconds) : 0,
      slowPct: this.frames ? Math.round((this.slow / this.frames) * 1000) / 10 : 0,
      hitches: this.hitches,
      ping: this.pingN ? Math.round(this.pingSum / this.pingN) : 0,
      pingMax: Math.round(this.pingMax),
      ...this.counts,
      side: this.side,
      frame: this.frame,
      drops: { ...this.drops },
      errors: [...this.errors],
    };
  }

  sendReport(): void {
    this.beacon('session', this.report());
  }

  /** A practice match, finished or left. */
  sendMatch(r: MatchRecord): void {
    this.beacon('match', { ...r, sid: this.sid });
  }

  /** The feedback form: resolves true once the server has it. */
  async sendFeedback(f: Pick<FeedbackRecord, 'name' | 'topic' | 'fun' | 'text' | 'context'>): Promise<boolean> {
    if (!this.base) return false;
    try {
      const res = await fetch(`${this.base}/api/feedback`, {
        method: 'POST',
        // Plain text: the browser sends it without asking the server first.
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ ...f, pid: this.pid, sid: this.sid }),
        
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** Fire and forget; survives the page closing. */
  private beacon(kind: 'session' | 'match', body: object): void {
    if (!this.base) return;
    const data = JSON.stringify(body);
    try {
      if (navigator.sendBeacon(`${this.base}/api/${kind}`, data)) return;
    } catch {
      // Fall through to fetch.
    }
    void fetch(`${this.base}/api/${kind}`, { method: 'POST', body: data, keepalive: true }).catch(() => {});
  }
}
