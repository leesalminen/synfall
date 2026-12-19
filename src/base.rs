use super::*;
use std::collections::VecDeque;

pub(super) const SLOTS: usize = 7;
pub(super) const RELAYS: [[f32; 2]; 3] = [[-104., -10.], [0., 0.], [104., 10.]];
// Absolute coordinates, mirrored across both axes. Keep src/base.ts in sync.
const VEINS: [(f32, f32, bool); 5] = [
    (15., 133., false),
    (60., 101., false),
    (135., 116., false),
    (104., 36., true),
    (38., 28., true),
];
const PRICES: [i32; 3] = [25, 35, 50];
const TRAIN: [u32; 3] = [60, 80, 120];
const HP: [i32; 4] = [3600, 250, 500, 350];

#[derive(Clone, Copy)]
struct Building {
    kind: usize,
    x: f32,
    z: f32,
    hp: i32,
    build: u32,
    cool: u32,
    target: i32,
}
impl Building {
    fn new(kind: usize, x: f32, z: f32) -> Self {
        Self {
            kind,
            x,
            z,
            hp: HP[kind],
            build: [0, 80, 120, 80][kind],
            cool: 0,
            target: -1,
        }
    }
    fn distance(&self, x: f32, z: f32) -> f32 {
        (self.x - x).hypot(self.z - z)
    }
}

pub(super) struct Base {
    sign: f32,
    ore: i32,
    pub(super) exposed: bool,
    pub(super) armor: bool,
    pub(super) weapons: bool,
    slots: [Option<Building>; SLOTS],
    queue: VecDeque<usize>,
    remaining: u32,
}
impl Base {
    fn new(sign: f32) -> Self {
        let mut slots = [None; SLOTS];
        slots[0] = Some(Building::new(0, 0., 136. * sign));
        Self {
            sign,
            ore: 220,
            exposed: false,
            armor: false,
            weapons: false,
            slots,
            queue: VecDeque::new(),
            remaining: 0,
        }
    }
    fn buildings(&self) -> impl Iterator<Item = &Building> {
        self.slots.iter().flatten()
    }
    fn ready(&self, kind: usize) -> impl Iterator<Item = &Building> {
        self.buildings()
            .filter(move |b| b.kind == kind && b.build == 0)
    }
    fn income(&self) -> i32 {
        3 + self
            .ready(1)
            .map(|b| {
                if VEINS.contains(&(b.x.abs(), b.z.abs(), true)) {
                    8
                } else {
                    4
                }
            })
            .sum::<i32>()
    }
    pub(super) fn defeated(&self) -> bool {
        self.slots[0].is_none()
    }
    pub(super) fn at(&self, x: f32, z: f32) -> Option<usize> {
        self.slots
            .iter()
            .position(|slot| slot.is_some_and(|b| b.distance(x, z) <= 2.))
    }
    pub(super) fn status(&self, v: &mut Vec<f32>) {
        v.extend([
            self.ore as f32,
            self.income() as f32,
            self.remaining as f32,
            self.queue.len() as f32,
        ]);
        for i in 0..QUEUE_LIMIT {
            v.push(self.queue.get(i).map_or(-1., |&c| c as f32));
        }
        for slot in self.slots {
            v.extend(match slot {
                None => [-1., 0., 0., 0., 0., 0., -1.],
                Some(b) => [
                    b.kind as f32,
                    b.x,
                    b.z,
                    b.hp as f32,
                    HP[b.kind] as f32,
                    b.build as f32,
                    b.target as f32,
                ],
            });
        }
    }
    pub(super) fn order(&mut self, mode: u8, mut x: f32, mut z: f32, army: &[Unit]) -> bool {
        if matches!(mode, 12 | 13) {
            if self.ore < 120 || self.ready(2).next().is_none() {
                return false;
            }
            let upgrade = if mode == 12 {
                &mut self.armor
            } else {
                &mut self.weapons
            };
            if *upgrade {
                return false;
            }
            *upgrade = true;
            self.ore -= 120;
            return true;
        }
        if (9..=11).contains(&mode) {
            let c = (mode - 9) as usize;
            if self.queue.len() >= QUEUE_LIMIT
                || self.ore < PRICES[c]
                || (c != 0 && self.ready(2).next().is_none())
            {
                return false;
            }
            let alive = army[c * SQUAD..(c + 1) * SQUAD]
                .iter()
                .filter(|u| u.hp > 0)
                .count();
            if alive + self.queue.iter().filter(|&&k| k == c).count() >= SQUAD {
                return false;
            }
            self.ore -= PRICES[c];
            if self.queue.is_empty() {
                self.remaining = TRAIN[c];
            }
            self.queue.push_back(c);
            return true;
        }
        if !(6..=8).contains(&mode) {
            return false;
        }
        let kind = (mode - 5) as usize;
        let price = [0, 60, 100, 70][kind];
        if self.ore < price
            || self.buildings().filter(|b| b.kind == kind).count() >= [1, 5, 1, 3][kind]
        {
            return false;
        }
        let vein = VEINS
            .iter()
            .find(|&&(vx, vz, _)| (x.abs() - vx).hypot(z * self.sign - vz) <= 4.);
        if kind == 1 {
            let Some(&(vx, vz, _)) = vein else {
                return false;
            };
            (x, z) = (vx * x.signum(), vz * self.sign);
        } else if vein.is_some() {
            return false;
        }
        if x.abs() > 170.
            || !(6. ..=174.).contains(&(z * self.sign))
            || ROCKS
                .iter()
                .any(|&[rx, rz, r]| (x - rx).hypot(z - rz) < r + 2.3)
            || self.buildings().any(|b| b.distance(x, z) < 5.)
        {
            return false;
        }
        let Some(slot) = self.slots.iter_mut().find(|s| s.is_none()) else {
            return false;
        };
        *slot = Some(Building::new(kind, x, z));
        self.ore -= price;
        true
    }
    pub(super) fn hit(&mut self, slot: usize, damage: i32) {
        let Some(b) = &mut self.slots[slot] else {
            return;
        };
        if slot == 0 && !self.exposed {
            return;
        }
        b.hp -= damage;
        if b.hp > 0 {
            return;
        }
        if b.kind == 2 {
            let restart = self.queue.front().is_some_and(|&c| c != 0);
            self.queue.retain(|&c| {
                if c != 0 {
                    self.ore += PRICES[c];
                }
                c == 0
            });
            if restart {
                self.next_unit();
            }
        }
        self.slots[slot] = None;
    }
    fn next_unit(&mut self) {
        self.remaining = self.queue.front().map_or(0, |&c| TRAIN[c]);
    }
    pub(super) fn target(&self, u: &Unit, range: f32, nearest: f32) -> Option<(usize, f32, f32)> {
        if u.mode == 1 {
            return None;
        }
        let mut best = None;
        let mut limit = range;
        for (i, slot) in self.slots.iter().enumerate() {
            if i == 0 && !self.exposed {
                continue;
            }
            let Some(b) = slot else { continue };
            let d = b.distance(u.x, u.z);
            if d < range && u.focus == Some(i) {
                return Some((i, b.x, b.z));
            }
            if nearest >= range * range && d < limit {
                best = Some((i, b.x, b.z));
                limit = d;
            }
        }
        best
    }
    pub(super) fn separate(&self, u: &mut Unit) {
        for b in self.buildings() {
            u.avoid(b.x, b.z, 2.3);
        }
    }
    fn advance(
        &mut self,
        tick: u32,
        army: &mut [Unit],
        enemies: &mut [Unit],
        offset: usize,
        enemy_armor: bool,
    ) {
        if tick % 20 == 0 {
            self.ore += self.income();
        }
        for b in self.slots.iter_mut().flatten() {
            b.build = b.build.saturating_sub(1);
            b.cool = b.cool.saturating_sub(1);
            b.target = -1;
            if b.kind != 3 || b.build > 0 || b.cool > 0 {
                continue;
            }
            let mut range = 10.;
            for (i, u) in enemies.iter().enumerate() {
                let d = b.distance(u.x, u.z);
                if u.hp > 0 && d < range {
                    range = d;
                    b.target = i as i32;
                }
            }
            if b.target >= 0 {
                let victim = &mut enemies[b.target as usize];
                victim.take_hit(20., enemy_armor);
                b.target += offset as i32;
                b.cool = 18;
            }
        }
        if self.remaining == 0 {
            return;
        }
        self.remaining -= 1;
        if self.remaining > 0 {
            return;
        }
        let c = self.queue.pop_front().unwrap();
        self.next_unit();
        let origin = self
            .ready(2)
            .next()
            .unwrap_or_else(|| self.slots[0].as_ref().unwrap());
        let squad = &mut army[c * SQUAD..(c + 1) * SQUAD];
        let rally = squad.iter().find(|u| u.hp > 0 && u.mode == 2).copied();
        let i = squad.iter().position(|u| u.hp <= 0).unwrap();
        let x = origin.x;
        let z = origin.z - 2.6 * self.sign;
        squad[i] = Unit {
            x,
            z,
            tx: rally.map_or(RELAYS[c][0] + (i % 3) as f32 * 2.5 - 2.5, |u| u.tx),
            tz: rally.map_or(RELAYS[c][1], |u| u.tz),
            hp: 100,
            angle: if self.sign > 0. {
                0.
            } else {
                std::f32::consts::PI
            },
            mode: 2,
            cool: 10,
            stride: 0.,
            target: -1,
            focus: rally.and_then(|u| u.focus),
            patrol: None,
        };
    }
}

#[wasm_bindgen]
impl Battle {
    pub fn foundry(bot: bool) -> Self {
        let units = std::array::from_fn(|i| {
            let j = i % TEAM;
            let sign = if i < TEAM { 1. } else { -1. };
            let (x, z) = if j < 4 {
                ((j as f32 - 1.5) * 2.6, 124. * sign)
            } else if (SQUAD..SQUAD + 2).contains(&j) {
                (((j - SQUAD) as f32 - 0.5) * 3., 127. * sign)
            } else {
                (0., 136. * sign)
            };
            Unit {
                x,
                z,
                tx: x,
                tz: z,
                hp: if j < 4 || (SQUAD..SQUAD + 2).contains(&j) {
                    100
                } else {
                    0
                },
                angle: if i < TEAM { 0. } else { std::f32::consts::PI },
                mode: 0,
                cool: (j % 15) as u32,
                stride: 0.,
                target: -1,
                focus: None,
                patrol: None,
            }
        });
        Self {
            units,
            tick: 0,
            active: !bot,
            bot,
            sites: Default::default(),
            energy: [55; 2],
            powers: Default::default(),
            bases: [Base::new(1.), Base::new(-1.)],
        }
    }
}
impl Battle {
    pub(super) fn advance_bases(&mut self) {
        let [home, away] = &mut self.bases;
        let (a, b) = self.units.split_at_mut(TEAM);
        home.advance(self.tick, a, b, TEAM, away.armor);
        away.advance(self.tick, b, a, 0, home.armor);
        if !self.bot {
            return;
        }
        if self.tick % 20 == 1 {
            for (mode, x, z) in [(6, 15., -133.), (7, 7., -124.), (6, -15., -133.)] {
                away.order(mode, x, z, b);
            }
            if self.tick >= 600 {
                away.order(6, 38., -28., b);
            }
            if self.tick >= 1500 {
                away.order(if away.armor { 13 } else { 12 }, 0., 0., b);
            }
            if away.queue.len() < 2 {
                // Replace depleted classes first so the larger cap doesn't
                // make the bot train only Siege for the entire match.
                let mut modes = [11, 10, 9];
                modes.sort_by_key(|mode| {
                    let class = (*mode - 9) as usize;
                    b[class * SQUAD..(class + 1) * SQUAD]
                        .iter()
                        .filter(|u| u.hp > 0)
                        .count()
                        + away.queue.iter().filter(|&&c| c == class).count()
                });
                for mode in modes {
                    if away.order(mode, 0., 0., b) {
                        break;
                    }
                }
            }
            if self.tick >= 900 {
                away.order(8, 0., -74., b);
                away.order(8, 104., -20., b);
            }
        }
        if self.tick % 140 == 35 {
            let assault = home.exposed;
            for squad in 0..3 {
                let ids = (squad * SQUAD..(squad + 1) * SQUAD)
                    .map(|i| i as u32)
                    .collect::<Vec<_>>();
                let lane = (squad + 1) % 3;
                let [x, z] = if assault { [0., 136.] } else { RELAYS[lane] };
                self.command(1, &ids, x, z, 2);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    const BASE: usize = 31 + TEAM * 2;
    const UPGRADES: usize = BASE + 2 * BASE_SIZE;
    use super::*;
    fn run(b: &mut Battle, n: usize) {
        for _ in 0..n {
            b.step();
        }
    }

    #[test]
    fn expanded_layout_and_build_limits() {
        let b = Battle::foundry(false);
        assert_eq!(RELAYS, [[-104., -10.], [0., 0.], [104., 10.]]);
        for team in 0..2 {
            let sign = if team == 0 { 1. } else { -1. };
            assert_eq!(b.units[team * TEAM].z, 124. * sign);
            assert_eq!(b.units[team * TEAM + SQUAD].z, 127. * sign);
            for (x, z, valid) in [
                (170., 174., true),
                (-170., 6., true),
                (170.1, 50., false),
                (0., 174.1, false),
                (0., 5.9, false),
            ] {
                let mut base = Base::new(sign);
                assert_eq!(base.order(7, x, z * sign, &[]), valid);
            }
            for (x, z, _) in VEINS {
                for x in [x, -x] {
                    let mut base = Base::new(sign);
                    assert!(base.order(6, x, z * sign, &[]));
                }
            }
            for [x, z, r] in ROCKS {
                let mut base = Base::new(sign);
                assert!(!base.order(7, x + r + 1., z.abs() * sign, &[]));
            }
        }
    }

    #[test]
    fn layout_and_placement() {
        let mut b = Battle::foundry(false);
        let s = b.status();
        assert_eq!(s.len(), UPGRADES + 4);
        assert_eq!(b.state().len(), TEAM * 2 * 6);
        assert_eq!(&s[BASE..BASE + 4], &[220., 3., 0., 0.]);
        assert!(s[BASE + 4..BASE + 4 + QUEUE_LIMIT]
            .iter()
            .all(|&v| v == -1.));
        let hq = BASE + 4 + QUEUE_LIMIT;
        assert_eq!(&s[hq..hq + 3], &[0., 0., 136.]);
        assert_eq!(s[BASE + BASE_SIZE + 4 + QUEUE_LIMIT + 2], -136.);
        for (x, z, m) in [
            (0., 134., 7),
            (15., 131., 8),
            (171., 10., 8),
            (0., 175., 7),
            (104., -36., 6),
            (15., 136., 6),
            (15., 133., 6),
            (-104., 36., 6),
            (104., 36., 6),
        ] {
            b.order(&[], x, z, m);
        }
        assert_eq!(b.status()[BASE], 40.);
        run(&mut b, 80);
        assert_eq!(&b.status()[BASE..BASE + 2], &[52., 23.]);
        run(&mut b, 20);
        b.order(&[], -15., 133., 6);
        assert_eq!(b.status()[BASE], 15.);
        assert_eq!(b.status()[BASE + BASE_SIZE], 235.);
    }
    #[test]
    fn extractor_limit_and_rich_income() {
        let mut b = Battle::foundry(false);
        b.bases[0].ore = 500;
        for (x, z, _) in VEINS {
            b.order(&[], x, z, 6);
        }
        b.order(&[], -15., 133., 6);
        assert_eq!(b.bases[0].ore, 200);
        assert_eq!(b.bases[0].income(), 3);
        run(&mut b, 80);
        assert_eq!(b.bases[0].income(), 31);
        b.bases[0].hit(5, 250);
        assert_eq!(b.bases[0].income(), 23);
        assert!(b.bases[0].order(6, -15., 133., &[]));
    }
    #[test]
    fn queue_accepts_sixteen_and_refuses_overflow_without_charging() {
        let mut b = Battle::foundry(false);
        b.bases[0].ore = 1000;
        for _ in 0..17 {
            b.order(&[], 0., 0., 9);
        }
        assert_eq!(b.bases[0].ore, 600);
        assert_eq!(b.status()[BASE + 3], 16.);
        assert_eq!(b.status()[BASE + 19], 0.);
        run(&mut b, 60);
        assert_eq!(b.status()[BASE + 3], 15.);
        assert_eq!(b.units[4].hp, 100);
    }
    #[test]
    fn queue_caps_factory_loss_and_no_free_replacements() {
        let mut b = Battle::foundry(false);
        b.order(&[], 66., 76., 7);
        b.order(&[], 0., 0., 11);
        assert_eq!(b.status()[BASE], 120.);
        run(&mut b, 120);
        for mode in [10, 9, 9, 10, 9, 10] {
            b.order(&[], 0., 0., mode);
        }
        assert_eq!(
            &b.status()[BASE..BASE + 8],
            &[18., 3., 80., 4., 1., 0., 0., 1.]
        );
        b.bases[0].hit(1, 500);
        assert_eq!(
            &b.status()[BASE..BASE + 8],
            &[88., 3., 60., 2., 0., 0., -1., -1.]
        );
        run(&mut b, 59);
        assert_eq!(b.units[4].hp, 0);
        b.step();
        assert_eq!(b.units[4].hp, 100);
        run(&mut b, 60);
        assert_eq!(b.units[5].hp, 100);
        b.units[5].hp = 0;
        run(&mut b, 300);
        assert_eq!(b.units[5].hp, 0);
    }
    #[test]
    fn factory_upgrades_are_permanent_and_charged_once() {
        let mut b = Battle::foundry(false);
        b.order(&[], 7., 124., 7);
        b.order(&[], 0., 0., 12);
        assert_eq!(b.status()[UPGRADES], 0.);
        run(&mut b, 120);
        b.bases[0].ore = 240;
        for mode in [12, 12, 13] {
            b.order(&[], 0., 0., mode);
        }
        b.bases[0].hit(1, 500);
        assert_eq!(b.bases[0].ore, 0);
        assert_eq!(&b.status()[UPGRADES..], &[1., 1., 0., 0.]);
        for u in &mut b.units[1..TEAM] {
            u.hp = 0;
        }
        b.units[TEAM].z = 120.;
        b.step();
        assert_eq!(b.units[0].hp, 92);
        assert_eq!(b.units[TEAM].hp, 87);
    }
    #[test]
    fn sentry_and_focused_hq_kill() {
        let mut b = Battle::foundry(false);
        b.order(&[], 0., 10., 8);
        b.units[TEAM].z = 5.;
        run(&mut b, 80);
        assert_eq!(b.status()[BASE + 4 + QUEUE_LIMIT + 13], TEAM as f32);
        b.units[0].z = -130.;
        b.units[0].x = 0.;
        b.order(&[0, 4, 5, TEAM as u32], 0., -136., 2);
        assert_eq!(b.units[0].tx, 0.);
        b.bases[1].hit(0, 9999);
        b.step();
        assert_eq!(b.bases[1].slots[0].unwrap().hp, HP[0]);
        assert_ne!(b.units[0].target, (TEAM * 2 + SLOTS) as i32);
        b.units[0].cool = 0;
        b.bases[1].exposed = true;
        b.bases[1].hit(0, HP[0] - 10);
        b.step();
        assert_eq!(b.units[0].target, (TEAM * 2 + SLOTS) as i32);
        assert!(b.finished());
    }
    #[test]
    fn full_armies_train_patrol_and_fight() {
        let mut battle = Battle::foundry(false);
        let ids: Vec<_> = (0..TEAM as u32).collect();
        for team in 0..2 {
            let sign = if team == 0 { 1. } else { -1. };
            battle.command(team, &[], 8., 124. * sign, 7);
            battle.bases[team].ore = 10000;
        }
        run(&mut battle, 120);
        // Advance production in isolation so reinforcements don't fight before muster.
        for class in 0..3 {
            for _ in 0..SQUAD {
                for team in 0..2 {
                    battle.command(team, &[], 0., 0., 9 + class);
                }
                for _ in 0..TRAIN[class as usize] {
                    battle.advance_bases();
                }
            }
        }
        assert!(battle.units.iter().all(|u| u.hp == 100));
        for team in 0..2 {
            let ore = battle.bases[team].ore;
            for mode in 9..=11 {
                battle.command(team, &[], 0., 0., mode);
            }
            assert_eq!(ore, battle.bases[team].ore);
            battle.patrol(team, &ids, -20., 0., 20., 0.);
            for (i, u) in battle.units[team * TEAM..(team + 1) * TEAM]
                .iter_mut()
                .enumerate()
            {
                assert_eq!(u.mode, 14);
                u.x = (i % 11) as f32 * 2.5 - 12.5;
                u.z = (i / 11) as f32 * 2.5 + 3.;
                if team == 1 {
                    u.z = -u.z;
                }
            }
            battle.command(team, &ids, 0., 0., 2);
        }
        assert!(battle.units.iter().all(|u| u.mode == 2));
        run(&mut battle, 100);
        for army in battle.units.chunks(TEAM) {
            assert!(army.iter().any(|u| u.hp <= 0));
        }
    }
    #[test]
    fn multiplayer_capture_then_hq_assault() {
        let mut b = Battle::foundry(false);
        run(&mut b, 22);
        for (team, sign) in [1., -1.].into_iter().enumerate() {
            b.command(team, &[], 96., 84. * sign, 7);
            b.command(team, &[], 39., 28. * sign, 6);
            b.command(team, &[], 8., 124. * sign, 7);
        }
        run(&mut b, 120);
        for team in 0..2 {
            assert_eq!(b.bases[team].income(), 11);
            b.command(team, &[], 0., 0., 10);
        }
        run(&mut b, 80);
        let ids = &[0, 1, 2, 3, SQUAD as u32, SQUAD as u32 + 1, SQUAD as u32 + 2];
        b.command(1, ids, 155., -130., 1);
        for (i, [x, z]) in RELAYS.into_iter().enumerate() {
            b.order(&ids[i * 2..i * 2 + 2], x, z, 2);
        }
        run(&mut b, 1200);
        assert!(b.bases[1].exposed);
        assert!(!b.finished());
        b.order(ids, 0., -136., 2);
        run(&mut b, 2500);
        assert!(b.bases[1].defeated());
        assert!(b.finished());
    }

    #[test]
    fn bot_waits_then_completes_match() {
        for contest in [false, true] {
            let mut b = Battle::foundry(true);
            run(&mut b, 400);
            assert_eq!(b.tick, 0);
            b.order(&[], 15., 133., 6);
            if contest {
                b.order(&[], 7., 124., 7);
                b.order(&[0, 1, 2, 3], -104., -10., 2);
                b.order(&[SQUAD as u32, SQUAD as u32 + 1], 0., 0., 2);
            }
            for i in 0..16000 {
                if contest && i % 100 == 0 {
                    b.order(&[], 0., 0., 9 + (i / 100 % 3) as u8);
                }
                b.step();
                if b.finished() {
                    break;
                }
            }
            println!(
                "contest={contest} seconds={} HQ exposed={:?}",
                b.tick / 20,
                b.bases.each_ref().map(|base| base.exposed)
            );
            assert!(b.finished());
            assert!(b.bases[1].income() >= 15);
        }
    }
}
