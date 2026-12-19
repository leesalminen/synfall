import assert from "node:assert/strict";
import { on, once } from "node:events";
import WebSocket from "ws";
import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import sirv from "sirv";
import { rooms } from "../rooms.mjs";

const teamSize = 102;
const statusLength = 377;
const base = (team) => 235 + team * 69;

export async function duel() {
  // Exercise the production assets and room relay on an isolated, fresh server.
  const server = createServer(sirv("dist"));
  rooms(server);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = new URL("/play", origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const host = new WebSocket(url);
  const guest = new WebSocket(url);
  const send = (ws, msg) => ws.send(JSON.stringify(msg));
  const timeout = setTimeout(() => {
    throw new Error("Duel timed out");
  }, 210000);

  try {
    const opened = Promise.all([once(host, "open"), once(guest, "open")]);
    const response = await fetch(origin);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<html[\s>]/i);
    await opened;
    send(host, { type: "host" });
    const { id } = JSON.parse((await once(host, "message"))[0]);
    const players = [host, guest];
    const streams = players.map((ws) => on(ws, "message"));
    const packets = [];
    async function frame(i) {
      const {
        value: [data, binary],
      } = await streams[i].next();
      if (!binary) return JSON.parse(data);
      packets[i] = new Float32Array(
        data.buffer,
        data.byteOffset,
        data.length / 4,
      );
      return packets[i].subarray(2 * teamSize * 6);
    }
    async function start() {
      const began = Date.now();
      for (const value of [3, 2, 1]) {
        for (const i of [0, 1]) {
          assert.deepEqual(await frame(i), { type: "countdown", value });
          send(players[i], { type: "order", ids: [], x: 8, z: 124, mode: 7 });
          send(players[i], {
            type: "patrol",
            ids: [0],
            ax: 0,
            az: 0,
            bx: 10,
            bz: 10,
          });
        }
        if (value < 3)
          assert.ok(Date.now() - began >= (3 - value) * 1000 - 100);
      }
      for (const i of [0, 1]) {
        assert.deepEqual(await frame(i), {
          type: "start",
          seat: i,
        });
        const status = await frame(i);
        assert.deepEqual([status[0], status[2], status[8]], [1, 0, 0]);
        assert.equal(status.length, statusLength);
        assert.equal(status[1], 0);
        assert.equal(status[base(0)], 220);
        assert.notEqual(status[29], 14);
      }
      assert.ok(Date.now() - began >= 2900);
    }
    send(guest, { type: "join", id });
    for (const i of [0, 1])
      assert.deepEqual(await frame(i), { type: "lobby", seat: i });
    send(host, { type: "ready" });
    for (const i of [0, 1])
      assert.deepEqual(await frame(i), {
        type: "ready",
        players: [true, false],
      });
    send(host, { type: "ready" });
    send(host, { type: "order", ids: [], x: 8, z: 124, mode: 7 });
    send(guest, { type: "ready" });
    for (const i of [0, 1])
      assert.deepEqual(await frame(i), {
        type: "ready",
        players: [true, true],
      });
    await start();
    assert.deepEqual(packets[0], packets[1]);
    {
      // Compare both clients on every tick while exercising both authoritative seats.
      async function until(check) {
        for (;;) {
          const [a, b] = await Promise.all([frame(0), frame(1)]);
          assert.deepEqual(packets[0], packets[1]);
          assert.deepEqual(a, b);
          assert.equal(a.length, statusLength);
          if (check(a)) return a;
        }
      }
      const building = (s, team, kind) => {
        const offset = base(team) + 20;
        for (let i = 0; i < 7; i++) {
          const b = s.subarray(offset + i * 7, offset + (i + 1) * 7);
          if (b[0] === kind) return b;
        }
      };
      const initial = await until(() => true);
      for (const team of [0, 1]) {
        const o = base(team);
        assert.ok(initial[o] >= 220 && initial[o] < 225);
        assert.equal(initial[o + 1], 3);
        assert.equal(initial[o + 3], 0);
        assert.deepEqual([...initial.subarray(o + 4, o + 8)], [-1, -1, -1, -1]);
        const headquarters = building(initial, team, 0);
        assert.ok(headquarters?.[3] > 0);
        assert.deepEqual(
          [...headquarters.subarray(1, 3)],
          [0, team === 0 ? 136 : -136],
        );
      }
      assert.deepEqual(
        [
          initial[14],
          initial[15],
          initial[19],
          initial[20],
          initial[24],
          initial[25],
        ],
        [-104, -10, 0, 0, 104, 10],
      );
      const earned = await until((s) => s[0] >= initial[0] + 20);
      for (const team of [0, 1])
        assert.ok(earned[base(team)] > initial[base(team)]);
      for (const [team, ws] of players.entries()) {
        const sign = team === 0 ? 1 : -1;
        send(ws, { type: "order", ids: [], x: 96, z: 84 * sign, mode: 7 });
        send(ws, { type: "order", ids: [], x: 39, z: 28 * sign, mode: 6 });
        send(ws, {
          type: "order",
          ids: [],
          x: 8,
          z: team === 0 ? 124 : -124,
          mode: 7,
        });
      }
      const constructing = await until((s) =>
        [0, 1].every((t) => building(s, t, 2)?.[5] > 0),
      );
      for (const team of [0, 1]) {
        const mine = building(constructing, team, 1);
        assert.deepEqual([...mine.subarray(1, 3)], [38, team === 0 ? 28 : -28]);
        const b = building(constructing, team, 2);
        assert.deepEqual([...b.subarray(1, 3)], [8, team === 0 ? 124 : -124]);
        assert.ok(constructing[base(team)] < earned[base(team)] - 150);
      }
      const ready = await until((s) =>
        [0, 1].every((t) => building(s, t, 2)?.[5] === 0),
      );
      for (const team of [0, 1]) assert.equal(ready[base(team) + 1], 11);
      for (const ws of players)
        send(ws, { type: "order", ids: [], x: 0, z: 0, mode: 10 });
      const queued = await until((s) =>
        [0, 1].every((t) => s[base(t) + 3] === 1),
      );
      for (const team of [0, 1]) {
        assert.equal(queued[base(team) + 4], 1);
        assert.ok(queued[base(team) + 2] > 0);
      }
      await until((s) =>
        [0, 1].every((t) => s[base(t) + 3] === 0 && s[base(t) + 2] === 0),
      );
      console.log(
        "Foundry shared state, base income, both factories and both training queues passed",
      );
      const ids = Array.from({ length: teamSize }, (_, i) => i);
      const patrolIds = [0, 1, 2, 3, 34, 35, 36];
      for (const [seat, ws] of players.entries()) {
        const sign = seat === 0 ? 1 : -1;
        send(ws, {
          type: "patrol",
          ids: patrolIds,
          ax: -12,
          az: 112 * sign,
          bx: 12,
          bz: 112 * sign,
        });
      }
      await until((s) =>
        [0, 1].every((seat) =>
          patrolIds.every((i) => s[29 + teamSize * seat + i] === 14),
        ),
      );
      send(guest, { type: "order", ids, x: 155, z: -130, mode: 1 });
      for (const [lane, [x, z]] of [
        [-104, -10],
        [0, 0],
        [104, 10],
      ].entries()) {
        send(host, {
          type: "order",
          ids: patrolIds.slice(lane * 2, lane * 2 + 2),
          x,
          z,
          mode: 2,
        });
      }
      const breached = await until((s) => s[8] === 1);
      assert.equal(breached[1], 0);
      assert.deepEqual([breached[16], breached[21], breached[26]], [1, 1, 1]);
      console.log("Three relays captured, shield down, duel still live");
      send(host, { type: "order", ids, x: 0, z: -136, mode: 2 });
      await until((s) =>
        [0, 1].every((seat) =>
          patrolIds.every((i) => s[29 + teamSize * seat + i] !== 14),
        ),
      );
      console.log(
        "Both players' patrols synchronized and later orders override them",
      );
      const victory = await until((s) => s[1] === 1);
      assert.equal(building(victory, 1, 0), undefined);
      for (const ws of players) send(ws, { type: "rematch" });
      await start();
      console.log("HQ victory and two-player rematch passed");
    }
    host.close();
    assert.equal((await once(guest, "close"))[0], 4002);
    console.log("Foundry host disconnect passed");
    // Disconnect during countdown must cancel the pending start and simulation.
    const pendingHost = new WebSocket(url);
    const pendingGuest = new WebSocket(url);
    try {
      await Promise.all([
        once(pendingHost, "open"),
        once(pendingGuest, "open"),
      ]);
      const invite = once(pendingHost, "message");
      send(pendingHost, { type: "host" });
      const pendingId = JSON.parse((await invite)[0]).id;
      const lobby = Promise.all([
        once(pendingHost, "message"),
        once(pendingGuest, "message"),
      ]);
      send(pendingGuest, { type: "join", id: pendingId });
      await lobby;
      const countdownStarted = new Promise((resolve) => {
        pendingGuest.on("message", (data) => {
          if (JSON.parse(data).type === "countdown") resolve();
        });
      });
      send(pendingHost, { type: "ready" });
      send(pendingGuest, { type: "ready" });
      await countdownStarted;
      const closed = once(pendingGuest, "close");
      pendingHost.close();
      assert.equal((await closed)[0], 4002);
      await new Promise((resolve) => setTimeout(resolve, 3100));
      console.log("Countdown disconnect cleanup passed");
    } finally {
      pendingHost.terminate();
      pendingGuest.terminate();
    }
  } finally {
    clearTimeout(timeout);
    host.terminate();
    guest.terminate();
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await duel();
