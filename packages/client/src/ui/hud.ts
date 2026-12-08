import * as THREE from 'three';
import { COMBAT, FRAMES, MODE_NAMES, TUNING, WEAPONS, ZONE_CONTESTED, ZONE_EMPTY, frameOf, inZone, lenH, spreadDeg, weaponOf, type Actor, type MatchState, type NetStats, type Vec3 } from '@dropline/shared';
import type { Action } from '../input/bindings';
import { splatImages } from './splatter';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const DEG = Math.PI / 180;
const HURT_WEDGES = 4;
const SPLATS = 6;
/** Seconds a splat stays on the view. */
const SPLAT_TIME = 1.6;
const DAMAGE_NUMBERS = 8;
const FEED_LINES = 5;
/** Damage numbers on a mech are kept apart from those on its pilot by this offset. */
const MECH_KEY = 100;
/** Seconds an enemy mech's hull stays shown after the player hurt it. */
const REVEAL_TIME = 4;
/** Seconds a lost chunk of health stays lit before it drains away. */
const GHOST_HOLD = 0.35;
/** Share of the bar the lost chunk drains per second. */
const GHOST_DRAIN = 0.9;
/** Compass: pixels per degree, and how far either side of the heading it reads. */
const COMPASS_PX = 2.4;
const COMPASS_SPAN = 90;
/** Seconds a callout (the lead changed, a side is close to winning) stays up. */
const CALLOUT_TIME = 2.6;

interface HurtWedge {
  el: HTMLElement;
  /** World position of the shooter; the wedge keeps pointing at it as the view turns. */
  x: number;
  z: number;
  life: number;
}

interface Splat {
  el: HTMLElement;
  life: number;
  peak: number;
}

interface DamageNumber {
  el: HTMLElement;
  victim: number;
  pos: THREE.Vector3;
  amount: number;
  life: number;
}

interface FeedLine {
  el: HTMLElement;
  life: number;
}

/** Who holds the zone, from the player's side: the `data-holder` the HUD's colours key on. */
type HolderName = 'ally' | 'enemy' | 'contested' | 'empty';

const HOLDER_TEXT: Record<HolderName, string> = { ally: 'HELD', enemy: 'ENEMY HOLDS', contested: 'CONTESTED', empty: 'EMPTY' };

function holderName(holder: number, team: number): HolderName {
  if (holder === ZONE_EMPTY) return 'empty';
  if (holder === ZONE_CONTESTED) return 'contested';
  return holder === team ? 'ally' : 'enemy';
}

const v = new THREE.Vector3();

/**
 * Put a marker over the world point x, y, z, kept on screen: when the point is
 * out of view the marker slides to the screen's edge (class `edge`).
 */
function pinOnScreen(node: HTMLElement, x: number, y: number, z: number, camera: THREE.Camera, w: number, h: number): void {
  v.set(x, y, z).project(camera);
  const behind = v.z > 1;
  let sx = behind ? -v.x : v.x;
  let sy = behind ? -v.y : v.y;
  if (behind) {
    const l = Math.hypot(sx, sy) || 1;
    sx = (sx / l) * 2;
    sy = (sy / l) * 2;
  }
  const over = Math.max(Math.abs(sx) / 0.9, Math.abs(sy) / 0.78, 1);
  sx /= over;
  sy /= over;
  node.classList.toggle('edge', over > 1);
  node.style.opacity = '1';
  node.style.transform = `translate(${((sx * 0.5 + 0.5) * w).toFixed(1)}px, ${((0.5 - sy * 0.5) * h).toFixed(1)}px) translate(-50%, -100%)`;
}

/**
 * Put a mark on the compass strip toward the world point x, z, pinned to the
 * nearer end (class `edge`) when it is out of the strip's reach. Returns `show`.
 */
function compassPin(node: HTMLElement, show: boolean, me: Actor, x: number, z: number, heading: number, extra: string): boolean {
  node.classList.toggle('on', show);
  if (!show) return false;
  const bearing = (Math.atan2(x - me.p.pos.x, -(z - me.p.pos.z)) * 180) / Math.PI;
  const off = ((bearing - heading + 540) % 360) - 180;
  const clamped = Math.max(-COMPASS_SPAN, Math.min(COMPASS_SPAN, off));
  node.style.transform = `translateX(${(clamped * COMPASS_PX).toFixed(1)}px)${extra}`;
  node.classList.toggle('edge', clamped !== off);
  return true;
}

/** Writes text only when it changed, so the DOM is not touched every frame. */
class Text {
  private last = '';
  constructor(private readonly node: HTMLElement) {}
  set(value: string): void {
    if (value === this.last) return;
    this.node.textContent = this.last = value;
  }
}

/** A quick scale pop with a little overshoot, for a value that just changed. */
function pop(node: HTMLElement, size: number): void {
  node.animate([{ transform: `scale(${size})` }, { transform: 'scale(0.95)', offset: 0.6 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}

export class Hud {
  /** Show every bot's state over its head (the `?qa=1` debug view). */
  debug = false;
  /** The button or key the player presses for an action, on the device they are using. */
  keyOf: (a: Action, fallback?: boolean) => string = () => '';
  private readonly state = el('state');
  private readonly fps = el('fps');
  private readonly speed = new Text(el('speed-value'));
  private readonly fuel = el('fuel');
  private readonly slideFuel = el('slide-fuel');
  private readonly airJump = el('air-jump');
  private readonly viewMode = new Text(el('view-mode'));
  private readonly overlay = el('overlay');
  private readonly crosshair = el('crosshair');
  private readonly hitmark = el('hitmarker');
  private readonly scope = el('scope');
  private readonly vignette = el('vignette');
  private readonly vitals = el('vitals');
  private readonly health = el('health');
  private readonly healthGhost = el('health-ghost');
  /** The health shown by the lost chunk; it trails the real value down. */
  private ghost = 1;
  private ghostHold = 0;
  private readonly healthValue = new Text(el('health-value'));
  private readonly weapon = el('weapon');
  private readonly weaponName = new Text(el('weapon-name'));
  private readonly ammo = new Text(el('ammo'));
  private readonly ammoMag = new Text(el('ammo-mag'));
  private readonly reload = el('reload');
  private readonly weaponState = new Text(el('weapon-state'));
  private readonly slots = el('slots');
  private readonly scoreAlly = new Text(el('score-ally'));
  private readonly scoreEnemy = new Text(el('score-enemy'));
  private readonly barAlly = el('bar-ally');
  private readonly barEnemy = el('bar-enemy');
  private readonly feedBox = el('feed');
  private readonly banner = el('banner');
  private readonly bannerPoints = el('banner-points');
  private readonly bannerText = el('banner-text');
  private readonly compassStrip = el('compass-strip');
  private readonly compassMech = el('compass-mech');
  private readonly compassZone = el('compass-zone');
  private readonly compassDeg = new Text(el('compass-deg'));
  private lastHeading = -1;
  private readonly callout = el('callout');
  private calloutLife = 0;
  private readonly deathBar = el('death-bar');
  /** The scores last shown, so a change can pop. */
  private lastScore = [-1, -1];
  private readonly death = el('death');
  private readonly deathWait = new Text(el('death-wait'));
  private readonly end = el('end');
  private readonly labels = el('labels');
  private readonly root = el('hud');
  private readonly vitalsLabel = new Text(el('vitals-label'));
  private readonly meterBox = el('mech');
  private readonly meter = el('meter');
  private readonly meterLabel = new Text(el('mech-label'));
  private readonly meterValue = new Text(el('mech-value'));
  /** Id of the frame the next call brings down, as last shown. */
  private frameId = '';
  private readonly frameName = el('frame-name');
  private readonly frameNameText = new Text(el('frame-name'));
  private readonly moveName = new Text(el('move-name'));
  private readonly abilityName = new Text(el('ability-name'));
  private readonly dash = el('dash');
  private readonly dashPips = [el('dash-1'), el('dash-2')];
  private readonly salvo = el('salvo');
  private readonly salvoValue = new Text(el('salvo-value'));
  private readonly marker = el('mech-marker');
  private readonly markerText = new Text(el('mech-marker-text'));
  private readonly zoneStatus = el('zone-status');
  private readonly zoneName = new Text(el('zone-name'));
  private readonly zoneWho = new Text(el('zone-who'));
  private readonly zoneTime = new Text(el('zone-time'));
  private readonly zoneMarker = el('zone-marker');
  private readonly zoneMarkerText = new Text(el('zone-marker-text'));
  private readonly prompt = el('prompt');
  private readonly promptText = new Text(el('prompt'));
  private readonly coach = el('coach');
  private readonly coachText = el('coach-text');
  /** The coaching line as given, with `{action}` names still in it. */
  private coachRaw = '';
  private coachLeave = 0;
  private readonly warn = el('warn');
  private readonly net = el('net');
  private readonly netText = new Text(el('net-text'));
  private readonly netDebug = el('net-debug');
  private readonly link = el('link');
  private readonly linkText = new Text(el('link-text'));
  private readonly endHint = new Text(el('end-hint'));
  /** The end hint as given, with `{action}` names still in it (see `fill`). */
  private endHintRaw = '';
  private netDebugIn = 0;
  private wasLinked = true;
  private readonly mechTags: HTMLElement[] = [];
  private readonly mechTagText: Text[] = [];
  private reveal: number[] = [];
  private lastMeterKind = '';
  private readonly wedges: HurtWedge[] = [];
  private readonly splats: Splat[] = [];
  private nextSplat = 0;
  private readonly numbers: DamageNumber[] = [];
  private readonly tags: HTMLElement[] = [];
  private readonly tagText: Text[] = [];
  private readonly feed: FeedLine[] = [];
  private frames = 0;
  private fpsTime = 0;
  private lastState = '';
  private lastSlots = '';
  private lastGap = -1;
  private hurt = 0;
  private nextNumber = 0;

  constructor() {
    const wedgeBox = el('hurt-dirs');
    for (let i = 0; i < HURT_WEDGES; i++) {
      const node = document.createElement('i');
      wedgeBox.append(node);
      this.wedges.push({ el: node, x: 0, z: 0, life: 0 });
    }
    const splatBox = el('splatter');
    for (let i = 0; i < SPLATS; i++) {
      const node = document.createElement('i');
      splatBox.append(node);
      this.splats.push({ el: node, life: 0, peak: 0 });
    }
    // The compass: a tick every 5 degrees, a number every 15, a letter every 45,
    // laid out over one and a half turns so the window never runs off its end.
    const names: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -180; d <= 540; d += 5) {
      const mark = document.createElement('i');
      const deg = ((d % 360) + 360) % 360;
      mark.style.left = `${((d + 180) * COMPASS_PX).toFixed(1)}px`;
      if (deg % 15 === 0) {
        const name = names[deg];
        mark.className = name ? 'major' : 'minor';
        mark.textContent = name ?? String(deg);
      }
      this.compassStrip.append(mark);
    }
    for (let i = 0; i < DAMAGE_NUMBERS; i++) {
      const node = document.createElement('span');
      node.className = 'dmg';
      node.style.opacity = '0';
      this.labels.append(node);
      this.numbers.push({ el: node, victim: -1, pos: new THREE.Vector3(), amount: 0, life: 0 });
    }
  }

  /** Clear everything that belongs to one match. */
  reset(m: MatchState, me: Actor): void {
    for (const line of this.feed) line.el.remove();
    this.feed.length = 0;
    for (const w of this.wedges) w.life = 0;
    for (const sp of this.splats) {
      sp.life = 0;
      sp.el.style.opacity = '0';
    }
    for (const n of this.numbers) n.life = 0;
    for (const tag of this.tags) tag.remove();
    this.tags.length = this.tagText.length = 0;
    for (const a of m.actors) {
      const tag = document.createElement('span');
      tag.className = a.team === me.team ? 'tag' : 'tag enemy';
      tag.style.opacity = '0';
      this.labels.append(tag);
      this.tags.push(tag);
      this.tagText.push(new Text(tag));
    }
    for (const tag of this.mechTags) tag.remove();
    this.mechTags.length = this.mechTagText.length = 0;
    for (const k of m.mechs) {
      const tag = document.createElement('span');
      tag.className = k.team === me.team ? 'tag mech' : 'tag mech enemy';
      tag.style.opacity = '0';
      this.labels.append(tag);
      this.mechTags.push(tag);
      this.mechTagText.push(new Text(tag));
    }
    this.reveal = m.mechs.map(() => 0);
    this.warn.classList.remove('on');
    this.callout.classList.remove('on');
    this.calloutLife = 0;
    this.ghost = 1;
    this.ghostHold = 0;
    this.lastScore = [-1, -1];
    this.hurt = 0;
    this.death.classList.remove('on');
    this.end.classList.remove('on');
    el('team-ally').textContent = COMBAT.teams[me.team].name;
    el('team-enemy').textContent = COMBAT.teams[1 - me.team].name;
    el('score-limit').textContent = String(m.scoreLimit);
    el('score-mode').textContent = MODE_NAMES[m.zone ? 'zone' : 'skirmish'].toUpperCase();
    this.zoneStatus.hidden = m.zone === null;
  }

  update(dt: number, m: MatchState, me: Actor, thirdPerson: boolean, scoped: boolean, camera: THREE.PerspectiveCamera, viewYaw: number): void {
    const s = me.p;
    this.speed.set(lenH(s.vel).toFixed(1));

    let label = 'GROUND';
    let kind = 'ground';
    const mech = m.mechs[me.id];
    const inMech = me.inMech;
    if (!me.alive) [label, kind] = ['DOWN', 'special'];
    else if (inMech && mech.state === 'boot') [label, kind] = ['START-UP', 'special'];
    else if (inMech && mech.dashTime > 0) [label, kind] = ['DASH', 'special'];
    else if (inMech && mech.shieldUp) [label, kind] = ['SHIELD', 'special'];
    else if (inMech && mech.cloak > 0) [label, kind] = ['CLOAKED', 'special'];
    else if (inMech && !mech.grounded) [label, kind] = ['LEAP', 'special'];
    else if (inMech) [label, kind] = [frameOf(mech).short, 'air'];
    else if (s.mantle.active) [label, kind] = ['MANTLE', 'special'];
    else if (s.wallrun.active) [label, kind] = ['WALLRUN', 'special'];
    else if (s.sliding) [label, kind] = ['SLIDE', 'special'];
    else if (s.thrusting) [label, kind] = ['THRUST', 'special'];
    else if (!s.grounded) [label, kind] = ['AIR', 'air'];
    else if (s.crouched) label = 'CROUCH';
    if (label !== this.lastState) {
      this.state.textContent = this.lastState = label;
      this.state.dataset.kind = kind;
    }

    this.fuel.style.transform = `scaleX(${s.fuel.toFixed(3)})`;
    this.fuel.classList.toggle('burning', s.thrusting);
    this.slideFuel.style.transform = `scaleX(${s.slideFuel.toFixed(3)})`;
    this.slideFuel.classList.toggle('burning', s.sliding);
    this.airJump.classList.toggle('on', s.airJumpsUsed < TUNING.jump.airJumps);
    this.viewMode.set(
      thirdPerson
        ? `THIRD PERSON · ${this.keyOf('toggleView')} · SHOULDER · ${this.keyOf('swapShoulder')}`
        : `FIRST PERSON · ${this.keyOf('toggleView')}`,
    );

    // Health (the mech's hull while in one) and the red edge of the screen: steady
    // when hurt badly, a pulse on each hit.
    this.root.classList.toggle('in-mech', inMech);
    this.root.classList.toggle('cloaked', inMech && mech.cloak > 0);
    const points = inMech ? mech.health : me.health;
    const hp = Math.max(0, points) / (inMech ? frameOf(mech).health : COMBAT.health);
    this.health.style.transform = `scaleX(${hp.toFixed(3)})`;
    // A lost chunk stays lit for a moment, then drains down to the new value.
    if (hp >= this.ghost) {
      this.ghost = hp;
      this.ghostHold = 0;
    } else if (this.ghostHold < GHOST_HOLD) {
      this.ghostHold += dt;
    } else {
      this.ghost = Math.max(hp, this.ghost - GHOST_DRAIN * dt);
    }
    this.healthGhost.style.transform = `scaleX(${this.ghost.toFixed(3)})`;
    this.healthValue.set(String(Math.ceil(Math.max(0, points))));
    this.vitalsLabel.set(inMech ? 'HULL' : 'HEALTH');
    this.vitals.classList.toggle('low', hp < (inMech ? 0.25 : 0.35));
    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    const low = me.alive ? Math.max(0, (inMech ? 0.3 : 0.55) - hp) * (inMech ? 1.6 : 1.1) : 0.5;
    this.vignette.style.opacity = Math.min(0.9, low + this.hurt).toFixed(3);
    for (const sp of this.splats) {
      if (sp.life <= 0) continue;
      sp.life = Math.max(0, sp.life - dt);
      // Holds, then thins away as it runs down the view.
      sp.el.style.opacity = (sp.peak * Math.min(1, (sp.life / SPLAT_TIME) * 2)).toFixed(3);
      sp.el.style.translate = `0 ${((1 - sp.life / SPLAT_TIME) * 3).toFixed(2)}vmin`;
    }

    // Weapon panel.
    const def = weaponOf(me);
    this.weaponName.set(def.name);
    this.ammo.set(String(me.ammo[me.weapon]));
    this.ammoMag.set(String(def.magSize));
    const left = me.ammo[me.weapon];
    this.weapon.classList.toggle('empty', left === 0);
    // A pilot's arm makes its own rounds: the count is the shots its coolant cell
    // can still take, and the bar is the heat in it, which drains while it vents.
    // The shoulder pod and a mech's cannon are loaded, so their bar fills instead.
    const arm = def.mount === 'arm';
    const reloading = me.reload > 0;
    const heat = 1 - left / def.magSize;
    const fill = arm ? heat * (reloading ? me.reload / def.reloadTime : 1) : reloading ? 1 - me.reload / def.reloadTime : 0;
    this.reload.style.transform = `scaleX(${fill.toFixed(3)})`;
    this.weaponState.set(arm ? (reloading ? 'VENTING' : left === 0 ? 'OVERHEATED' : 'HEAT') : reloading ? 'LOADING' : 'READY');
    this.weapon.classList.toggle('venting', arm && reloading);
    this.weapon.classList.toggle('hot', arm && !reloading && heat >= 0.75);
    const slotKey = `${me.loadout.join()}:${me.weapon}`;
    if (slotKey !== this.lastSlots) {
      this.lastSlots = slotKey;
      this.slots.replaceChildren(
        ...me.loadout.map((id, i) => {
          const span = document.createElement('span');
          const key = this.keyOf(`weapon${i + 1}` as Action, false);
          span.textContent = key ? `${key} ${WEAPONS[id].short}` : WEAPONS[id].short;
          if (i === me.weapon) span.className = 'on';
          return span;
        }),
      );
    }

    this.updateMech(m, me);

    // The crosshair opens with the real spread. Aimed, the arm is raised under it
    // and the lines close in to the aimed spread; only the scope replaces them.
    this.crosshair.classList.toggle('mech', inMech);
    const gap = Math.round(4 + (Math.tan(spreadDeg(m, me) * DEG) / Math.tan((camera.fov / 2) * DEG)) * (window.innerHeight / 2));
    if (gap !== this.lastGap) {
      this.lastGap = gap;
      this.crosshair.style.setProperty('--gap', `${gap}px`);
    }
    this.crosshair.classList.toggle('aimed', me.ads > 0.6);
    // Over the shoulder the shots leave along the camera's line, so the same crosshair holds.
    this.crosshair.classList.toggle('off', !me.alive || scoped);
    this.scope.classList.toggle('on', scoped);

    // Score: a number that changes pops.
    const scores = [m.score[me.team], m.score[1 - me.team]];
    scores.forEach((value, i) => {
      if (value === this.lastScore[i]) return;
      const first = this.lastScore[i] < 0;
      this.lastScore[i] = value;
      (i === 0 ? this.scoreAlly : this.scoreEnemy).set(String(value));
      if (!first) pop(el(i === 0 ? 'score-ally' : 'score-enemy'), 1.45);
    });
    this.barAlly.style.transform = `scaleX(${Math.min(1, m.score[me.team] / m.scoreLimit).toFixed(3)})`;
    this.barEnemy.style.transform = `scaleX(${Math.min(1, m.score[1 - me.team] / m.scoreLimit).toFixed(3)})`;

    if (!me.alive && !m.over) {
      this.deathWait.set(Math.max(0, me.respawnIn).toFixed(1));
      this.deathBar.style.transform = `scaleX(${Math.min(1, 1 - me.respawnIn / COMBAT.respawnTime).toFixed(3)})`;
    }

    this.updateZone(m, me);
    this.updateCompass(m, me, viewYaw);
    if (this.calloutLife > 0) {
      this.calloutLife -= dt;
      if (this.calloutLife <= 0) this.callout.classList.remove('on');
    }

    for (const w of this.wedges) {
      if (w.life <= 0) continue;
      w.life -= dt;
      // Angle of the shooter clockwise from straight ahead.
      const bearing = Math.atan2(w.x - s.pos.x, -(w.z - s.pos.z)) + viewYaw;
      w.el.style.transform = `rotate(${bearing.toFixed(3)}rad)`;
      w.el.style.opacity = Math.max(0, Math.min(1, w.life * 1.6)).toFixed(2);
    }

    for (let i = this.feed.length - 1; i >= 0; i--) {
      const line = this.feed[i];
      line.life -= dt;
      if (line.life <= 0) {
        line.el.remove();
        this.feed.splice(i, 1);
      } else if (line.life < 0.5) {
        line.el.style.opacity = (line.life * 2).toFixed(2);
      }
    }

    this.project(dt, m, me, camera);

    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps.textContent = `${Math.round(this.frames / this.fpsTime)} fps`;
      this.frames = 0;
      this.fpsTime = 0;
    }
  }

  /** Hold the zone, under the score: the zone in play, who holds it, and the time until it moves on. */
  private updateZone(m: MatchState, me: Actor): void {
    const z = m.zone;
    if (!z) return;
    const holder = holderName(z.holder, me.team);
    this.zoneStatus.dataset.holder = this.zoneMarker.dataset.holder = this.compassZone.dataset.holder = holder;
    this.zoneName.set(z.zones[z.index].title.toUpperCase());
    this.zoneWho.set(HOLDER_TEXT[holder]);
    const t = Math.ceil(Math.max(0, z.timeLeft));
    this.zoneTime.set(`MOVES ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
  }

  /**
   * The compass along the top: the heading under the needle, and on the strip
   * the player's own mech as a diamond and the zone in play as a ring (each
   * pinned to the nearer end when it is behind them).
   */
  private updateCompass(m: MatchState, me: Actor, viewYaw: number): void {
    // Yaw turns the view to the left; the compass reads clockwise from north (-z).
    const heading = (((-viewYaw * 180) / Math.PI) % 360 + 360) % 360;
    const shown = Math.round(heading * 2) / 2;
    if (shown !== this.lastHeading) {
      this.lastHeading = shown;
      this.compassStrip.style.transform = `translateX(${(-(shown + 180) * COMPASS_PX).toFixed(1)}px)`;
      this.compassDeg.set(String(Math.round(shown) % 360).padStart(3, '0'));
    }
    const mine = m.mechs[me.id];
    const show = (mine.state === 'dropping' || mine.state === 'idle') && !me.inMech && !m.over;
    if (compassPin(this.compassMech, show, me, mine.pos.x, mine.pos.z, heading, ' rotate(45deg)')) {
      this.compassMech.classList.toggle('inbound', mine.state === 'dropping');
    }
    const z = m.zone;
    const area = z ? z.zones[z.index] : null;
    compassPin(this.compassZone, area !== null && !m.over, me, area?.pos[0] ?? 0, area?.pos[2] ?? 0, heading, '');
  }

  /**
   * News about the match, in the alert strip at the top: `head` in the side's
   * colour (`kind` 'good' or 'bad'), `text` after it.
   */
  showCallout(head: string, text: string, kind: 'good' | 'bad'): void {
    el('callout-head').textContent = head;
    el('callout-text').textContent = text;
    this.callout.dataset.kind = kind;
    this.callout.classList.remove('on');
    void this.callout.offsetWidth;
    this.callout.classList.add('on');
    this.calloutLife = CALLOUT_TIME;
  }

  /** The frame picked for the next call: its name kicks up when it changes. */
  setFrame(id: string): void {
    const F = FRAMES[id];
    if (!F || this.frameId === id) return;
    const first = this.frameId === '';
    this.frameId = id;
    this.frameNameText.set(F.short);
    if (first) return;
    this.frameName.classList.remove('changed');
    void this.frameName.offsetWidth;
    this.frameName.classList.add('changed');
  }

  /** The mech meter, the cockpit's move and ability readouts, and the prompts around them. */
  private updateMech(m: MatchState, me: Actor): void {
    const k = m.mechs[me.id];
    const R = COMBAT.mech;
    const F = frameOf(k);
    const dist = Math.hypot(k.pos.x - me.p.pos.x, k.pos.z - me.p.pos.z);
    const picked = FRAMES[this.frameId]?.short ?? 'MECH';

    let kind = 'charging';
    let fill = me.meter;
    if (k.state === 'dropping') {
      kind = 'inbound';
      fill = k.stateTime / R.drop.time;
      this.meterLabel.set(`${F.short} INBOUND`);
      this.meterValue.set(Math.max(0, R.drop.time - k.stateTime).toFixed(1));
    } else if (k.state === 'idle') {
      kind = 'waiting';
      fill = k.health / F.health;
      this.meterLabel.set(`${F.short} STANDING BY`);
      this.meterValue.set(`${Math.round(dist)} M`);
    } else if (me.meter >= 1) {
      kind = 'ready';
      this.meterLabel.set(`${picked} READY`);
      this.meterValue.set('CALL IT IN');
    } else {
      this.meterLabel.set(picked);
      this.meterValue.set(`${Math.floor(me.meter * 100)}%`);
    }
    this.meter.style.setProperty('--fill', Math.max(0, Math.min(1, fill)).toFixed(3));
    if (kind !== this.lastMeterKind) {
      // Filling up pops the tile once.
      if (kind === 'ready') pop(this.meter, 1.2);
      this.meterBox.dataset.kind = this.lastMeterKind = kind;
    }

    // Cockpit: the jump button's charges and the aim button's ability.
    if (me.inMech) {
      const J = F.mobility;
      const A = F.ability;
      this.moveName.set(J.kind.toUpperCase());
      this.dash.style.transform = `scaleX(${(k.charges / J.charges).toFixed(3)})`;
      this.dashPips.forEach((pip, i) => {
        pip.style.display = i < J.charges ? '' : 'none';
        pip.classList.toggle('on', k.charges >= i + 1);
      });
      let fill = 1;
      let value = 'READY';
      let active = false;
      const wait = k.abilityCooldown;
      if (A.kind === 'salvo') {
        this.abilityName.set('ROCKETS');
        fill = 1 - wait / A.cooldown;
        if (wait > 0) value = wait.toFixed(1);
      } else if (A.kind === 'shield') {
        this.abilityName.set('SHIELD');
        fill = k.shield / A.health;
        active = k.shieldUp;
        value = wait > 0 ? `BROKEN ${wait.toFixed(1)}` : `${Math.round(fill * 100)}%`;
      } else {
        this.abilityName.set('CLOAK');
        active = k.cloak > 0;
        fill = active ? k.cloak / A.time : 1 - wait / A.cooldown;
        value = active ? `ON ${k.cloak.toFixed(1)}` : wait > 0 ? wait.toFixed(1) : 'READY';
      }
      this.salvo.style.transform = `scaleX(${Math.max(0, Math.min(1, fill)).toFixed(3)})`;
      this.salvo.classList.toggle('ready', !active && wait <= 0);
      this.salvo.classList.toggle('active', active);
      this.salvoValue.set(value);
    }

    // "E" when the pilot stands where they can climb in.
    const dy = me.p.pos.y - k.pos.y;
    const canBoard = k.state === 'idle' && me.alive && !me.inMech && dist <= R.embark.range && dy > -2 && dy < F.body.height + 1.5;
    this.promptText.set(canBoard ? `${this.keyOf('use')} · EMBARK` : '');
    this.prompting = canBoard && !m.over;
    this.prompt.classList.toggle('on', this.prompting);

    // Standing where an enemy mech is about to land.
    let danger = false;
    if (me.alive && !me.inMech) {
      for (const o of m.mechs) {
        if (o.team === me.team || o.state !== 'dropping') continue;
        if (Math.hypot(o.pos.x - me.p.pos.x, o.pos.z - me.p.pos.z) < R.drop.crushRadius + 1) danger = true;
      }
    }
    this.inDropZone = danger;
    this.warn.classList.toggle('on', danger && !m.over);
  }

  /** True while the player stands in an enemy mech's landing zone. */
  inDropZone = false;
  /** True while the climb-in prompt is up. */
  prompting = false;

  /**
   * The coaching line: `text` with `{action}` names drawn as keycaps, or '' to
   * take it away. `done` marks it as done for a moment before it leaves.
   */
  setCoach(text: string, done = false): void {
    if (text === this.coachRaw && !done) return;
    clearTimeout(this.coachLeave);
    if (text) {
      this.coachRaw = text;
      this.coach.classList.remove('done');
      this.coachText.replaceChildren(...this.keycaps(text));
      this.coach.classList.add('on');
      return;
    }
    this.coachRaw = '';
    if (!done) {
      this.coach.classList.remove('on', 'done');
      return;
    }
    this.coach.classList.add('done');
    this.coachLeave = window.setTimeout(() => this.coach.classList.remove('on', 'done'), 600);
  }

  /** Text with each `{action}` turned into a keycap of its key. */
  private keycaps(text: string): (Node | string)[] {
    return text.split(/(\{\w+\})/).map((part) => {
      const a = /^\{(\w+)\}$/.exec(part);
      if (!a) return part;
      return Object.assign(document.createElement('b'), { textContent: this.keyOf(a[1] as Action) || '?' });
    });
  }

  /** The player hurt this mech: show its hull for a while. */
  revealMech(id: number): void {
    this.reveal[id] = REVEAL_TIME;
  }

  /** Place the labels that are pinned to the world: names over pilots and damage numbers. */
  private project(dt: number, m: MatchState, me: Actor, camera: THREE.PerspectiveCamera): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const place = (node: HTMLElement, x: number, y: number, z: number, opacity: number): void => {
      v.set(x, y, z).project(camera);
      if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) {
        node.style.opacity = '0';
        return;
      }
      node.style.opacity = opacity.toFixed(2);
      node.style.transform = `translate(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((0.5 - v.y * 0.5) * h).toFixed(1)}px) translate(-50%, -50%)`;
    };

    for (const a of m.actors) {
      const tag = this.tags[a.id];
      if (!tag) continue;
      const ally = a.team === me.team;
      if (a === me || !a.alive || a.inMech || (!ally && !this.debug)) {
        tag.style.opacity = '0';
        continue;
      }
      const b = a.brain;
      this.tagText[a.id].set(this.debug && b ? `${a.name} · ${b.role} · ${b.state}${b.token ? ' · T' : ''}` : a.name);
      const d = Math.hypot(a.p.pos.x - me.p.pos.x, a.p.pos.z - me.p.pos.z);
      place(tag, a.p.pos.x, a.p.pos.y + 2.5, a.p.pos.z, this.debug ? 1 : Math.max(0, Math.min(0.9, (70 - d) / 20)));
    }

    // Mechs: allies always, enemies while the player is fighting them.
    for (const k of m.mechs) {
      const tag = this.mechTags[k.id];
      if (!tag) continue;
      this.reveal[k.id] = Math.max(0, this.reveal[k.id] - dt);
      const ally = k.team === me.team;
      const standing = k.state === 'idle' || k.state === 'boot' || k.state === 'piloted';
      // A cloaked enemy gives nothing away, not even after a hit.
      const hidden = !ally && k.cloak > 0;
      if (!standing || k.id === me.id || hidden || (!ally && !this.debug && this.reveal[k.id] <= 0)) {
        tag.style.opacity = '0';
        continue;
      }
      const F = frameOf(k);
      const hull = Math.max(1, Math.round((k.health / F.health) * 100));
      const owner = m.actors[k.id];
      this.mechTagText[k.id].set(`${owner.name} · ${F.short} ${hull}%`);
      const d = Math.hypot(k.pos.x - me.p.pos.x, k.pos.z - me.p.pos.z);
      const fade = ally ? Math.max(0, Math.min(0.9, (90 - d) / 20)) : Math.min(1, this.reveal[k.id] * 2);
      // Staggered in height by slot, so the tags of mechs standing together do not sit on each other.
      place(tag, k.pos.x, k.pos.y + F.body.height + (k.state === 'idle' ? 0.4 : 1.4) + (k.id % 4) * 0.55, k.pos.z, this.debug ? 1 : fade);
    }

    // The player's own mech, while they are not in it, and the zone in play:
    // markers that stay on screen, sliding to the edge when out of view.
    const mine = m.mechs[me.id];
    if ((mine.state === 'dropping' || mine.state === 'idle') && !m.over) {
      pinOnScreen(this.marker, mine.pos.x, mine.pos.y + frameOf(mine).body.height + 1.2, mine.pos.z, camera, w, h);
      this.marker.classList.toggle('inbound', mine.state === 'dropping');
      const dist = Math.hypot(mine.pos.x - me.p.pos.x, mine.pos.z - me.p.pos.z);
      this.markerText.set(mine.state === 'dropping' ? Math.max(0, COMBAT.mech.drop.time - mine.stateTime).toFixed(1) : `${Math.round(dist)} M`);
    } else {
      this.marker.style.opacity = '0';
    }
    const z = m.zone;
    if (z && !m.over && me.alive) {
      const area = z.zones[z.index];
      pinOnScreen(this.zoneMarker, area.pos[0], area.pos[1] + area.height + 0.5, area.pos[2], camera, w, h);
      const dist = Math.hypot(area.pos[0] - me.p.pos.x, area.pos[2] - me.p.pos.z);
      this.zoneMarkerText.set(inZone(area, me.p.pos) ? 'IN ZONE' : `${Math.round(dist)} M`);
    } else {
      this.zoneMarker.style.opacity = '0';
    }

    for (const n of this.numbers) {
      if (n.life <= 0) continue;
      n.life -= dt;
      if (n.life <= 0) {
        n.el.style.opacity = '0';
        continue;
      }
      n.pos.y += dt * 0.9;
      place(n.el, n.pos.x, n.pos.y, n.pos.z, Math.min(1, n.life * 2.5));
    }
  }

  /** The player's round landed: on a pilot, or (`armor`) on a mech's hull. */
  hitmarker(head: boolean, kill: boolean, armor = false): void {
    this.hitmark.className = `${head ? 'head' : ''} ${kill ? 'kill' : ''} ${armor ? 'armor' : ''}`;
    const size = kill ? 1.5 : head ? 1.25 : 1;
    this.hitmark.animate(
      [
        { opacity: 1, transform: `scale(${size * 1.35})` },
        { opacity: 1, transform: `scale(${size})`, offset: 0.3 },
        { opacity: 0, transform: `scale(${size * 0.9})` },
      ],
      { duration: kill ? 420 : 200, easing: 'ease-out' },
    );
  }

  /**
   * Damage dealt, floating up from where it landed. Pellets of one blast add up.
   * `armor` marks damage to a mech's hull (`victim` is then the mech's id).
   */
  damageNumber(victim: number, pos: Vec3, amount: number, head: boolean, armor = false): void {
    const key = armor ? victim + MECH_KEY : victim;
    let n = this.numbers.find((x) => x.life > 0.45 && x.victim === key);
    if (!n) {
      n = this.numbers[this.nextNumber++ % this.numbers.length];
      n.amount = 0;
      n.victim = key;
      n.pos.set(pos.x, pos.y + 0.25, pos.z);
      n.el.className = armor ? 'dmg armor' : 'dmg';
    }
    n.amount += amount;
    n.life = 0.7;
    if (head) n.el.className = armor ? 'dmg armor head' : 'dmg head';
    n.el.textContent = String(Math.round(n.amount));
  }

  /** The player was hit from this place. */
  damageFrom(x: number, z: number, amount: number): void {
    let w = this.wedges[0];
    for (const o of this.wedges) if (o.life < w.life) w = o;
    w.x = x;
    w.z = z;
    w.life = 1.2;
    this.hurt = Math.min(0.7, this.hurt + 0.15 + amount / 120);
  }

  /** Paints and decodes the splats ahead: the first hit took 15 ms making them. */
  warmUp(): void {
    for (const team of [0, 1])
      for (const url of splatImages(team)) {
        const img = new Image();
        img.src = url;
        void img.decode().catch(() => undefined);
      }
  }

  /**
   * Blood thrown across the view by a hit, nearer the edges than the middle so
   * it never hides the target: the Corps' own red, or a Z.E.R.O frame's crude.
   */
  bloodSplat(amount: number, team: number): void {
    const sp = this.splats[this.nextSplat++ % SPLATS];
    const images = splatImages(team);
    const size = 16 + Math.min(1, amount / 60) * 18 + Math.random() * 8;
    // Somewhere on a band round the edge of the view.
    const a = Math.random() * Math.PI * 2;
    const reach = 0.32 + Math.random() * 0.14;
    const s = sp.el.style;
    s.width = s.height = `${size.toFixed(1)}vmin`;
    s.left = `calc(${(50 + Math.cos(a) * reach * 100).toFixed(1)}% - ${(size / 2).toFixed(1)}vmin)`;
    s.top = `calc(${(50 + Math.sin(a) * reach * 100).toFixed(1)}% - ${(size / 2).toFixed(1)}vmin)`;
    s.rotate = `${(Math.random() * 40 - 20).toFixed(0)}deg`;
    s.backgroundImage = `url(${images[Math.floor(Math.random() * images.length)]})`;
    sp.peak = Math.min(0.85, 0.35 + amount / 60);
    sp.life = SPLAT_TIME;
    s.opacity = sp.peak.toFixed(3);
    s.translate = '0 0';
  }

  /** A line in the kill feed. `victimNote` follows the victim's name ("· HALBERD" for a mech). */
  addKill(killer: Actor | null, victim: Actor, how: string, me: Actor, victimNote = ''): void {
    const line = document.createElement('div');
    const name = (a: Actor, note = ''): HTMLSpanElement => {
      const span = document.createElement('span');
      span.className = a.team === me.team ? 'ally' : 'enemy';
      span.textContent = a.name + note;
      return span;
    };
    const mid = document.createElement('span');
    mid.className = 'how';
    mid.textContent = how;
    if (killer) line.append(name(killer));
    line.append(mid, name(victim, victimNote));
    if (killer === me || victim === me) line.className = 'mine';
    this.pushFeed(line);
  }

  /** News that is not a kill, in the same feed: a player joined or left. */
  addNote(name: string, what: string, ally: boolean): void {
    const line = document.createElement('div');
    line.className = 'note';
    const who = document.createElement('span');
    who.className = ally ? 'ally' : 'enemy';
    who.textContent = name;
    const tail = document.createElement('span');
    tail.className = 'how';
    tail.textContent = what;
    line.append(who, tail);
    this.pushFeed(line);
  }

  private pushFeed(line: HTMLElement): void {
    this.feedBox.append(line);
    line.animate([{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    this.feed.push({ el: line, life: 5 });
    if (this.feed.length > FEED_LINES) this.feed.shift()!.el.remove();
  }

  /**
   * A short line under the crosshair: the player's own kills, and news about
   * their mech. `kind` colours the emphasised part: '' (red), 'good' or 'warn'.
   * `points` (a kill's score for the team) pops in above it.
   */
  showBanner(text: string, name: string, kind = '', points = 0): void {
    this.banner.className = kind;
    this.bannerPoints.textContent = points > 0 ? `+${points}` : '';
    this.bannerText.replaceChildren(text, Object.assign(document.createElement('b'), { textContent: name }));
    this.banner.animate(
      [
        { opacity: 0, transform: 'translateX(-50%) scale(1.25)' },
        { opacity: 1, transform: 'translateX(-50%) scale(0.97)', offset: 0.08 },
        { opacity: 1, transform: 'translateX(-50%)', offset: 0.14 },
        { opacity: 1, transform: 'translateX(-50%)', offset: 0.78 },
        { opacity: 0, transform: 'translateX(-50%) translateY(-8px)' },
      ],
      { duration: 1600, easing: 'ease-out' },
    );
  }

  /** The death card: who did it, and a tip that fits (or ''). */
  showDeath(by: string, tip = ''): void {
    el('death-by').textContent = by;
    const t = el('death-tip');
    t.hidden = tip === '';
    t.replaceChildren(...this.keycaps(tip));
    this.deathBar.style.transform = 'scaleX(0)';
    this.death.classList.add('on');
  }

  hideDeath(): void {
    this.death.classList.remove('on');
  }

  showEnd(won: boolean, m: MatchState, me: Actor): void {
    this.death.classList.remove('on');
    el('end-title').textContent = won ? 'VICTORY' : 'DEFEAT';
    el('end-score').textContent = `${COMBAT.teams[me.team].name} ${m.score[me.team]} · ${m.score[1 - me.team]} ${COMBAT.teams[1 - me.team].name}`;
    const stats: [number, string][] = [
      [me.kills, 'Eliminations'],
      [me.mechKills, 'Mechs destroyed'],
      [me.deaths, 'Deaths'],
    ];
    el('end-stats').replaceChildren(
      ...stats.map(([n, what]) => {
        const box = document.createElement('div');
        box.append(Object.assign(document.createElement('b'), { textContent: String(n) }), what);
        return box;
      }),
    );
    this.warn.classList.remove('on');
    this.callout.classList.remove('on');
    this.prompt.classList.remove('on');
    this.setCoach('');
    this.end.classList.toggle('lost', !won);
    this.end.classList.add('on');
  }

  /** The line under the result: how the next match starts. */
  /** The line under the end-of-match card; `{confirm}` and the like name keys. */
  setEndHint(text: string): void {
    this.endHintRaw = text;
    this.endHint.set(this.fill(text));
  }

  /** Show or hide everything that only means something on a server. */
  setOnline(online: boolean): void {
    this.net.hidden = !online;
    if (online) return;
    this.netDebug.hidden = true;
    this.link.classList.remove('on');
    this.wasLinked = true;
  }

  /** The connection details panel (N). */
  toggleNet(): void {
    if (this.net.hidden) return;
    this.netDebug.hidden = !this.netDebug.hidden;
    this.netDebugIn = 0;
  }

  showNetDebug(): void {
    this.netDebug.hidden = false;
  }

  /**
   * The ping readout, the notice while the line is down, and the details panel.
   * `status` is the connection's; `left` the seconds it will keep trying.
   */
  updateNet(dt: number, st: NetStats, status: string, left: number): void {
    const linked = status === 'online';
    const kind = !linked || st.ping > 180 ? 'bad' : st.ping > 90 ? 'slow' : 'good';
    if (this.net.dataset.kind !== kind) this.net.dataset.kind = kind;
    this.netText.set(linked ? `PING ${Math.round(st.ping)} MS` : 'NO LINK');
    if (linked !== this.wasLinked) {
      this.wasLinked = linked;
      this.link.classList.toggle('on', !linked);
    }
    if (!linked) this.linkText.set(`CONNECTION LOST · RECONNECTING ${Math.ceil(left)}`);

    if (this.netDebug.hidden) return;
    this.netDebugIn -= dt;
    if (this.netDebugIn > 0) return;
    this.netDebugIn = 0.25;
    this.netDebug.textContent = [
      `ping        ${st.ping.toFixed(0)} ms`,
      `jitter      ${st.jitter.toFixed(1)} ms`,
      `drawn late  ${st.delay.toFixed(0)} ms`,
      `snapshot    ${st.snapshotBytes.toFixed(0)} B  (max ${st.snapshotBytesMax})`,
      `unanswered  ${st.pending} commands, ${st.queued} waiting on server`,
      `corrections ${st.corrections}  last ${(st.lastCorrection * 100).toFixed(1)} cm  snaps ${st.snaps}`,
      `past newest ${st.extrapolated} frames`,
      `stale       ${st.staleEvents} events skipped`,
    ].join('\n');
  }

  /** The `?perf=1` readout: frame time, draw calls, resolution. */
  setPerf(text: string): void {
    const p = el('perf');
    p.hidden = false;
    p.textContent = text;
  }

  setMuted(muted: boolean): void {
    el('muted').hidden = !muted;
  }

  /** Replace `{action}` in a hint with that action's key or button. */
  fill(text: string): string {
    return text.replace(/\{(\w+)\}/g, (_, a: string) => this.keyOf(a as Action));
  }

  /**
   * The keys changed (rebound, or the player picked up the pad or put it down):
   * every printed key in the HUD follows.
   */
  refreshKeys(): void {
    for (const node of document.querySelectorAll<HTMLElement>('[data-key]')) node.textContent = this.keyOf(node.dataset.key as Action);
    this.lastSlots = '';
    this.endHint.set(this.fill(this.endHintRaw));
    if (this.coachRaw) this.coachText.replaceChildren(...this.keycaps(this.coachRaw));
  }

  /** The frame counter and the size of the HUD panels, from the settings. */
  setDisplay(showFps: boolean, scale: number): void {
    this.fps.hidden = !showFps;
    this.root.style.setProperty('--hud-scale', scale.toFixed(2));
  }

  showOverlay(show: boolean): void {
    this.overlay.classList.toggle('hidden', !show);
  }

  /** Tell the player why clicking did nothing. */
  showLockError(): void {
    el('lock-error').hidden = false;
  }
}
