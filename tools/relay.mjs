import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
const url = process.env.URL || "http://localhost:4173/";
const errors = [];
async function load(href, hasTouch = false) {
  const p = await browser.newPage({
    hasTouch,
    viewport: hasTouch
      ? { width: 1133, height: 744 }
      : { width: 1360, height: 800 },
  });
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  await p.goto(href);
  await p.locator(".deck").waitFor();
  return p;
}
try {
  const p = await load(new URL("/?host", url).href);
  await p.locator(".qr").waitFor();
  const invite = new URL(await p.locator("input").inputValue());
  console.log("Joining via", invite.origin);
  const guest = await load(invite.href, true);
  await guest.getByText("Join match").tap();
  const players = [p, guest];
  await p.getByRole("button", { name: "Ready", exact: true }).click();
  await p.getByText("Waiting for your friend…").waitFor();
  await guest.getByRole("button", { name: "Ready", exact: true }).tap();
  for (const page of players) {
    await page.locator(".veil").waitFor({ state: "hidden" });
    await page.locator(".countdown").waitFor({ state: "hidden" });
  }
  console.log("Both players ready, countdown complete");
  for (const page of players)
    await page.locator(".deck-head button").nth(1).click();
  await p.screenshot({ path: "/tmp/host.png" });
  await guest.screenshot({ path: "/tmp/guest.png" });
  await p.locator(".deck-card").first().click();
  await p.mouse.click(273, 442);
  await p.locator(".deck-card").nth(1).click();

  await guest.locator(".deck-card").first().tap();
  await guest.touchscreen.tap(155, 314);
  await Promise.all(
    players.map((page) =>
      page.locator(".stock").getByText("+7/s").waitFor({ timeout: 20000 }),
    ),
  );
  await p.screenshot({ path: "/tmp/foundry.png" });
  console.log("Both players mining");
  await p.keyboard.press("1");
  await p.locator(".race button").first().click();
  await guest.locator(".deck-head button").first().tap();
  await guest.locator(".deck-card").first().tap();
  await guest.locator(".race button").last().tap();
  await Promise.all(
    players.map((page) =>
      page.waitForFunction(
        () =>
          [...document.querySelectorAll(".race strong")].every(
            (e) => Number(e.textContent) > 0,
          ),
        undefined,
        { timeout: 70000 },
      ),
    ),
  );
  await guest.close();
  await p.getByText("Friend disconnected").waitFor();
  await p.getByText("Return to solo").click();
  await p.getByRole("button", { name: "Start game" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Two-browser invite, touch and mouse orders, mirrored relay counts, disconnect and solo return passed",
  );
} finally {
  await browser.close();
}
