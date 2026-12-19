import { orderOffset, teamSize, restoredOffset } from "./army";
import { decodeBases } from "./base";
import * as pc from "playcanvas";
export const squads = ["Vanguard", "Strider", "Siege"];
export const roles = [
  "Fast · Close range",
  "Balanced · Mid range",
  "Heavy · Long range",
];
export const neutral = "#ffce79",
  cyan = "#54edff",
  red = "#ff5351";
export const tint = (owner: number) =>
  owner > 0 ? cyan : owner < 0 ? red : neutral;
export function decode(v: Float32Array, seat: number) {
  const player = (team: number) => {
    const i = 2 + team * 6;
    return {
      exposed: !!v[i],
      held: [16, 21, 26].filter((index) => v[index] === (team ? -1 : 1)).length,
      energy: v[i + 1],
      kind: v[i + 2],
      x: v[i + 3],
      z: v[i + 4],
      ticks: v[i + 5],
      restored: v[restoredOffset + team],
    };
  };
  return {
    tick: v[0],
    finished: !!v[1],
    you: player(seat),
    enemy: player(1 - seat),
    sites: [0, 1, 2].map((lane) => {
      const i = 14 + lane * 5,
        side = seat ? -1 : 1;
      return {
        x: v[i],
        z: v[i + 1],
        owner: v[i + 2] * side,
        progress: v[i + 3] * side,
        contested: !!v[i + 4],
        name: "ABC"[lane],
      };
    }),
    ...decodeBases(v, seat),
    orders: v.slice(
      orderOffset + teamSize * seat,
      orderOffset + teamSize * (seat + 1),
    ),
  };
}
export type Match = ReturnType<typeof decode>;
export function beacons(app: pc.Application, sites: Match["sites"]) {
  const steel = new pc.StandardMaterial();
  steel.diffuse = new pc.Color(0.13, 0.18, 0.23);
  steel.metalness = 0.68;
  steel.useMetalness = true;
  steel.gloss = 0.48;
  steel.update();
  const crystalMesh = pc.Mesh.fromGeometry(
    app.graphicsDevice,
    new pc.ConeGeometry({ capSegments: 4 }),
  );
  const towers = sites.map(({ x, z }) => {
    const light = new pc.StandardMaterial();
    const crystal = new pc.StandardMaterial();
    crystal.gloss = 0.72;
    crystal.update();
    function part(
      type: "cylinder" | "box" | "cone",
      y: number,
      r: number,
      height: number,
      mat = steel,
    ) {
      const obj = new pc.Entity();
      obj.addComponent("render", { type });
      obj.render!.material = mat;
      obj.setPosition(x, y, z);
      obj.setLocalScale(r, height, r);
      app.root.addChild(obj);
      return obj;
    }
    part("cylinder", 0.12, 3.4, 0.24);
    part("cylinder", 0.32, 2.9, 0.24);
    part("cylinder", 0.52, 2.35, 0.18);
    // Separate inlays leave the dark chassis legible at tactical zoom.
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const pillar = part("box", 0.72, 0.36, 0.95);
      pillar.setPosition(x + Math.sin(a) * 1.28, 0.72, z + Math.cos(a) * 1.28);
      pillar.setEulerAngles(0, i * 60, 0);
      const inlay = part("box", 1.21, 0.26, 0.055, light);
      inlay.setPosition(x + Math.sin(a) * 1.28, 1.21, z + Math.cos(a) * 1.28);
      inlay.setEulerAngles(0, i * 60, 0);
    }
    const core = new pc.Entity();
    app.root.addChild(core);
    // Four-sided cones make a true eight-face crystal rather than a tilted cube.
    for (const direction of [-1, 1]) {
      const facet = new pc.Entity();
      facet.addComponent("render", {
        meshInstances: [new pc.MeshInstance(crystalMesh, crystal)],
      });
      core.addChild(facet);
      facet.setLocalPosition(0, direction * 0.38, 0);
      facet.setLocalScale(1.15, 0.76, 1.15);
      facet.setLocalEulerAngles(direction < 0 ? 180 : 0, 45, 0);
    }
    const collar = new pc.Entity();
    collar.addComponent("render", { type: "cylinder" });
    collar.render!.material = steel;
    core.addChild(collar);
    collar.setLocalScale(1.23, 0.14, 1.23);
    for (let i = 0; i < 4; i++) {
      const inlay = new pc.Entity();
      inlay.addComponent("render", { type: "box" });
      inlay.render!.material = light;
      core.addChild(inlay);
      const a = (i * Math.PI) / 2;
      inlay.setLocalPosition(Math.sin(a) * 0.59, 0, Math.cos(a) * 0.59);
      inlay.setLocalScale(0.28, 0.075, 0.08);
      inlay.setLocalEulerAngles(0, i * 90, 0);
    }
    return { core, light, crystal, owner: NaN };
  });
  return (current: Match["sites"], t: number) =>
    towers.forEach((tower, i) => {
      const site = current[i];
      if (tower.owner !== site.owner) {
        tower.owner = site.owner;
        const color = new pc.Color().fromString(tint(site.owner));
        tower.light.diffuse = color;
        tower.light.emissive = color;
        tower.light.emissiveIntensity = 0.65;
        tower.light.update();
        tower.crystal.diffuse = color;
        tower.crystal.emissive = color;
        tower.crystal.update();
      }
      tower.crystal.emissiveIntensity = 0.22 + 0.06 * Math.sin(t * 2 + i);
      tower.core.setEulerAngles(0, t * 18, 0);
      tower.core.setPosition(site.x, 2.05 + 0.12 * Math.sin(t * 2 + i), site.z);
    });
}
let sound: AudioContext | undefined;
export function listen() {
  if (!window.AudioContext) return;
  sound ??= new AudioContext();
  if (sound.state === "suspended") void sound.resume();
}
export function tone(
  freq: number,
  duration = 0.12,
  finish = freq * 1.5,
  volume = 0.045,
) {
  if (!sound || sound.state !== "running") return;
  const t = sound.currentTime,
    o = sound.createOscillator(),
    g = sound.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(finish, t + duration);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  o.connect(g).connect(sound.destination);
  o.start();
  o.stop(t + duration);
}
