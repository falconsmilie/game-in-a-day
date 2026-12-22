import { balance } from './balance';
import { CRYSTAL_KINDS, kindIndex } from './crystals';
import { createRng, nextFloat, type Rng } from './rng';
import { baseStats, type RunStats } from './stats';

/** Crystal slots. Above the largest field cap the upgrades can reach (52), with headroom. */
export const MAX_CRYSTALS = 64;
/** Hard cap on loose shard pieces (SPEC section 13). Overflow is banked at once. */
export const MAX_PIECES = 400;
/** Events kept per step. More than a worst-case step produces; extras are dropped. */
export const MAX_EVENTS = 1024;
const MIN_PULSE_INTERVAL = 0.02;
const GILDED = kindIndex('gilded');
const CORE = kindIndex('core');

export interface Crystal {
  active: boolean;
  /** Unique within the run; lets the view tell a reused slot from the same crystal. */
  id: number;
  /** Index into CRYSTAL_KINDS. */
  kind: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** Seconds since spawn, for the scale-in. */
  age: number;
}

export interface Piece {
  active: boolean;
  x: number;
  y: number;
  /** Scatter velocity at spawn. */
  vx: number;
  vy: number;
  /** Speed toward the cursor while magnetised. */
  speed: number;
  value: number;
  age: number;
}

/** The only input a run takes: the pointer position in canvas coordinates. */
export interface RunInput {
  x: number;
  y: number;
}

export const EventType = {
  /** A crystal appeared. slot, kind, x, y. */
  Spawn: 0,
  /** The pulse fired. x, y, value = radius, count = crystals hit, crit = a giant pulse. */
  Pulse: 1,
  /** A crystal took damage. slot, kind, x, y, value = damage, crit. */
  Hit: 2,
  /** A crystal shattered. slot, kind, x, y, value = shards dropped, count = combo. */
  Shatter: 3,
  /** A Volatile blast went off. kind, x, y, value = radius. */
  Blast: 4,
  /** A shard piece reached the cursor. x, y, value. */
  Collect: 5,
  /** The combo passed a multiple of 10. count = combo. */
  ComboMilestone: 6,
  /** Entered the warning stretch, then once per second. count = whole seconds left. */
  TimeWarning: 7,
  /** The run ended. value = shards credited by the sweep, count = pieces swept. */
  TimeUp: 8,
  /** A Chain Lightning arc struck a crystal. slot, kind, x, y, value = damage, crit. */
  Arc: 9,
  /** A drone hit a crystal. slot, kind, x, y, value = damage, count = drone index, crit. */
  DroneHit: 10,
  /** A shatter sent out a Shockwave. kind, x, y, value = radius. */
  Shock: 11,
  /** A crystal ran out of time and vanished with no drop. slot, kind, x, y. */
  Expire: 12,
  /** A Gilded shatter added time to the run. x, y, value = seconds added. */
  Overtime: 13,
  /** The Core broke. The run ends in the same step. slot, kind, x, y. */
  CoreBreak: 14,
} as const;

export type EventType = (typeof EventType)[keyof typeof EventType];

/** One flat shape for every event so the buffer can be reused without allocating. */
export interface RunEvent {
  type: EventType;
  slot: number;
  kind: number;
  x: number;
  y: number;
  value: number;
  count: number;
  crit: boolean;
}

export interface RunEvents {
  count: number;
  items: RunEvent[];
}

export interface RunState {
  seed: number;
  rng: Rng;
  stats: RunStats;

  /** Game seconds left on the timer. */
  timeLeft: number;
  /** Game seconds played. */
  elapsed: number;
  ended: boolean;

  cursorX: number;
  cursorY: number;

  pulseTimer: number;
  pulseCount: number;
  droneTimer: number;
  /** Index of the drone that fires next; the drones take turns. */
  droneNext: number;
  /** Seconds Overtime has added to this run so far. */
  overtimeAdded: number;
  /** Fractional spawns owed. */
  spawnTimer: number;

  combo: number;
  bestCombo: number;
  /** Seconds since the last shatter. */
  comboTimer: number;

  /** Run total. Fractions are kept; floor for display and when banking. */
  shards: number;
  shattered: number;
  piecesCollected: number;
  /** Shards credited by the time-up sweep. */
  sweptShards: number;
  /** Game time of the first shatter, or -1. */
  firstShatterAt: number;

  crystals: Crystal[];
  /** Every live crystal, the Core included. */
  crystalCount: number;
  /** Slot of the Core, or -1 in a run without one. */
  coreSlot: number;
  coreBroken: boolean;
  nextCrystalId: number;

  pieces: Piece[];
  pieceCount: number;

  /** Per slot: 1 when the current pulse or one of its arcs has already struck the crystal. */
  struck: Uint8Array;

  /** Slots waiting to shatter. A queue, so cascades never recurse. */
  cascade: Int16Array;
  cascadeHead: number;
  cascadeTail: number;

  events: RunEvents;
  /** Receives events once the buffer is full, so emitters never branch on null. */
  eventSink: RunEvent;
}

function blankEvent(): RunEvent {
  return { type: EventType.Spawn, slot: -1, kind: -1, x: 0, y: 0, value: 0, count: 0, crit: false };
}

/** A new run with the field filled to its cap. */
export function createRun(seed: number, stats: RunStats = baseStats()): RunState {
  const crystals: Crystal[] = [];
  for (let i = 0; i < MAX_CRYSTALS; i++) {
    crystals.push({
      active: false,
      id: 0,
      kind: 0,
      x: 0,
      y: 0,
      radius: 0,
      hp: 0,
      maxHp: 0,
      age: 0,
    });
  }
  const pieces: Piece[] = [];
  for (let i = 0; i < MAX_PIECES; i++) {
    pieces.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, speed: 0, value: 0, age: 0 });
  }
  const items: RunEvent[] = [];
  for (let i = 0; i < MAX_EVENTS; i++) items.push(blankEvent());

  const state: RunState = {
    seed,
    rng: createRng(seed),
    stats,
    timeLeft: stats.runSeconds,
    elapsed: 0,
    ended: false,
    cursorX: balance.field.width / 2,
    cursorY: (balance.field.hudHeight + balance.field.height) / 2,
    pulseTimer: 0,
    pulseCount: 0,
    droneTimer: 0,
    droneNext: 0,
    overtimeAdded: 0,
    spawnTimer: 0,
    combo: 0,
    bestCombo: 0,
    comboTimer: 0,
    shards: 0,
    shattered: 0,
    piecesCollected: 0,
    sweptShards: 0,
    firstShatterAt: -1,
    crystals,
    crystalCount: 0,
    coreSlot: -1,
    coreBroken: false,
    nextCrystalId: 1,
    pieces,
    pieceCount: 0,
    struck: new Uint8Array(MAX_CRYSTALS),
    cascade: new Int16Array(MAX_CRYSTALS),
    cascadeHead: 0,
    cascadeTail: 0,
    events: { count: 0, items },
    eventSink: blankEvent(),
  };

  // The Core goes in first, so the fill keeps its distance from it.
  if (stats.hasCore && CORE >= 0) {
    const field = balance.field;
    state.coreSlot = placeCrystal(
      state,
      CORE,
      field.width / 2,
      (field.hudHeight + field.height) / 2,
    );
  }

  // A crowded field can reject a position, so allow a few passes to reach the cap.
  const cap = fieldCap(state);
  for (let i = 0; i < cap * 4 && fieldCount(state) < cap; i++) trySpawn(state);
  // The initial fill is not part of any step.
  state.events.count = 0;
  return state;
}

function fieldCap(state: RunState): number {
  return Math.min(Math.floor(state.stats.fieldCap), MAX_CRYSTALS);
}

/** Crystals that count toward the field cap: every live one except the Core. */
export function fieldCount(state: RunState): number {
  const coreAlive = state.coreSlot >= 0 && !state.coreBroken;
  return state.crystalCount - (coreAlive ? 1 : 0);
}

/** How much of the Core's HP this run has removed, from 0 to 1. 0 in a run with no Core. */
export function coreProgress(state: RunState): number {
  if (state.coreSlot < 0) return 0;
  if (state.coreBroken) return 1;
  const core = state.crystals[state.coreSlot];
  return Math.min(1, Math.max(0, 1 - core.hp / core.maxHp));
}

/** Combo multiplier applied to drops: 1 + step x combo, capped. */
export function comboMultiplier(state: RunState): number {
  return Math.min(1 + balance.combo.step * state.combo, state.stats.comboMaxMult);
}

/** Number of pieces a crystal worth `shards` breaks into. */
export function pieceCountFor(shards: number): number {
  const n = Math.ceil(Math.log2(shards + 1));
  return Math.max(1, Math.min(balance.shards.maxPiecesPerDrop, n));
}

/** Ends the run on the next step, as if the timer had run out. */
export function expireTimer(state: RunState): void {
  state.timeLeft = 0;
}

/** Removes every crystal and loose piece without paying anything out. For tests and debug. */
export function clearField(state: RunState): void {
  for (let i = 0; i < MAX_CRYSTALS; i++) state.crystals[i].active = false;
  for (let i = 0; i < MAX_PIECES; i++) state.pieces[i].active = false;
  state.crystalCount = 0;
  state.coreSlot = -1;
  state.pieceCount = 0;
}

/**
 * Puts a crystal at an exact position, skipping the spacing rule. Returns its slot, or -1
 * when every slot is taken.
 */
export function placeCrystal(state: RunState, kind: number, x: number, y: number): number {
  const crystals = state.crystals;
  for (let slot = 0; slot < MAX_CRYSTALS; slot++) {
    const c = crystals[slot];
    if (c.active) continue;
    const def = CRYSTAL_KINDS[kind];
    c.active = true;
    c.id = state.nextCrystalId++;
    c.kind = kind;
    c.x = x;
    c.y = y;
    c.radius = def.radius;
    c.hp = def.hp;
    c.maxHp = def.hp;
    c.age = 0;
    state.crystalCount++;
    emit(state, EventType.Spawn, slot, kind, x, y, 0, 0, false);
    return slot;
  }
  return -1;
}

/**
 * Puts one resting piece at an exact position, past its scatter, so the magnet rules apply
 * at once. Returns false when every slot is taken. For tests and debug.
 */
export function placePiece(state: RunState, x: number, y: number, value: number): boolean {
  const pieces = state.pieces;
  for (let i = 0; i < MAX_PIECES; i++) {
    const p = pieces[i];
    if (p.active) continue;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.speed = 0;
    p.value = value;
    p.age = balance.shards.scatterSeconds;
    state.pieceCount++;
    return true;
  }
  return false;
}

function emit(
  state: RunState,
  type: EventType,
  slot: number,
  kind: number,
  x: number,
  y: number,
  value: number,
  count: number,
  crit: boolean,
): RunEvent {
  const events = state.events;
  const e = events.count < MAX_EVENTS ? events.items[events.count++] : state.eventSink;
  e.type = type;
  e.slot = slot;
  e.kind = kind;
  e.x = x;
  e.y = y;
  e.value = value;
  e.count = count;
  e.crit = crit;
  return e;
}

function pickKind(state: RunState): number {
  const weights = state.stats.spawnWeights;
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  let roll = nextFloat(state.rng) * total;
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return i;
  }
  return 0;
}

function isClear(state: RunState, x: number, y: number, radius: number): boolean {
  const crystals = state.crystals;
  const spacing = balance.spawn.spacing;
  for (let i = 0; i < MAX_CRYSTALS; i++) {
    const c = crystals[i];
    if (!c.active) continue;
    const dx = c.x - x;
    const dy = c.y - y;
    let gap = c.radius + radius + spacing;
    // Nothing spawns with any part of it inside the Core's clearance.
    if (c.kind === CORE) gap = Math.max(gap, balance.core.clearance + radius);
    if (dx * dx + dy * dy < gap * gap) return false;
  }
  return true;
}

/** One spawn attempt: pick a kind, try a few positions, give up if none is clear. */
function trySpawn(state: RunState): boolean {
  if (state.crystalCount >= MAX_CRYSTALS) return false;
  // The Gilded roll comes first; only a failed roll picks a kind by weight.
  const chance = state.stats.gildedChance;
  const gilded = GILDED >= 0 && chance > 0 && nextFloat(state.rng) < chance;
  const kind = gilded ? GILDED : pickKind(state);
  const radius = CRYSTAL_KINDS[kind].radius;
  const field = balance.field;
  const inset = field.margin + radius;
  const minX = inset;
  const minY = field.hudHeight + inset;
  const spanX = field.width - inset - minX;
  const spanY = field.height - inset - minY;
  const tries = balance.spawn.tries;
  for (let t = 0; t < tries; t++) {
    const x = minX + nextFloat(state.rng) * spanX;
    const y = minY + nextFloat(state.rng) * spanY;
    if (isClear(state, x, y, radius)) {
      placeCrystal(state, kind, x, y);
      return true;
    }
  }
  return false;
}

function updateSpawning(state: RunState, dt: number): void {
  const cap = fieldCap(state);
  const count = fieldCount(state);
  if (count >= cap) return;
  const spawn = balance.spawn;
  const low = count < cap * spawn.lowFieldFraction;
  state.spawnTimer += state.stats.spawnRate * (low ? spawn.lowFieldRateMult : 1) * dt;
  while (state.spawnTimer >= 1) {
    state.spawnTimer -= 1;
    if (fieldCount(state) < cap) trySpawn(state);
  }
}

/** Applies damage to a live crystal and queues it to shatter when its HP runs out. */
function damageCrystal(state: RunState, slot: number, damage: number, crit: boolean): void {
  const c = state.crystals[slot];
  c.hp -= damage;
  emit(state, EventType.Hit, slot, c.kind, c.x, c.y, damage, 0, crit);
  if (c.hp <= 0) {
    // hp <= 0 marks the crystal as queued, so it can never be queued or damaged twice.
    c.hp = 0;
    state.cascade[state.cascadeTail++] = slot;
  }
}

function rollCrit(state: RunState): boolean {
  const chance = state.stats.critChance;
  return chance > 0 && nextFloat(state.rng) < chance;
}

function firePulse(state: RunState): void {
  const stats = state.stats;
  const px = state.cursorX;
  const py = state.cursorY;
  state.pulseCount++;
  const giant = stats.giantEvery > 0 && state.pulseCount % stats.giantEvery === 0;
  const radius = stats.pulseRadius * (giant ? balance.giant.radiusMult : 1);
  const damage = stats.pulseDamage * (giant ? balance.giant.damageMult : 1);
  const crystals = state.crystals;
  const struck = state.struck;
  const pulse = emit(state, EventType.Pulse, -1, -1, px, py, radius, 0, giant);
  let hits = 0;
  for (let slot = 0; slot < MAX_CRYSTALS; slot++) {
    struck[slot] = 0;
    const c = crystals[slot];
    if (!c.active || c.hp <= 0) continue;
    const dx = c.x - px;
    const dy = c.y - py;
    const reach = radius + c.radius;
    if (dx * dx + dy * dy > reach * reach) continue;
    struck[slot] = 1;
    const crit = rollCrit(state);
    damageCrystal(state, slot, damage * (crit ? stats.critMult : 1), crit);
    hits++;
  }
  pulse.count = hits;
  if (hits > 0 && stats.chainArcs > 0) fireArcs(state, damage);
  resolveCascade(state);
}

/**
 * The live crystal nearest the cursor, measured to its edge, that overlaps a circle of
 * `range` around the cursor. Crystals marked in `struck` are skipped when `skipStruck` is
 * set. Returns its slot, or -1. On a tie the lower slot wins.
 */
function nearestCrystal(state: RunState, range: number, skipStruck: boolean): number {
  const crystals = state.crystals;
  const struck = state.struck;
  const px = state.cursorX;
  const py = state.cursorY;
  let best = -1;
  let bestGap = range;
  for (let slot = 0; slot < MAX_CRYSTALS; slot++) {
    const c = crystals[slot];
    if (!c.active || c.hp <= 0) continue;
    if (skipStruck && struck[slot] === 1) continue;
    const dx = c.x - px;
    const dy = c.y - py;
    const gap = Math.sqrt(dx * dx + dy * dy) - c.radius;
    if (gap > bestGap || (gap === bestGap && best >= 0)) continue;
    bestGap = gap;
    best = slot;
  }
  return best;
}

/**
 * Chain Lightning: one arc per level, each to the nearest crystal the pulse did not reach.
 * Every arc strikes a different crystal.
 */
function fireArcs(state: RunState, pulseDamage: number): void {
  const stats = state.stats;
  const base = pulseDamage * balance.chain.damageMult;
  for (let n = 0; n < stats.chainArcs; n++) {
    const slot = nearestCrystal(state, balance.chain.range, true);
    if (slot < 0) return;
    state.struck[slot] = 1;
    const c = state.crystals[slot];
    const crit = rollCrit(state);
    const damage = base * (crit ? stats.critMult : 1);
    emit(state, EventType.Arc, slot, c.kind, c.x, c.y, damage, n, crit);
    damageCrystal(state, slot, damage, crit);
  }
}

/** The drones take turns, so each one fires once per drone interval. */
function updateDrones(state: RunState, dt: number): void {
  const stats = state.stats;
  const drones = Math.floor(stats.drones);
  if (drones <= 0) return;
  const gap = Math.max(balance.drones.interval / drones, MIN_PULSE_INTERVAL);
  state.droneTimer += dt;
  while (state.droneTimer >= gap) {
    state.droneTimer -= gap;
    const index = state.droneNext % drones;
    state.droneNext = (index + 1) % drones;
    const slot = nearestCrystal(state, balance.drones.range, false);
    if (slot < 0) continue;
    const c = state.crystals[slot];
    const crit = rollCrit(state);
    const damage = stats.pulseDamage * balance.drones.damageMult * (crit ? stats.critMult : 1);
    emit(state, EventType.DroneHit, slot, c.kind, c.x, c.y, damage, index, crit);
    damageCrystal(state, slot, damage, crit);
    resolveCascade(state);
  }
}

function resolveCascade(state: RunState): void {
  while (state.cascadeHead < state.cascadeTail) {
    shatter(state, state.cascade[state.cascadeHead++]);
  }
  state.cascadeHead = 0;
  state.cascadeTail = 0;
}

function shatter(state: RunState, slot: number): void {
  const c = state.crystals[slot];
  const def = CRYSTAL_KINDS[c.kind];
  c.active = false;
  state.crystalCount--;
  if (c.kind === CORE) {
    // The Core is the goal, not a crystal to farm: no drop, no combo, and the run is over.
    state.coreBroken = true;
    emit(state, EventType.CoreBreak, slot, c.kind, c.x, c.y, 0, 0, false);
    return;
  }
  state.shattered++;
  if (state.firstShatterAt < 0) state.firstShatterAt = state.elapsed;

  // The shatter counts toward its own combo, so the drop is paid at the multiplier shown.
  state.combo++;
  state.comboTimer = 0;
  if (state.combo > state.bestCombo) state.bestCombo = state.combo;

  const value = def.shards * state.stats.shardValueMult * comboMultiplier(state);
  dropPieces(state, c.x, c.y, def.shards, value);
  emit(state, EventType.Shatter, slot, c.kind, c.x, c.y, value, state.combo, false);
  if (state.combo % 10 === 0) {
    emit(state, EventType.ComboMilestone, -1, -1, c.x, c.y, 0, state.combo, false);
  }

  const stats = state.stats;
  if (c.kind === GILDED && state.overtimeAdded < stats.overtimeMax) {
    const seconds = Math.min(
      balance.upgrades.overtimeSeconds,
      stats.overtimeMax - state.overtimeAdded,
    );
    state.overtimeAdded += seconds;
    state.timeLeft += seconds;
    emit(state, EventType.Overtime, slot, c.kind, c.x, c.y, seconds, 0, false);
  }

  if (def.blastRadius > 0) {
    emit(state, EventType.Blast, slot, c.kind, c.x, c.y, def.blastRadius, 0, false);
    const damage = def.blastDamageMult * stats.blastMult * stats.pulseDamage;
    areaDamage(state, c.x, c.y, def.blastRadius, damage);
  }
  if (stats.shockDamage > 0) {
    const radius = balance.shock.radius;
    emit(state, EventType.Shock, slot, c.kind, c.x, c.y, radius, 0, false);
    areaDamage(state, c.x, c.y, radius, c.maxHp * stats.shockDamage);
  }
}

/**
 * Blast and Shockwave damage: hits every live crystal whose circle overlaps the circle,
 * the same test as the pulse. It never crits.
 */
function areaDamage(state: RunState, x: number, y: number, radius: number, damage: number): void {
  const crystals = state.crystals;
  for (let other = 0; other < MAX_CRYSTALS; other++) {
    const o = crystals[other];
    // Only pulses, arcs and drones can hurt the Core.
    if (!o.active || o.hp <= 0 || o.kind === CORE) continue;
    const dx = o.x - x;
    const dy = o.y - y;
    const reach = radius + o.radius;
    if (dx * dx + dy * dy > reach * reach) continue;
    damageCrystal(state, other, damage, false);
  }
}

function dropPieces(state: RunState, x: number, y: number, shards: number, value: number): void {
  const count = pieceCountFor(shards);
  const share = value / count;
  const pieces = state.pieces;
  const tuning = balance.shards;
  let search = 0;
  for (let n = 0; n < count; n++) {
    while (search < MAX_PIECES && pieces[search].active) search++;
    if (search >= MAX_PIECES) {
      // Piece cap reached: bank the share at once instead of dropping it.
      state.shards += share;
      continue;
    }
    const p = pieces[search];
    const angle = nextFloat(state.rng) * Math.PI * 2;
    const speed =
      tuning.scatterSpeedMin +
      nextFloat(state.rng) * (tuning.scatterSpeedMax - tuning.scatterSpeedMin);
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed;
    p.speed = 0;
    p.value = share;
    p.age = 0;
    state.pieceCount++;
  }
}

function collect(state: RunState, p: Piece): void {
  p.active = false;
  state.pieceCount--;
  state.piecesCollected++;
  state.shards += p.value;
  emit(state, EventType.Collect, -1, -1, p.x, p.y, p.value, 0, false);
}

function updatePieces(state: RunState, dt: number): void {
  if (state.pieceCount === 0) return;
  const tuning = balance.shards;
  const field = balance.field;
  const cx = state.cursorX;
  const cy = state.cursorY;
  const collectRadius = tuning.collectRadius;
  const collectSq = collectRadius * collectRadius;
  const magnetSq = state.stats.magnetRadius * state.stats.magnetRadius;
  const pieces = state.pieces;
  for (let i = 0; i < MAX_PIECES; i++) {
    const p = pieces[i];
    if (!p.active) continue;
    p.age += dt;

    if (p.age < tuning.scatterSeconds) {
      // Scatter: fly out and slow to rest. Not collectable yet, so the burst is visible.
      const k = 1 - p.age / tuning.scatterSeconds;
      p.x = Math.min(field.width, Math.max(0, p.x + p.vx * k * dt));
      p.y = Math.min(field.height, Math.max(field.hudHeight, p.y + p.vy * k * dt));
      continue;
    }

    const dx = cx - p.x;
    const dy = cy - p.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= collectSq) {
      collect(state, p);
      continue;
    }
    if (distSq > magnetSq) {
      p.speed = 0;
      continue;
    }
    p.speed = Math.min(p.speed + tuning.magnetAccel * dt, tuning.magnetMaxSpeed);
    const dist = Math.sqrt(distSq);
    const move = p.speed * dt;
    if (move >= dist - collectRadius) {
      collect(state, p);
      continue;
    }
    p.x += (dx / dist) * move;
    p.y += (dy / dist) * move;
  }
}

/**
 * Time-up, or the Core broke: every loose piece is swept up at a reduced share and the
 * run is over.
 */
function finishRun(state: RunState): void {
  const pieces = state.pieces;
  const share = balance.run.sweepShare;
  let swept = 0;
  let count = 0;
  for (let i = 0; i < MAX_PIECES; i++) {
    const p = pieces[i];
    if (!p.active) continue;
    swept += p.value * share;
    count++;
    p.active = false;
  }
  state.pieceCount = 0;
  state.shards += swept;
  state.sweptShards = swept;
  // A broken Core stops the clock where it was; the time left is part of the result.
  if (!state.coreBroken) state.timeLeft = 0;
  state.ended = true;
  emit(state, EventType.TimeUp, -1, -1, state.cursorX, state.cursorY, swept, count, false);
}

/**
 * Advances the run by `dtSeconds` of real time with the pointer at `input`. Mutates the
 * state and returns the events of this step. The returned buffer is reused by the next
 * call, so read it before stepping again.
 */
export function step(state: RunState, dtSeconds: number, input: RunInput): RunEvents {
  const events = state.events;
  events.count = 0;
  if (state.ended || !(dtSeconds > 0)) return events;

  state.cursorX = input.x;
  state.cursorY = input.y;

  const rules = balance.run;
  const before = state.timeLeft;
  const scale = before <= rules.finalSlowSeconds ? rules.finalSlowScale : 1;
  const dt = Math.min(dtSeconds * scale, before);
  state.timeLeft = before - dt;
  state.elapsed += dt;

  const secondsLeft = Math.ceil(state.timeLeft);
  if (secondsLeft >= 1 && secondsLeft <= rules.warningSeconds && secondsLeft < Math.ceil(before)) {
    emit(state, EventType.TimeWarning, -1, -1, 0, 0, 0, secondsLeft, false);
  }

  const crystals = state.crystals;
  for (let i = 0; i < MAX_CRYSTALS; i++) {
    const c = crystals[i];
    if (!c.active) continue;
    c.age += dt;
    const lifetime = CRYSTAL_KINDS[c.kind].lifetime;
    if (lifetime > 0 && c.age >= lifetime) {
      // Out of time: it vanishes with no drop and does not count as a shatter.
      c.active = false;
      state.crystalCount--;
      emit(state, EventType.Expire, i, c.kind, c.x, c.y, 0, 0, false);
    }
  }
  updateSpawning(state, dt);

  // Floor the interval so a bad tuning value can never spin this loop forever.
  const interval = Math.max(state.stats.pulseInterval, MIN_PULSE_INTERVAL);
  state.pulseTimer += dt;
  while (state.pulseTimer >= interval) {
    state.pulseTimer -= interval;
    firePulse(state);
  }
  updateDrones(state, dt);

  if (state.combo > 0) {
    state.comboTimer += dt;
    if (state.comboTimer >= state.stats.comboWindow) {
      state.combo = 0;
      state.comboTimer = 0;
    }
  }

  updatePieces(state, dt);

  if (state.timeLeft <= 0 || state.coreBroken) finishRun(state);
  return events;
}
