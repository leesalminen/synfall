import { veins } from "./base";
import { forest } from "./forest";
import { obstacles } from "./pkg/synfall";
import * as pc from "playcanvas";

const span = 448;
const size = 4096;
const tau = Math.PI * 2;
type Point = [number, number, number];

export function world(app: pc.Application) {
  let seed = 72;
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / span, size / span);
  ctx.lineJoin = ctx.lineCap = "round";

  // The painted map also drives the minimap. Keep the material weights
  // separate, with red for gravel and green for bare water and decks.
  const weights = document.createElement("canvas");
  weights.width = weights.height = 1024;
  const mask = weights.getContext("2d", { alpha: false })!;
  mask.translate(weights.width / 2, weights.height / 2);
  mask.scale(weights.width / span, weights.height / span);

  function stain(x: number, z: number, r: number, color: string) {
    const g = ctx.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
  }

  // Interpolate small colour fields. Broad wet hollows and sunny patches
  // break up the meadow without a CPU pass over the full-size texture.
  const tile = document.createElement("canvas");
  const brush = tile.getContext("2d")!;
  function field(n: number, palette: number[][]) {
    tile.width = tile.height = n;
    const img = brush.createImageData(n, n);
    for (let i = 0; i < img.data.length; i += 4) {
      const rgb = palette[Math.floor(random() * palette.length)];
      img.data[i] = rgb[0];
      img.data[i + 1] = rgb[1];
      img.data[i + 2] = rgb[2];
      img.data[i + 3] = 255;
    }
    brush.putImageData(img, 0, 0);
  }
  const grass = [
    [32, 69, 58],
    [51, 89, 66],
    [71, 104, 62],
    [108, 135, 70],
    [153, 158, 87],
    [77, 121, 76],
  ];
  for (const [n, opacity] of [
    [13, 1],
    [35, 0.54],
    [80, 0.36],
    [196, 0.27],
    [512, 0.24],
  ]) {
    field(n, grass);
    ctx.globalAlpha = opacity;
    ctx.drawImage(tile, -224, -224, span, span);
  }
  ctx.globalAlpha = 1;

  // Broken swathes of moss collect in shaded hollows between the grasses.
  for (let i = 0; i < 185; i++) {
    const x = random() * 400 - 200,
      z = random() * 400 - 200;
    const tint = i % 3 ? "#164e426b" : "#d9c65b59";
    for (let j = 0; j < 6; j++) {
      const d = random() * 19 - 9;
      stain(x + d, z + d * 0.45 + random() * 6, 2 + random() * 10, tint);
    }
  }

  // Wind-combed litter, small stones and torn edges of turf in a single
  // repeating detail layer. Keep the larger colour variation independent.
  tile.width = tile.height = 768;
  for (const color of ["#112e29a8", "#263a297d", "#b5ba648c", "#f3d89a87"]) {
    brush.fillStyle = color;
    brush.beginPath();
    for (let i = 0; i < 1050; i++) {
      const x = random() * 768,
        z = random() * 768,
        w = 0.7 + random() ** 3 * 3;
      const dx =
        3 * Math.sin(x * 0.036 + Math.sin(z * 0.023)) + random() * 4 - 2;
      brush.moveTo(x, z);
      brush.lineTo(x + dx, z - w * 1.6);
      brush.lineTo(x + w, z + 0.45);
      brush.closePath();
    }
    brush.fill();
  }
  ctx.save();
  ctx.resetTransform();
  ctx.globalAlpha = 0.36;
  ctx.fillStyle = ctx.createPattern(tile, "repeat")!;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  // A one-metre occupancy mask lets forest placement query every curve
  // in constant time. Keep some room beside the road for the canopy.
  const reserved = new Uint8Array(span * span);
  function reserve(x: number, z: number, r: number) {
    for (
      let row = Math.max(0, Math.floor(z + 224 - r));
      row <= Math.min(span - 1, z + 224 + r);
      row++
    ) {
      const dx = Math.sqrt(Math.max(0, r * r - (row + 0.5 - z - 224) ** 2));
      reserved.fill(
        1,
        row * span + Math.max(0, Math.floor(224 + x - dx)),
        row * span + Math.min(span, Math.ceil(224 + x + dx)),
      );
    }
  }
  const canPlant = (x: number, z: number) =>
    Math.abs(x) < 224 &&
    Math.abs(z) < 224 &&
    !reserved[Math.floor(z + 224) * span + Math.floor(x + 224)];

  function fracture(
    x: number,
    z: number,
    angle: number,
    length: number,
    mineral = false,
  ) {
    const path = new Path2D();
    path.moveTo(x, z);
    for (let i = 0; i < 12; i++) {
      if (i % 3 === 0) angle += (random() - 0.5) * 1.4;
      const a = angle + (random() - 0.5) * 0.94;
      x += (Math.cos(a) * length) / 12;
      z += (Math.sin(a) * length) / 12;
      path.lineTo(x, z);
      if (i === 4 || i === 8) {
        path.lineTo(
          x + Math.cos(a - 1) * length * 0.17,
          z + Math.sin(a - 1) * length * 0.17,
        );
        path.moveTo(x, z);
      }
    }
    ctx.save();
    ctx.translate(-0.085, -0.085);
    ctx.lineWidth = 0.16;
    ctx.strokeStyle = mineral ? "#d9b8ffab" : "#e3ce9a72";
    ctx.stroke(path);
    ctx.restore();
    ctx.lineWidth = 0.125;
    ctx.strokeStyle = mineral ? "#602e77e0" : "#272720aa";
    ctx.stroke(path);
  }
  function clearing(x: number, z: number, r: number, mineral = false) {
    reserve(x, z, r + 1.5);
    const soil = mask.createRadialGradient(x, z, r * 0.5, x, z, r * 1.2);
    soil.addColorStop(0, "#f00");
    soil.addColorStop(1, "#f000");
    mask.fillStyle = soil;
    mask.fillRect(x - r * 1.2, z - r * 1.2, r * 2.4, r * 2.4);
    stain(x, z, r * 1.5, "#878054dc");
    for (let i = 0; i < 34; i++) {
      const a = random() * tau,
        d = Math.sqrt(random()) * r;
      const u = x + Math.cos(a) * d,
        v = z + Math.sin(a) * d * 0.86;
      stain(
        u,
        v,
        (0.13 + random() * 0.52) * r,
        i % 3 ? "#b89c72aa" : "#4b4136a6",
      );
      if (i % 4 === 0) fracture(u, v, a, 1 + random() * 2.8);
    }
    if (mineral) {
      stain(x, z, r, "#57405cfa");
      stain(x, z, r * 0.66, "#bc8cd9ea");
      for (let i = 0; i < 7; i++)
        fracture(x, z, random() * tau, 2 + random() * 2, true);
    }
  }
  for (const side of [-1, 1]) {
    clearing(0, side * 136, 14);
    clearing(0, side * 125, 11);
    clearing(104 * side, 10 * side, 9);
  }
  clearing(0, 0, 10);

  const banks: Point[] = [];
  // Sample Catmull-Rom centre lines once for the shoulders, ruts,
  // shoreline, fast water and planting mask.
  function ribbon(knots: Point[], side: number, water = false) {
    const samples: Point[] = [];
    for (let j = 1; j < knots.length; j++) {
      const a = knots[j - 2] ?? knots[j - 1],
        b = knots[j - 1],
        c = knots[j],
        d = knots[j + 1] ?? c;
      const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * 2);
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const at = (k: number) =>
          b[k] +
          t *
            0.5 *
            (c[k] -
              a[k] +
              t *
                (2 * a[k] -
                  5 * b[k] +
                  4 * c[k] -
                  d[k] +
                  t * (3 * (b[k] - c[k]) + d[k] - a[k])));
        samples.push([side * at(0), side * at(1), at(2)]);
      }
    }
    const line = samples.map(([x, z, r], i) => {
      const a = samples[i - 1] ?? samples[i],
        b = samples[i + 1] ?? samples[i];
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const u = -Math.sin(angle),
        v = Math.cos(angle);
      const noise = (random() - 0.5) * (water ? 0.87 : 0.46);
      reserve(x, z, r * 1.3 + 1.4);
      return (f: number): [number, number] => {
        const offset =
          f * (r + noise) + (water ? 0.34 : 0.12) * Math.sin(i * 0.46 + f);
        return [x + u * offset, z + v * offset];
      };
    });
    function band(left: number, right: number, color: string, weight?: string) {
      const path = new Path2D();
      for (const point of line) path.lineTo(...point(left));
      for (let i = line.length - 1; i >= 0; i--) path.lineTo(...line[i](right));
      ctx.fillStyle = color;
      ctx.fill(path);
      if (weight) {
        mask.fillStyle = weight;
        mask.fill(path);
      }
    }
    if (water) {
      band(-1.65, 1.65, "#203f3280");
      band(-1.34, 1.39, "#797a55", "#f009");
      band(-1.18, 1.22, "#b7aa81", "#f00");
      band(-1.09, 1.07, "#344b43");
      band(-1, 1, "#88bd9e", "#0f0");
      band(-0.91, 0.89, "#4f9e91");
      band(-0.78, 0.71, "#2a8181");
      band(-0.59, 0.49, "#22656d");
      band(-0.39, 0.29, "#1b545e");
      ctx.beginPath();
      for (const [i, point] of line.entries()) {
        const f = random() * 2 - 1;
        const [x, z] = point(f);
        if (i % 3 === 0)
          stain(x, z, 1 + random() * 3.8, i % 2 ? "#84e8c982" : "#113a4a7b");
        const [u, v] = point(Math.sign(f) * (1.02 + random() * 0.32));
        const r = 0.13 + random() ** 2 * 0.65;
        stain(u, v, r * 1.6, i % 2 ? "#e2d3a8ee" : "#273d37dd");
        if (
          i % 5 === 0 &&
          !roadMask[Math.floor(v + 224) * span + Math.floor(u + 224)]
        )
          banks.push([u, v, r]);
        ctx.moveTo(x, z);
        ctx.lineTo(...(line[i + 1] ?? point)(f + 0.01));
        if (i % 2 === 0) {
          ctx.moveTo(...point(0.95 * Math.sign(f)));
          ctx.lineTo(...(line[i + 2] ?? point)(0.94 * Math.sign(f)));
        }
      }
      ctx.lineWidth = 0.105;
      ctx.strokeStyle = "#dcfff1ad";
      ctx.stroke();
    } else {
      band(-1.44, 1.44, "#69603b4a");
      band(-1.17, 1.17, "#aa8b6070", "#f007");
      band(-0.94, 0.94, "#b39872ab", "#f00");
      band(-0.7, 0.73, "#c1a47c5c");
      for (const f of [-0.47, 0.37]) {
        band(f - 0.13, f + 0.16, "#6c513b42");
        band(f - 0.045, f + 0.04, "#4c422e60");
        band(f + 0.045, f + 0.108, "#f8daa978");
      }
      for (const [i, point] of line.entries()) {
        const [x, z] = point(random() * 2.5 - 1.25);
        if (i % 4 === 0)
          stain(x, z, 0.45 + random(), i % 8 ? "#674a386e" : "#e1bc826e");
        ctx.fillStyle = i % 2 ? "#433c2b9e" : "#ead099ac";
        ctx.fillRect(x, z, 0.09 + random() * 0.25, 0.14);
      }
    }
  }
  for (const s of [-1, 1]) {
    ribbon(
      [
        [0, 136, 4],
        [0, 123, 3.4],
        [5, 105, 3],
        [-3, 80, 2.4],
        [3, 61, 3],
        [1, 42, 2.6],
        [-6, 24, 2.8],
        [0, 0, 3.8],
      ],
      s,
    );
    ribbon(
      [
        [0, 127, 3],
        [27, 132, 2.6],
        [51, 116, 2.4],
        [72, 91, 2.2],
        [86, 72, 2.7],
        [110, 56, 2.6],
        [104, 40, 2.9],
        [103, 22, 3],
        [104, 10, 2.6],
        [104, -10, 3],
      ],
      s,
    );
    ribbon(
      [
        [0, 127, 2.8],
        [-27, 132, 2.4],
        [-56, 121, 2.5],
        [-71, 110, 2.6],
        [-90, 102, 2.5],
        [-109, 88, 2.3],
        [-109, 64, 2.4],
        [-125, 43, 2.5],
        [-122, 27, 2.5],
        [-104, 10, 3],
      ],
      s,
    );
    ribbon(
      [
        [0, 0, 3.4],
        [19, -6, 2.6],
        [31, -4, 2.5],
        [44, 0, 2.8],
        [63, 1, 2.5],
        [83, -1, 2.8],
        [104, 10, 3],
      ],
      s,
    );
    ribbon(
      [
        [-3, 80, 1.8],
        [17, 70, 1.5],
        [39, 65, 1.9],
        [55, 49, 1.6],
        [79, 45, 1.4],
        [110, 56, 2],
      ],
      s,
    );
    ribbon(
      [
        [3, -80, 1.8],
        [23, -87, 1.5],
        [45, -82, 1.8],
        [62, -72, 2.2],
        [84, -62, 1.7],
        [109, -64, 1.8],
      ],
      s,
    );
    ribbon(
      [
        [104, -10, 1.8],
        [131, -19, 1.6],
        [159, -43, 1.3],
        [158, -65, 1.7],
        [136, -78, 1.4],
        [109, -64, 1.8],
      ],
      s,
    );
  }
  const roadMask = reserved.slice();
  for (const s of [-1, 1]) {
    ribbon(
      [
        [120, -224, 5],
        [87, -184, 3],
        [77, -146, 5],
        [71, -125, 3.1],
        [71, -110, 3.7],
        [74, -99, 4.8],
        [67, -84, 3.4],
        [62, -72, 3.2],
        [44, -55, 5.6],
        [51, -36, 3.4],
        [50, -22, 4.6],
        [39, -8, 3.5],
        [44, 0, 3.6],
        [48, 14, 4.6],
        [64, 24, 3.1],
        [83, 22, 4.7],
        [103, 22, 3.8],
        [133, 22, 6.1],
        [166, 43, 4],
        [197, 34, 3.2],
        [224, 36, 5.2],
      ],
      s,
      true,
    );
  }
  for (const { x, z, rich } of veins) {
    clearing(x, z, 5.1, true);
    if (rich) stain(x, z, 5.1, "#e89922e8");
  }

  // Crossings are painted flush with the walkable plane. The two main
  // supply routes have timber decking, the narrower trail has a gravel bed.
  const bridges: Point[] = [];
  function crossing(x: number, z: number, angle: number, ford = false) {
    mask.save();
    mask.translate(x, z);
    mask.rotate(angle);
    mask.fillStyle = ford ? "#f00" : "#0f0";
    mask.fillRect(-6.5, -2.55, 13, 5.1);
    mask.restore();
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(angle);
    if (ford) {
      ctx.scale(1, 0.34);
      stain(0, 0, 8, "#c6bc89ef");
      for (let i = 0; i < 110; i++) {
        const u = random() * 12 - 6,
          v = random() * 10 - 5;
        ctx.fillStyle = i % 2 ? "#d5d6aead" : "#56645cbf";
        ctx.fillRect(u, v, 0.22 + random() * 0.5, 0.52);
      }
    } else {
      bridges.push([x, z, angle]);
      ctx.fillStyle = "#152d2cc4";
      ctx.fillRect(-6.5, -2.65, 13.6, 5.8);
      for (let i = 0; i < 26; i++) {
        const u = -6.5 + i * 0.5;
        ctx.fillStyle = i % 3 ? "#957f63" : "#ab926e";
        ctx.fillRect(u, -2.55, 0.45, 5.1);
        ctx.fillStyle = "#ebd4a882";
        ctx.fillRect(u, -2.55, 0.09, 5.1);
      }
      for (const v of [-2.48, 2.15]) {
        ctx.fillStyle = "#35413c";
        ctx.fillRect(-6.6, v, 13.2, 0.36);
        ctx.fillStyle = "#c0b38e";
        ctx.fillRect(-6.6, v, 13.2, 0.1);
        for (let i = -6; i <= 6; i += 2) ctx.fillRect(i, v - 0.06, 0.25, 0.48);
      }
    }
    ctx.restore();
  }
  for (const s of [-1, 1]) {
    crossing(103 * s, 22 * s, 1.5);
    crossing(44 * s, 0, 0.23);
    crossing(62 * s, -72 * s, 0.48, true);
    crossing(71 * s, -110 * s, -0.43);
  }

  const positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [];
  const normal = new pc.Vec3(),
    ab = new pc.Vec3(),
    ac = new pc.Vec3();
  function face(a: Point, b: Point, c: Point, rgb: Point, light: number) {
    ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    normal.cross(ab, ac).normalize();
    for (const p of [a, b, c]) {
      positions.push(p[0], p[1], p[2]);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(rgb[0] * light, rgb[1] * light, rgb[2] * light, 255);
    }
  }
  // Raised timber rails and brass caps frame each flush deck.
  for (const [x, z, angle] of bridges) {
    function beam(
      u: number,
      v: number,
      base: number,
      length: number,
      width: number,
      h: number,
      tint: Point,
    ) {
      const corners: Point[] = [];
      for (const y of [base, base + h])
        for (const [i, j] of [
          [-1, -1],
          [-1, 1],
          [1, 1],
          [1, -1],
        ]) {
          const dx = u + (i * length) / 2,
            dz = v + (j * width) / 2;
          corners.push([
            x + dx * Math.cos(angle) - dz * Math.sin(angle),
            y,
            z + dx * Math.sin(angle) + dz * Math.cos(angle),
          ]);
        }
      for (const [a, b, c, d] of [
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [1, 2, 6, 5],
        [2, 3, 7, 6],
        [3, 0, 4, 7],
      ]) {
        face(corners[a], corners[b], corners[c], tint, 1);
        face(corners[a], corners[c], corners[d], tint, 1);
      }
    }
    for (const side of [-1, 1]) {
      const v = side * 2.4;
      beam(0, v, 0.25, 13, 0.23, 0.22, [116, 85, 60]);
      for (let u = -6; u <= 6; u += 2) {
        beam(u, v, 0, 0.35, 0.4, 0.67, [83, 69, 57]);
        beam(u, v, 0.67, 0.38, 0.43, 0.08, [214, 175, 98]);
      }
    }
  }
  const slate: Point = [92, 103, 109],
    gneiss: Point = [132, 138, 135],
    moss: Point = [104, 124, 74],
    snow: Point = [202, 220, 221];
  // Each outcrop has a continuous basal ring and offset, eroded shelves.
  // Keep every upper ring within the footprint of the simulation disc.
  function rock(x: number, z: number, r: number, h: number, cliff = false) {
    const n = cliff ? 12 : r > 1 ? 8 : 5,
      phase = random() * tau;
    const base = random() < 0.55 ? slate : gneiss;
    const shape = Array.from({ length: n }, (_, i) => {
      const a = phase + (tau * i) / n;
      return [Math.cos(a), Math.sin(a), random() * 0.19, random() * 0.23];
    });
    const layers = cliff
      ? [
          [0, 1],
          [0.26, 0.87],
          [0.31, 0.77],
          [0.36, 0.84],
          [0.64, 0.68],
          [0.69, 0.58],
          [0.73, 0.62],
          [0.92, 0.4],
          [1, 0],
        ]
      : [
          [0, 1],
          [0.67, 0.8],
          [0.9, 0.57],
          [1, 0],
        ];
    let previous: Point[] = [];
    const lean = (random() - 0.5) * 0.51;
    for (const [t, w] of layers) {
      const ring: Point[] = shape.map(([u, v, f, y]) => {
        const width = w * (1 - f * (t ? 1 : 0.22));
        return [
          x + r * (u * width + lean * t),
          h * t * (1 - y * w) - 0.025,
          z + r * (v * width + 0.12 * t),
        ];
      });
      if (previous.length)
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const color =
            h * t > 19
              ? snow
              : t > 0.87 && h > 1 && random() < 0.52
                ? moss
                : base;
          const light =
            (0.64 + t * 0.45) *
            (t === 0.36 || t === 0.73 ? 0.68 : 1) *
            (0.9 + 0.15 * random());
          face(previous[i], ring[i], previous[j], color, light);
          if (w) face(previous[j], ring[i], ring[j], color, light * 0.97);
        }
      previous = ring;
    }
    stain(x, z, r * 1.55, "#122421da");
  }
  const cliffs = obstacles();
  for (let j = 0; j < cliffs.length; j += 3) {
    const x = cliffs[j],
      z = cliffs[j + 1],
      r = cliffs[j + 2];
    reserve(x, z, r + 0.7);
    rock(x, z, r, r * (0.73 + random() * 0.38), true);
    for (let i = 0; i < 9; i++) {
      const a = (tau * i) / 9,
        w = r * (0.13 + random() * 0.23);
      rock(
        x + Math.cos(a) * (r - w),
        z + Math.sin(a) * (r - w),
        w,
        w * (0.8 + random()),
      );
    }
  }
  for (const [x, z, r] of banks) rock(x, z, r, r * 0.55);
  // Cut the mountain range into cullable stretches. Set the high peaks
  // well back from the south edge so the camera can see units below them.
  const mat = new pc.StandardMaterial();
  mat.diffuseVertexColor = true;
  mat.update();
  function batch(name: string) {
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setColors32(colors);
    mesh.setNormals(normals);
    mesh.update();
    const rocks = new pc.Entity(name);
    rocks.addComponent("render", {
      meshInstances: [new pc.MeshInstance(mesh, mat)],
    });
    app.root.addChild(rocks);
    positions.length = colors.length = normals.length = 0;
  }
  batch("Highland outcrops");
  for (const side of [-1, 1])
    for (const vertical of [true, false]) {
      for (let i = 0; i < 48; i++) {
        const along = i * 8.6 - 202;
        const r = 5 + random() * 5;
        const edge = (vertical ? 180 : 184) + r + 1.2;
        const ridge = 9 + 4 * Math.sin(along * 0.095) + random() * 6;
        rock(
          vertical ? side * edge : along,
          vertical ? along : side * edge,
          r,
          ridge * 0.47,
        );
        if (i % 2 === 0) {
          const offset = side * (edge + 19);
          rock(
            vertical ? offset : along,
            vertical ? along : offset,
            14 + random() * 7,
            ridge * 1.72,
            true,
          );
        }
        if (i % 12 === 11) batch("Alpine ridge");
      }
    }
  forest(app, canPlant, stain);

  const texture = new pc.Texture(app.graphicsDevice, {
    srgb: true,
    anisotropy: 4,
  });
  texture.setSource(canvas);
  const coverage = new pc.Texture(app.graphicsDevice);
  coverage.setSource(weights);

  function surface(name: string, channel?: string) {
    const floor = new pc.Entity(name);
    floor.addComponent("render", { type: "plane", castShadows: false });
    floor.setLocalScale(span, 1, span);
    const ground = new pc.StandardMaterial();
    ground.diffuseMap = texture;
    if (channel) {
      ground.opacityMap = coverage;
      ground.opacityMapChannel = channel;
      ground.blendType = pc.BLEND_NORMAL;
      ground.alphaTest = 0.005;
      ground.depthWrite = false;
      // Draw both masked surfaces before transparent unit/building effects.
      floor.render!.meshInstances[0].drawBucket = channel === "r" ? 255 : 254;
    }
    ground.update();
    floor.render!.material = ground;
    app.root.addChild(floor);
    return ground;
  }

  function detail(
    ground: pc.StandardMaterial,
    name: string,
    repeats: number,
    strength: number,
  ) {
    // Detail maps are centred at 50% linear grey so distant mip levels
    // preserve the painted palette. Sample normals at the same scale.
    ground.diffuseDetailMode = pc.DETAILMODE_OVERLAY;
    ground.diffuseDetailMapTiling.set(repeats, repeats);
    ground.normalMapTiling.set(repeats, repeats);
    ground.bumpiness = strength;
    for (const kind of ["detail", "normal"]) {
      app.assets.loadFromUrl(
        `/terrain/${name}-${kind}.webp`,
        "texture",
        (err, asset) => {
          if (err || !asset?.resource) return console.error(err);
          const map = asset.resource;
          map.anisotropy = 4;
          if (kind === "detail") {
            map.srgb = true;
            ground.diffuseDetailMap = map;
          } else {
            ground.normalMap = map;
          }
          ground.update();
        },
      );
    }
  }
  detail(surface("Alpine basin"), "grass", 56, 0.48);
  detail(surface("Gravel", "r"), "gravel", 70, 0.56);
  surface("River and timber", "g");
  return canvas;
}
