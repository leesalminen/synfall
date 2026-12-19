import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: [
    "--enable-features=Vulkan",
    "--use-angle=vulkan",
    "--ignore-gpu-blocklist",
    "--disable-vulkan-surface",
  ],
});
try {
  const p = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 1133, height: 744 },
  });
  await p.goto(process.env.URL || "http://localhost:4173/");
  await p.getByText("Start game", { exact: true }).tap();
  await p.locator(".countdown").waitFor({ state: "hidden" });
  await p.evaluate(() => {
    const canvas = document.querySelector("#overlay"),
      ctx = canvas.getContext("2d");
    // Track a stationary selection ring. Panning changes its center, zoom changes its radius.
    const ell = ctx.ellipse.bind(ctx);
    ctx.ellipse = (...args) => {
      if (args[2] > 10 && args[2] < 45 && args[0] > 0 && args[0] < 1100)
        window.marker = args.slice(0, 3);
      return ell(...args);
    };
    window.fire = (type, coords) => {
      const targetTouches = coords.map(
        ([clientX, clientY], identifier) =>
          new Touch({ identifier, target: canvas, clientX, clientY }),
      );
      canvas.dispatchEvent(
        new TouchEvent(type, {
          touches: targetTouches,
          targetTouches,
          cancelable: true,
        }),
      );
    };
  });
  const get = async () => {
    await p.waitForTimeout(740);
    const a = await p.evaluate(() => window.marker);
    console.log(a);
    return a;
  };
  const send = (...seq) =>
    p.evaluate(
      (events) => events.forEach(([t, ...c]) => window.fire("touch" + t, c)),
      seq,
    );
  const first = await get();
  await send(["start", [460, 205]], ["move", [540, 205]], ["end"]);
  const pan = await get();
  assert.ok(pan[0] > first[0] + 50 && Math.abs(pan[2] - first[2]) < 0.1);
  await send(
    ["start", [350, 300]],
    ["start", [350, 300], [650, 300]],
    ["move", [320, 300], [680, 300]],
    ["end", [320, 300]],
  );
  const zoom = await get();
  assert.ok(zoom[2] > pan[2] + 2);
  await send(["move", [230, 300]], ["end"]);
  const lifted = await get();
  assert.ok(lifted[0] < zoom[0] - 50 && Math.abs(lifted[2] - zoom[2]) < 0.1);
  await send(
    ["start", [350, 300]],
    ["start", [350, 300], [650, 300]],
    ["cancel"],
    ["start", [330, 300]],
    ["move", [390, 300]],
    ["end"],
  );
  const afterCancel = await get();
  assert.ok(
    afterCancel[0] > lifted[0] + 35 &&
      Math.abs(afterCancel[2] - lifted[2]) < 0.1,
  );
  await p.getByRole("button", { name: "Patrol", exact: true }).tap();
  await send(["start", [350, 300]], ["move", [280, 300]], ["end"]);
  const armed = await get();
  assert.ok(
    armed[0] < afterCancel[0] - 35 && Math.abs(armed[2] - afterCancel[2]) < 0.1,
  );
  await p.getByText(/Patrol 1\/2/).waitFor({ timeout: 3000 });
  console.log(
    "One finger over units, pinch, remaining finger, cancellation recovery and pan during patrol passed",
  );
} finally {
  await browser.close();
}
