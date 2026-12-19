import {
  baseOffset,
  baseSize,
  buildingOffset,
  teamSize,
  upgradeOffset,
} from "./army";
import { obstacles } from "./pkg/synfall";

export type Building = {
  kind: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  ticks: number;
  target: number;
};
export const veins = [1, -1].flatMap((side) =>
  [1, -1].flatMap((dir) => [
    { x: 15 * dir, z: 133 * side, rich: false },
    { x: 60 * dir, z: 101 * side, rich: false },
    { x: 135 * dir, z: 116 * side, rich: false },
    { x: 104 * dir, z: 36 * side, rich: true },
    { x: 38 * dir, z: 28 * side, rich: true },
  ]),
);
export const names = ["Command HQ", "Extractor", "Factory", "Sentry"];
export function decodeBases(v: Float32Array, seat: number) {
  const offset = baseOffset + baseSize * seat;
  const buildings: Building[] = Array.from({ length: 14 }, (_, slot) => {
    const team = (seat + Math.floor(slot / 7)) % 2;
    const start =
      baseOffset + baseSize * team + buildingOffset + (slot % 7) * 7;
    let [kind, x, z, hp, maxHp, ticks, target] = v.subarray(start, start + 7);
    if (seat && target >= 0) target = (target + teamSize) % (2 * teamSize);
    return { kind, x, z, hp, maxHp, ticks, target };
  });
  return {
    buildings,
    base: {
      ore: v[offset],
      income: v[offset + 1],
      remaining: v[offset + 2],
      queue: Array.from(v.subarray(offset + 4, offset + 4 + v[offset + 3])),
      armor: !!v[upgradeOffset + seat * 2],
      weapons: !!v[upgradeOffset + 1 + seat * 2],
    },
  };
}
// WASM initializes after this module loads.
let rocks: Float32Array | undefined;
function overlapsRock(x: number, z: number) {
  rocks ??= obstacles();
  for (let i = 0; i < rocks.length; i += 3) {
    if (Math.hypot(x - rocks[i], z - rocks[i + 1]) < rocks[i + 2] + 2.3)
      return true;
  }
  return false;
}

export function placement(
  kind: number,
  x: number,
  z: number,
  buildings: Building[],
) {
  const sign = Math.sign(buildings[0].z);
  const distance = (b: { x: number; z: number }) =>
    Math.hypot(b.x - x, b.z - z);
  const vein = veins.find((v) => v.z * sign > 0 && distance(v) <= 4);
  if (kind === 1 && vein) {
    x = vein.x;
    z = vein.z;
  }
  const own = buildings.slice(0, 7);
  const valid =
    own.some((b) => b.kind < 0) &&
    own.filter((b) => b.kind === kind).length < [1, 5, 1, 3][kind] &&
    !overlapsRock(x, z) &&
    buildings.every((b) => b.kind < 0 || distance(b) >= 5) &&
    (kind === 1
      ? !!vein
      : Math.abs(x) <= 170 && z * sign >= 6 && z * sign <= 174 && !vein);
  return { kind, x, z, valid };
}
