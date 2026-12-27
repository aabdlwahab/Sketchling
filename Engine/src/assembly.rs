//! Acyclic part graph, evaluated against one bounded input in the player.
//! Positions are local to the preceding parent. No paths or executable expressions.
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

pub const SHAPES: &[&str] = &[
    "bar", "block", "disc", "gear", "wheel", "pulley", "weight", "tank", "pipe", "triangle", "line",
];
pub const JOINTS: &[&str] = &[
    "fixed", "slideX", "slideY", "rotate", "mesh", "left", "right", "fill", "flow", "split",
    "scale", "trace", "hingeRightSwingUp", "hingeRightSwingDown", "hingeLeftSwingUp", "hingeLeftSwingDown", "hingeBottomSwingLeft",
    "hingeBottomSwingRight", "hingeTopSwingLeft", "hingeTopSwingRight",
];

/// Direction from the middle to the end that swings. The opposite end is the hinge.
fn free_end(joint: &str) -> Option<(f64, f64)> {
    Some(match joint {
        "hingeRightSwingUp" | "hingeRightSwingDown" => (-1., 0.),
        "hingeLeftSwingUp" | "hingeLeftSwingDown" => (1., 0.),
        "hingeBottomSwingLeft" | "hingeBottomSwingRight" => (0., -1.),
        "hingeTopSwingLeft" | "hingeTopSwingRight" => (0., 1.),
        _ => return None,
    })
}
pub const COLORS: &[&str] = &["blue", "mint", "coral", "gold", "ink", "steel"];

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Part {
    pub id: String,
    pub label: String,
    shape: String,
    color: String,
    joint: String,
    #[serde(default)]
    parent: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    #[serde(default)]
    travel: f64,
}

impl Part {
    pub fn moves(&self) -> bool {
        !matches!(self.joint.as_str(), "fixed" | "mesh" | "left" | "right")
    }
    /// Does this part turn by exactly this many degrees?
    pub fn turns_by(&self, angle: f64) -> bool {
        self.shape != "pulley" && (self.joint == "rotate" || free_end(&self.joint).is_some()) && self.travel.abs() == angle
    }
}

/// A part must come after whatever carries it. Only the order changes.
fn parents_first(parts: &[Part]) -> Vec<Part> {
    let (mut placed, mut left): (Vec<Part>, Vec<Part>) = (Vec::new(), parts.to_vec());
    while !left.is_empty() {
        let ready = left.iter().position(|p| p.parent.is_empty() || placed.iter().any(|q| q.id == p.parent));
        // A parent that does not exist is reported later.
        placed.push(left.remove(ready.unwrap_or(0)));
    }
    placed
}

/// A weight on a rope end can only hang from the pulley, below it for the whole
/// stroke, and next to the other weight.
fn hang_from_the_pulley(parts: &mut [Part], adjusted: &mut Vec<Value>) {
    // A wheel that carries both rope ends is the pulley, whatever it was called.
    if !parts.iter().any(|p| p.shape == "pulley") {
        let carries = |id: &str, side: &str| parts.iter().any(|p| p.parent == id && p.joint == side);
        let wheel = parts.iter().position(|p| p.joint == "rotate" && matches!(p.shape.as_str(), "disc" | "wheel")
            && carries(&p.id, "left") && carries(&p.id, "right"));
        if let Some(i) = wheel {
            adjusted.push(json!({"part":parts[i].id,"reason":"a wheel with two rope ends is a pulley","from":[parts[i].x,parts[i].y]}));
            parts[i].shape = "pulley".into();
        }
    }
    let pulleys: Vec<Part> = parts.iter().filter(|p| p.shape == "pulley").cloned().collect();
    let [wheel] = pulleys.as_slice() else { return };
    if wheel.w < 24. {
        return;
    }
    for p in parts.iter_mut().filter(|p| matches!(p.shape.as_str(), "weight" | "block") && matches!(p.joint.as_str(), "left" | "right")) {
        p.shape = "weight".into();
        p.parent = wheel.id.clone();
        let before = (p.y, p.w);
        p.w = p.w.min(wheel.w - 2.);
        let rises = if p.joint == "left" { wheel.travel.max(0.) } else { (-wheel.travel).max(0.) };
        p.y = p.y.max(p.h / 2. + 10. + rises);
        if before != (p.y, p.w) {
            adjusted.push(json!({"part":p.id,"reason":"hangs below its pulley","from":[p.x,before.0]}));
        }
    }
}

/// Where every part's middle is before anything moves. Gears and rope ends find
/// their own place, so what hangs on them is left out.
fn at_rest(parts: &[Part]) -> HashMap<&str, (f64, f64)> {
    let mut at = HashMap::from([("", (0., 0.))]);
    for p in parts.iter().filter(|p| !matches!(p.joint.as_str(), "mesh" | "left" | "right")) {
        if let Some(&(x, y)) = at.get(p.parent.as_str()) {
            at.insert(&p.id, (x + p.x, y + p.y));
        }
    }
    at
}

/// "rotate" turns a part around its own middle. An arm that is held at one end,
/// with nothing at its middle, would come off its support. Hinge that end.
fn hinge_the_held_end(parts: &[Part], adjusted: &mut Vec<Value>) -> Vec<Part> {
    let mut placed = parts.to_vec();
    let at = at_rest(parts);
    for (i, arm) in parts.iter().enumerate() {
        if arm.joint != "rotate" || !matches!(arm.shape.as_str(), "bar" | "block" | "line" | "pipe") {
            continue;
        }
        let Some(q) = parts.iter().find(|q| q.id == arm.parent) else { continue };
        let Some(&(x, y)) = at.get(arm.id.as_str()) else { continue };
        let slack = arm.w.min(arm.h) / 2. + 1.;
        // A round part holds an arm at its center, a straight one anywhere on it.
        let holds = |q: &Part, x: f64, y: f64, slack: f64| {
            let Some(&(qx, qy)) = at.get(q.id.as_str()) else { return false };
            let (dx, dy) = ((x - qx).abs(), (y - qy).abs());
            match q.shape.as_str() {
                "gear" => dx.hypot(dy) <= 0.9 * q.w + slack,
                "disc" | "wheel" | "pulley" => dx.hypot(dy) <= 0.15 * q.w + slack,
                _ => dx <= q.w / 2. + slack && dy <= q.h / 2. + slack,
            }
        };
        let mut carried = vec![arm.id.as_str()];
        for p in parts {
            if carried.contains(&p.parent.as_str()) {
                carried.push(&p.id);
            }
        }
        if parts.iter().any(|p| !carried.contains(&p.id.as_str()) && holds(p, x, y, slack)) {
            continue;
        }
        let (ends, clockwise) = if arm.h > arm.w {
            ([(0., -arm.h / 2.), (0., arm.h / 2.)], [["hingeTopSwingLeft", "hingeTopSwingRight"], ["hingeBottomSwingRight", "hingeBottomSwingLeft"]])
        } else {
            ([(-arm.w / 2., 0.), (arm.w / 2., 0.)], [["hingeLeftSwingDown", "hingeLeftSwingUp"], ["hingeRightSwingUp", "hingeRightSwingDown"]])
        };
        let held = ends.map(|(ex, ey)| holds(q, x + ex, y + ey, slack));
        if held[0] == held[1] {
            continue;
        }
        placed[i].joint = clockwise[usize::from(held[1])][usize::from(arm.travel < 0.)].into();
        placed[i].travel = arm.travel.abs();
        adjusted.push(json!({"part":arm.id,"reason":"turns around the end that is held","from":[arm.x,arm.y]}));
    }
    placed
}

/// A hinge joint names the end that stays, so that end must sit on whatever holds
/// it. Teachers know which end that is, but often misplace the middle.
fn hinge_the_swings(parts: &[Part], adjusted: &mut Vec<Value>) -> Vec<Part> {
    let mut placed = parts.to_vec();
    for i in 0..placed.len() {
        let Some((ux, uy)) = free_end(&placed[i].joint) else { continue };
        let before = (placed[i].x, placed[i].y, placed[i].w, placed[i].h);
        let id = placed[i].id.clone();
        let arm = &mut placed[i];
        arm.travel = arm.travel.abs();
        if (arm.w < arm.h) == (ux != 0.) {
            std::mem::swap(&mut arm.w, &mut arm.h);
        }
        let (travel, long) = (arm.travel, arm.w.max(arm.h));
        if let Some(at) = placed[..i].iter().position(|q| q.id == placed[i].parent) {
            let alone = placed.iter().filter(|p| p.parent == placed[at].id).count() == 1;
            let q = &mut placed[at];
            let round = matches!(q.shape.as_str(), "disc" | "wheel" | "gear" | "pulley");
            if q.joint == "rotate" && matches!(q.shape.as_str(), "disc" | "wheel") && alone && q.travel.abs() == travel {
                q.joint = "fixed".into();
                q.travel = 0.;
            }
            let size = if q.shape == "gear" { 6. * q.w } else { q.w };
            let half = (size / 2., if round { size / 2. } else { q.h / 2. });
            let arm = &placed[i];
            let hinge = (arm.x - ux * long / 2., arm.y - uy * long / 2.);
            if hinge.0.abs() > half.0 + 1. || hinge.1.abs() > half.1 + 1. {
                // On a round axle the hinge is its middle, on a wall the near edge.
                let along = |u: f64, half: f64, now: f64| {
                    if u == 0. { now.clamp(-half, half) } else if round { 0. } else { u * half }
                };
                let to = (along(ux, half.0, hinge.0) + ux * long / 2., along(uy, half.1, hinge.1) + uy * long / 2.);
                let centered = (arm.x * ux + arm.y * uy).abs() <= half.0.min(half.1) + 1.;
                let reach = |p: &Part| p.x * ux + p.y * uy;
                let marks = || placed.iter().filter(|p| p.parent == id && p.joint == "fixed" && p.shape == "disc");
                let far = marks().map(reach).fold(0., f64::max);
                let from_axle = centered && (0.75 * long..=1.1 * long).contains(&far);
                placed[i].x = to.0;
                placed[i].y = to.1;
                for p in placed.iter_mut().filter(|p| from_axle && p.parent == id) {
                    p.x -= ux * long / 2.;
                    p.y -= uy * long / 2.;
                }
            }
        }
        let arm = &placed[i];
        if before != (arm.x, arm.y, arm.w, arm.h) {
            adjusted.push(json!({"part":id,"reason":"hinged at the end that stays","from":[before.0,before.1]}));
        }
    }
    placed
}

/// An arm held at its end cannot spin around its middle. When the turn was
/// written on the arms instead of the shaft that holds them, turn the shaft.
fn turn_at_the_axle(parts: &[Part], adjusted: &mut Vec<Value>) -> Vec<Part> {
    let mut placed = parts.to_vec();
    for (at, axle) in parts.iter().enumerate() {
        if axle.joint != "fixed" || !matches!(axle.shape.as_str(), "disc" | "wheel") {
            continue;
        }
        let near = axle.w / 2. + 1.;
        let arms: Vec<&Part> = parts.iter().filter(|p| p.parent == axle.id).collect();
        let together = arms.iter().all(|arm| {
            let (long, across, away) = if arm.h > arm.w { (arm.h, arm.x, arm.y) } else { (arm.w, arm.y, arm.x) };
            arm.shape == "bar" && arm.joint == "rotate" && arm.travel == arms[0].travel
                && across.abs() <= near && (away.abs() - long / 2.).abs() <= near
        });
        if arms.is_empty() || !together {
            continue;
        }
        placed[at].joint = "rotate".into();
        placed[at].travel = arms[0].travel;
        for arm in &arms {
            for p in placed.iter_mut().filter(|p| p.id == arm.id) {
                p.joint = "fixed".into();
                p.travel = 0.;
            }
            adjusted.push(json!({"part":arm.id,"reason":"turns around the axle at its end","from":[arm.x,arm.y]}));
        }
    }
    placed
}

/// A teacher may place an arm on its axle and measure the markers from there, as
/// if the arm began at the axle. A marker one full length away gives that
/// away, because the arm would otherwise end halfway. Start the arm at the axle.
fn arms_from_their_axle(parts: &[Part], adjusted: &mut Vec<Value>) -> Vec<Part> {
    let mut placed = parts.to_vec();
    for arm in parts.iter().filter(|p| p.shape == "bar" && p.joint == "fixed") {
        let axle = parts.iter().find(|q| {
            q.id == arm.parent && q.joint == "rotate" && matches!(q.shape.as_str(), "disc" | "wheel")
        });
        let Some(axle) = axle else { continue };
        let upright = arm.h > arm.w;
        let along = |p: &Part| if upright { p.y } else { p.x };
        let (long, near) = (arm.w.max(arm.h), axle.w / 2. + 1.);
        if arm.x.abs() > near || arm.y.abs() > near {
            continue;
        }
        let marks = || parts.iter().filter(|p| p.parent == arm.id && p.joint == "fixed" && p.shape == "disc");
        let far = marks().map(along).fold(0., |a: f64, b| if b.abs() > a.abs() { b } else { a });
        if !(0.75 * long..=1.1 * long).contains(&far.abs()) || marks().any(|p| along(p) * far < 0.) {
            continue;
        }
        let shift = far.signum() * long / 2.;
        for p in placed.iter_mut().filter(|p| p.id == arm.id || p.parent == arm.id) {
            let by = if p.id == arm.id { shift } else { -shift };
            *(if upright { &mut p.y } else { &mut p.x }) += by;
        }
        adjusted.push(json!({"part":arm.id,"reason":"arm starts at its axle","from":[arm.x,arm.y]}));
    }
    placed
}

pub fn compile(id: &str, drive: &str, parts: &[Part]) -> Result<Value, String> {
    if !(2..=12).contains(&parts.len()) {
        return Err("use 2 to 12 parts".into());
    }
    let mut seen = HashMap::<&str, &Part>::new();
    let mut sockets = HashSet::new();
    let mut placed = Vec::new();
    let mut adjusted = Vec::new();
    let parts_given = parts;
    let mut ordered = parts.to_vec();
    hang_from_the_pulley(&mut ordered, &mut adjusted);
    let parts = &parents_first(&ordered);
    let parts = &turn_at_the_axle(parts, &mut adjusted);
    let parts = &hinge_the_held_end(parts, &mut adjusted);
    let parts = &arms_from_their_axle(parts, &mut adjusted);
    let parts = &hinge_the_swings(parts, &mut adjusted);
    for p in parts {
        let err = |reason: &str| format!("part {}: {reason}", p.id);
        if p.label.trim().is_empty()
            || p.label.chars().count() > 60
            || p.label.contains(['<', '>'])
            || !SHAPES.contains(&p.shape.as_str())
            || !JOINTS.contains(&p.joint.as_str())
            || !COLORS.contains(&p.color.as_str())
        {
            return Err(err("use a short label and a known shape, color and joint"));
        }
        if p.x.abs() > 600.
            || p.y.abs() > 600.
            || !(2.0..=400.0).contains(&p.w)
            || !(2.0..=400.0).contains(&p.h)
            || p.travel.abs() > 1080.
        {
            return Err(err(
                "use x,y within ±600, w,h from 2 to 400 and travel within ±1080",
            ));
        }
        let parent = seen.get(p.parent.as_str()).copied();
        if !p.parent.is_empty() && parent.is_none() {
            return Err(err(
                "declare the parent first, or use an empty parent for a root",
            ));
        }
        if p.shape == "gear" && (!(8.0..=48.0).contains(&p.w) || p.w.fract() != 0.) {
            return Err(err("gear w is an integer tooth count from 8 to 48"));
        }
        if matches!(p.shape.as_str(), "tank" | "pipe" | "weight") && (p.w < 10. || p.h < 10.) {
            return Err(err("tanks, pipes and weights need w and h of at least 10"));
        }
        if p.shape == "pulley" && parent.is_some() {
            return Err(err(
                "mount the fixed pulley on a root axle with an empty parent",
            ));
        }
        // A gear may sit on another part, such as a second gear on the same shaft.
        if p.shape == "gear" && parent.is_some() && !matches!(p.joint.as_str(), "mesh" | "fixed" | "rotate") {
            return Err(err("a gear turns, meshes with another gear, or is fixed to a part"));
        }
        // A marker fixed to a bar must touch the bar. Clamp a detached
        // marker to the closest point on its centerline, preserving valid offsets.
        let mut part = json!(p);
        if let Some(bar) =
            parent.filter(|q| q.shape == "bar" && p.shape == "disc" && p.joint == "fixed")
        {
            let radius = bar.w.min(bar.h) / 2.;
            let x = p.x.clamp(-bar.w / 2. + radius, bar.w / 2. - radius);
            let y = p.y.clamp(-bar.h / 2. + radius, bar.h / 2. - radius);
            if (x - p.x).hypot(y - p.y) > radius + p.w / 2. {
                part["x"] = json!(if bar.w >= bar.h {
                    p.x.clamp(-bar.w / 2., bar.w / 2.)
                } else {
                    0.
                });
                part["y"] = json!(if bar.h > bar.w {
                    p.y.clamp(-bar.h / 2., bar.h / 2.)
                } else {
                    0.
                });
                adjusted
                    .push(json!({"part":p.id,"reason":"attached marker to bar","from":[p.x,p.y]}));
            }
        }
        // An arm written lying down but placed as if it stood up (or the other way
        // around) misses its axle. Turn it when that makes the two meet.
        if let Some(q) = parent.filter(|_| {
            p.joint == "fixed" && matches!(p.shape.as_str(), "bar" | "block" | "line" | "pipe")
        }) {
            let (qw, qh) = match q.shape.as_str() {
                "gear" => (6. * q.w, 6. * q.w),
                "disc" | "wheel" | "pulley" => (q.w, q.w),
                _ => (q.w, q.h),
            };
            let meets = |w: f64, h: f64| {
                p.x.abs() <= (w + qw) / 2. + 1. && p.y.abs() <= (h + qh) / 2. + 1.
            };
            if !meets(p.w, p.h) && meets(p.h, p.w) {
                part["w"] = json!(p.h);
                part["h"] = json!(p.w);
                adjusted.push(json!({"part":p.id,"reason":"turned to meet its parent","from":[p.w,p.h]}));
            }
        }
        match p.joint.as_str() {
            "mesh" => {
                if p.shape != "gear" || !parent.is_some_and(|q| q.shape == "gear") {
                    return Err(err("mesh requires two gears"));
                }
                if !sockets.insert((&p.parent, "mesh")) {
                    return Err(err(
                        "the right side is occupied, chain the next gear to its neighbor",
                    ));
                }
            }
            side @ ("left" | "right") => {
                let Some(q) = parent.filter(|q| q.shape == "pulley") else {
                    return Err(err("a rope end hangs from a part whose shape is pulley. Name that part as its parent"));
                };
                if !sockets.insert((&p.parent, side)) {
                    return Err(err("that rope end is already occupied"));
                }
                if p.shape != "weight"
                    || p.w > q.w - 2.
                    || p.y
                        + if side == "left" {
                            -q.travel.max(0.)
                        } else {
                            q.travel.min(0.)
                        }
                        < p.h / 2. + 8.
                {
                    return Err(err(
                        "use a weight narrower than the pulley and enough initial y distance for its whole stroke",
                    ));
                }
            }
            swing if free_end(swing).is_some() => {
                // An arm written as "rotate" may go all the way round its hinge.
                let written = parts_given.iter().any(|q| q.id == p.id && q.joint == p.joint);
                if !matches!(p.shape.as_str(), "bar" | "block" | "line" | "pipe") {
                    return Err(err("an end can swing on a bar, block, line or pipe"));
                }
                if p.travel < 1. || written && p.travel > 180. {
                    return Err(err("a swing needs travel from 1 to 180 degrees; the joint already names the direction"));
                }
            }
            "fill" if p.shape != "tank" => return Err(err("fill needs a tank")),
            "flow" if p.shape != "pipe" => return Err(err("flow needs a pipe")),
            "trace" if p.shape != "line" => return Err(err("trace needs a line")),
            "split" if p.shape != "block" => return Err(err("split needs a block")),
            "scale" if !(0.1..=4.).contains(&p.travel) => {
                return Err(err("scale needs a final factor from 0.1 to 4"));
            }
            _ => {}
        }
        if p.shape == "pulley" && (p.joint != "rotate" || p.w < 24.) {
            return Err(err(
                "a pulley needs rotate, w at least 24 and travel in rope units",
            ));
        }
        if matches!(p.joint.as_str(), "rotate" | "slideX" | "slideY" | "split") && p.travel == 0. {
            return Err(err("the moving joint needs nonzero travel"));
        }
        seen.insert(&p.id, p);
        placed.push(part);
    }
    for p in parts.iter().filter(|p| p.shape == "pulley") {
        if !["left", "right"]
            .iter()
            .all(|s| sockets.contains(&(&p.id, *s)))
        {
            return Err(format!("{} needs both a left and a right weight", p.id));
        }
    }
    Ok(json!({"id":id,"kind":"assembly@1","drive":drive,"parts":placed,"adjustments":adjusted}))
}
