import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.goto(process.env.URL || "http://localhost:4173/");
  await page.getByRole("button", { name: "Start game" }).waitFor();
  await page.screenshot({ path: "/tmp/desktop-start.jpg" });
  await page.getByRole("button", { name: "Start game" }).click();
  await page.locator(".countdown").waitFor({ state: "hidden" });
  await page.locator('.deck[data-tab="Army"]').waitFor();
  const cleared = page.getByTitle("Center on A");
  await page.mouse.click(368, 220);
  await cleared.waitFor();
  await page.keyboard.press("1");
  await page.keyboard.press("Escape");
  await cleared.waitFor();
  await page.keyboard.press("1");
  for (const name of ["Army", "Build", "Train"]) {
    await page.locator(".deck-head").getByText(name).click();
    const images = page.locator(".deck-card img");
    assert.equal(await images.count(), 3);
    await images.evaluateAll((imgs) =>
      Promise.all(imgs.map((i) => i.decode())),
    );
    assert.ok(
      await images.evaluateAll((imgs) =>
        imgs.every((i) => i.naturalWidth >= 100 && i.clientHeight > 16),
      ),
    );
    await page.screenshot({ path: "/tmp/desktop-" + name + ".jpg" });
    console.log(name, "portraits decoded");
  }
  await page.locator(".deck-factory").click();
  await page.locator(".deck-factory[data-ready=true]").waitFor();
  await page.keyboard.press("1");
  await page.mouse.click(452, 289);
  await page.locator(".deck[data-tab=Train]").waitFor();
  console.log("Factory label passed");
  await page.keyboard.press("b");
  await page.mouse.click(1110, 378);
  await page.locator(".stock").getByText("+7/s").waitFor();
  console.log("Mine label passed");
  await page.keyboard.press("2");
  await page.mouse.click(425, 350, { button: "right" });
  await page
    .locator(".hint")
    .getByText(/Moving/)
    .waitFor();
  await page.screenshot({ path: "/tmp/desktop-move.jpg" });
  await page.keyboard.down("w");
  await page.waitForTimeout(450);
  await page.keyboard.up("w");
  await page.keyboard.press("Tab");
  await page.locator(".radar.expanded").waitFor();
  await page.screenshot({ path: "/tmp/desktop-map.jpg" });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.getByTitle("Send to A").click();
  await page
    .locator(".hint")
    .getByText(/Moving to A/)
    .waitFor();
  await page.keyboard.press("b");
  await page.locator(".deck-card").first().click();
  await page.keyboard.press("Tab");
  const map = page.locator("#map");
  const rect = await map.boundingBox();
  await map.click({
    position: {
      x: rect.width * (0.5 + 38 / 392),
      y: rect.height * (0.5 + 28 / 392),
    },
  });
  await page
    .locator(".stock")
    .getByText("+15/s", { exact: true })
    .waitFor({ timeout: 60000 });
  await page.screenshot({ path: "/tmp/desktop-rich.jpg" });
  console.log("Rich mine producing +8/s");
  assert.deepEqual(errors, []);
  console.log(
    "Desktop selection, right-click, tactical map and relay order passed",
  );
} finally {
  await browser.close();
}
