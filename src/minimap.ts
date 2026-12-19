import { teamSize } from "./army";
import type { Match } from "./relay";
import { cyan, red, neutral, tint } from "./relay";
import { veins } from "./base";

const SIZE = 400;
export const mapSpan = 392;
const scale = SIZE / mapSpan;
const project = (value: number) => (value + mapSpan / 2) * scale;

/** Terrain and tactical markers share the exact same world-space crop. */
export function drawMap(
  ctx: CanvasRenderingContext2D,
  map: HTMLCanvasElement,
  match: Match,
  frame: Float32Array,
  selected: Set<number>,
  corners: number[][],
  paths: number[][],
  expanded: boolean,
  mining: boolean,
): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, SIZE);
  ctx.clip();
  ctx.fillStyle = "#101f23";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(
    map,
    (map.width * 28) / 448,
    (map.height * 28) / 448,
    (map.width * mapSpan) / 448,
    (map.height * mapSpan) / 448,
    0,
    0,
    SIZE,
    SIZE,
  );
  ctx.fillStyle = "rgba(8, 27, 31, .44)";
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Dim the margin outside the actual battlefield without hiding its terrain.
  ctx.fillStyle = "rgba(3, 10, 15, .42)";
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, SIZE);
  ctx.rect(project(-180), project(-184), 360 * scale, 368 * scale);
  ctx.fill("evenodd");
  ctx.strokeStyle = "rgba(151, 208, 207, .09)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let world = -160; world <= 160; world += 40) {
    const p = project(world);
    ctx.moveTo(p, project(-184));
    ctx.lineTo(p, project(184));
    ctx.moveTo(project(-180), p);
    ctx.lineTo(project(180), p);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(151, 208, 207, .25)";
  ctx.strokeRect(project(-180), project(-184), 360 * scale, 368 * scale);

  for (const vein of veins) {
    const x = project(vein.x),
      y = project(vein.z);
    ctx.beginPath();
    if (
      match.buildings.some(
        (b) => b.kind === 1 && b.x === vein.x && b.z === vein.z,
      )
    )
      continue;
    const own = vein.z * match.buildings[0].z > 0;
    const r = vein.rich ? 8 : 6;
    if (mining && own) {
      ctx.arc(x, y, r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
    }
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.77, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r * 0.77, y);
    ctx.closePath();
    ctx.fillStyle = vein.rich ? "#ffcd51" : "#e2a4ff";
    ctx.fill();
    ctx.strokeStyle = "#182528";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  match.buildings.forEach((building, slot) => {
    if (building.kind < 0 || building.hp <= 0) return;
    const x = project(building.x),
      y = project(building.z);
    const color = slot < 7 ? cyan : red;
    const radius = building.kind === 0 ? 9 : 5;
    ctx.fillStyle = "#0b171d";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.strokeRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.fillStyle = color;
    if (building.kind === 0) {
      ctx.fillRect(x - 2, y - 5, 4, 10);
      ctx.fillRect(x - 5, y - 2, 10, 4);
      if (expanded) {
        const cy = y + Math.sign(building.z) * 23;
        ctx.fillStyle = "#08191efa";
        ctx.fillRect(x - 33, cy - 8, 66, 16);
        ctx.fillStyle = color;
        ctx.font = "bold 12px Rajdhani";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(slot === 0 ? "YOUR HQ" : "ENEMY HQ", x, cy + 1);
      }
    } else {
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  });

  for (let i = 0; i < 2 * teamSize; i++) {
    const k = i * 6;
    if (!(frame[k + 3] > 0)) continue;
    const x = project(frame[k]),
      y = project(frame[k + 1]);
    const active = i < teamSize && selected.has(i);
    ctx.beginPath();
    ctx.arc(x, y, active ? 4 : 3, 0, Math.PI * 2);
    ctx.fillStyle = active ? "#f2ffff" : i < teamSize ? cyan : red;
    ctx.fill();
    ctx.strokeStyle = "#08181d";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (active) {
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(134, 245, 255, .75)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  ctx.strokeStyle = cyan;
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 4]);
  for (const [x, z, tx, tz] of paths) {
    ctx.beginPath();
    ctx.moveTo(project(x), project(z));
    ctx.lineTo(project(tx), project(tz));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Opaque letter badges remain readable at the compact HUD display size.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 24px system-ui, sans-serif";
  for (const site of match.sites) {
    const x = project(site.x),
      y = project(site.z);
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fillStyle = "#0b1a20";
    ctx.fill();
    ctx.strokeStyle = tint(site.owner);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (site.contested) {
      ctx.beginPath();
      ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.strokeStyle = neutral;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = tint(site.owner);
    ctx.fillText(site.name, x, y + 1);
  }

  if (corners.length >= 3) {
    ctx.beginPath();
    corners.forEach(([x, z], i) => {
      if (i === 0) ctx.moveTo(project(x), project(z));
      else ctx.lineTo(project(x), project(z));
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(217, 255, 251, .035)";
    ctx.fill();
    ctx.strokeStyle = "rgba(4, 15, 20, .8)";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = "rgba(224, 255, 250, .85)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(157, 222, 220, .3)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, SIZE - 2, SIZE - 2);
  ctx.restore();
}
