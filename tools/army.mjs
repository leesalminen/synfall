// Synthetic moving formations on the real renderer. No room is opened.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { Battle, initSync } from "../src/pkg/synfall.js";
import assert from "node:assert/strict";
initSync({ module: readFileSync("src/pkg/synfall_bg.wasm") });
const sim = Battle.foundry(false);
const state = sim.state(),
  status = sim.status();
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: [
    "--enable-features=Vulkan",
    "--use-angle=vulkan",
    "--ignore-gpu-blocklist",
    "--disable-vulkan-surface",
  ],
});
let loop;
try {
  const p = await b.newPage({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 1133, height: 744 },
    }),
    errors = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  let order;
  await p.routeWebSocket("**/play", (ws) =>
    ws.onMessage((raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === "order") order = msg;
      if (msg.type !== "host") return;
      ws.send(JSON.stringify({ type: "lobby", seat: 1 }));
      ws.send(JSON.stringify({ type: "start", seat: 1 }));
      loop = setInterval(() => {
        status[0]++;
        for (let i = 0; i < 204; i++) {
          const j = i % 102,
            side = i < 102 ? 1 : -1;
          state.set(
            [
              ((j % 17) - 8) * 2.65 + Math.sin(status[0] * 0.05),
              -130 + side * (Math.floor(j / 17) * 2.65 + 2),
              side > 0 ? 0 : Math.PI,
              100,
              status[0] * 0.24,
              -1,
            ],
            i * 6,
          );
        }
        ws.send(Buffer.from(new Float32Array([...state, ...status]).buffer));
      }, 50);
    }),
  );
  await p.goto(
    new URL("/?host", process.env.URL || "http://localhost:4173/").href,
  );
  await p.getByText("102/102", { exact: true }).waitFor({ timeout: 15000 });
  await p.getByRole("button", { name: "All", exact: true }).tap();
  await p.locator(".hint b").filter({ hasText: "× 102" }).waitFor();
  await p.getByTitle("Zoom out").tap();
  await p.getByTitle("Zoom out").tap();
  await p.waitForTimeout(1000);
  await p.screenshot({ path: "/tmp/big-army.jpg" });
  console.log(
    "204 moving walkers, frames per second:",
    await p.evaluate(
      () =>
        new Promise((resolve) => {
          let n = 0,
            start = performance.now();
          function frame(t) {
            n++;
            if (t - start > 3000) resolve((1000 * n) / (t - start));
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }),
    ),
  );
  await p.touchscreen.tap(350, 150);
  await p.waitForTimeout(300);
  assert.equal(new Set(order.ids).size, 102);
  assert.ok(order.ids.includes(101));
  assert.deepEqual(errors, []);
  console.log("All 102 sent from guest seat");
} finally {
  clearInterval(loop);
  await b.close();
}
