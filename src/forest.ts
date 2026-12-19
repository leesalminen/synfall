import * as pc from "playcanvas";
import { obstacles } from "./pkg/synfall";

type Point = [number, number, number];
const tau = Math.PI * 2;

export function forest(
  app: pc.Application,
  canPlant: (x: number, z: number) => boolean,
  stain: (x: number, z: number, r: number, color: string) => void,
) {
  let seed = 72136;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const polar = (
    x: number,
    y: number,
    z: number,
    angle: number,
    radius: number,
  ): Point => [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius];

  // Batch neighboring groves together so the camera can cull distant woods.
  const cells = new Map<number, (() => void)[]>();
  function plant(x: number, z: number, draw: () => void) {
    // The terrain mask includes roads, water, ore and deployment clearings.
    if (!canPlant(x, z)) return;
    const key = Math.floor(x / 68) + 6 * Math.floor(z / 68);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(draw);
  }

  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [];
  const ab = new pc.Vec3(),
    ac = new pc.Vec3(),
    normal = new pc.Vec3();
  function face(a: Point, b: Point, c: Point, color: Point, light = 1) {
    ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    normal.cross(ab, ac).normalize();
    for (const p of [a, b, c]) {
      positions.push(...p);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(
        Math.min(255, color[0] * light),
        Math.min(255, color[1] * light),
        Math.min(255, color[2] * light),
        255,
      );
    }
  }

  const bark: Point = [98, 68, 48];
  function timber(
    x: number,
    z: number,
    length: number,
    r: number,
    fallen = false,
  ) {
    const angle = rand() * tau;
    const at = (end: number, i: number, radius: number): Point => {
      const a = (i * tau) / 6;
      if (!fallen) return polar(x, end * length, z, a, radius);
      const p = polar(
        x,
        r * 1.05 + radius * Math.sin(a),
        z,
        angle,
        (end - 0.5) * length,
      );
      return polar(...p, angle + Math.PI / 2, radius * Math.cos(a));
    };
    for (let i = 0; i < 6; i++) {
      const a = at(0, i, r),
        b = at(0, i + 1, r);
      const c = at(1, i, r * 0.73),
        d = at(1, i + 1, r * 0.73);
      face(a, c, b, bark, 0.8 + rand() * 0.32);
      face(b, c, d, bark, 1.05);
      if (fallen) {
        face(a, b, at(0, 0, 0), [214, 154, 86]);
        face(d, c, at(1, 0, 0), [214, 154, 86]);
      }
    }
    if (fallen)
      for (let i = -2; i <= 2; i++) {
        const [u, , v] = polar(x, 0, z, angle, (length * i) / 5);
        stain(u, v, r * 2.5, "#11211898");
      }
  }

  const needles: Point[] = [
    [54, 130, 96],
    [69, 144, 112],
    [58, 120, 107],
    [91, 139, 78],
    [68, 137, 84],
  ];

  // The rib runs down the centre of the map, from the trunk to the growing tip.
  function firSpray() {
    const savedSeed = seed;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.lineCap = "round";
    function stroke(
      x: number,
      y: number,
      dx: number,
      dy: number,
      w: number,
      v: number,
    ) {
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    function shoot(x: number, y: number, dx: number, dy: number, tone: number) {
      stroke(x, y, dx, dy, 7, tone * 0.68);
      for (let i = 0; i < 34; i++) {
        const t = i / 34;
        const side = i % 2 ? -1 : 1;
        const spread = side * (0.21 + rand() * 0.28) * (1 - t * 0.52);
        const reach = 0.21 + rand() * 0.27;
        stroke(
          x + dx * t,
          y + dy * t,
          dx * reach - dy * spread,
          dy * reach + dx * spread,
          1.5 + rand() * 2.5,
          tone * (0.76 + 0.22 * t + rand() * 0.27),
        );
      }
    }
    stroke(256, 2, 0, 468, 10, 116);
    for (let i = 0; i < 15; i++) {
      for (const side of [-1, 1]) {
        const t = (i + rand() * 0.6) / 15;
        const y = 9 + t * 414;
        const dx = side * (182 - 147 * t ** 1.7) * (0.81 + rand() * 0.23);
        const dy = (118 + rand() * 38) * (1 - 0.69 * t);
        const tone = 158 + 46 * t + rand() * 28;
        stroke(256, y, dx, dy, 8, tone * 0.63);
        for (let j = 0; j < 12; j++) {
          const u = j / 12;
          const angle =
            Math.atan2(dy, dx) + (j % 2 ? 1 : -1) * (0.38 + rand() * 0.42);
          const len = (33 + rand() * 14) * (1 - 0.44 * t);
          shoot(
            256 + dx * u,
            y + dy * u,
            Math.cos(angle) * len,
            Math.sin(angle) * len,
            tone + u * 22,
          );
        }
        shoot(256 + dx * 0.88, y + dy * 0.88, dx * 0.18, dy * 0.22, tone + 18);
      }
      shoot(256, 12 + i * 31, rand() * 18 - 9, 42, 178 + i * 4);
    }
    seed = savedSeed;
    const texture = new pc.Texture(app.graphicsDevice, {
      width: 512,
      height: 512,
      format: pc.PIXELFORMAT_SRGBA8,
      addressU: pc.ADDRESS_CLAMP_TO_EDGE,
      addressV: pc.ADDRESS_CLAMP_TO_EDGE,
      mipmaps: true,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    });
    texture.setSource(canvas);
    return texture;
  }

  const firMat = new pc.StandardMaterial();
  firMat.diffuseVertexColor = true;
  firMat.diffuseMap = firMat.opacityMap = firSpray();
  firMat.opacityMapChannel = "a";
  firMat.alphaTest = 0.36;
  firMat.cull = pc.CULLFACE_NONE;
  firMat.update();

  const firPos: number[] = [],
    firNormals: number[] = [],
    firUV: number[] = [],
    firColors: number[] = [],
    firIndices: number[] = [];

  function finishFirs() {
    if (!firPos.length) return;
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(firPos);
    mesh.setNormals(firNormals);
    mesh.setUvs(0, firUV);
    mesh.setColors32(firColors);
    mesh.setIndices(firIndices);
    mesh.update();
    instances.push(new pc.MeshInstance(mesh, firMat));
    firPos.length =
      firNormals.length =
      firUV.length =
      firColors.length =
      firIndices.length =
        0;
  }

  function fir(x: number, z: number, h: number) {
    const width = h * (0.17 + rand() * 0.095);
    const tint = needles[Math.floor(rand() * needles.length)];
    const lean = (rand() - 0.5) * h * 0.075;
    const layers = h > 4 ? 9 : 7;
    const skirt = 0.24 + rand() * 0.11;
    stain(x, z, width * 2.1, "#0a221bca");
    timber(x, z, h * 0.66, h * 0.032);

    let spin = rand() * tau;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const count = Math.round(7 - t * 3 + rand());
      const radius = width * (1 - 0.91 * t ** 1.28);
      spin += 2.4 + rand() * 0.45;
      for (let j = 0; j < count; j++) {
        const angle = spin + ((j + rand() * 0.45) * tau) / count;
        const c = Math.cos(angle),
          s = Math.sin(angle);
        const y = h * (skirt + t * (0.89 - skirt) + (rand() - 0.5) * 0.047);
        const length = radius * (0.81 + rand() * 0.36);
        const spread = (length + h * 0.05) * (0.47 + rand() * 0.17);
        const drop = length * (0.39 + rand() * 0.26 - 0.66 * t);
        const twist = rand() * 0.35 - 0.175;
        const light = (0.75 + t * 0.52) * (0.87 + rand() * 0.24);

        // Older limbs bow under their weight. The youngest shoots turn up
        // into the leader. Both flanks hang below the central woody rib.
        for (let row = 0; row < 3; row++) {
          const v = row * 0.5;
          const rise = h * (0.099 * t ** 5 * v - (row === 1 ? 0.025 : 0));
          const along = length * v;
          for (let side = -1; side <= 1; side++) {
            const k = firPos.length / 3;
            const across = spread * (side + twist * v);
            const fold = spread * (Math.abs(side) * 0.51 + side * twist);
            firPos.push(
              x + lean * t * t + c * along - s * across,
              y + rise - drop * v - fold,
              z + s * along + c * across,
            );
            const slope = 0.58 - t * 0.85 - v * 0.26;
            normal
              .set(c * slope - s * side * 0.68, 1, s * slope + c * side * 0.68)
              .normalize();
            firNormals.push(normal.x, normal.y, normal.z);
            firUV.push((side + 1) * 0.5, v);
            const shade = light * (0.67 + v * 0.54 - Math.abs(side) * 0.08);
            firColors.push(
              tint[0] * shade,
              tint[1] * shade,
              tint[2] * shade,
              255,
            );
            if (row < 2 && side < 1)
              firIndices.push(k, k + 1, k + 3, k + 3, k + 1, k + 4);
          }
        }
      }
    }
  }

  // Draw a fern, a broad-leaf spray and a flowering stalk once. Each grows
  // along a curved strip with shaded roots, a twisting spine and raised tips.
  const atlas = document.createElement("canvas");
  atlas.width = 1024;
  atlas.height = 512;
  const g = atlas.getContext("2d")!;
  for (let species = 0; species < 4; species++) {
    g.save();
    g.translate(128 + 256 * species, 0);
    g.fillStyle = "#91a757";
    g.beginPath();
    g.moveTo(-6, 0);
    g.lineTo(0, 492);
    g.lineTo(6, 0);
    g.fill();
    const pairs = [17, 7, 9, 6][species];
    for (let j = 0; j < pairs; j++)
      for (const side of [-1, 1]) {
        const f = j / pairs;
        g.save();
        g.translate(0, 42 + f * 398 + (side > 0 ? 7 : 0));
        g.scale(side, 1);
        g.rotate(0.19 + f * 0.66 + rand() * 0.22);
        const l =
          (species === 3 ? 66 : 105) *
          (0.82 + 0.18 * rand()) *
          (1 - 0.41 * f * f);
        const w = [15, 32, 21, 14][species] * (1 - 0.36 * f);
        const tone = g.createLinearGradient(0, -w, 0, w);
        tone.addColorStop(0, "#b4cd6b");
        tone.addColorStop(0.48, species === 2 ? "#68aa82" : "#82ad52");
        tone.addColorStop(0.51, species === 2 ? "#387763" : "#426e38");
        tone.addColorStop(1, "#95b851");
        g.fillStyle = tone;
        g.beginPath();
        g.moveTo(-2, 0);
        g.bezierCurveTo(l * 0.45, -w * 1.1, l * 0.72, -w, l, 5);
        g.bezierCurveTo(l * 0.76, w * 1.26, l * 0.35, w * 1.26, -2, 0);
        g.fill();
        g.strokeStyle = "#d0db8385";
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(l, 4);
        g.stroke();
        g.restore();
      }
    if (species === 3) {
      for (let k = 0; k < 12; k++) {
        const u = rand() * 84 - 42,
          v = 414 + rand() * 64;
        g.fillStyle = k % 3 ? "#fff2b9" : "#efb757";
        for (let i = 0; i < 5; i++) {
          g.beginPath();
          g.ellipse(
            u + 9 * Math.cos(i * 1.257),
            v + 9 * Math.sin(i * 1.257),
            9,
            6,
            i * 1.257,
            0,
            tau,
          );
          g.fill();
        }
        g.fillStyle = "#ba6919";
        g.beginPath();
        g.arc(u, v, 5, 0, tau);
        g.fill();
      }
    }
    g.restore();
  }
  const leafMat = new pc.StandardMaterial();
  const leafTexture = new pc.Texture(app.graphicsDevice, {
    srgb: true,
    anisotropy: 4,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  leafTexture.setSource(atlas);
  leafMat.diffuseVertexColor = true;
  leafMat.diffuseMap = leafMat.opacityMap = leafTexture;
  leafMat.opacityMapChannel = "a";
  leafMat.alphaTest = 0.32;
  leafMat.cull = pc.CULLFACE_NONE;
  leafMat.update();
  const leafPos: number[] = [],
    leafUV: number[] = [],
    leafNorm: number[] = [],
    leafCol: number[] = [],
    leafIds: number[] = [];
  function leaves(x: number, z: number, size: number, kind: number) {
    const species = kind < 0.53 ? 0 : kind < 0.7 ? 1 : 2;
    const spin = rand() * tau;
    for (let i = 0; i < 11; i++) {
      const type = kind > 0.83 && i > 7 ? 3 : species;
      const a = spin + i * 2.4,
        c = Math.cos(a),
        s = Math.sin(a);
      const length = size * (0.64 + rand() * 0.46);
      const reach = length * (type === 3 ? 0.32 : 0.98 - i * 0.043);
      const height = length * (type === 3 ? 1.1 : 0.32 + i * 0.053);
      const curl = length * (type === 3 ? 0.15 : 0.45 + rand() * 0.18);
      const width = length * (type === 3 ? 0.17 : 0.25);
      const light = 0.74 + rand() * 0.33;
      for (let j = 0; j <= 5; j++) {
        const t = j / 5,
          along = reach * t * (0.7 + t * 0.3);
        for (const side of [-1, 1]) {
          const k = leafPos.length / 3;
          const across = width * (side + 0.19 * t * t);
          leafPos.push(
            x + c * along - s * across,
            0.02 +
              height * t +
              curl * t * (1 - t) * 2 +
              side * width * (t - 0.5) * 0.32,
            z + s * along + c * across,
          );
          const slope = 2 * t - 1;
          normal
            .set(c * slope - side * s * 0.22, 1, s * slope + side * c * 0.22)
            .normalize();
          leafNorm.push(normal.x, normal.y, normal.z);
          leafUV.push((type + (side === 1 ? 0.996 : 0.004)) / 4, t);
          const value = Math.min(255, (95 + t * 170) * light);
          leafCol.push(value, value, value, 255);
          if (j < 5 && side === -1)
            leafIds.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
        }
      }
    }
  }
  function finishLeaves() {
    if (!leafPos.length) return;
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(leafPos);
    mesh.setNormals(leafNorm);
    mesh.setUvs(0, leafUV);
    mesh.setColors32(leafCol);
    mesh.setIndices(leafIds);
    mesh.update();
    instances.push(new pc.MeshInstance(mesh, leafMat));
    leafPos.length =
      leafUV.length =
      leafNorm.length =
      leafCol.length =
      leafIds.length =
        0;
  }

  function understory(x: number, z: number, s: number) {
    stain(x, z, s * 1.5, "#0d261db0");
    const kind = rand();
    if (kind < 0.08) {
      timber(x, z, s * 2.5, s * 0.21, true);
      return;
    }
    if (kind < 0.28) {
      const rim = Array.from({ length: 7 }, (_, i) =>
        polar(
          x,
          s * (0.31 + rand() * 0.26),
          z,
          (i * tau) / 7,
          s * (0.43 + rand() * 0.32),
        ),
      );
      for (let i = 0; i < 7; i++) {
        const a = rim[i],
          b = rim[(i + 1) % 7];
        const foot = (p: Point): Point => [
          x + (p[0] - x) * 1.4,
          -0.06,
          z + (p[2] - z) * 1.4,
        ];
        face(foot(a), a, foot(b), [75, 86, 83]);
        face(foot(b), a, b, [91, 103, 96]);
        face(
          a,
          [x + s * 0.08, s * 0.67, z],
          b,
          [123, 139, 114],
          0.8 + rand() * 0.4,
        );
      }
      return;
    }
    leaves(x, z, s, kind);
  }

  // Tall timber follows the collision footprints and the outer rim.
  const cliffs = obstacles();
  for (let j = 0; j < cliffs.length; j += 3) {
    const x = cliffs[j],
      z = cliffs[j + 1],
      r = cliffs[j + 2];
    const start = rand() * tau;
    for (let i = 0; i < 36; i++) {
      const angle = start + 2.4 * i;
      const [u, , v] = polar(
        x,
        0,
        z,
        angle,
        r * (0.88 + rand() * 0.21) + (i < 14 ? 0 : rand() * 2),
      );
      if (i < 14) plant(u, v, () => fir(u, v, 3.2 + rand() * 5.7));
      else plant(u, v, () => understory(u, v, 0.58 + rand() * 1.2));
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 164; i++) {
      const d = 184 + rand() * 7 + Math.sin(i * 0.18) * 2;
      const along = (i + rand()) * 2.24 - 184;
      plant(side * d, along, () => fir(side * d, along, 4 + rand() * 7));
      plant(along, side * (d + 4), () =>
        fir(along, side * (d + 4), 4 + rand() * 7),
      );
    }
  }

  function grove(x: number, z: number, trees: number, spread: number) {
    const start = rand() * tau;
    for (let i = 0; i < trees + 10; i++) {
      const [u, , v] = polar(
        x,
        0,
        z,
        start + i * 2.4,
        spread * Math.sqrt(rand()),
      );
      if (i < trees) plant(u, v, () => fir(u, v, 1.75 + rand() * 2.85));
      else plant(u, v, () => understory(u, v, 0.48 + rand() * 0.91));
    }
  }
  // Leave the deployment lane open and frame both ends of the spawn view.
  for (const side of [-1, 1])
    for (const dir of [-1, 1]) {
      grove(16 * dir, 118 * side, 7, 3.5);
      grove(19 * dir, 123 * side, 6, 3);
      grove(15 * dir, 145 * side, 8, 3.8);
    }
  for (let i = 0; i < 210; i++) {
    const x = rand() * 352 - 176,
      z = rand() * 360 - 180;
    if (Math.abs(x) < 24 && Math.abs(z) > 110) continue;
    grove(x, z, rand() < 0.43 ? 2 : 0, 2 + rand() * 3);
  }
  const mat = new pc.StandardMaterial();
  mat.diffuseVertexColor = true;
  mat.cull = pc.CULLFACE_NONE;
  mat.update();
  const instances: pc.MeshInstance[] = [];
  for (const group of cells.values()) {
    for (const draw of group) draw();
    finishLeaves();
    finishFirs();
    if (!positions.length) continue;
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setColors32(colors);
    mesh.update();
    instances.push(new pc.MeshInstance(mesh, mat));
    positions.length = normals.length = colors.length = 0;
  }
  const woods = new pc.Entity("Alpine forest");
  woods.addComponent("render", { meshInstances: instances });
  app.root.addChild(woods);
}
