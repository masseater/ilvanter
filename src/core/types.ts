import type { RngState } from "./rng.ts";

export type Slot = "core" | "legs" | "armL" | "armR" | "back";
export const SLOTS: readonly Slot[] = ["core", "legs", "armL", "armR", "back"];
export const SLOT_NAME: Record<Slot, string> = { core: "胴", legs: "脚", armL: "左腕", armR: "右腕", back: "背" };
export const AIM_PENALTY: Record<Slot, number> = { core: 0, legs: 10, armL: 15, armR: 15, back: 20 };

export type WeaponDef = {
  name: string;
  dmg: number;
  min: number;
  max: number;
  acc: number;
  falloffFrom: number;
  falloff: number;
  heavy?: boolean;
  melee?: boolean;
  pull?: boolean;
};

export type PartDef = {
  id: string;
  name: string;
  slot: Slot;
  armor: number;
  weight: number;
  value: number;
  weapon?: WeaponDef;
  mp?: number;
  carry?: number;
  shield?: boolean;
  tideSight?: number;
  tideCall?: boolean;
  tidePull?: number;
  rally?: boolean;
  salvageable: boolean;
  desc: string;
};

export type PilotTrait = "lead" | "scavenger" | "swift" | "mender" | "sturdy" | "marksman" | "steady";

export type Pilot = {
  id: string;
  name: string;
  aim: number;
  traits: PilotTrait[];
  xp: number;
  rank: number;
  injury: number;
  alive: boolean;
  avatar?: boolean;
};

export type AiKind = "raider" | "beast" | "keeper" | "boss" | "guard" | "chief" | "porter" | "sniper";

export type Terrain = "plain" | "scrub" | "rubble" | "rock" | "pillar" | "water" | "deck" | "deep" | "gate";

export type PartState = { def: string; hp: number; uid?: string };

export type Cargo = (
  | { kind: "part"; def: string; hp: number; uid?: string }
  | { kind: "supply"; what: "provisions" | "scrap"; amount: number }
  | { kind: "relic"; id: string }
  | { kind: "person"; id: string; name: string }
  | { kind: "pilot"; pilotId: string }
) & { tag?: string };

export type Unit = {
  id: string;
  name: string;
  side: "ally" | "enemy";
  x: number;
  y: number;
  parts: Partial<Record<Slot, PartState>>;
  pilotId?: string;
  ai?: AiKind;
  ap: number;
  moved: boolean;
  overwatch: boolean;
  cargo: Cargo[];
  state: "active" | "down" | "out" | "stone" | "carried";
  foot?: boolean;
  facing: number;
  frameId?: string;
  kills: number;
  born?: number;
  aim?: string;
  fired?: number;
  loot?: string;
  want?: string;
  routed?: boolean;
  raised?: number;
  rings?: number;
  frenzy?: boolean;
  reeling?: number;
  home?: { x: number; y: number };
};

export type Pickup = {
  id: string;
  key?: string;
  x: number;
  y: number;
  label: string;
  items: Cargo[];
};

export type MissionDef = {
  id: string;
  name: string;
  place: string;
  map: string[];
  height?: string[];
  extract: "west" | { x: number; y: number }[];
  tide: { start: number; every: number; delay: number; rowJitter: number[]; lag?: number; haste?: number; cause?: string };
  allyStart: { x: number; y: number }[];
  enemies: { x: number; y: number; type: string; want?: string }[];
  reinforcements?: { turn: number; x: number; y: number; type: string }[];
  pickups: { x: number; y: number; label: string; items: Cargo[]; id?: string }[];
  objective: string;
  requiredCargo?: string;
  intro?: string;
  outro?: string;
  turnLimit: number;
  music: string;
};

export type EnemyDef = {
  id: string;
  name: string;
  ai: AiKind;
  parts: Partial<Record<Slot, string>>;
  aim: number;
  drops?: Cargo[];
};

export type TideState = {
  start: number;
  acc: number;
  rate: number;
  surge?: number;
  lag?: number;
  delay: number;
  jitter: number[];
  extra: number[];
  front: number[];
  pending: { rows: number[]; amount: number; turn: number } | null;
  lastCall: number;
  flood?: number;
  lastWall: number;
};

export type LogEntry = { turn: number; text: string; tone?: "hit" | "miss" | "warn" | "info" | "stone" };

export type BattleEvent =
  | { t: "move"; unit: string; path: { x: number; y: number }[] }
  | {
      t: "shot";
      unit: string;
      target: string;
      slot: Slot;
      hit: boolean;
      dmg: number;
      redirected?: Slot;
      weapon: string;
      destroyed: Slot[];
      downed: boolean;
      melee: boolean;
    }
  | { t: "pickup"; unit: string; pickup: string }
  | { t: "drop"; unit: string; pickup: string }
  | { t: "extract"; unit: string }
  | { t: "stone"; unit: string }
  | { t: "tide"; before: number[]; after: number[] }
  | { t: "call"; rows: number[] }
  | { t: "wall"; cells: { x: number; y: number }[] }
  | { t: "gate"; unit?: string; cells: { x: number; y: number }[]; dmg: number; fell: boolean }
  | { t: "spawn"; unit: string }
  | { t: "phase"; phase: Phase }
  | { t: "overwatch"; unit: string }
  | { t: "mend"; unit: string; target: string; slot: Slot; amount: number }
  | { t: "pull"; unit: string; pickup: string }
  | { t: "carry"; unit: string; target: string }
  | { t: "eject"; unit: string };

export type Phase = "ally" | "enemy" | "ended";

export type Snapshot = { units: Unit[]; pickups: Pickup[]; front: number[]; terrain: Terrain[] };
export type BattleEventSnap = BattleEvent & { snap: Snapshot };

export type Battle = {
  mission: string;
  w: number;
  h: number;
  terrain: Terrain[];
  height: number[];
  pillarHp: number[];
  gate?: number[];
  gateFell?: Record<number, number>;
  gateHit?: number;
  gateHp?: number;
  rev?: number;
  extract: boolean[];
  units: Unit[];
  pickups: Pickup[];
  tide: TideState;
  turn: number;
  phase: Phase;
  rng: RngState;
  log: LogEntry[];
  events: BattleEventSnap[];
  seq: number;
  pilots: Record<string, Pilot>;
  difficulty: Difficulty;
  result: null | "escaped" | "wiped" | "leaderLost";
  peopleLost?: string[];
  incoming: { turn: number; x: number; y: number; type: string }[];
  ringLimit?: number;
  tideGap?: number;
  rested?: boolean;
  stats: { shots: number; hits: number; actions: number; enemyTurns?: number; quietTurns?: number };
};

export type Difficulty = "easy" | "normal" | "hard";
