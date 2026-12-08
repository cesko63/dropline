import type { MatchEvent, MatchState } from './combat';
import { FRAME_LIST } from './mech';

/**
 * Match numbers for the stats page: what each pilot did, counted from the
 * match's events. The server keeps one for every online match, the client one
 * for every offline match. It only reads the match and never changes it.
 */

export interface WeaponTally {
  /** Rays fired (a scattergun blast is one per pellet), or rockets launched. */
  shots: number;
  /** Rays that struck an enemy pilot or mech. */
  hits: number;
  kills: number;
  /** Kills by a headshot. */
  heads: number;
}

export interface FrameTally {
  calls: number;
  /** Seconds piloted. */
  seconds: number;
  /** Pilots and mechs this pilot destroyed from inside the frame. */
  kills: number;
  /** Times this pilot's mech of the frame was destroyed. */
  lost: number;
}

export interface PilotTally {
  kills: number;
  /** Of `kills`, the ones of bots. */
  botKills: number;
  deaths: number;
  /** Of `deaths`, the ones to bots. */
  botDeaths: number;
  /** Deaths nobody caused (a fall). */
  falls: number;
  /** Kills by a headshot. */
  heads: number;
  /** The most kills in one life. */
  bestStreak: number;
  /** Damage dealt to pilots. */
  damage: number;
  /** Enemy mechs destroyed. */
  mechKills: number;
  /** By weapon id (and 'crush', 'ram', 'stomp' for a mech's body). */
  weapons: Record<string, WeaponTally>;
  /** By frame id. */
  frames: Record<string, FrameTally>;
  /** What killed this pilot, by weapon id. */
  killedBy: Record<string, number>;
}

export const emptyTally = (): PilotTally => ({
  kills: 0,
  botKills: 0,
  deaths: 0,
  botDeaths: 0,
  falls: 0,
  heads: 0,
  bestStreak: 0,
  damage: 0,
  mechKills: 0,
  weapons: {},
  frames: {},
  killedBy: {},
});

const weaponOf = (t: PilotTally, id: string): WeaponTally => (t.weapons[id] ??= { shots: 0, hits: 0, kills: 0, heads: 0 });
const frameTally = (t: PilotTally, frame: number): FrameTally =>
  (t.frames[(FRAME_LIST[frame] ?? FRAME_LIST[0]).id] ??= { calls: 0, seconds: 0, kills: 0, lost: 0 });

export class MatchTally {
  readonly pilots: PilotTally[];
  /** Kills in the current life, per actor. */
  private readonly streak: number[];

  constructor(actors: number) {
    this.pilots = Array.from({ length: actors }, emptyTally);
    this.streak = new Array<number>(actors).fill(0);
  }

  /** Hand over one pilot's numbers and start that seat from zero (its player left). */
  take(actor: number): PilotTally {
    const t = this.pilots[actor];
    this.pilots[actor] = emptyTally();
    this.streak[actor] = 0;
    return t;
  }

  /** After each tick of the match, with that tick's events and length in seconds. */
  step(m: MatchState, events: readonly MatchEvent[], dt: number): void {
    for (const a of m.actors) if (a.inMech) frameTally(this.pilots[a.id], m.mechs[a.id].frame).seconds += dt;
    for (const e of events) this.count(m, e);
  }

  private count(m: MatchState, e: MatchEvent): void {
    const P = this.pilots;
    switch (e.type) {
      case 'shot': {
        const w = weaponOf(P[e.actor], e.weapon);
        w.shots += e.traces.length;
        for (const t of e.traces) if (t.victim >= 0 || t.mech >= 0) w.hits++;
        break;
      }
      case 'launch':
        weaponOf(P[e.actor], e.kind).shots++;
        break;
      case 'damage':
        P[e.attacker].damage += e.amount;
        break;
      case 'kill': {
        const victim = P[e.victim];
        victim.deaths++;
        victim.killedBy[e.weapon] = (victim.killedBy[e.weapon] ?? 0) + 1;
        this.streak[e.victim] = 0;
        if (e.attacker < 0 || e.attacker === e.victim) {
          victim.falls++;
          break;
        }
        if (m.actors[e.attacker].brain) victim.botDeaths++;
        const killer = P[e.attacker];
        killer.kills++;
        if (m.actors[e.victim].brain) killer.botKills++;
        if (e.head) killer.heads++;
        const w = weaponOf(killer, e.weapon);
        w.kills++;
        if (e.head) w.heads++;
        if (m.actors[e.attacker].inMech) frameTally(killer, m.mechs[e.attacker].frame).kills++;
        killer.bestStreak = Math.max(killer.bestStreak, ++this.streak[e.attacker]);
        break;
      }
      case 'mechCall':
        frameTally(P[e.actor], e.frame).calls++;
        break;
      case 'mechDestroyed':
        frameTally(P[e.mech], m.mechs[e.mech].frame).lost++;
        if (e.attacker < 0) break;
        P[e.attacker].mechKills++;
        if (m.actors[e.attacker].inMech) frameTally(P[e.attacker], m.mechs[e.attacker].frame).kills++;
        break;
    }
  }
}
