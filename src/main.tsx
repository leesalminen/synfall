import { squadSize, teamSize as n } from "./army";
import vanguardPortrait from "./portraits/vanguard.webp?inline";
import { CommandDeck } from "./CommandDeck";
import { structures } from "./structures";
import { veins, names, placement } from "./base";
import { drawMap, mapSpan } from "./minimap";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Shield,
  ShieldOff,
  Map as MapIcon,
  Plus,
  Minus,
  House,
  Pause,
  Play,
  RotateCcw,
  Maximize,
  Keyboard,
  X,
  LocateFixed,
  ChevronRight,
  Users,
  Volume2,
  VolumeX,
  Copy,
} from "lucide-react";
import "@fontsource/rajdhani/700.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./style.css";
import { Vec3 } from "playcanvas";
import init, { Battle } from "./pkg/synfall";
import { render } from "./render";
import {
  decode,
  beacons,
  cyan,
  red,
  tint,
  listen,
  tone,
  squads,
  type Match,
} from "./relay";
const game = document.querySelector<HTMLCanvasElement>("#game")!,
  overlay = document.querySelector<HTMLCanvasElement>("#overlay")!,
  ctx = overlay.getContext("2d")!;
const params = new URLSearchParams(location.search);

type Tab = "Army" | "Build" | "Train";
let tab: Tab = "Army";
let expanded = false;
let following = false,
  hasMoved = false;
function toggleMap() {
  expanded = !expanded;
  refresh();
}
const touch = matchMedia("(pointer: coarse)").matches;
let patrolStart: [number, number] | null = null;
const patrols = new Map<number, number[]>();
function markPatrol(a: number, b: number) {
  const bx = Math.max(-180, Math.min(180, a)),
    bz = Math.max(-184, Math.min(184, b));
  if (!patrolStart) {
    patrolStart = [bx, bz];
    sfx(510);
    refresh();
    return;
  }
  const [ax, az] = patrolStart;
  if (Math.hypot(ax - bx, az - bz) < 2) {
    sfx(110);
    return;
  }
  const ids = [...selected].filter((i) => state[i * 6 + 3] > 0);
  if (ids.length) {
    hasMoved = true;
    if (socket)
      socket.send(JSON.stringify({ type: "patrol", ids, ax, az, bx, bz }));
    else sim.patrol(0, ids, ax, az, bx, bz);
    const route = [ax, az, bx, bz];
    for (const id of ids) {
      patrols.set(id, route);
      destinations.delete(id);
    }
    active = true;
    announce("Patrolling · Give a new order to stop");
    sfx(640);
  }
  patrolStart = null;
  mode = 0;
  refresh();
}
const destinations = new Map<number, number[]>();
function fit() {
  return Math.max(touch ? 41 : 48, (60 * innerHeight) / innerWidth);
}
function home() {
  following = false;
  expanded = false;
  refresh();
  x = 0;
  z = seat ? -130 : 131;
  zoom = fit();
}
function setTab(next: Tab) {
  following = false;
  if (next !== "Army") selected.clear();
  tab = next;
  mode = 0;
  refresh();
}
function action(m: number) {
  if (m === 7) {
    const hq = match.buildings[0];
    home();
    for (const [dx, dz] of [
      [-8, -6],
      [8, -6],
      [-8, 2],
      [8, 2],
      [-8, -14],
      [8, -14],
      [0, 9],
    ]) {
      const spot = placement(
        2,
        dx,
        hq.z + Math.sign(hq.z) * dz,
        match.buildings,
      );
      if (!spot.valid) continue;
      issue([], spot.x, spot.z, 7);
      ping = [spot.x, spot.z, 0.8, 0];
      tab = "Train";
      announce(
        "Building factory beside HQ · 6s until Strider and Siege unlock",
      );
      refresh();
      return;
    }
  }
  if (m <= 8) {
    notice = "";
    mode = mode === m ? 0 : m;
    if (
      mode === 6 &&
      !veins.some(
        (v) =>
          v.z * (seat ? -1 : 1) > 0 && Math.hypot(v.x - x, v.z - z) < d * 0.5,
      )
    )
      home();
  } else issue([], 0, 0, m);
  refresh();
}
function sendSquad(a: number, b: number) {
  const units = [...selected].filter((i) => state[i * 6 + 3] > 0);
  if (!units.length) {
    announce("Select a squad first");
    refresh();
    return;
  }
  issue(units, a, b, 2);
  tab = "Army";
  ping = [a, b, 0.75, 0];
  refresh();
}
const initialDistance = fit();
let sim: Battle,
  state: Float32Array,
  previous: Float32Array,
  match: Match,
  acc = 0;
let selected = new Set<number>(),
  time = 0,
  active = false,
  mode = 0,
  dialog = "",
  end = "",
  ready = false;
let x = 0,
  z = 0,
  d = initialDistance,
  zoom = d;
let muted = localStorage.getItem("mute") === "1",
  notice = "",
  noticeUntil = 0;
let socket: WebSocket | undefined,
  seat = 0,
  invite = "",
  copied = false,
  rematch = false;
const joinId = params.get("room");
const online = () => !!socket && socket.readyState === WebSocket.OPEN;
const sfx = (...args: Parameters<typeof tone>) => {
  if (!muted) tone(...args);
};
window.addEventListener("pointerdown", listen);
window.addEventListener("keydown", listen);
function announce(msg: string) {
  notice = msg;
  noticeUntil = performance.now() + 2300;
}
function issue(ids: number[], a: number, b: number, action: number) {
  if (socket) {
    if (online())
      socket.send(
        JSON.stringify({ type: "order", ids, x: a, z: b, mode: action }),
      );
  } else sim.order(ids, a, b, action);
  if (action === 1 || action === 2) hasMoved = true;
  if (action <= 3) {
    following = false;
    const goal = [
      Math.max(-180, Math.min(180, a)),
      Math.max(-184, Math.min(184, b)),
    ];
    for (const i of ids) {
      patrols.delete(i);
      if (action === 1 || action === 2) destinations.set(i, goal);
      else destinations.delete(i);
    }
    if (action === 1 || action === 2) {
      const site = match.sites.find((s) => Math.hypot(s.x - a, s.z - b) < 5);
      announce(
        site
          ? "Moving to " + site.name + " · Stay inside the ring to capture"
          : action === 1
            ? "Moving · Weapons off until arrival"
            : "Moving · Walkers fire automatically",
      );
    }
  }
  if (action === 3) announce("Holding position · 25% less damage");
  active = true;
  mode = 0;
  sfx(action === 5 ? 110 : 420);
}
let readySeats = [false, false],
  countdown = 0,
  go = false;
let goTimeout = 0;
function countIn(value: number) {
  dialog = "Countdown";
  countdown = value;
  sfx(410, 0.16, 350);
  refresh();
}
function beginPlay() {
  dialog = "";
  active = true;
  if (!socket) sim.start();
  go = true;
  sfx(680, 0.38, 1160);
  clearTimeout(goTimeout);
  goTimeout = window.setTimeout(() => {
    go = false;
    refresh();
  }, 1050);
  refresh();
}
function startSolo() {
  reset();
  countIn(3);
  const timer = window.setInterval(() => {
    if (countdown > 1) countIn(countdown - 1);
    else {
      clearInterval(timer);
      beginPlay();
    }
  }, 1000);
}
function connect(id?: string) {
  const ws = (socket = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/play",
  ));
  ws.binaryType = "arraybuffer";
  dialog = "Connecting…";
  refresh();
  ws.onopen = () => ws.send(JSON.stringify({ type: id ? "join" : "host", id }));
  ws.onclose = (e) => {
    if (socket !== ws) return;
    socket = undefined;
    active = false;
    end = "";
    dialog =
      e.code === 4001
        ? "Invite unavailable"
        : e.code === 4002
          ? "Friend disconnected"
          : "Could not connect";
    refresh();
  };
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    if (typeof e.data === "string") {
      const msg = JSON.parse(e.data);
      if (msg.type === "invite") {
        const url = new URL(location.origin);
        if (msg.lan && ["localhost", "127.0.0.1"].includes(url.hostname))
          url.hostname = msg.lan;
        url.searchParams.set("room", msg.id);
        invite = url.href;
        copied = false;
        dialog = "Invite a friend";
      } else if (msg.type === "lobby") {
        seat = msg.seat;
        reset();
        readySeats = [false, false];
        dialog = "Ready check";
      } else if (msg.type === "ready") {
        readySeats = msg.players;
      } else if (msg.type === "countdown") {
        if (msg.value === 3) reset();
        countIn(msg.value);
      } else if (msg.type === "start") {
        beginPlay();
      }
      refresh();
      return;
    }
    const v = new Float32Array(e.data);
    const next = v.slice(0, 12 * n);
    if (seat) {
      next.set(v.subarray(6 * n, 12 * n));
      next.set(v.subarray(0, 6 * n), 6 * n);
      for (let k = 5; k < next.length; k += 6)
        if (next[k] >= 2 * n) next[k] = 2 * n + ((next[k] - 2 * n + 7) % 14);
        else if (next[k] >= 0) next[k] = (next[k] + n) % (2 * n);
    }
    acc = 0;
    advance(next, decode(v.subarray(12 * n), seat));
  };
}
function leave() {
  const ws = socket;
  socket = undefined;
  ws?.close();
  seat = 0;
  history.replaceState(null, "", location.pathname);
  reset();
}
function deselect() {
  selected.clear();
  patrolStart = null;
  notice = "";
  setTab("Army");
}
function squad(i: number) {
  following = false;
  tab = "Army";
  const members = Array.from(
    { length: squadSize },
    (_, j) => i * squadSize + j,
  ).filter((id) => state[id * 6 + 3] > 0);
  selected = new Set(members);
  mode = 0;
  notice = "";
  if (touch) center();
  sfx(360);
  refresh();
}
function power(m: number) {
  if (match.you.energy < (m === 4 ? 40 : 70) || match.you.ticks) return;
  mode = mode === m ? 0 : m;
  refresh();
}
function clock() {
  return (
    String(Math.floor(time / 60)).padStart(2, "0") +
    ":" +
    String(Math.floor(time % 60)).padStart(2, "0")
  );
}
let refresh = () => {};
function menu(name: string) {
  if (
    !ready ||
    end ||
    (dialog && !["Paused", "Controls", "Menu"].includes(dialog))
  )
    return;
  expanded = false;
  dialog = dialog === name ? "" : name;
  refresh();
}
function order(key: string) {
  if (!ready || dialog || end) return;
  if (["1", "2", "3"].includes(key)) return squad(Number(key) - 1);
  if (key === "Q" || key === "E") return power(key === "Q" ? 4 : 5);
  if (key === "B") return setTab("Build");
  if (key === "T") return setTab("Train");
  if (key === "HOME") return home();
  if (key === "P" && [...selected].some((i) => state[i * 6 + 3] > 0)) {
    following = false;
    tab = "Army";
    mode = mode === 14 ? 0 : 14;
    patrolStart = null;
    refresh();
    return;
  }
  if (key === "F") {
    following = false;
    tab = "Army";
    selected.clear();
    for (let i = 0; i < n; i++) if (state[i * 6 + 3] > 0) selected.add(i);
    mode = 0;
  } else if (selected.size) {
    if (key === "M") mode = mode === 1 ? 0 : 1;
    else if (key === "H") {
      issue([...selected], 0, 0, 3);
      active = true;
      mode = 0;
    }
  }
  refresh();
}
function reset() {
  sim?.free();
  sim = Battle.foundry(!socket);
  tab = "Army";
  expanded = false;
  hasMoved = false;
  patrols.clear();
  patrolStart = null;
  destinations.clear();
  match = decode(sim.status(), seat);
  rematch = false;
  notice = "";
  acc = 0;
  state = sim.state();
  if (seat) {
    const first = state.slice(0, n * 6);
    state.copyWithin(0, n * 6);
    state.set(first, n * 6);
  }
  previous = state;
  time = x = z = mode = 0;
  zoom = d = fit();
  home();
  d = zoom;
  active = false;
  end = "";
  dialog = socket ? "" : "Verdant Reach";
  go = false;
  following = false;
  selected = new Set(
    Array.from({ length: squadSize }, (_, i) => i).filter(
      (id) => state[id * 6 + 3] > 0,
    ),
  );
  shots = [];
  bursts = [];
  ping = null;
  refresh();
}
function HUD() {
  const [, update] = useState(0);
  refresh = () => update((v) => v + 1);
  let blue = 0;
  if (state) for (let i = 0; i < n; i++) if (state[i * 6 + 3] > 0) blue++;
  const own = match?.buildings.slice(0, 7);
  const live = [...selected].filter((i) => state?.[i * 6 + 3] > 0);
  const kinds = new Set(live.map((i) => Math.floor(i / squadSize)));
  const selection = live.length
    ? (kinds.size === 1 ? squads[Math.floor(live[0] / squadSize)] : "Walkers") +
      " × " +
      live.length
    : "No squad";
  const patrolHint = patrolStart
    ? "Patrol 2/2 · Choose the other end of the route"
    : "Patrol 1/2 · Choose the first point";
  const hqMeter = (enemy: boolean) => {
    const player = enemy ? match.enemy : match.you;
    const hq = match.buildings[enemy ? 7 : 0];
    const Icon = player.exposed ? ShieldOff : Shield;
    return (
      <div
        className="hq-meter"
        title={
          (enemy ? "Enemy" : "Your") +
          " HQ " +
          (player.exposed ? "exposed" : "shielded")
        }
      >
        <Icon size={17} />
        <div className="track">
          <div
            style={{ width: (hq.maxHp ? (100 * hq.hp) / hq.maxHp : 0) + "%" }}
          />
        </div>
      </div>
    );
  };
  const factory = own?.find((b) => b.kind === 2);
  const message =
    mode === 14
      ? patrolHint
      : mode >= 6
        ? performance.now() < noticeUntil && notice
          ? notice
          : mode === 6
            ? "Tap purple or gold crystals to start mining · Gold pays double"
            : "Place your " +
              names[mode - 5].toLowerCase() +
              " on open ground in your half"
        : mode === 4
          ? "Select damaged walkers to repair"
          : mode === 5
            ? "Target an enemy group for a strike"
            : mode === 1
              ? "Choose a destination · Move skips combat"
              : mode === 2
                ? "Choose attack area"
                : performance.now() < noticeUntil
                  ? notice
                  : tab === "Army"
                    ? !live.length
                      ? "Choose a squad below"
                      : touch
                        ? "Tap ground to move · A/B/C to capture"
                        : "Right-click to move · A/B/C to capture"
                    : tab === "Train"
                      ? "Train replacements · New walkers join their squad"
                      : factory?.ticks
                        ? "Building factory · " +
                          Math.ceil(factory.ticks / 20) +
                          "s"
                        : factory
                          ? "Factory ready · Select Train to build walkers"
                          : !own?.some((b) => b.kind === 1)
                            ? "Choose Extractor, then tap a purple or gold deposit"
                            : !own.some((b) => b.kind === 2)
                              ? "Choose Factory to build it beside HQ"
                              : "Build sentries to defend your base and relays";
  return (
    <>
      <header>
        <div className="brand">
          <svg width="38" height="34" viewBox="0 0 40 34" fill="currentColor">
            <path d="M10 1H40L35 9H15L12 14H2ZM0 17H30L25 25H6ZM11 28H23L20 34H15Z" />
          </svg>
          SYNFALL
        </div>
        {ready && (
          <div className="stock">
            <span>
              ORE
              <b>
                {match.base.ore} <i>+{match.base.income}/s</i>
              </b>
            </span>
            <span>
              ENERGY<b>{match.you.energy}</b>
            </span>
            <span>
              ARMY
              <b>
                {blue}/{n}
              </b>
            </span>
          </div>
        )}
      </header>
      {ready && (
        <div className="race">
          <div className="raceRow">
            {hqMeter(false)}
            <strong aria-label="Your relays">{match.you.held}</strong>
            {match.sites.map((site) => (
              <button
                key={site.name}
                style={{ color: tint(site.owner) }}
                className={site.contested ? "contested" : ""}
                onClick={() => {
                  expanded = false;
                  if (mode === 14) {
                    markPatrol(site.x, site.z);
                    return;
                  }
                  if ((mode === 0 || mode === 1) && live.length) {
                    sendSquad(site.x, site.z);
                    following = true;
                    center();
                  } else {
                    following = false;
                    x = site.x;
                    z = site.z;
                  }
                }}
                title={
                  ((mode === 0 || mode === 1) && live.length
                    ? "Send to "
                    : "Center on ") + site.name
                }
              >
                <span>{site.name}</span>
              </button>
            ))}
            <strong aria-label="Enemy relays">{match.enemy.held}</strong>
            {hqMeter(true)}
          </div>
          <small>RELAYS　·　{clock()}</small>
        </div>
      )}
      {ready && !end && (
        <div className="objective">
          {match.you.exposed && (
            <span className="warning">Your HQ is exposed</span>
          )}
          {match.enemy.exposed ? (
            <button
              onClick={() => {
                const target = match.buildings[7];
                expanded = false;
                if (live.length) {
                  mode = 0;
                  patrolStart = null;
                  sendSquad(target.x, target.z);
                  following = true;
                  center();
                } else {
                  following = false;
                  x = target.x;
                  z = target.z;
                }
              }}
            >
              {live.length ? "Attack enemy HQ" : "Locate enemy HQ"} ·{" "}
              {Math.ceil(
                (match.buildings[7].hp * 100) / match.buildings[7].maxHp,
              )}
              %
            </button>
          ) : !hasMoved &&
            live.length > 0 &&
            active &&
            tab === "Army" &&
            !mode ? (
            "Choose A, B or C to send your squad"
          ) : (
            "Control A, B and C together to drop the enemy shield"
          )}
        </div>
      )}
      <nav>
        {ready && !socket && (
          <button
            className="invite"
            title="Invite a friend"
            onClick={() => (active ? menu("Play a friend") : connect())}
          >
            <Users />
            <span>Play a friend</span>
          </button>
        )}
        <button
          title={muted ? "Sound on" : "Mute"}
          onClick={() => {
            muted = !muted;
            localStorage.setItem("mute", muted ? "1" : "0");
            sfx(500);
            refresh();
          }}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button title="Controls (?)" onClick={() => menu("Controls")}>
          <Keyboard />
        </button>
        <button
          hidden={!document.fullscreenEnabled}
          className="fullscreen"
          title="Fullscreen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          <Maximize />
        </button>
        <button
          title={socket ? "Menu" : "Pause (Esc)"}
          onClick={() => menu(socket ? "Menu" : "Paused")}
        >
          <Pause fill="currentColor" />
        </button>
      </nav>
      <div className={"radar panel" + (expanded ? " expanded" : "")}>
        <button
          className="map-label"
          onClick={toggleMap}
          title="Toggle tactical map (Tab)"
        >
          <MapIcon size={15} />
          {expanded ? "Close map" : "Expand map"}
          {!touch && " [Tab]"}
        </button>
        <canvas id="map" title="Click to pan · Right-click to send squad" />
        {expanded && (
          <div className="map-guide">
            <div>
              <span style={{ color: "#e2a4ff" }}>◆ Ore +4/s</span>　
              <span style={{ color: "#ffcd51" }}>◆ Rich ore +8/s</span>
            </div>
            {mode === 14
              ? patrolHint
              : mode === 6
                ? "Select a deposit on your side to build"
                : touch
                  ? "Tap to view a location"
                  : "Click to look · Right-click to send squad"}
          </div>
        )}
        <div className="radar-tools">
          <button
            title="Zoom in"
            onClick={() => (zoom = Math.max(14, zoom * 0.74))}
          >
            <Plus size={16} />
          </button>
          <button
            title="Zoom out"
            onClick={() => (zoom = Math.min(185, zoom * 1.35))}
          >
            <Minus size={16} />
          </button>
          <button title="Center on selection (Space)" onClick={center}>
            <LocateFixed size={17} />
          </button>
          <button title="Home base" onClick={home}>
            <House size={16} />
          </button>
        </div>
      </div>
      {ready && (
        <CommandDeck
          {...{ match, state, selected, mode, tab, setTab, order, action }}
        />
      )}
      {ready && (
        <div className="hint">
          <div>
            <ChevronRight size={16} />
            {tab === "Army" && <b>{selection}</b>}
            {message}
            {mode === 0 && tab === "Army" && live.length > 0 && (
              <button
                className="cancel-order"
                onClick={deselect}
                aria-label="Deselect"
                title="Clear selection (Esc)"
              >
                {touch ? <X size={21} /> : "Deselect"}
              </button>
            )}
            {mode > 0 && (
              <button
                className="cancel-order"
                onClick={() => {
                  mode = 0;
                  patrolStart = null;
                  notice = "";
                  refresh();
                }}
              >
                {touch ? <X aria-label="Cancel" size={21} /> : "Cancel"}
              </button>
            )}
          </div>
          {tab === "Army" && (
            <div className="keys">
              {touch
                ? "Drag to pan · Hold & drag to select · Pinch to zoom"
                : "1–3 select squad   ·   WASD pan   ·   Wheel zoom   ·   Space find squad"}
            </div>
          )}
        </div>
      )}
      {(dialog === "Countdown" || go) && (
        <div className={go ? "countdown go" : "countdown"}>
          <div key={go ? "go" : countdown}>
            <small>{go ? "MATCH LIVE" : "GET READY"}</small>
            <strong>{go ? "GO" : countdown}</strong>
          </div>
        </div>
      )}
      {(!ready || (dialog && dialog !== "Countdown") || end) && (
        <div className="veil">
          <article
            className={
              dialog === "Verdant Reach" || dialog === "Ready check"
                ? "briefing"
                : ""
            }
          >
            <label>
              {dialog === "Verdant Reach"
                ? "SYNFALL  /  SKIRMISH"
                : "SYNFALL / VERDANT REACH"}
            </label>
            <h1>{!ready ? "Deploying…" : end || dialog}</h1>
            {ready &&
              (end ? (
                <>
                  <p>
                    {end === "Victory"
                      ? "You captured all three relays and destroyed the enemy HQ."
                      : end === "Defeat"
                        ? "Your opponent captured all three relays and destroyed your HQ."
                        : "Both HQs were destroyed at the same time."}
                    <br />
                    Match time · {clock()}
                  </p>
                  {socket ? (
                    <>
                      <button
                        disabled={rematch}
                        onClick={() => {
                          socket?.send(JSON.stringify({ type: "rematch" }));
                          rematch = true;
                          refresh();
                        }}
                      >
                        {rematch ? "Waiting for your friend…" : "Rematch"}
                      </button>
                      <button onClick={leave}>Leave match</button>
                    </>
                  ) : (
                    <button onClick={startSolo}>
                      <RotateCcw />
                      Play again
                    </button>
                  )}
                </>
              ) : dialog === "Verdant Reach" || dialog === "Ready check" ? (
                <>
                  <p>
                    Control <strong>A, B and C</strong> at the same time to drop
                    the enemy shield. Then <strong>destroy their HQ</strong>.
                  </p>
                  <div className="first-order">
                    <img src={vanguardPortrait} alt="" />
                    <div>
                      <b>Your blue Vanguard starts selected</b>
                      <br />
                      {touch
                        ? "Tap the ground to move."
                        : "Right-click the ground to move."}{" "}
                      Choose <strong>B</strong> at the top to capture the
                      center.
                    </div>
                  </div>
                  {socket ? (
                    <>
                      <p>
                        You start in the {seat ? "north" : "south"}.{" "}
                        {readySeats[1 - seat]
                          ? "Your friend is ready."
                          : "Your friend is connected."}
                      </p>
                      <button
                        disabled={readySeats[seat]}
                        onClick={() =>
                          socket?.send(JSON.stringify({ type: "ready" }))
                        }
                      >
                        {readySeats[seat]
                          ? "Waiting for your friend…"
                          : "Ready"}
                      </button>
                      <button onClick={leave}>Leave duel</button>
                    </>
                  ) : (
                    <>
                      <button onClick={startSolo}>
                        <Play size={19} />
                        Start game
                      </button>
                      <button onClick={() => connect()}>
                        <Users size={19} />
                        Play a friend
                      </button>
                    </>
                  )}
                </>
              ) : dialog === "Invite a friend" ? (
                <>
                  <p>
                    On the same Wi-Fi, scan this code with the other device or
                    share the link. Then tap <strong>Join match</strong>.
                  </p>
                  <QRCodeSVG
                    className="qr"
                    value={invite}
                    size={164}
                    marginSize={4}
                    title="Scan to join the duel"
                  />
                  <input
                    readOnly
                    value={invite}
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(invite);
                        copied = true;
                        refresh();
                      } catch {
                        document.querySelector("input")?.select();
                        copied = document.execCommand("copy");
                        refresh();
                      }
                    }}
                  >
                    <Copy />
                    {copied ? "Copied" : "Copy link"}
                  </button>
                  <p>Waiting for a friend…</p>
                  <button onClick={leave}>Cancel</button>
                </>
              ) : dialog === "Join duel" ? (
                <>
                  <p>
                    Your blue HQ is in the north. Build extractors on purple
                    deposits. Take A, B and C together to drop the enemy shield,
                    then destroy their HQ.
                  </p>
                  <button onClick={() => connect(joinId!)}>Join match</button>
                  <button onClick={leave}>Play solo</button>
                </>
              ) : dialog === "Play a friend" ? (
                <>
                  <p>Leave this solo round to start a duel?</p>
                  <button onClick={() => connect()}>Create invite</button>
                  <button
                    onClick={() => {
                      dialog = "";
                      refresh();
                    }}
                  >
                    Cancel
                  </button>
                </>
              ) : ["Controls", "Paused", "Menu"].includes(dialog) ? (
                <>
                  {dialog === "Controls" && (
                    <p>
                      {touch
                        ? "Tap a squad card to select the squad. Tap walkers to add or remove them. Hold briefly and drag a box for a new group. Tap ground to move or A, B or C to capture. Tap × to clear. Drag anywhere to pan. Pinch to zoom."
                        : "Select a squad below or press 1–3. Right-click the ground to move and fight. Click A, B or C at the top to send the squad there. Use Space to find them. Left-click empty ground or press Esc to deselect."}
                      <br />
                      <br />
                      Build extractors on your side. Purple deposits yield 4 ore
                      per second, gold yields 8. Choose Build → Factory to build
                      beside your HQ. Open Train to train Striders and Siege
                      walkers. Sentries fire automatically. Train units to
                      replace losses and upgrade armor or weapons at the
                      factory.
                      <br />
                      <br />
                      Outnumber defenders inside a relay to take it. Control all
                      three at once to permanently disable the enemy HQ shield.
                      Select walkers and choose Attack enemy HQ to finish the
                      match. You can queue up to 16 walkers.
                      <br />
                      {touch ? (
                        <>
                          <br />
                          Patrol · Tap two endpoints on the ground or map. Hold
                          stops movement and reduces damage. Move travels
                          without firing. Tap Repair or Strike, then choose the
                          target. Tap × to cancel.
                        </>
                      ) : (
                        <>
                          <br />B builds · T trains · H holds with 25% damage
                          reduction · Q repairs · E strikes · Home returns to
                          base
                          <br />
                          Drag to select · Shift-click toggles a unit · F
                          selects all
                          <br />P patrols between two clicks · Esc cancels
                          placement
                          <br />M moves without firing · Tab expands the map
                          <br />
                          WASD, arrows or middle drag to pan · Scroll to zoom
                        </>
                      )}
                    </p>
                  )}
                  {socket && (
                    <p>The match continues while this menu is open.</p>
                  )}
                  <button onClick={() => menu(dialog)}>
                    {dialog === "Controls" ? <X /> : <Play />}Return to battle
                  </button>
                  {socket ? (
                    <button onClick={leave}>Leave duel</button>
                  ) : (
                    <>
                      <button onClick={startSolo}>
                        <RotateCcw />
                        Restart skirmish
                      </button>
                    </>
                  )}
                </>
              ) : (
                <button onClick={leave}>
                  {dialog === "Connecting…" ? "Cancel" : "Return to solo"}
                </button>
              ))}
          </article>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<HUD />);
function center() {
  const live = [...selected].filter((i) => state[i * 6 + 3] > 0);
  if (!live.length) {
    following = false;
    return;
  }
  x = z = 0;
  for (const i of live) {
    x += state[i * 6] / live.length;
    z += state[i * 6 + 1] / live.length;
  }
}
type Shot = { from: number[]; to: number[]; life: number };
let shots: Shot[] = [],
  ping: number[] | null = null;

let bursts: { x: number; z: number; life: number }[] = [];
function advance(next: Float32Array, status: Match) {
  previous = state;
  state = next;
  time += 0.05;
  let fired = false;
  for (const [i, b] of status.buildings.entries()) {
    const old = match.buildings[i];
    if (b.target >= 0)
      shots.push({
        from: [b.x, b.z],
        to: [state[6 * b.target], state[6 * b.target + 1]],
        life: 0.32,
      });
    if (old.hp > 0 && b.hp <= 0) {
      bursts.push({ x: old.x, z: old.z, life: 0.55 });
      sfx(90, 0.65, 22, 0.14);
      announce((i < 7 ? "Your " : "Enemy ") + names[old.kind] + " destroyed");
    }
    if (i < 7 && b.hp > 0 && old.ticks > 0 && !b.ticks) {
      announce(
        b.kind === 2
          ? "Factory ready · Choose Strider or Siege in Train"
          : names[b.kind] + " online",
      );
      sfx(410, 0.32, 820);
    }
    if (i === 0 && b.hp < old.hp && old.hp === old.maxHp)
      announce("Your HQ is under attack · Use Home");
  }
  for (let i = 0; i < 2 * n; i++) {
    const k = i * 6,
      j = state[k + 5] * 6;
    if (j >= 2 * n * 6) {
      const b = match.buildings[j / 6 - 2 * n];
      shots.push({
        from: [state[k], state[k + 1]],
        to: [b.x, b.z],
        life: 0.32,
      });
      fired = true;
    } else if (j >= 0) {
      shots.push({
        from: [state[k], state[k + 1]],
        to: [state[j], state[j + 1]],
        life: 0.32,
      });
      fired = true;
    }
    if (state[k + 3] <= 0) {
      selected.delete(i);
      if (previous[k + 3] > 0) {
        bursts.push({ x: state[k], z: state[k + 1], life: 0.55 });
        sfx(115, 0.32, 25, 0.08);
      }
    } else if (previous[k + 3] <= 0 && i < n) {
      announce(squads[Math.floor(i / squadSize)] + " deployed");
      sfx(480, 0.17, 740);
    }
  }
  if (fired && shots.length < 10) sfx(240, 0.09, 52, 0.024);
  if (status) {
    for (const [p, last] of [
      [status.you, match.you],
      [status.enemy, match.enemy],
    ]) {
      if (p.ticks > last.ticks) {
        if (p.kind === 5) {
          announce(
            p === status.enemy
              ? "Incoming strike · Move clear of the red circle"
              : "Strike inbound · Only enemies take damage",
          );
          sfx(820, 0.55, 210, 0.1);
        } else {
          if (p === status.you) announce("Repaired +" + p.restored + " HP");
          sfx(520, 0.45, 1050, 0.08);
        }
      }
      if (p.kind === 5 && p.ticks === 10) sfx(185, 0.75, 25, 0.24);
    }

    status.sites.forEach((site, i) => {
      if (site.owner && site.owner !== match.sites[i].owner) {
        announce(
          (site.owner > 0 ? "You captured " : "Enemy captured ") + site.name,
        );
        sfx(site.owner > 0 ? 510 : 320, 0.45, site.owner > 0 ? 940 : 150, 0.09);
      }
    });
    if (status.enemy.exposed && !match.enemy.exposed) {
      announce("Enemy shield down · Send your army to their HQ");
      sfx(460, 0.55, 1050);
    }
    if (status.you.exposed && !match.you.exposed) {
      announce("Shield lost · Defend your HQ");
      sfx(650, 0.65, 130);
    }
    match = status;
    time = status.tick / 20;
    if (status.finished) {
      const lost = status.buildings[0].hp <= 0,
        won = status.buildings[7].hp <= 0;
      end = lost && won ? "Draw" : won ? "Victory" : "Defeat";
    }
  }
  if (end) {
    expanded = false;
    dialog = "";
    sfx(330, 1, end === "Victory" ? 1320 : 90, 0.12);
  }
  refresh();
}
async function start() {
  await init();
  const { app, camera, map, draw } = await render(game, n);
  const mini = document.querySelector<HTMLCanvasElement>("#map")!,
    mc = mini.getContext("2d")!;
  mini.width = 400;
  mini.height = 400;
  const terrain = document.createElement("canvas");
  terrain.width = terrain.height = 800;
  terrain.getContext("2d")!.drawImage(map, 0, 0, 800, 800);
  const drawBase = await structures(app);
  window.addEventListener("resize", () => {
    zoom = d = fit();
  });
  ready = true;
  reset();
  if (params.has("host") && !joinId) connect();
  if (joinId) {
    dialog = "Join duel";
    refresh();
  }
  const animate = beacons(app, match.sites);
  let cursor: number[] = [];
  let points: number[][] = [],
    drag: number[] | null = null;
  const keys = new Set<string>();
  function project(a: number, b: number, h = 0) {
    if (d - 0.6 * (b - z) - 0.8 * h <= 1) return [-1000, -1000];
    const v = camera.worldToScreen(new Vec3(a, h, b));
    return [v.x, v.y];
  }
  function ground(a: number, b: number) {
    const ray = camera.screenToWorld(a, b, 100),
      p = camera.entity.getPosition(),
      f = p.y / (p.y - ray.y);
    return [p.x + (ray.x - p.x) * f, p.z + (ray.z - p.z) * f];
  }
  function command(a: number, b: number, attack: boolean) {
    if (mode === 14) {
      markPatrol(a, b);
      return;
    }
    if (mode < 4 && ![...selected].some((i) => state[i * 6 + 3] > 0)) {
      tab = "Army";
      announce("Select walkers first · Choose a squad below");
      refresh();
      return;
    }
    if (mode >= 6) {
      const place = placement(mode - 5, a, b, match.buildings);
      if (!place.valid) {
        announce(
          mode === 6
            ? "Choose a free deposit on your side"
            : "Leave space around buildings and deposits",
        );
        refresh();
        sfx(140, 0.15, 70);
        return;
      }
      if (mode === 6)
        announce("Building extractor · Mining starts automatically in 4s");
      issue([], place.x, place.z, mode);
      ping = [place.x, place.z, 0.7, 0];
      refresh();
      return;
    }
    if (mode >= 4) {
      const site = match.sites.find((s) => Math.hypot(a - s.x, b - s.z) < 4);
      if (site) {
        a = site.x;
        b = site.z;
      }
    }
    if (
      mode === 4 &&
      !Array.from({ length: n }, (_, i) => i * 6).some(
        (k) =>
          state[k + 3] > 0 &&
          state[k + 3] < 100 &&
          Math.hypot(state[k] - a, state[k + 1] - b) <= 6,
      )
    ) {
      announce("No damaged allies here · Energy saved");
      mode = 0;
      refresh();
      return;
    }
    issue([...selected], a, b, mode >= 4 ? mode : attack || mode !== 1 ? 2 : 1);
    active = true;
    mode = 0;
    ping = [a, b, 0.7, Number(attack)];
    refresh();
  }
  mini.onpointerdown = (e) => {
    let a = (e.offsetX / mini.clientWidth - 0.5) * mapSpan,
      b = (e.offsetY / mini.clientHeight - 0.5) * mapSpan;
    if (dialog || end) return;
    following = false;
    const mine = veins.find(
      (v) =>
        Math.hypot(v.x - a, v.z - b) < 11 && v.z * match.buildings[0].z > 0,
    );
    if (mode === 14 && e.button === 0) {
      markPatrol(a, b);
      if (mode === 14) return;
    } else if (mode === 6 && mine && e.button === 0) {
      x = mine.x;
      z = mine.z;
      command(x, z, false);
    } else if (e.button === 0 && (mode === 4 || mode === 5 || mode === 8)) {
      command(a, b, false);
    } else if (e.button === 2 || mode === 1 || mode === 2) {
      if (mode >= 4) {
        mode = 0;
        refresh();
        return;
      }
      const site = match.sites.find((s) => Math.hypot(a - s.x, b - s.z) < 15);
      command(site?.x ?? a, site?.z ?? b, mode !== 1);
    } else {
      x = a;
      z = b;
    }
    if (expanded) toggleMap();
  };
  window.oncontextmenu = (e) => e.preventDefault();
  function depositAt(a: number, b: number) {
    return veins.find((v) => {
      const [px, py] = project(v.x, v.z, 3.2);
      return (
        Math.abs(px - a) <= 45 &&
        Math.abs(py - 7 - b) <= 22 &&
        placement(1, v.x, v.z, match.buildings).valid
      );
    });
  }
  function targetOrder(a: number, b: number) {
    if (mode === 6) {
      const vein = depositAt(a, b);
      if (vein) return command(vein.x, vein.z, false);
    }
    const target = points.findIndex(
      (point, i) =>
        i >= n && point && Math.hypot(point[0] - a, point[1] - b) < 22,
    );
    const [tx, tz] = ground(a, b);
    if (target >= 0 && mode !== 1 && mode < 4)
      command(state[target * 6], state[target * 6 + 1], true);
    else command(tx, tz, mode === 2);
  }
  // Use the browser's current contacts. A missed end event must never turn
  // the next one-finger drag into a pinch.
  let finger: "tap" | "pan" | "box" | null = null;
  let pinch: number[] | null = null;
  let holdTimer = 0;
  function resetGesture() {
    clearTimeout(holdTimer);
    finger = null;
    pinch = null;
    drag = null;
  }
  function pair(list: TouchList) {
    const a = list[0],
      b = list[1];
    return [
      (a.clientX + b.clientX) / 2,
      (a.clientY + b.clientY) / 2,
      Math.max(12, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    ];
  }
  function startPan(t: Touch) {
    finger = "pan";
    drag = [t.clientX, t.clientY, t.clientX, t.clientY, 1, x, z];
  }
  function pan(u: number, v: number) {
    if (!drag) return;
    x = drag[5] + ((drag[0] - u) * d * 0.63) / innerHeight;
    z = drag[6] + ((drag[1] - v) * d * 0.79) / innerHeight;
  }
  overlay.ontouchstart = (e) => {
    e.preventDefault();
    resetGesture();
    if (expanded) {
      toggleMap();
      return;
    }
    if (dialog || end) return;
    following = false;
    const list = e.targetTouches;
    if (list.length >= 2) {
      pinch = pair(list);
      return;
    }
    const { clientX: a, clientY: b } = list[0];
    finger = "tap";
    drag = [a, b, a, b, 0, x, z];
    if (!mode && tab === "Army")
      holdTimer = window.setTimeout(() => {
        if (finger === "tap" && !dialog && !end) {
          finger = "box";
          sfx(540);
        }
      }, 360);
  };
  overlay.ontouchmove = (e) => {
    e.preventDefault();
    const list = e.targetTouches;
    if (dialog || end || !list.length) return resetGesture();
    if (list.length >= 2) {
      const next = pair(list);
      if (pinch) {
        x += ((pinch[0] - next[0]) * d * 0.63) / innerHeight;
        z += ((pinch[1] - next[1]) * d * 0.79) / innerHeight;
        zoom = Math.min(185, Math.max(14, (zoom * pinch[2]) / next[2]));
      }
      pinch = next;
      return;
    }
    if (pinch) {
      resetGesture();
      startPan(list[0]);
    }
    if (!drag || !finger) return;
    const { clientX: u, clientY: v } = list[0];
    drag[2] = u;
    drag[3] = v;
    if (finger === "tap" && Math.hypot(drag[0] - u, drag[1] - v) > 10) {
      clearTimeout(holdTimer);
      finger = "pan";
    }
    if (finger === "pan") pan(u, v);
  };
  overlay.ontouchcancel = resetGesture;
  window.addEventListener("pagehide", resetGesture);
  document.addEventListener("visibilitychange", resetGesture);
  overlay.ontouchend = (e) => {
    const list = e.targetTouches;
    const last = drag,
      kind = finger;
    resetGesture();
    if (dialog || end) return;
    if (list.length >= 2) {
      pinch = pair(list);
      return;
    }
    if (list.length === 1) {
      startPan(list[0]);
      return;
    }
    if (!kind || !last || kind === "pan") return;
    const { clientX: u, clientY: v } = e.changedTouches[0];
    const [a, b] = last;
    const tap = Math.hypot(a - u, b - v) <= 10;
    if (kind === "box") selectWalkers(a, b, u, v, tap, false);
    else if (tap) {
      if (mode) targetOrder(u, v);
      else fieldTap(u, v, true);
    }
  };
  overlay.onpointerdown = (e) => {
    if (e.pointerType === "touch") return;
    if (expanded) {
      toggleMap();
      return;
    }
    if (dialog || end) return;
    following = false;
    if (e.button === 2 && mode >= 4) {
      mode = 0;
      refresh();
      return;
    }
    overlay.setPointerCapture(e.pointerId);
    const { clientX: a, clientY: b } = e;
    if (e.button === 2 || mode) targetOrder(a, b);
    else drag = [a, b, a, b, e.button, x, z];
  };
  overlay.onpointermove = (e) => {
    if (e.pointerType === "touch") return;
    cursor = [e.clientX, e.clientY];
    if (!drag) return;
    drag[2] = e.clientX;
    drag[3] = e.clientY;
    if (drag[4]) pan(e.clientX, e.clientY);
  };
  overlay.onpointercancel = (e) => {
    if (e.pointerType !== "touch") drag = null;
  };
  overlay.onpointerup = (e) => {
    if (e.pointerType === "touch" || !drag) return;
    const [a, b, u, v, button] = drag;
    drag = null;
    if (button) return;
    const tap = Math.hypot(a - u, b - v) < 6;
    if (tap && !e.shiftKey) fieldTap(u, v, false);
    else selectWalkers(a, b, u, v, tap, e.shiftKey);
  };
  function fieldTap(u: number, v: number, byTouch: boolean) {
    const [tx, tz] = ground(u, v);
    if (tab === "Build") {
      const vein =
        depositAt(u, v) ??
        veins.find(
          (v) =>
            Math.hypot(v.x - tx, v.z - tz) < 3 &&
            placement(1, v.x, v.z, match.buildings).valid,
        );
      if (vein) {
        if (match.base.ore < 60) {
          announce(
            "Extractor costs 60 ore · Need " + (60 - match.base.ore) + " more",
          );
          refresh();
          return;
        }
        mode = 6;
        return command(vein.x, vein.z, false);
      }
    }
    const factory = match.buildings
      .slice(0, 7)
      .find((b) => b.kind === 2 && b.hp > 0);
    if (factory) {
      const [fx, fy] = project(factory.x, factory.z, 4.6);
      const [cx, cy] = project(factory.x, factory.z);
      const r = Math.abs(project(factory.x + 3.1, factory.z)[0] - cx);
      if (
        (Math.abs(fx - u) <= 54 && Math.abs(fy - 10 - v) <= 22) ||
        (Math.abs(cx - u) <= r && v >= fy && v <= cy + r * 0.8)
      ) {
        announce(
          factory.ticks
            ? "Building factory · " + Math.ceil(factory.ticks / 20) + "s left"
            : "Factory selected · Choose a walker below to train",
        );
        sfx(620);
        setTab("Train");
        return;
      }
    }
    const building = match.buildings.findIndex(
      (b) =>
        b.hp > 0 && Math.hypot(b.x - tx, b.z - tz) < (b.kind === 0 ? 3.6 : 2.5),
    );
    if (building >= 0) {
      const b = match.buildings[building];
      if (building === 7 && !match.enemy.exposed) {
        announce("HQ shielded · Take A, B and C together first");
        refresh();
      } else if (building >= 7) sendSquad(b.x, b.z);
      else setTab(b.kind === 0 || b.kind === 2 ? "Train" : "Build");
      return;
    }
    const site = match.sites.find((site) => {
      const [px, py] = project(site.x, site.z, 3.9);
      return (
        Math.hypot(px - u, py - v) < 22 ||
        Math.hypot(site.x - tx, site.z - tz) < 2
      );
    });
    if (site) {
      command(site.x, site.z, true);
      return;
    }
    const unit = nearestWalker(u, v, byTouch ? 24 : 13);
    if (unit >= 0) {
      if (byTouch) {
        tab = "Army";
        toggleWalker(unit);
        notice = "";
        refresh();
      } else squad(Math.floor(unit / squadSize));
    } else if (byTouch) command(tx, tz, true);
    else deselect();
  }
  function nearestWalker(a: number, b: number, radius: number) {
    let best = -1,
      dist = Math.max(radius, 1050 / d);
    for (let i = 0; i < n; i++) {
      if (state[6 * i + 3] <= 0 || !points[i]) continue;
      const delta = Math.hypot(points[i][0] - a, points[i][1] - b);
      if (delta < dist) {
        dist = delta;
        best = i;
      }
    }
    return best;
  }
  function toggleWalker(id: number) {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
  }
  function selectWalkers(
    a: number,
    b: number,
    u: number,
    v: number,
    tap: boolean,
    add: boolean,
  ) {
    tab = "Army";
    if (!add) selected.clear();
    if (tap) {
      const best = nearestWalker(a, b, touch ? 24 : 15);
      if (best >= 0) toggleWalker(best);
    } else {
      for (let i = 0; i < n; i++) {
        if (state[i * 6 + 3] <= 0 || !points[i]) continue;
        const [px, py] = points[i];
        if ((px - a) * (px - u) <= 0 && (py - b) * (py - v) <= 0)
          selected.add(i);
      }
    }
    notice = "";
    refresh();
  }
  overlay.onwheel = (e) => {
    zoom = Math.min(185, Math.max(14, zoom * Math.exp(e.deltaY * 0.001)));
  };
  window.onkeydown = (e) => {
    if (
      e.repeat ||
      e.metaKey ||
      e.ctrlKey ||
      e.target instanceof HTMLInputElement
    )
      return;
    if (dialog || end) {
      if (e.key === "Enter" && dialog === "Verdant Reach") startSolo();
      if (e.key === "Escape") menu(dialog);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      toggleMap();
      return;
    }
    if (expanded && e.key === "Escape") {
      toggleMap();
      return;
    }
    following = false;
    keys.add(e.code);
    if (e.key === "Escape") {
      if (mode) {
        patrolStart = null;
        mode = 0;
        refresh();
      } else if (selected.size || tab !== "Army") deselect();
      else menu(socket ? "Menu" : "Paused");
    } else if (e.key === "?") menu("Controls");
    else if (e.code === "Space") {
      e.preventDefault();
      center();
    } else order(e.key.toUpperCase());
  };
  window.onkeyup = (e) => keys.delete(e.code);
  window.onblur = () => {
    keys.clear();
    resetGesture();
  };
  let elapsed = 0;
  const frame = state.slice();
  app.on("update", (dt: number) => {
    const w = innerWidth,
      h = innerHeight;
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    if (!dialog && !end) {
      if (following) center();
      x +=
        dt *
        d *
        0.5 *
        (+(keys.has("ArrowRight") || keys.has("KeyD")) -
          +(keys.has("ArrowLeft") || keys.has("KeyA")));
      z +=
        dt *
        d *
        0.5 *
        (+(keys.has("ArrowDown") || keys.has("KeyS")) -
          +(keys.has("ArrowUp") || keys.has("KeyW")));
      x = Math.min(180, Math.max(-180, x));
      z = Math.min(184, Math.max(-184, z));
      d += (zoom - d) * Math.min(1, dt * 10);
      if (active && !socket) {
        acc += Math.min(0.25, dt);
        while (!end && acc >= 0.05) {
          acc -= 0.05;
          sim.step();
          advance(sim.state(), decode(sim.status(), 0));
        }
      }
    } else if (!socket || end) dt = 0;
    if (socket) acc = Math.min(0.05, acc + dt);
    elapsed += dt;
    animate?.(match.sites, elapsed);
    if (notice && noticeUntil < performance.now()) {
      notice = "";
      refresh();
    }
    // Blend position and gait between the two most recent 20 Hz snapshots.
    frame.set(state);
    if (active && time > 0 && !end) {
      const t = acc / 0.05;
      for (let k = 0; k < state.length; k += 6) {
        if (previous[k + 3] <= 0) continue;
        for (const offset of [0, 1, 4]) {
          const j = k + offset;
          frame[j] = previous[j] + t * (state[j] - previous[j]);
        }
      }
    }
    draw(frame, x, z, d);
    const [gx, gz] = cursor.length ? ground(cursor[0], cursor[1]) : [0, 0];
    const ghost =
      mode >= 6 && mode <= 8 && cursor.length
        ? placement(mode - 5, gx, gz, match.buildings)
        : undefined;
    drawBase(match.buildings, elapsed, ghost);
    const routes = new Map<number[], number[]>();
    for (const [id, goal] of destinations) {
      const k = id * 6;
      if (frame[k + 3] <= 0) {
        destinations.delete(id);
        continue;
      }
      if (!selected.has(id)) continue;
      const group = routes.get(goal) ?? [0, 0, 0];
      group[0] += frame[k];
      group[1] += frame[k + 1];
      group[2]++;
      routes.set(goal, group);
    }
    const paths: number[][] = [];
    for (const [[tx, tz], [sx, sz, count]] of routes) {
      const ax = sx / count,
        az = sz / count;
      if (Math.hypot(ax - tx, az - tz) < 2.6) continue;
      paths.push([ax, az, tx, tz]);
      const [u, v] = project(ax, az);
      if (u < 0 || u > w || v < 0 || v > h) continue;
      const [px, py] = project(tx, tz);
      ctx.save();
      ctx.strokeStyle = cyan;
      ctx.lineWidth = 2;
      ctx.shadowColor = "#071c29";
      ctx.shadowBlur = 3;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -elapsed * 30;
      ctx.beginPath();
      ctx.moveTo(u, v);
      if (d - 0.6 * (tz - z) <= 1)
        ctx.lineTo(u + (tx - ax) * h, v + (tz - az) * h);
      else ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(px, py, 9 + 2 * Math.sin(elapsed * 6), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const shown = new Set<number[]>();
    for (const [id, route] of patrols) {
      if (frame[id * 6 + 3] <= 0) {
        patrols.delete(id);
        continue;
      }
      if (selected.has(id)) shown.add(route);
    }
    if (mode === 14 && patrolStart) {
      const endPoint =
        cursor.length && !touch && !expanded ? [gx, gz] : patrolStart;
      shown.add([...patrolStart, ...endPoint]);
    }
    for (const route of shown) {
      const [ax, az, bx, bz] = route;
      paths.push(route);
      ctx.save();
      const ends = [project(ax, az), project(bx, bz)];
      ctx.strokeStyle = "#ffe197";
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 6]);
      ctx.lineDashOffset = -elapsed * 14;
      if (ends.every(([px, py]) => px !== -1000 || py !== -1000)) {
        ctx.beginPath();
        ctx.moveTo(ends[0][0], ends[0][1]);
        ctx.lineTo(ends[1][0], ends[1][1]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.textAlign = "center";
      ctx.font = "bold 14px Rajdhani";
      ends.forEach(([px, py], i) => {
        if (i === 1 && ax === bx && az === bz) return;
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, 2 * Math.PI);
        ctx.fillStyle = "#111b26";
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe197";
        ctx.fillText(String(i + 1), px, py + 5);
      });
      ctx.restore();
    }
    drawMap(
      mc,
      terrain,
      match,
      frame,
      selected,
      [ground(0, 0), ground(w, 0), ground(w, h), ground(0, h)],
      paths,
      expanded,
      mode === 6,
    );
    function area(a: number, b: number, r: number, color: string, portion = 1) {
      const [u, v] = project(a, b),
        radius = Math.abs(project(a + r, b)[0] - u);
      ctx.beginPath();
      ctx.ellipse(
        u,
        v,
        radius,
        radius * 0.79,
        0,
        -Math.PI / 2,
        2 * Math.PI * portion - Math.PI / 2,
      );
      ctx.strokeStyle = color;
      ctx.lineWidth = portion < 1 ? 5 : 2;
      ctx.stroke();
      if (portion === 1) {
        ctx.fillStyle = color + "19";
        ctx.fill();
      }
      return [u, v, radius];
    }
    {
      for (const site of match.sites) {
        const { x: a, z: b, owner, progress, contested, name } = site,
          color = tint(owner);
        ctx.setLineDash(contested ? [6, 5] : []);
        area(a, b, 5, color);
        ctx.setLineDash([]);
        if (Math.abs(progress) > 0 && Math.abs(progress) < 1)
          area(a, b, 5, tint(progress), Math.abs(progress));
        const [px, py] = project(a, b, 3.9);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = "#0d151ef2";
        ctx.fillRect(-13, -13, 26, 26);
        ctx.strokeStyle = color;
        ctx.strokeRect(-13, -13, 26, 26);
        ctx.rotate(-Math.PI / 4);
        ctx.fillStyle = color;
        ctx.font = "bold 18px Rajdhani";
        ctx.textAlign = "center";
        ctx.fillText(name, 0, 6);
        if (contested) {
          ctx.fillStyle = "#151a22ee";
          ctx.fillRect(-40, -42, 80, 19);
          ctx.fillStyle = "#ffd478";
          ctx.font = "bold 13px Rajdhani";
          ctx.fillText("CONTESTED", 0, -28);
        }
        ctx.restore();
      }
      for (const [i, b] of match.buildings.entries()) {
        if (b.hp <= 0) continue;
        const [px, py] = project(b.x, b.z, [5.6, 4.6, 4.6, 3.6][b.kind]);
        if (px < 0 || px > w || py < 0 || py > h) continue;
        const color = i < 7 ? cyan : red;
        if (i < 7 && b.kind === 2 && tab === "Train") area(b.x, b.z, 3.5, cyan);
        const width = b.kind === 0 ? 76 : 50;
        ctx.fillStyle = "#0c1319df";
        ctx.fillRect(px - width / 2 - 1, py - 1, width + 2, 6);
        ctx.fillStyle = b.ticks ? "#ffce79" : color;
        ctx.fillRect(
          px - width / 2,
          py,
          width *
            (b.ticks ? 1 - b.ticks / [0, 80, 120, 80][b.kind] : b.hp / b.maxHp),
          4,
        );
        if (
          b.ticks ||
          b.kind === 0 ||
          b.kind === 1 ||
          (i < 7 && b.kind === 2)
        ) {
          const rich =
            b.kind === 1 &&
            veins.some((v) => v.rich && v.x === b.x && v.z === b.z);
          ctx.textAlign = "center";
          ctx.font = "bold 14px Rajdhani";
          ctx.fillStyle = "#10181eee";
          const title = b.ticks
            ? names[b.kind] + " · " + Math.ceil(b.ticks / 20) + "s"
            : b.kind === 1
              ? rich
                ? "GOLD +8/s"
                : "ORE +4/s"
              : b.kind === 2
                ? touch
                  ? "TAP TO TRAIN"
                  : "TRAIN [T]"
                : (i < 7 ? "YOUR HQ" : "ENEMY HQ") +
                  ((i < 7 ? match.you : match.enemy).exposed
                    ? " · EXPOSED"
                    : " · SHIELDED");
          const tw = ctx.measureText(title).width + 14;
          ctx.fillRect(px - tw / 2, py - 21, tw, 20);
          ctx.fillStyle = rich ? "#ffcd51" : color;
          ctx.fillText(title, px, py - 6);
        }
      }
      if (mode === 6 || tab === "Build") {
        for (const v of veins)
          if (
            v.z * match.buildings[0].z > 0 &&
            placement(1, v.x, v.z, match.buildings).valid
          ) {
            area(v.x, v.z, 2.8, v.rich ? "#ffce67" : "#dfacff");
            const [px, py] = project(v.x, v.z, 3.2);
            ctx.fillStyle = "#221634dc";
            ctx.fillRect(px - 45, py - 18, 90, 22);
            ctx.fillStyle = v.rich ? "#ffce67" : "#f1d9ff";
            ctx.textAlign = "center";
            ctx.font = "bold 14px Rajdhani";
            ctx.fillText(v.rich ? "MINE +8/s" : "MINE +4/s", px, py - 2);
          }
      }
      if (ghost)
        area(
          ghost.x,
          ghost.z,
          ghost.kind === 3 ? 10 : 2.6,
          ghost.valid ? cyan : red,
        );
      if (mode >= 4 && mode < 6 && cursor.length) {
        const [a, b] = ground(cursor[0], cursor[1]);
        area(a, b, 6, mode === 4 ? cyan : red);
      }
      for (const p of [match.you, match.enemy]) {
        if (!p.ticks) continue;
        const heal = p.kind === 4;
        const [px, py, radius] = area(p.x, p.z, 6, heal ? "#6df2a7" : red);
        if (!heal && p.ticks > 10) {
          area(p.x, p.z, (6 * (p.ticks - 10)) / 36, red);
          ctx.fillStyle = "white";
          ctx.textAlign = "center";
          ctx.font = "bold 18px Rajdhani";
          ctx.fillText("STRIKE " + ((p.ticks - 10) / 20).toFixed(1), px, py);
        } else {
          const glow = ctx.createRadialGradient(px, py, 0, px, py, radius);
          glow.addColorStop(0, heal ? "#76ffdcbb" : "#fffdcc");
          glow.addColorStop(0.65, heal ? "#51ffc557" : "#ff8833ad");
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.fillRect(px - radius, py - radius, 2 * radius, 2 * radius);
          if (heal) {
            ctx.fillStyle = "#102d22";
            ctx.fillRect(px - 36, py - 13, 72, 24);
            ctx.fillStyle = "#6df2a7";
            ctx.textAlign = "center";
            ctx.font = "bold 17px Rajdhani";
            ctx.fillText("+" + p.restored + " HP", px, py + 5);
          } else {
            ctx.strokeStyle = "#fff3c3";
            ctx.lineWidth = p.ticks * 1.6;
            ctx.beginPath();
            ctx.moveTo(px, 0);
            ctx.lineTo(px, py);
            ctx.stroke();
          }
        }
      }
    }
    points = [];
    for (let i = 0; i < n * 2; i++) {
      const k = i * 6,
        a = frame[k],
        b = frame[k + 1],
        hp = state[k + 3];
      if (hp <= 0) continue;
      points[i] = project(a, b, 0.85);
      const [u, v] = project(a, b),
        r = ((h * 0.032) / d) * 48;
      const color = i < n ? cyan : red;

      if (u < -r || u > w + r || v < 0 || v > h + r * 2) continue;
      if (selected.has(i)) {
        ctx.beginPath();
        ctx.ellipse(u, v, r, r * 0.78, 0, 0, Math.PI * 2);
        ctx.strokeStyle = "#07262bcc";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = cyan;
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
      let [bx, by] = project(a, b, 2.55),
        bw = Math.max(9, r * 0.96);
      ctx.fillStyle = "#061015db";
      ctx.fillRect(bx - bw / 2 - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = color;
      ctx.fillRect(bx - bw / 2, by, (bw * hp) / 100, 2);
    }
    if (drag && !drag[4] && (!finger || finger === "box")) {
      if (finger === "box") {
        ctx.beginPath();
        ctx.arc(drag[0], drag[1], 13, 0, 2 * Math.PI);
        ctx.strokeStyle = cyan;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      let [a, b, u, v] = drag;
      ctx.fillStyle = "#4fefff25";
      ctx.fillRect(a, b, u - a, v - b);
      ctx.strokeStyle = cyan;
      ctx.strokeRect(a, b, u - a, v - b);
    }
    if (ping) {
      let [u, v] = project(ping[0], ping[1]);
      ctx.strokeStyle = ping[3] ? red : cyan;
      ctx.beginPath();
      ctx.ellipse(u, v, 30 * ping[2], 22 * ping[2], 0, 0, Math.PI * 2);
      ctx.stroke();
      ping[2] -= dt;
      if (ping[2] < 0) ping = null;
    }
    ctx.globalCompositeOperation = "lighter";
    for (let shot of shots) {
      let [a, b] = project(shot.from[0], shot.from[1], 1.5),
        [u, v] = project(shot.to[0], shot.to[1], 1);
      let t = Math.min(1, (0.32 - shot.life) * 5);
      ctx.strokeStyle = "#ffc24b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(
        a + (u - a) * Math.max(0, t - 0.25),
        b + (v - b) * Math.max(0, t - 0.25),
      );
      ctx.lineTo(a + (u - a) * t, b + (v - b) * t);
      ctx.stroke();
      if (t >= 1) {
        const g = ctx.createRadialGradient(u, v, 0, u, v, 18);
        g.addColorStop(0, "#ffee96");
        g.addColorStop(1, "#ff630000");
        ctx.fillStyle = g;
        ctx.fillRect(u - 18, v - 18, 36, 36);
      }
      shot.life -= dt;
    }
    for (const burst of bursts) {
      const [px, py] = project(burst.x, burst.z, 1);
      const t = 1 - burst.life / 0.55;
      ctx.globalAlpha = 1 - t;
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4,
          r = t * (24 + 15 * Math.sin(i));
        ctx.fillStyle = i % 2 ? "#ffd475" : "#ff582a";
        ctx.fillRect(
          px + r * Math.cos(a),
          py + r * Math.sin(a) + t * t * 12,
          6 * (1 - t),
          6 * (1 - t),
        );
      }
      burst.life -= dt;
    }
    bursts = bursts.filter((b) => b.life > 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    shots = shots.filter((s) => s.life > 0);
  });
  app.start();
}
start().catch((e) => {
  console.error(e);
  document.querySelector("h1")!.textContent =
    "Could not load battlefield. Check WebGL 2 support.";
});
