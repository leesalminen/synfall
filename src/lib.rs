use wasm_bindgen::prelude::*;
mod base;
use base::{Base, SLOTS};
pub const SQUAD: usize = 34;
pub const TEAM: usize = SQUAD * 3;
const CAPTURE_TICKS: i32 = 240;
pub const QUEUE_LIMIT: usize = 16;
pub const BASE_SIZE: usize = 4 + QUEUE_LIMIT + SLOTS * 7;
#[derive(Default, Clone, Copy)]
struct Relay {
    owner: i32,
    progress: i32,
    contested: bool,
}
#[derive(Default, Clone, Copy)]
struct Power {
    x: f32,
    z: f32,
    kind: u8,
    ticks: u32,
    restored: i32,
}

const WIDTH: f32 = 180.;
const DEPTH: f32 = 184.;
const ROCKS: [[f32; 3]; 24] = {
    let quadrant = [
        [42., 149., 7.],
        [96., 84., 9.],
        [148., 56., 7.],
        [28., 58., 6.],
        [65., 12., 6.],
        [153., 154., 8.],
    ];
    let mut rocks = [[0.; 3]; 24];
    let mut i = 0;
    while i < quadrant.len() {
        let [x, z, r] = quadrant[i];
        rocks[4 * i] = [x, z, r];
        rocks[4 * i + 1] = [-x, z, r];
        rocks[4 * i + 2] = [x, -z, r];
        rocks[4 * i + 3] = [-x, -z, r];
        i += 1;
    }
    rocks
};
#[wasm_bindgen]
pub fn obstacles() -> Vec<f32> {
    ROCKS.into_iter().flatten().collect()
}
#[derive(Clone, Copy)]
struct Unit {
    x: f32,
    z: f32,
    tx: f32,
    tz: f32,
    hp: i32,
    angle: f32,
    mode: u8,
    cool: u32,
    stride: f32,
    target: i32,
    focus: Option<usize>,
    patrol: Option<[f32; 4]>,
}
impl Unit {
    // Project out of solid footprints and steer tangentially toward the order.
    fn avoid(&mut self, x: f32, z: f32, radius: f32) {
        let (dx, dz) = (self.x - x, self.z - z);
        let d2 = dx * dx + dz * dz;
        if d2 >= radius * radius {
            return;
        }
        let d = d2.sqrt();
        let (nx, nz) = if d < 0.001 {
            (1., 0.)
        } else {
            (dx / d, dz / d)
        };
        let (tx, tz) = (self.tx - x, self.tz - z);
        // A destination inside a solid ends at its reachable edge.
        let inside = tx.hypot(tz) <= radius;
        if inside {
            self.tx = x + nx * radius;
            self.tz = z + nz * radius;
        }
        let slide = if matches!(self.mode, 1 | 2 | 14) && !inside {
            if nx * tz - nz * tx < 0. {
                -0.2
            } else {
                0.2
            }
        } else {
            0.
        };
        self.x = x + nx * radius - nz * slide;
        self.z = z + nz * radius + nx * slide;
    }
    fn take_hit(&mut self, mut damage: f32, armor: bool) {
        if armor {
            damage *= 0.8;
        }
        if self.mode == 3 {
            damage *= 0.75;
        }
        self.hp -= damage.round() as i32;
        if self.hp <= 0 {
            self.patrol = None;
        }
    }
}
fn formation(k: usize, len: usize, cols: usize, x: f32, z: f32) -> (f32, f32) {
    (
        (x + (k % cols) as f32 * 2.5 - (cols - 1) as f32 * 1.25).clamp(-WIDTH, WIDTH),
        (z + (k / cols) as f32 * 2.5 - ((len - 1) / cols) as f32 * 1.25).clamp(-DEPTH, DEPTH),
    )
}
#[wasm_bindgen]
pub struct Battle {
    units: [Unit; TEAM * 2],
    tick: u32,
    active: bool,
    bot: bool,
    sites: [Relay; 3],
    energy: [i32; 2],
    powers: [Power; 2],
    bases: [Base; 2],
}
#[wasm_bindgen]
impl Battle {
    pub fn start(&mut self) {
        self.active = true;
    }
    pub fn order(&mut self, ids: &[u32], x: f32, z: f32, mode: u8) {
        self.command(0, ids, x, z, mode)
    }
    pub fn command(&mut self, team: usize, ids: &[u32], x: f32, z: f32, mode: u8) {
        if team > 1 || !x.is_finite() || !z.is_finite() || self.finished() {
            return;
        }
        if mode >= 6 {
            if self.bases[team].order(mode, x, z, &self.units[team * TEAM..(team + 1) * TEAM]) {
                self.active = true;
            }
            return;
        }
        if mode == 4 || mode == 5 {
            let cost = if mode == 4 { 40 } else { 70 };
            if self.energy[team] < cost || self.powers[team].ticks > 0 {
                return;
            }
            let mut restored = 0;
            if mode == 4 {
                for u in &mut self.units[team * TEAM..(team + 1) * TEAM] {
                    if u.hp > 0 && (u.x - x).hypot(u.z - z) <= 6. {
                        let heal = (100 - u.hp).min(55);
                        restored += heal;
                        u.hp += heal;
                    }
                }
                if restored == 0 {
                    return;
                }
            }
            self.energy[team] -= cost;
            self.powers[team] = Power {
                x,
                z,
                kind: mode,
                restored,
                ticks: if mode == 4 { 16 } else { 46 },
            };
            self.active = true;
            return;
        }
        let mut live = Vec::new();
        for &id in ids {
            if (id as usize) < TEAM
                && self.units[team * TEAM + id as usize].hp > 0
                && !live.contains(&id)
            {
                live.push(id);
            }
        }
        if live.is_empty() {
            return;
        }
        let focus = if mode == 2 {
            self.bases[1 - team].at(x, z)
        } else {
            None
        };
        self.active = true;
        let ids = &live;
        let cols = (ids.len() as f32).sqrt().ceil() as usize;
        for (k, id) in ids.iter().enumerate() {
            let j = *id as usize;
            let a = &mut self.units[j + team * TEAM];
            a.patrol = None;
            a.mode = mode;
            a.focus = focus;
            if mode == 0 || mode == 3 {
                a.tx = a.x;
                a.tz = a.z;
                continue;
            }
            (a.tx, a.tz) = formation(k, ids.len(), cols, x, z);
        }
    }

    pub fn patrol(&mut self, team: usize, ids: &[u32], ax: f32, az: f32, bx: f32, bz: f32) {
        if team > 1 || ![ax, az, bx, bz].iter().all(|v| v.is_finite()) || self.finished() {
            return;
        }
        // Reuse normal orders for ownership, live selection, deduplication and spacing.
        self.command(team, ids, ax, az, 2);
        let mut live = Vec::new();
        for &id in ids {
            if (id as usize) < TEAM
                && self.units[team * TEAM + id as usize].hp > 0
                && !live.contains(&id)
            {
                live.push(id);
            }
        }
        let cols = (live.len() as f32).sqrt().ceil() as usize;
        for (k, id) in live.iter().enumerate() {
            let a = &mut self.units[team * TEAM + *id as usize];
            let (x, z) = formation(k, live.len(), cols, bx, bz);
            a.patrol = Some([x, z, a.tx, a.tz]);
            a.focus = None;
            a.mode = 14;
        }
    }

    pub fn finished(&self) -> bool {
        self.bases.iter().any(Base::defeated)
    }
    // Fixed layout shared by the WASM client and room server.
    pub fn status(&self) -> Vec<f32> {
        let mut v = vec![self.tick as f32, self.finished() as u8 as f32];
        for i in 0..2 {
            let p = self.powers[i];
            v.extend([
                self.bases[i].exposed as u8 as f32,
                self.energy[i] as f32,
                p.kind as f32,
                p.x,
                p.z,
                p.ticks as f32,
            ]);
        }
        for (site, [x, z]) in self.sites.iter().zip(base::RELAYS) {
            v.extend([
                x,
                z,
                site.owner as f32,
                site.progress as f32 / CAPTURE_TICKS as f32,
                site.contested as u8 as f32,
            ]);
        }
        v.extend(self.units.iter().map(|u| u.mode as f32));
        v.extend(self.powers.map(|p| p.restored as f32));
        for base in &self.bases {
            base.status(&mut v);
        }
        for base in &self.bases {
            v.extend([base.armor as u8 as f32, base.weapons as u8 as f32]);
        }
        v
    }
    fn advance_powers(&mut self) {
        for team in 0..2 {
            if self.tick % 10 == 0 {
                self.energy[team] = (self.energy[team] + 1).min(100);
            }
            let p = &mut self.powers[team];
            if p.ticks == 0 {
                continue;
            }
            p.ticks -= 1;
            if p.kind == 5 && p.ticks == 10 {
                for (i, u) in self.units.iter_mut().enumerate() {
                    if u.hp <= 0 || (u.x - p.x).hypot(u.z - p.z) > 6. {
                        continue;
                    }
                    if i / TEAM != team {
                        u.hp -= 75;
                        if u.hp <= 0 {
                            u.patrol = None;
                        }
                    }
                }
            }
        }
    }
    fn capture(&mut self) {
        for (r, [x, z]) in self.sites.iter_mut().zip(base::RELAYS) {
            let mut present = [0i32; 2];
            for (i, u) in self.units.iter().enumerate() {
                if u.hp > 0 && (u.x - x).hypot(u.z - z) <= 5. {
                    present[i / TEAM] += 1
                }
            }
            r.contested = present[0] > 0 && present[1] > 0;
            let dir = (present[0] - present[1]).signum();
            if dir != 0 {
                r.progress = (r.progress + dir).clamp(-CAPTURE_TICKS, CAPTURE_TICKS);
                if r.progress == 0 {
                    r.owner = 0
                }
                if r.progress.abs() == CAPTURE_TICKS {
                    r.owner = dir
                }
            }
        }
        for (team, base) in self.bases.iter_mut().enumerate() {
            let enemy = if team == 0 { -1 } else { 1 };
            if self.sites.iter().all(|r| r.owner == enemy) {
                base.exposed = true;
            }
        }
    }
    pub fn step(&mut self) {
        if !self.active || self.finished() {
            return;
        }
        self.tick += 1;
        self.advance_powers();
        self.advance_bases();
        let prev = self.units;
        for (i, a) in self.units.iter_mut().enumerate() {
            a.target = -1;
            if a.hp <= 0 {
                a.patrol = None;
                continue;
            }
            if a.mode == 14 && (a.tx - a.x).hypot(a.tz - a.z) <= 0.3 {
                if let Some([nx, nz, cx, cz]) = a.patrol {
                    a.tx = nx;
                    a.tz = nz;
                    a.patrol = Some([cx, cz, nx, nz]);
                }
            }
            let mut nearest = f32::MAX;
            let mut enemy = 0;
            let (mut sx, mut sz) = (0., 0.);
            for (j, b) in prev.iter().enumerate() {
                if b.hp <= 0 || j == i {
                    continue;
                }
                let dx = a.x - b.x;
                let dz = a.z - b.z;
                let d = dx * dx + dz * dz;
                if d < 5.29 {
                    let p = (2.3 - d.sqrt()) * 0.16 / d.sqrt().max(0.01);
                    sx += dx * p;
                    sz += dz * p;
                }
                if (i < TEAM) != (j < TEAM) && d < nearest {
                    nearest = d;
                    enemy = j
                }
            }
            let (mut bx, mut bz) = (prev[enemy].x, prev[enemy].z);
            let class = i % TEAM / SQUAD;
            let range = [7.5, 9., 12.][class];
            let other = 1 - i / TEAM;
            if let Some((slot, x, z)) = self.bases[other].target(a, range, nearest) {
                enemy = TEAM * 2 + other * SLOTS + slot;
                (bx, bz) = (x, z);
                nearest = 0.;
            }
            let fire = nearest < range * range && a.mode != 1;
            let (dx, dz) = if matches!(a.mode, 1 | 2 | 14) {
                (a.tx - a.x, a.tz - a.z)
            } else {
                (0., 0.)
            };
            let d = dx.hypot(dz);
            if d > 0.3 {
                a.angle = (-dx).atan2(-dz)
            }
            if fire {
                a.angle = (a.x - bx).atan2(a.z - bz);
                if a.cool == 0 {
                    a.target = enemy as i32;
                    a.cool = [14, 21, 34][class] + (i % 3) as u32;
                }
            }
            if d > 0.3 {
                let speed = [0.40, 0.30, 0.23][class];
                sx += dx / d * speed;
                sz += dz / d * speed;
                a.stride += 0.4;
            } else if a.mode == 1 {
                a.mode = 0
            }
            a.x += sx;
            a.z += sz;
            for [x, z, r] in ROCKS {
                a.avoid(x, z, r);
            }
            for base in &self.bases {
                base.separate(a);
            }
            a.x = a.x.clamp(-WIDTH, WIDTH);
            a.z = a.z.clamp(-DEPTH, DEPTH);
            a.cool = a.cool.saturating_sub(1);
        }
        for i in 0..self.units.len() {
            let j = self.units[i].target;
            if j >= 0 {
                let j = j as usize;
                let mut dmg: f32 = [10., 16., 24.][i % TEAM / SQUAD];
                if self.bases[i / TEAM].weapons {
                    dmg *= 1.25;
                }
                if j >= self.units.len() {
                    let slot = j - TEAM * 2;
                    self.bases[slot / SLOTS].hit(slot % SLOTS, dmg.round() as i32);
                    continue;
                }
                self.units[j].take_hit(dmg, self.bases[j / TEAM].armor);
            }
        }
        if !self.finished() {
            self.capture();
        }
    }
    pub fn state(&self) -> Vec<f32> {
        self.units
            .iter()
            .flat_map(|a| [a.x, a.z, a.angle, a.hp as f32, a.stride, a.target as f32])
            .collect()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn patrol_battle() -> Battle {
        let mut b = Battle::foundry(false);
        for u in &mut b.units {
            u.hp = 0;
        }
        b.units[0].hp = 100;
        b.units[0].x = -10.;
        b.units[0].z = 30.;
        b
    }

    #[test]
    fn patrol_repeatedly_travels_between_both_points() {
        let mut b = patrol_battle();
        let layout = b.status().len();
        b.patrol(0, &[0, 0, u32::MAX], -10., 30., 10., 30.);
        let mut reversals = 0;
        let mut destination = b.units[0].tx;
        for _ in 0..240 {
            b.step();
            let u = b.units[0];
            if u.tx != destination {
                assert!((u.x - destination).abs() < 0.8);
                destination = u.tx;
                reversals += 1;
            }
            assert_eq!(u.mode, 14);
        }
        assert!(reversals >= 4);
        assert_eq!(b.status().len(), layout);
    }

    #[test]
    fn patrol_is_cancelled_by_normal_orders_and_death() {
        for mode in [0, 1, 2, 3] {
            let mut b = patrol_battle();
            b.patrol(0, &[0], -10., 30., 10., 30.);
            b.command(0, &[0], -5., 30., mode);
            assert!(b.units[0].patrol.is_none());
            for _ in 0..100 {
                b.step();
            }
            assert_ne!(b.units[0].mode, 14);
        }
        let mut b = patrol_battle();
        b.patrol(0, &[0], -10., 30., 10., 30.);
        b.units[0].take_hit(100., false);
        assert!(b.units[0].patrol.is_none());
    }

    #[test]
    fn patrol_validates_inputs_spaces_units_and_fires_while_moving() {
        let mut b = patrol_battle();
        for (team, ax, bz) in [(2, 0., 30.), (0, f32::NAN, 30.), (0, 0., f32::INFINITY)] {
            b.patrol(team, &[0], ax, 30., 10., bz);
            assert!(b.units[0].patrol.is_none());
        }
        b.units[1].hp = 100;
        b.patrol(0, &[0, 1, 1, TEAM as u32, u32::MAX], -10., 30., 10., 30.);
        assert_eq!(b.units[1].tx - b.units[0].tx, 2.5);
        assert_eq!(
            b.units[1].patrol.unwrap()[0] - b.units[0].patrol.unwrap()[0],
            2.5
        );
        b.units[TEAM].hp = 100;
        b.units[TEAM].x = -10.;
        b.units[TEAM].z = 35.;
        b.units[0].cool = 0;
        b.step();
        assert_eq!(b.units[0].target, TEAM as i32);
        assert!(b.units[TEAM].hp < 100);
        assert_eq!(b.units[0].mode, 14);
    }

    #[test]
    fn all_three_relays_permanently_expose_hq_without_ending_match() {
        let mut b = Battle::foundry(false);
        for i in [0, 1, TEAM] {
            [b.units[i].x, b.units[i].z] = base::RELAYS[0];
        }
        [b.units[2].x, b.units[2].z] = base::RELAYS[1];
        for _ in 0..CAPTURE_TICKS {
            b.capture();
        }
        assert!(b.sites[0].contested);
        assert_eq!(b.sites[0].owner, 1);
        assert!(!b.bases[1].exposed);
        [b.units[3].x, b.units[3].z] = base::RELAYS[2];
        for _ in 0..CAPTURE_TICKS {
            b.capture();
        }
        assert!(b.bases[1].exposed);
        assert!(!b.bases[0].exposed);
        b.sites[0].owner = 0;
        b.capture();
        assert!(b.bases[1].exposed);
        assert!(!b.finished());
    }

    #[test]
    fn powers_respect_energy_timing_and_teams() {
        let mut b = Battle::foundry(false);
        b.order(&[], -3.9, 124., 4);
        assert_eq!(b.energy[0], 55);
        b.units[0].hp = 30;
        b.units[TEAM].hp = 30;
        b.units[TEAM].z = 124.;
        b.order(&[], -3.9, 124., 5);
        assert_eq!(b.energy[0], 55);
        b.order(&[], -3.9, 124., 4);
        b.tick = 1;
        b.advance_powers();
        assert_eq!(b.energy[0], 15);
        assert_eq!(b.units[0].hp, 85);
        assert_eq!(b.units[TEAM].hp, 30);
        b.energy[1] = 70;
        b.command(1, &[], -3.9, 124., 5);
        assert_eq!(b.energy[1], 0);
        for tick in 2..=36 {
            b.tick = tick;
            b.advance_powers();
        }
        assert_eq!(b.units[0].hp, 85);
        b.tick += 1;
        b.advance_powers();
        assert_eq!(b.units[0].hp, 10);
        assert_eq!(b.units[TEAM].hp, 30);
        assert_eq!(b.units[3].hp, 100);
    }

    #[test]
    fn expanded_battlefield_limits_orders_and_movement() {
        let mut b = Battle::foundry(false);
        for (x, z) in [(500., 500.), (-500., -500.)] {
            b.order(&[0], x, z, 1);
            assert_eq!(b.units[0].tx, 180. * x.signum());
            assert_eq!(b.units[0].tz, 184. * z.signum());
            b.units[0].x = x;
            b.units[0].z = z;
            b.step();
            assert!(b.units[0].x.abs() <= 180.);
            assert!(b.units[0].z.abs() <= 184.);
        }
    }

    #[test]
    fn walkers_pass_every_outcrop_head_on() {
        for [x, z, r] in ROCKS {
            let mut b = Battle::foundry(false);
            b.units[0].x = x;
            b.units[0].z = z - r - 3.;
            b.order(&[0], x, z + r + 3., 1);
            for _ in 0..180 {
                b.step();
                let u = b.units[0];
                assert!((u.x - x).hypot(u.z - z) >= r - 0.001);
            }
            assert_eq!(b.units[0].mode, 0, "rock at {x}, {z}");
            b.order(&[0], x, z, 1);
            for _ in 0..20 {
                b.step();
            }
            assert_eq!(b.units[0].mode, 0);
            assert!(((b.units[0].x - x).hypot(b.units[0].z - z) - r).abs() < 0.001);
        }
    }

    #[test]
    fn orders() {
        let mut b = Battle::foundry(true);
        let start = b.state();
        b.step();
        assert_eq!(start, b.state());
        b.order(&[0, 10, TEAM as u32], 2., 4., 1);
        b.step();
        assert_ne!(start[0], b.state()[0]);
        assert_eq!(b.status()[29], 1.);
        assert_eq!(b.units[10].mode, 0);
        assert_eq!(b.units[TEAM].mode, 0);
    }
}
