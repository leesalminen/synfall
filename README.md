# SYNFALL

A 3D real-time strategy game for desktop and tablet browsers. Command up to 102 walkers on Verdant Reach. Play solo against the computer or challenge a friend on the same Wi-Fi.

**How to win** — Control A, B and C at the same time to permanently drop the enemy HQ shield. Then destroy their HQ.

![Blue walkers and their headquarters on Verdant Reach](assets/verdant-reach.webp)

## Quick start

Only the host computer needs [Node.js](https://nodejs.org/en/download) (22.12 or later, current LTS recommended). The other player just needs a browser.

1. [Download synfall.zip](https://github.com/leesalminen/synfall/releases/latest/download/synfall.zip) and extract it. The game, artwork and server dependencies are included.
2. Open a terminal in the folder containing `server.mjs`. On Windows, right-click in the folder and choose **Open in Terminal**.
3. Run this command and keep the terminal open while you play.

   ```sh
   node server.mjs
   ```

4. Open [http://localhost:4173](http://localhost:4173) on that computer. Choose **Start game** for solo play. Press **Ctrl+C** in the terminal when you're finished.

Use the linked **synfall.zip** for this setup. GitHub’s **Code → Download ZIP** contains the source files and requires the [build steps](#build-from-source).

## Play with a friend

1. Connect both devices to the same trusted Wi-Fi network.
2. On the host computer, choose **Play a friend** or open [the invite screen](http://localhost:4173/?host).
3. Scan the QR code with the second device or open the invite link there. Choose **Join match**.
4. Both players choose **Ready**. After the countdown, each player sees their own army in blue. The host starts in the south and the guest in the north.

Choose **Rematch** on both devices to play again. The menu doesn't pause a duel. Closing or reloading either tab ends the room.

### If the second device can't connect

- Open the network address printed by the terminal on the host computer, then choose **Play a friend** there. Use the address for your Wi-Fi connection if several appear. On a tablet, `localhost` points to the tablet itself.
- Allow Node.js through the host firewall on your private network. Guest Wi-Fi may block connections between devices.
- The server listens on port 4173 by default. Set `PORT` to use another port or `HOST=127.0.0.1` to restrict play to the host computer. The server is intended for trusted local networks and has no account or login system.

## Your first match

- **Move out.** Vanguard starts selected. Choose A, B or C at the top to send your squad. Walkers fire automatically. Keep more walkers than your opponent inside the ring for 12 seconds to take a neutral relay.
- **Mine.** Open **Build → Extractor** and choose a purple crystal near HQ. It costs 60 ore and starts mining after four seconds. Purple deposits add 4 ore per second and gold deposits add 8.
- **Reinforce.** Choose **Build → Factory** to spend 100 ore and build beside HQ. **Train** opens automatically. Strider and Siege unlock after six seconds. Queue up to 16 walkers, with room for 34 of each type in your army.
- **Finish the fight.** Once you control all three relays, select your army and choose **Attack enemy HQ**. The shield stays down even if you lose a relay.

| Action | Desktop | Tablet |
| --- | --- | --- |
| Select a squad | Press 1, 2 or 3 | Tap a squad card |
| Select a group | Drag a box | Hold until a ring appears, then drag |
| Add or remove a walker | Shift-click | Tap the walker |
| Move and fight | Right-click the ground | Tap the ground |
| Clear selection | Click empty ground or press Esc | Tap × |
| Pan and zoom | WASD or arrows, scroll wheel | Drag with one finger, pinch with two |
| Patrol | Press P and choose two points | Tap the loop icon and choose two points |

## Build from source

Install [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) 22.12+ with npm, and [Rust via rustup](https://rustup.rs/). The Blender exports are included. The first build downloads packages and compiles the WebAssembly tools.

```sh
git clone https://github.com/leesalminen/synfall.git
cd synfall
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
npm ci
npm run build
npm start
```

Open [http://localhost:4173](http://localhost:4173). Keep the wasm-bindgen CLI version matched to Cargo.lock. For live frontend development, use `npm run dev` and open the URL Vite prints. Restart that command after Rust changes to rebuild the simulation and reload the room server.

The React and PlayCanvas client and the Node.js duel server share the same Rust simulation compiled to WebAssembly. Serving only `dist/` supports solo play. Multiplayer requires the WebSocket server.

### Testing and artwork

- `npm test` runs the Rust tests. `npm run benchmark` runs three headless matches.
- After building, `npm run duel` starts an isolated server and checks multiplayer, HQ victory, rematch and disconnects.
- With a server running, set `URL` to its address and run `npm run capture` for a tablet smoke test or `npm run relay` for a two-browser duel. Set `CHROME` to the Chromium executable if it isn't at `/usr/bin/chromium`.
- Blender 5.3 is optional. Run `npm run asset` for Strider, `npm run asset -- -- vanguard` or `npm run asset -- -- siege` for the other walkers, and `blender -b -P tools/buildings.py` for structures.
- See the [concept art](assets/concepts) and [terrain credits](public/terrain/CREDITS.txt).
