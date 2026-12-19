import { queueLimit, squadSize } from "./army";
import {
  ChevronRight,
  Crosshair,
  Factory,
  Move,
  Repeat2,
  Scan,
  Shield,
  Wrench,
  Zap,
} from "lucide-react";
import { names } from "./base";
import { roles, squads, type Match } from "./relay";
import vanguard from "./portraits/vanguard.webp?inline";
import strider from "./portraits/portrait.webp?inline";
import siege from "./portraits/siege.webp?inline";
import extractor from "./portraits/extractor.webp?inline";
import factoryPortrait from "./portraits/factory.webp?inline";
import sentry from "./portraits/sentry.webp?inline";
import "./deck.css";

const tabs = ["Army", "Build", "Train"] as const;
type Tab = (typeof tabs)[number];
type Props = {
  match: Match;
  state: Float32Array;
  selected: Set<number>;
  mode: number;
  tab: Tab;
  setTab: (tab: Tab) => void;
  order: (key: string) => void;
  action: (mode: number) => void;
};
const unitPortraits = [vanguard, strider, siege];
const buildingPortraits = [extractor, factoryPortrait, sentry];
const buildingBenefits = [
  <>
    <span>
      Purple
      <br />
      +4 ore/s
    </span>
    <span>
      Gold
      <br />
      +8 ore/s
    </span>
  </>,
  "Build beside HQ · Unlock units",
  "Auto-fires on enemies",
];
const ticksPerSecond = 20;
const seconds = (ticks: number) => Math.ceil(ticks / ticksPerSecond) + "s";
const trainSeconds = [3, 4, 6];
const upgrades = [
  { key: "armor", effect: "−20% dmg taken" },
  { key: "weapons", effect: "+25% dmg dealt" },
] as const;
const powers = [
  { label: "Repair", key: "Q", cost: 40, id: 4, Icon: Wrench },
  { label: "Strike", key: "E", cost: 70, id: 5, Icon: Crosshair },
];

export function CommandDeck({
  match,
  state,
  selected,
  mode,
  tab,
  setTab,
  order,
  action,
}: Props) {
  const touch = matchMedia("(pointer: coarse)").matches;
  const { base, you } = match;
  const structures = match.buildings.slice(0, 7);
  const factory = structures.find((b) => b.kind === 2);
  const factoryReady = factory?.ticks === 0;
  const { queue, remaining } = base;
  const training = tab === "Train";
  const army = tab === "Army";
  const build = tab === "Build";
  const alive = (id: number) => state[id * 6 + 3] > 0;
  const livingSelection = [...selected].filter(alive);
  const hasSelection = livingSelection.length > 0;
  const needOre = (cost: number) =>
    base.ore < cost ? "Need " + (cost - base.ore) + " ore" : "";
  const factoryBlock = structures.every((b) => b.kind >= 0)
    ? "Base full"
    : needOre(100);
  const units = squads.map((_, i) =>
    Array.from({ length: squadSize }, (_, j) => i * squadSize + j).filter(
      alive,
    ),
  );

  return (
    <div className="deck" data-tab={tab}>
      <div className="deck-head">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t === tab ? `[ ${t} ]` : t}
          </button>
        ))}
        <div title="Energy">
          <Zap size={16} fill="currentColor" />
          {you.energy}
        </div>
      </div>
      <div className="deck-tray">
        {training && (
          <div className="deck-production">
            {factory ? (
              <span className="deck-factory" data-ready={factoryReady}>
                <Factory size={14} />
                {factoryReady
                  ? "Factory ready"
                  : "Building factory · " + seconds(factory.ticks)}
              </span>
            ) : (
              <button
                className="deck-factory"
                disabled={!!factoryBlock}
                onClick={() => action(7)}
              >
                {factoryBlock
                  ? "Factory · " + factoryBlock
                  : "Build factory · 100 ore"}
              </button>
            )}
            <div
              className="deck-queue"
              role="group"
              aria-label={`Training queue, ${queue.length} of ${queueLimit}`}
            >
              <span className="deck-slots">
                Queue {queue.length}/{queueLimit}
              </span>
              {queue.length === 0 ? (
                <span>Choose a unit to train</span>
              ) : (
                <span className="deck-current">
                  {squads[queue[0]]} {seconds(remaining)}
                </span>
              )}
              {queue.length > 1 && (
                <span className="deck-next">
                  <ChevronRight size={10} />
                  {squads[queue[1]]}
                </span>
              )}
              {queue.length > 0 && (
                <progress
                  aria-label={`Training ${squads[queue[0]]}`}
                  value={
                    1 - remaining / (ticksPerSecond * trainSeconds[queue[0]])
                  }
                />
              )}
            </div>
          </div>
        )}
        <div className="deck-cards">
          {(build ? names.slice(1) : squads).map((name, i) => {
            const count = units[i].length;
            const queued = queue.filter((c) => c === i).length;
            const owned = structures.filter((b) => b.kind === i + 1);
            const limit = [5, 1, 3][i];
            const cost = (build ? [60, 100, 70] : [25, 35, 50])[i];
            const duration = (build ? [4, 6, 4] : trainSeconds)[i];
            const patrolling =
              army && units[i].some((id) => match.orders[id] === 14);
            const constructing = owned.find((b) => b.ticks > 0);
            const openFactory = build && i === 1 && !!factory;
            let reason = "";
            if (army) {
              if (!count) reason = "No units";
            } else if (training) {
              if (i !== 0 && !factoryReady)
                reason = factory
                  ? "Unlocks in " + seconds(factory.ticks)
                  : "Needs factory";
              else if (count + queued >= squadSize) reason = "Squad full";
              else if (queue.length >= queueLimit) reason = "Queue full";
              else reason = needOre(cost);
            } else if (!openFactory) {
              if (owned.length >= limit) reason = "Limit reached";
              else if (structures.every((b) => b.kind >= 0))
                reason = "Base full";
              else reason = needOre(cost);
            }
            const active = army
              ? units[i].some((id) => selected.has(id))
              : build && mode === 6 + i;
            const hint = army
              ? roles[i] + (patrolling ? " · Patrolling" : "")
              : build
                ? [
                    "Purple +4 ore/s · Gold +8 ore/s",
                    "Unlock Strider, Siege and upgrades in Train",
                    "Defend your territory",
                  ][i]
                : "Train " + name;
            return (
              <button
                className="deck-card"
                key={name}
                disabled={!!reason}
                data-patrol={patrolling || undefined}
                aria-pressed={active}
                title={
                  openFactory
                    ? "Open Train to recruit units and buy upgrades"
                    : [hint, reason].filter(Boolean).join(" · ")
                }
                onClick={() => {
                  if (openFactory) setTab("Train");
                  else if (army) order(String(i + 1));
                  else action((build ? 6 : 9) + i);
                }}
              >
                <span className="deck-name">
                  {patrolling && <Repeat2 size={15} aria-label="Patrolling" />}
                  {name}
                  {training && queued > 0 && (
                    <span className="deck-queued">+{queued}</span>
                  )}
                  {!army && (
                    <span className="deck-limit">
                      {build ? owned.length : count + queued}/
                      {build ? limit : squadSize}
                    </span>
                  )}
                </span>
                <img
                  src={build ? buildingPortraits[i] : unitPortraits[i]}
                  draggable={false}
                  alt=""
                />
                {army && reason && (
                  <span className="deck-status">{reason}</span>
                )}
                {army ? (
                  <span className="deck-health">
                    <span>{!touch && "[" + (i + 1) + "]"}</span>
                    <span>
                      <span
                        style={{
                          width: count
                            ? units[i].reduce(
                                (hp, id) => hp + state[id * 6 + 3],
                                0,
                              ) /
                                count +
                              "%"
                            : "0%",
                        }}
                      />
                    </span>
                    ×{count}
                  </span>
                ) : (
                  <>
                    {build && (
                      <span className="deck-benefit">
                        {buildingBenefits[i]}
                      </span>
                    )}
                    {openFactory ? (
                      <span className="deck-open">
                        {factoryReady
                          ? "Open Train"
                          : "Building · " + seconds(factory!.ticks)}{" "}
                        <ChevronRight size={14} />
                      </span>
                    ) : (
                      <span className="deck-price">
                        <span>{cost} ore</span>
                        <span>{duration}s</span>
                      </span>
                    )}
                    {training && (
                      <span className="deck-status">{reason || "+ Train"}</span>
                    )}
                    {build && !openFactory && (constructing || reason) && (
                      <span className="deck-status">
                        {constructing
                          ? "Building " + seconds(constructing.ticks)
                          : reason}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>
        {army && (
          <div className="deck-row">
            <button
              disabled={!units.some((group) => group.length)}
              aria-label={touch ? "All" : undefined}
              title="Select all living units"
              aria-pressed={
                touch
                  ? hasSelection &&
                    units.every((group) =>
                      group.every((id) => selected.has(id)),
                    )
                  : undefined
              }
              onClick={() => order("F")}
            >
              <Scan size={touch ? 24 : 15} aria-hidden="true" />
              {!touch && " All [F]"}
            </button>
            <button
              disabled={!hasSelection}
              aria-pressed={mode === 1}
              title="Choose a destination on the map"
              aria-label={touch ? "Move" : undefined}
              onClick={() => order("M")}
            >
              <Move size={touch ? 24 : 15} aria-hidden="true" />
              {!touch && " Move [M]"}
            </button>
            <button
              disabled={!hasSelection}
              aria-pressed={mode === 14}
              title="Choose two points to patrol between"
              aria-label={touch ? "Patrol" : undefined}
              onClick={() => order("P")}
            >
              <Repeat2 size={touch ? 24 : 15} aria-hidden="true" />
              {!touch && " Patrol [P]"}
            </button>
            <button
              disabled={!hasSelection}
              title="Hold position for 25% damage resistance"
              aria-label={touch ? "Hold" : undefined}
              aria-pressed={
                touch
                  ? hasSelection &&
                    livingSelection.every((id) => match.orders[id] === 3)
                  : undefined
              }
              onClick={() => order("H")}
            >
              <Shield size={touch ? 24 : 15} aria-hidden="true" />
              {!touch && " Hold [H]"}
            </button>
          </div>
        )}
        {training && (
          <div className="deck-row">
            {upgrades.map(({ key: upgrade, effect }, i) => {
              const reason = base[upgrade]
                ? "Owned"
                : !factoryReady
                  ? "Needs factory"
                  : needOre(120);
              return (
                <button
                  key={upgrade}
                  disabled={!!reason}
                  onClick={() => action(12 + i)}
                  title={[upgrade, effect, "120 ore", reason]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  {upgrade}
                  <span className="deck-cost">
                    {base[upgrade] ? "Owned" : "120 ore"}
                  </span>
                  <span className="deck-effect">{effect}</span>
                  {reason && !base[upgrade] && (
                    <span className="deck-reason">{reason}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        <div className="deck-powers">
          {powers.map(({ label, key, cost, id, Icon }) => {
            const reason = you.ticks
              ? "Wait " + seconds(you.ticks)
              : you.energy < cost
                ? "Need " + cost + " energy"
                : "";
            return (
              <button
                key={key}
                disabled={!!reason}
                title={[label + " [" + key + "]", reason]
                  .filter(Boolean)
                  .join(" · ")}
                aria-pressed={mode === id}
                onClick={() => order(key)}
              >
                <Icon size={21} />
                {label}
                <span>
                  {you.ticks ? (
                    seconds(you.ticks)
                  ) : (
                    <>
                      <Zap size={11} fill="currentColor" />
                      {cost} {!touch && "[" + key + "]"}
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
