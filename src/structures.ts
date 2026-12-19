import * as pc from "playcanvas";
import { veins, type Building } from "./base";

/** Model sizes and pivots are authored in world units. */
export async function structures(
  app: pc.Application,
): Promise<
  (
    buildings: Building[],
    time: number,
    ghost?: { kind: number; x: number; z: number; valid: boolean },
  ) => void
> {
  const assets = await Promise.all(
    ["hq", "extractor", "factory", "sentry"].map(
      (name) =>
        new Promise<pc.Asset>((resolve, reject) => {
          app.assets.loadFromUrl(`/${name}.glb`, "container", (err, asset) =>
            err ? reject(err) : resolve(asset!),
          );
        }),
    ),
  );
  const root = new pc.Entity("structures");
  app.root.addChild(root);
  const colors = [
    new pc.Color().fromString("#00badf"),
    new pc.Color().fromString("#ef2523"),
  ];
  const ownedMaterials = new Set<pc.StandardMaterial>();
  function luminous(color: pc.Color, intensity: number, opacity = 1) {
    const m = new pc.StandardMaterial();
    m.diffuse.copy(color);
    m.emissive.copy(color);
    m.emissiveIntensity = intensity;
    m.opacity = opacity;
    if (opacity < 1) {
      m.blendType = pc.BLEND_NORMAL;
      m.depthWrite = false;
    }
    m.update();
    ownedMaterials.add(m);
    return m;
  }
  const teamMaterials = colors.map(
    (color) => new Map<pc.Material, pc.StandardMaterial>(),
  );
  const ghostMaterials = [
    luminous(colors[0], 0.8, 0.3),
    luminous(colors[1], 0.8, 0.3),
  ];
  function model(kind: number, team: number, ghost = false, rich = false) {
    const entity = (
      assets[kind].resource as pc.ContainerResource
    ).instantiateRenderEntity();
    for (const component of entity.findComponents(
      "render",
    ) as pc.RenderComponent[]) {
      component.castShadows = !ghost;
      for (const mi of component.meshInstances) {
        if (ghost) mi.material = ghostMaterials[team];
        else if (rich && mi.material?.name === "ore") mi.material = gold;
        else if (
          mi.material?.name === "team" ||
          mi.material?.name === "optic"
        ) {
          const source = mi.material as pc.StandardMaterial;
          let material = teamMaterials[team].get(source);
          if (!material) {
            material = source.clone();
            material.diffuse.copy(colors[team]);
            material.emissive.copy(colors[team]);
            material.emissiveIntensity = source.name === "optic" ? 3 : 0.22;
            material.update();
            ownedMaterials.add(material);
            teamMaterials[team].set(source, material);
          }
          mi.material = material;
        }
      }
    }
    // Face the open bays toward the fixed camera and sentry barrels toward the front.
    entity.setLocalEulerAngles(0, kind === 3 ? team * 180 : -145, 0);
    return entity;
  }
  const gold = luminous(new pc.Color(1, 0.61, 0.09), 0.72);
  const gemMaterial = luminous(new pc.Color(0.72, 0.31, 1), 0.24);
  gemMaterial.diffuseVertexColor = true;
  gemMaterial.emissiveVertexColor = true;
  gemMaterial.emissive.set(1, 0.72, 1);
  gemMaterial.emissiveIntensity = 0.64;
  gemMaterial.metalness = 0.18;
  gemMaterial.useMetalness = true;
  gemMaterial.gloss = 0.8;
  gemMaterial.update();
  const richMaterial = gemMaterial.clone();
  richMaterial.diffuse.set(1, 0.85, 0.15);
  richMaterial.emissive.set(1, 0.96, 0.08);
  richMaterial.emissiveIntensity = 1.35;
  richMaterial.update();
  ownedMaterials.add(richMaterial);
  // Flat triangular faces give the ore a distinct mineral silhouette.
  const positions: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      b = ((i + 1) * Math.PI) / 3;
    const u = [Math.cos(a) * 0.5, 0.72, Math.sin(a) * 0.5];
    const v = [Math.cos(b) * 0.5, 0.72, Math.sin(b) * 0.5];
    const baseU = [u[0] * 0.87, -0.08, u[2] * 0.87];
    const baseV = [v[0] * 0.87, -0.08, v[2] * 0.87];
    positions.push(
      0,
      1,
      0,
      ...v,
      ...u,
      ...u,
      ...v,
      ...baseU,
      ...baseU,
      ...v,
      ...baseV,
    );
  }
  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions(positions);
  // Pale tips catch light while the roots recede into the soil.
  const shades: number[] = [];
  for (let i = 1; i < positions.length; i += 3) {
    const y = positions[i];
    const facet = [0.68, 0.9, 0.48, 0.74, 1, 0.52][Math.floor(i / 27)];
    if (y === 1) shades.push(255, 240, 255, 255);
    else if (y > 0) shades.push(164 * facet, 94 * facet, 255 * facet, 255);
    else shades.push(53, 21, 84, 255);
  }
  mesh.setColors32(shades);
  mesh.setNormals(
    pc.calculateNormals(
      positions,
      Array.from({ length: positions.length / 3 }, (_, i) => i),
    ),
  );
  mesh.update();
  function crystal(parent: pc.Entity, material: pc.StandardMaterial) {
    const e = new pc.Entity("ore");
    e.addComponent("render", {
      meshInstances: [new pc.MeshInstance(mesh, material)],
      castShadows: material === gemMaterial || material === richMaterial,
    });
    parent.addChild(e);
    return e;
  }
  const sparkMaterial = luminous(new pc.Color(0.94, 0.65, 1), 2.5);
  const sparks: { entity: pc.Entity; phase: number; height: number }[] = [];
  const clusters: pc.Entity[] = [];
  for (const [index, vein] of veins.entries()) {
    const cluster = new pc.Entity("resource vein");
    root.addChild(cluster);
    clusters.push(cluster);
    if (vein.rich) cluster.setLocalScale(1.14, 1.24, 1.14);
    cluster.setLocalPosition(vein.x, 0.02, vein.z);
    for (let j = 0; j < 9; j++) {
      const angle = j * 2.399 + index,
        radius = j ? 0.5 + (j % 3) * 0.45 : 0;
      const e = crystal(cluster, vein.rich ? richMaterial : gemMaterial),
        height = j ? 0.9 + ((j * 7 + index) % 5) * 0.31 : 2.65;
      e.setLocalPosition(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      e.setLocalScale(0.72 + (j % 3) * 0.14, height, 0.72 + (j % 3) * 0.14);
      e.setLocalEulerAngles(Math.sin(angle) * 24, 0, -Math.cos(angle) * 24);
      if (j % 2 === 0) {
        const spark = crystal(cluster, sparkMaterial);
        spark.setLocalPosition(
          Math.cos(angle) * radius,
          height + 0.1,
          Math.sin(angle) * radius,
        );
        sparks.push({ entity: spark, phase: j * 1.7 + index, height });
      }
    }
  }
  const lifeMaterials = colors.map((color) => luminous(color, 1.5));
  const slots = Array.from({ length: 14 }, () => ({
    kind: -1,
    entity: null as pc.Entity | null,
    motes: [] as pc.Entity[],
  }));
  const previews = assets.map((_, kind) => {
    const e = model(kind, 0, true);
    e.enabled = false;
    root.addChild(e);
    return e;
  });
  root.once("destroy", () => {
    for (const material of ownedMaterials) material.destroy();
    mesh.destroy();
  });
  return (buildings, time, ghost) => {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i],
        b = buildings[i];
      const kind = b && b.hp > 0 && b.kind >= 0 && b.kind < 4 ? b.kind : -1;
      if (slot.kind !== kind) {
        slot.entity?.destroy();
        slot.entity = null;
        slot.motes = [];
        slot.kind = kind;
        if (kind >= 0) {
          const rich =
            kind === 1 &&
            veins.some((v) => v.rich && v.x === b.x && v.z === b.z);
          slot.entity = model(kind, i < 7 ? 0 : 1, false, rich);
          root.addChild(slot.entity);
          if (kind === 1 || kind === 2) {
            for (let j = 0; j < 3; j++)
              slot.motes.push(
                crystal(
                  slot.entity,
                  rich ? gold : lifeMaterials[i < 7 ? 0 : 1],
                ),
              );
          }
        }
      }
      if (!slot.entity || !b) continue;
      const duration = [0, 80, 120, 80][kind];
      const progress = duration
        ? pc.math.clamp(1 - b.ticks / duration, 0, 1)
        : 1;
      const rise = progress * progress * (3 - 2 * progress);
      slot.entity.setLocalPosition(b.x, 0, b.z);
      slot.entity.setLocalScale(1, 0.2 + 0.8 * rise, 1);
      for (const [j, mote] of slot.motes.entries()) {
        mote.enabled = progress === 1;
        const phase = (((time * 0.5 + j / 3 + i * 0.17) % 1) + 1) % 1;
        const angle = j * 2.094 + time * 0.35;
        mote.setLocalPosition(
          Math.cos(angle) * (kind === 1 ? 0.65 : 1.2),
          0.6 + phase * 1.8,
          Math.sin(angle) * 0.65,
        );
        const size = Math.sin(phase * Math.PI) * 0.09;
        mote.setLocalScale(size, size * 1.8, size);
        mote.setLocalEulerAngles(0, time * 60 + j * 90, 20);
      }
    }
    clusters.forEach((cluster, i) => {
      const vein = veins[i];
      cluster.enabled = !buildings.some(
        (b) => b.kind === 1 && b.x === vein.x && b.z === vein.z && b.ticks < 40,
      );
    });
    for (const spark of sparks) {
      const size =
        Math.pow(Math.max(0, Math.sin(time * 2.1 + spark.phase)), 12) * 0.11;
      spark.entity.setLocalScale(size, size * 2.4, size);
      spark.entity.setLocalEulerAngles(0, time * 35, 25);
    }
    for (let kind = 0; kind < previews.length; kind++) {
      const preview = previews[kind];
      preview.enabled = ghost?.kind === kind;
      if (!preview.enabled || !ghost) continue;
      preview.setLocalPosition(
        ghost.x,
        0.04 + Math.sin(time * 3) * 0.025,
        ghost.z,
      );
      for (const component of preview.findComponents(
        "render",
      ) as pc.RenderComponent[])
        for (const mi of component.meshInstances)
          mi.material = ghostMaterials[ghost.valid ? 0 : 1];
    }
  };
}
