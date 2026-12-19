import { WebSocketServer } from "ws";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { Battle, initSync } from "./src/pkg/synfall.js";

export function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a.family === "IPv4" && !a.internal &&
      /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(a.address))
    .map((a) => a.address);
}

export function rooms(server) {
  initSync({ module: readFileSync("src/pkg/synfall_bg.wasm") });
  const games = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on("upgrade", (req, socket, head) => {
    if (req.url != "/play") return;
    if (
      req.headers.origin &&
      !["http://" + req.headers.host, "https://" + req.headers.host].includes(
        req.headers.origin,
      )
    )
      return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (ws) =>
      sockets.emit("connection", ws, req),
    );
  });
  sockets.on("connection", (ws, req) => {
    let room, seat;
    ws.on("error", () => ws.terminate());
    const send = (data) => ws.send(JSON.stringify(data));
    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (!room) {
        if (msg.type === "host") {
          const id = randomBytes(9).toString("hex");
          room = {
            id,
            players: [ws],
            votes: new Set(),
            ready: [false, false],
            phase: "lobby",
          };
          games.set(id, room);
          seat = 0;
          send({ type: "invite", id, lan: lanAddresses()[0] });
        } else if (msg.type === "join") {
          const match = games.get(msg.id);
          if (!match || match.players.length !== 1)
            return ws.close(4001, "Room full or closed");
          room = match;
          seat = 1;
          room.players.push(ws);
          room.players.forEach((p, seat) =>
            p.send(JSON.stringify({ type: "lobby", seat })),
          );
        }
        return;
      }
      if (msg.type === "ready" && room.phase === "lobby" && room.players.length === 2) {
        if (room.ready[seat]) return;
        room.ready[seat] = true;
        broadcast(room, { type: "ready", players: room.ready });
        if (room.ready.every(Boolean)) countdown(room);
        return;
      }
      if (room.phase !== "playing" || !room.game) return;
      if (msg.type === "rematch" && room.game.finished()) {
        room.votes.add(seat);
        if (room.votes.size === 2) countdown(room);
      }
      if (msg.type === "order" || msg.type === "patrol") {
        const { ids } = msg;
        if (
          !Array.isArray(ids) ||
          ids.length > room.teamSize ||
          !ids.every((i) => Number.isInteger(i) && i >= 0 && i < room.teamSize)
        )
          return;
        const units = [...new Set(ids)];
        if (msg.type === "patrol") {
          const { ax, az, bx, bz } = msg;
          if (![ax, az, bx, bz].every(Number.isFinite)) return;
          room.game.patrol(seat, units, ax, az, bx, bz);
          return;
        }
        const { x, z, mode } = msg;
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(z) ||
          !Number.isInteger(mode) ||
          mode < 0 ||
          mode > 13
        )
          return;
        room.game.command(seat, units, x, z, mode);
      }
    });
    ws.once("close", () => {
      if (!room || !games.delete(room.id)) return;
      clearInterval(room.timer);
      clearTimeout(room.countdownTimer);
      room.game?.free();
      room.game = null;
      for (const p of room.players)
        if (p !== ws) p.close(4002, "Friend disconnected");
    });
  });
  function broadcast(room, message) {
    for (const p of room.players) p.send(JSON.stringify(message));
  }
  function countdown(room) {
    room.phase = "countdown";
    room.votes.clear();
    let value = 3;
    const tick = () => {
      if (value === 0) return begin(room);
      broadcast(room, { type: "countdown", value: value-- });
      room.countdownTimer = setTimeout(tick, 1000);
    };
    tick();
  }
  function begin(room) {
    room.phase = "playing";
    room.votes.clear();
    room.game?.free();
    const game = (room.game = Battle.foundry(false));
    room.teamSize = game.state().length / (2 * 6);
    room.players.forEach((p, seat) =>
      p.send(
        JSON.stringify({
          type: "start",
          seat,
        }),
      ),
    );
    room.timer = setInterval(() => {
      game.step();
      const packet = new Float32Array([...game.state(), ...game.status()]);
      for (const p of room.players)
        if (p.bufferedAmount < 64000 || game.finished()) p.send(packet);
      if (game.finished()) clearInterval(room.timer);
    }, 50);
  }
}
