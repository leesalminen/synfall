import { squadSize } from "./army";
import * as pc from "playcanvas";
import { world } from "./world";
export async function render(canvas: HTMLCanvasElement, n: number) {
  const device = await pc.createGraphicsDevice(canvas, {
    deviceTypes: ["webgpu", "webgl2"],
    antialias: true,
  });
  const app = new pc.Application(canvas, { graphicsDevice: device });
  device.maxPixelRatio = Math.min(devicePixelRatio, 1.6);
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  window.addEventListener("resize", () => app.resizeCanvas());
  const camera = new pc.Entity();
  camera.addComponent("camera", {
    fov: 35,
    nearClip: 0.5,
    farClip: 320,
    clearColor: new pc.Color(0.28, 0.43, 0.47),
  });
  app.root.addChild(camera);
  app.scene.ambientLight = new pc.Color(0.49, 0.54, 0.7);
  app.scene.fog.type = pc.FOG_LINEAR;
  app.scene.fog.color = new pc.Color(0.51, 0.69, 0.71);
  const sun = new pc.Entity();
  sun.addComponent("light", {
    type: "directional",
    color: new pc.Color(1, 0.91, 0.78),
    intensity: 1.47,
    castShadows: true,
    shadowDistance: 100,
    shadowResolution: 2048,
    normalOffsetBias: 0.025,
    shadowBias: 0.2,
    shadowIntensity: 0.92,
  });
  sun.setEulerAngles(-32, 55, 0);
  app.root.addChild(sun);
  const map = world(app);
  const roster = ["vanguard", "walker", "siege"];
  const assets = await Promise.all(
    roster.map(
      (name) =>
        new Promise<pc.Asset>((resolve, reject) =>
          app.assets.loadFromUrl(`/${name}.glb`, "container", (err, a) =>
            err ? reject(err) : resolve(a!),
          ),
        ),
    ),
  );
  const batches: {
    start: number;
    size: number;
    data: Float32Array<ArrayBuffer>;
    buffer: pc.VertexBuffer;

    leg: number;
    part: pc.Entity;
  }[] = [];
  for (let team = 0; team < 2; team++) {
    for (const [index, asset] of assets.entries()) {
      const walker: pc.Entity = (
        asset.resource as pc.ContainerResource
      ).instantiateRenderEntity();
      app.root.addChild(walker);
      for (const name of ["body", "left", "right"]) {
        const part = walker.findByName(name) as pc.Entity;
        const data = new Float32Array(squadSize * 16);
        const buffer = new pc.VertexBuffer(
          device,
          pc.VertexFormat.getDefaultInstancingFormat(device),
          squadSize,
          { usage: pc.BUFFER_DYNAMIC },
        );
        for (const mi of part.render!.meshInstances) {
          const mat = mi.material as pc.StandardMaterial;
          if (mat.name === "team" || mat.name === "optic") {
            const m = mat.clone(),
              color = new pc.Color().fromString(team ? "#ef2523" : "#00badf");
            m.diffuse = color;
            m.emissive = color.clone();
            m.emissiveIntensity = mat.name === "optic" ? 3 : 0.22;
            m.update();
            mi.material = m;
          }
          mi.setInstancing(buffer);
        }
        batches.push({
          data,
          buffer,
          start: team * n + index * squadSize,
          size: squadSize,
          leg: name === "body" ? 0 : name === "left" ? 1 : -1,
          part,
        });
      }
    }
  }
  const scale = new pc.Vec3(0.88, 0.88, 0.88),
    mat = new pc.Mat4(),
    q = new pc.Quat(),
    p = new pc.Vec3();
  function draw(state: Float32Array, x: number, z: number, d: number) {
    camera.setPosition(x, d * 0.8, z + d * 0.6);
    camera.lookAt(x, 0, z);
    sun.light!.shadowDistance = Math.max(100, d + 32);
    app.scene.fog.start = d - 3;
    app.scene.fog.end = d + 53;
    // Cull before instancing. A single visible walker would otherwise draw
    // every walker of its class, including the army at the other base.
    const halfHeight = Math.tan((camera.camera!.fov * Math.PI) / 360);
    const halfWidth = (halfHeight * device.width) / device.height;
    for (const batch of batches) {
      let count = 0;
      for (let i = batch.start; i < batch.start + batch.size; i++) {
        let k = i * 6;
        if (state[k + 3] <= 0) continue;
        const dz = state[k + 1] - z;
        const depth = d - dz * 0.6;
        if (
          Math.abs(state[k] - x) > depth * halfWidth + 9 ||
          Math.abs(dz * 0.8) > depth * halfHeight + 9
        )
          continue;
        const a = state[k + 2],
          stride = Math.sin(state[k + 4]) * batch.leg;
        p.set(
          state[k] + Math.sin(a) * stride * 0.34,
          batch.leg
            ? Math.max(0, Math.sin(state[k + 4] * 2) * batch.leg) * 0.17
            : Math.abs(Math.sin(state[k + 4])) * 0.04,
          state[k + 1] + Math.cos(a) * stride * 0.34,
        );
        q.setFromEulerAngles(0, (a * 180) / Math.PI, 0);
        mat.setTRS(p, q, scale);
        batch.data.set(mat.data, count++ * 16);
      }
      batch.buffer.setData(batch.data.buffer);
      batch.part.render!.enabled = count > 0;
      for (const mi of batch.part.render!.meshInstances)
        mi.instancingCount = count;
    }
  }
  return { app, camera: camera.camera!, draw, map };
}
