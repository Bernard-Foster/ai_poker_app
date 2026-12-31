import { gzipSync, gunzipSync } from "node:zlib";
import Poker from "poker-ts/dist/facade/poker";
import BettingRound from "poker-ts/dist/lib/betting-round";
import Card from "poker-ts/dist/lib/card";
import ChipRange from "poker-ts/dist/lib/chip-range";
import CommunityCards from "poker-ts/dist/lib/community-cards";
import Dealer from "poker-ts/dist/lib/dealer";
import Deck from "poker-ts/dist/lib/deck";
import Hand from "poker-ts/dist/lib/hand";
import Player from "poker-ts/dist/lib/player";
import PotManager from "poker-ts/dist/lib/pot-manager";
import Pot from "poker-ts/dist/lib/pot";
import Round from "poker-ts/dist/lib/round";
import Table from "poker-ts/dist/lib/table";
import { shuffle } from "poker-ts/dist/util/array";
import { TournamentEngine } from "@/lib/tournament/engine";
import { tournamentRandom } from "@/lib/tournament/random";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";

type Tournament = TournamentEngine | StructuredTournamentEngine;
type Value = null | boolean | number | string | { ref: number } | { undefined: true } | { random: number };
type Node = {
  type: string;
  fields?: Array<[string, Value]>;
  entries?: Array<[Value, Value]>;
  values?: Value[];
  length?: number;
};
type Checkpoint = { version: 1; root: Value; nodes: Node[] };

// These are the exact poker-ts 1.5.0 prototypes used by a running table.
const classes = {
  TournamentEngine,
  StructuredTournamentEngine,
  Poker,
  Table,
  BettingRound,
  Card,
  ChipRange,
  CommunityCards,
  Dealer,
  Deck,
  Hand,
  Player,
  PotManager,
  Pot,
  Round,
};
const prototypes = new Map(
  Object.entries(classes).map(([name, constructor]) => [constructor.prototype, name]),
);

export function encodeTournament(tournament: Tournament): Buffer {
  const nodes: Node[] = [];
  const seen = new Map<object, number>();
  const encode = (value: unknown, owner?: object, key?: string): Value => {
    if (value === undefined) return { undefined: true };
    if (value === null || typeof value === "boolean" || typeof value === "string") return value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "function" && owner === tournament && key === "random" &&
        "state" in value && typeof value.state === "number" && Number.isInteger(value.state)) {
      return { random: value.state };
    }
    if (typeof value !== "object") throw new Error("Unsupported tournament checkpoint value.");
    const existing = seen.get(value);
    if (existing !== undefined) return { ref: existing };
    const index = nodes.length;
    seen.set(value, index);
    const prototype = Object.getPrototypeOf(value);
    const type = prototypes.get(prototype) ??
      (prototype === Object.prototype ? "Object" :
        prototype === Array.prototype ? "Array" :
          prototype === Map.prototype ? "Map" :
            prototype === Set.prototype ? "Set" : null);
    if (!type) throw new Error("Unsupported tournament checkpoint object.");
    const node: Node = { type };
    nodes.push(node);
    if (value instanceof Map) {
      node.entries = [...value].map(([keyValue, item]) => [encode(keyValue), encode(item)]);
    } else if (value instanceof Set) {
      node.values = [...value].map((item) => encode(item));
    } else {
      if (Array.isArray(value)) node.length = value.length;
      node.fields = Object.entries(value)
        .filter(([name]) => !(value instanceof Deck && name === "shuffle"))
        .map(([name, item]) => [name, encode(item, value, name)]);
    }
    return { ref: index };
  };
  const checkpoint: Checkpoint = { version: 1, root: encode(tournament), nodes };
  const json = Buffer.from(JSON.stringify(checkpoint));
  if (json.length > 100 * 1024 * 1024) throw new Error("Tournament checkpoint exceeds the restore limit.");
  return gzipSync(json);
}

export function decodeTournament(bytes: Buffer): Tournament {
  const checkpoint = JSON.parse(gunzipSync(bytes, { maxOutputLength: 100 * 1024 * 1024 }).toString()) as Checkpoint;
  if (checkpoint.version !== 1 || !Array.isArray(checkpoint.nodes)) {
    throw new Error("Unsupported tournament checkpoint version.");
  }
  const objects: object[] = checkpoint.nodes.map((node) => {
    if (node.type === "Object") return {};
    if (node.type === "Array") return new Array(node.length);
    if (node.type === "Map") return new Map();
    if (node.type === "Set") return new Set();
    if (node.type === "Deck") return Object.setPrototypeOf(new Array(node.length), Deck.prototype);
    const constructor = classes[node.type as keyof typeof classes];
    if (!constructor) throw new Error("Unsupported tournament checkpoint class.");
    return Object.create(constructor.prototype);
  });
  const decode = (value: Value): unknown => {
    if (value === null || typeof value !== "object") return value;
    if ("undefined" in value) return undefined;
    if ("random" in value && Number.isInteger(value.random)) return tournamentRandom(value.random);
    if ("ref" in value && Number.isInteger(value.ref) && value.ref >= 0 && value.ref < objects.length) {
      return objects[value.ref];
    }
    throw new Error("Invalid tournament checkpoint reference.");
  };
  checkpoint.nodes.forEach((node, index) => {
    const target = objects[index];
    if (target instanceof Map && node.entries) {
      node.entries.forEach(([key, value]) => target.set(decode(key), decode(value)));
    } else if (target instanceof Set && node.values) {
      node.values.forEach((value) => target.add(decode(value)));
    } else {
      if (!node.fields) throw new Error("Invalid tournament checkpoint fields.");
      node.fields.forEach(([key, value]) => {
        Object.defineProperty(target, key, {
          value: decode(value), enumerable: true, writable: true, configurable: true,
        });
      });
      if (target instanceof Deck) {
        Object.defineProperty(target, "shuffle", { value: shuffle.bind(null, target) });
      }
    }
  });
  const result = decode(checkpoint.root);
  if (!(result instanceof TournamentEngine) && !(result instanceof StructuredTournamentEngine)) {
    throw new Error("Invalid tournament checkpoint root.");
  }
  return result;
}
