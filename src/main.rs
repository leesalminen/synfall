use synfall::{Battle, BASE_SIZE, QUEUE_LIMIT, SQUAD, TEAM};

fn main() {
    for scenario in ["idle", "relay control", "hq rush"] {
        let mut battle = Battle::foundry(true);
        battle.order(&[], 15., 133., 6);
        match scenario {
            "relay control" => {
                battle.order(&[], 7., 124., 7);
                battle.order(&[0, 1, 2, 3], -104., -10., 2);
                battle.order(&[SQUAD as u32, SQUAD as u32 + 1], 0., 0., 2);
            }
            "hq rush" => battle.order(&[0, 1, 2, 3, SQUAD as u32, SQUAD as u32 + 1], 0., -136., 2),
            _ => {}
        }
        for tick in 0..16000 {
            if scenario == "relay control" && tick == 400 {
                battle.order(&[], 38., 28., 6);
            }
            if scenario == "relay control" && tick % 100 == 0 {
                battle.order(&[], 0., 0., 9 + (tick / 100 % 3) as u8);
            }
            battle.step();
            if battle.finished() {
                break;
            }
        }
        let s = battle.status();
        println!(
            "{scenario}: {:.1}s, HQs exposed {}–{}, HQ health {}–{}, {}",
            s[0] / 20.,
            s[2],
            s[8],
            s[31 + 2 * TEAM + 4 + QUEUE_LIMIT + 3],
            s[31 + 2 * TEAM + BASE_SIZE + 4 + QUEUE_LIMIT + 3],
            if battle.finished() {
                "finished"
            } else {
                "time limit"
            }
        );
    }
}
