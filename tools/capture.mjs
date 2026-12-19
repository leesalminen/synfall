import assert from "node:assert/strict";
import { chromium } from "playwright";

// Run against a running solo game, e.g. URL=http://127.0.0.1:4192/ npm run capture
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1133, height: 744 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("response", (response) => {
    if (response.status() >= 400)
      errors.push(`${response.status()} ${response.url()}`);
  });

  const card = (name) => page.locator(".deck-card").filter({ hasText: name });
  const tab = (name) => page.locator(".deck-head").getByText(name).tap();
  const stock = page.locator(".stock");
  const held = page.locator(".raceRow strong").first();
  const screenshot = async (name) => {
    const path = `/tmp/foundry-${name}.png`;
    await page.screenshot({ path, scale: "css" });
    console.log(path);
  };

  await page.goto(process.env.URL || "http://localhost:5173/");
  assert.deepEqual(errors, [], "Failed to load the game");
  await page.getByText("Start game", { exact: true }).tap();
  await page.locator(".countdown").waitFor({ state: "hidden" });
  await card("Vanguard").waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await stock.locator("i").textContent(), "+3/s");
  assert.equal(await held.textContent(), "0");
  await screenshot("home");
  await page.getByRole("button", { name: "Deselect" }).tap();
  await page.getByTitle("Center on A").waitFor();
  await page
    .locator(".deck-row")
    .getByRole("button", { name: "Move" })
    .isDisabled()
    .then((disabled) => assert.ok(disabled));

  const count = (n) =>
    page
      .locator(".hint b")
      .filter({ hasText: "× " + n })
      .waitFor({ timeout: 5000 });
  await page.touchscreen.tap(459, 205);
  await count(1);
  await page.touchscreen.tap(530, 205);
  await count(2);
  await page.touchscreen.tap(530, 205);
  await count(1);
  const session = await page.context().newCDPSession(page);
  const gesture = (type, ...touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  await gesture("touchStart", { x: 415, y: 145 });
  await page.waitForTimeout(480);
  await gesture("touchMove", { x: 710, y: 310 });
  await screenshot("select");
  await gesture("touchEnd");
  await count(6);
  await page.touchscreen.tap(332, 185);
  await page
    .locator(".hint")
    .getByText(/Moving/)
    .waitFor();
  await count(6);
  console.log(
    "Individual toggle, hold and drag selection and group move passed",
  );
  await tab("Train");
  assert.ok(await card("Strider").isDisabled());
  await tab("Build");

  // Only battlefield taps use coordinates, measured in the initial home view.
  const field = page.locator("#overlay");
  await card("Extractor").tap();
  await field.tap({ position: { x: 120, y: 420 } }); // Left ore deposit
  await card("Extractor").getByText("1/5").waitFor();
  await card("Factory").tap();

  await page.locator(".deck-factory[data-ready]").waitFor();
  await screenshot("build");

  // SwiftShader can run slower than the game clock. Wait on the HUD.
  await stock.getByText("+7/s", { exact: true }).waitFor({ timeout: 60000 });
  await page
    .locator('.deck-factory[data-ready="true"]')
    .waitFor({ timeout: 60000 });
  await tab("Army");
  await field.tap({ position: { x: 316, y: 250 } });
  await page.locator('.deck[data-tab="Train"]').waitFor();
  await card("Strider").tap({ timeout: 60000 });
  await card("Strider").getByText(/^\+1/).waitFor();
  await screenshot("train");

  await tab("Army");
  await card("Vanguard").tap();
  assert.equal(await card("Vanguard").getAttribute("aria-pressed"), "true");
  await field.tap({ position: { x: 350, y: 268 } });
  await page
    .locator(".hint")
    .getByText(/Moving/)
    .waitFor();
  await page.locator(".deck-row").getByRole("button", { name: "Patrol" }).tap();
  await field.tap({ position: { x: 325, y: 243 } });
  await page
    .locator(".hint")
    .getByText(/Patrol 2/)
    .waitFor();
  await field.tap({ position: { x: 780, y: 257 } });
  await card("Vanguard").locator("[aria-label=Patrolling]").waitFor();
  await screenshot("patrol");
  await page.getByTitle("Send to A").tap();
  await card("Strider").filter({ hasText: "×3" }).waitFor({ timeout: 60000 });
  await stock.getByText("7/102").waitFor();

  // The relay count proves the squad arrived and captured a relay after the tap.
  await held.filter({ hasText: /^[1-9]/ }).waitFor({ timeout: 180000 });
  await screenshot("relay");
  await page.getByTitle("Pause (Esc)").tap();
  await page.getByText("Restart skirmish").tap();
  await page.locator(".countdown").waitFor({ state: "hidden" });
  await tab("Build");
  assert.equal(await held.textContent(), "0");
  assert.equal(await stock.locator("i").textContent(), "+3/s");
  assert.ok(await card("Extractor").getByText("0/5").isVisible());
  assert.deepEqual(errors, []);
  console.log(
    "Foundry solo touch passed: income, factory, training, relay and restart",
  );
} finally {
  await browser.close();
}
