//! Network layers and algorithms, really carried out on a small example. The
//! result is a 3D scene with keyframes, so the player needs to know nothing
//! about the method, and no number on the board is a teacher's guess.
//!
//! Time is counted in steps a teacher can name: one window, one pass, one look.
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub const METHODS: [&str; 43] = [
    "convolution", "max_pooling", "average_pooling", "flatten", "matrix_multiply", "dense_layer",
    "neural_network", "backpropagation", "relu", "sigmoid", "tanh", "softmax", "layer_norm", "dropout",
    "attention", "embedding_lookup", "vector_space", "recurrent_network", "gradient_descent", "k_means",
    "bubble_sort", "selection_sort", "insertion_sort", "merge_sort", "quick_sort", "linear_search",
    "binary_search", "stack", "queue", "linked_list", "hash_table", "binary_search_tree", "heap",
    "breadth_first_search", "depth_first_search", "shortest_path", "binary_number", "recursion",
    "lru_cache", "round_robin", "virtual_memory", "two_pointers", "logic_gates",
];

/// Methods that move the items of a list, a table or a graph. The others are
/// layers and curves, whose numbers have no name of their own.
pub fn moves_items(method: &str) -> bool {
    METHODS.iter().position(|m| *m == method).is_some_and(|at| at >= 20)
}

type Rows = [Vec<f64>];
type Made = Result<Scene, String>;
type P = [f64; 3];

/// Boxes, balls and rods, and what happens to each of them.
pub struct Scene {
    els: Vec<Value>,
    notes: Vec<Value>,
    pub numbers: Vec<f64>,
    pub last: usize,
    yaw: f64,
    pitch: f64,
}

/// A number as it is written on a cell.
fn n(v: f64) -> String {
    let r = (v * 100.).round() / 100.;
    format!("{}", if r == 0. { 0. } else { r }).replace('-', "−")
}
/// A factor in a sum. Negative ones need brackets.
fn f(v: f64) -> String {
    if v < 0. { format!("({})", n(v)) } else { n(v) }
}
fn r3(v: f64) -> f64 {
    (v * 1000.).round() / 1000.
}
fn sum_text(a: &[f64], b: &[f64]) -> String {
    a.iter().zip(b).map(|(x, y)| format!("{}·{}", f(*x), f(*y))).collect::<Vec<_>>().join(" + ")
}
/// The middle of place i in a row of n.
fn mid(i: usize, n: usize) -> f64 {
    i as f64 - (n as f64 - 1.) / 2.
}

impl Scene {
    fn new(yaw: f64, pitch: f64) -> Self {
        Scene { els: vec![], notes: vec![], numbers: vec![], last: 0, yaw, pitch }
    }
    fn add(&mut self, mut el: Value) -> usize {
        for key in ["p", "q", "s"] {
            if let Some(list) = el.get_mut(key).and_then(Value::as_array_mut) {
                list.iter_mut().for_each(|v| *v = json!(r3(v.as_f64().unwrap())));
            }
        }
        self.els.push(el);
        self.els.len() - 1
    }
    /// A box stands on p, the middle of its base.
    fn cube(&mut self, p: P, s: P, c: &str, t: &str) -> usize {
        self.add(json!({"k":"box","p":p,"s":s,"c":c,"t":t}))
    }
    fn ball(&mut self, p: P, r: f64, c: &str, t: &str) -> usize {
        self.add(json!({"k":"ball","p":p,"s":[r,r,r],"c":c,"t":t}))
    }
    fn rod(&mut self, p: P, q: P, w: f64, c: &str, arrow: bool) -> usize {
        self.add(json!({"k":"rod","p":p,"q":q,"w":w,"c":c,"arrow":arrow}))
    }
    /// Upright words in the scene.
    fn tag(&mut self, p: P, t: &str) -> usize {
        self.add(json!({"k":"tag","p":p,"t":t,"c":"ink"}))
    }
    /// The teacher's word for a part of the scene, when there is one.
    fn name(&mut self, names: &[String], i: usize, p: P) {
        if let Some(name) = names.get(i).filter(|s| !s.trim().is_empty()) {
            self.add(json!({"k":"tag","p":p,"t":name.trim(),"c":"ink","name":true}));
        }
    }
    fn hide(&mut self, i: usize) {
        self.els[i]["o"] = json!(0);
    }
    /// Element i has changed by the time `end`, taking `over` steps to do so.
    fn go(&mut self, i: usize, end: f64, over: f64, mut change: Value) {
        for key in ["p", "q", "s"] {
            if let Some(list) = change.get_mut(key).and_then(Value::as_array_mut) {
                list.iter_mut().for_each(|v| *v = json!(r3(v.as_f64().unwrap())));
            }
        }
        let list = self.els[i].as_object_mut().unwrap().entry("a").or_insert(json!([]));
        list.as_array_mut().unwrap().push(json!([r3(end), r3(over.max(0.01)), change]));
    }
    fn color(&mut self, i: usize, end: f64, c: &str) {
        self.go(i, end, 0.15, json!({"c":c}));
    }
    fn say(&mut self, at: f64, text: String) {
        self.notes.push(json!([r3(at), text]));
    }
    fn know(&mut self, v: f64) -> f64 {
        self.numbers.extend([v, (v * 100.).round() / 100., (v * 10.).round() / 10., v.round()]);
        v
    }
    fn grid(&mut self, rows: &Rows, cx: f64, cy: f64, c: &str) -> Vec<Vec<usize>> {
        let (r, w) = (rows.len(), rows[0].len());
        (0..r).map(|i| (0..w).map(|j| {
            self.know(rows[i][j]);
            self.cube([cx + mid(j, w), cy + mid(i, r), 0.], [0.92, 0.92, 0.24], c, &n(rows[i][j]))
        }).collect()).collect()
    }
    /// Cells that are filled in later.
    fn blank(&mut self, r: usize, w: usize, cx: f64, cy: f64) -> Vec<Vec<usize>> {
        (0..r).map(|i| (0..w).map(|j| self.cube([cx + mid(j, w), cy + mid(i, r), 0.], [0.92, 0.92, 0.1], "paper", "")).collect()).collect()
    }
    fn fill(&mut self, i: usize, end: f64, v: f64, c: &str) {
        self.know(v);
        self.go(i, end, 0.3, json!({"t":n(v),"c":c,"s":[0.92, 0.92, 0.3]}));
    }
    /// What each step does, for a teacher who got one wrong.
    pub fn story(&self) -> String {
        let mut steps = vec![vec![]; self.last];
        for note in &self.notes {
            let i = (note[0].as_f64().unwrap().floor() as usize).min(self.last - 1);
            steps[i].push(note[1].as_str().unwrap());
        }
        let all: Vec<String> = steps.iter().enumerate().filter(|(_, s)| !s.is_empty()).map(|(i, s)| format!("{}: {}", i + 1, s.join(", "))).collect();
        if all.is_empty() { String::new() } else { format!("Its steps are {}", all.join("; ").chars().take(700).collect::<String>()) }
    }
    /// Every number that is on the board up to a step.
    pub fn told(&self, until: f64) -> Vec<f64> {
        let mut all = vec![];
        let mut read = |text: &str| all.extend(text.replace('−', " ").split(|c: char| !c.is_ascii_digit() && c != '.').filter_map(|t| t.parse::<f64>().ok()));
        self.notes.iter().filter(|x| x[0].as_f64().unwrap() <= until).for_each(|x| read(x[1].as_str().unwrap()));
        for el in &self.els {
            read(el["t"].as_str().unwrap_or(""));
            for change in el["a"].as_array().into_iter().flatten().filter(|c| c[0].as_f64().unwrap() <= until + 0.2) {
                read(change[2]["t"].as_str().unwrap_or(""));
            }
        }
        all
    }
    /// Every result that was worked out in the steps after `from`, up to `until`.
    pub fn results(&self, from: f64, until: f64) -> Vec<f64> {
        self.notes.iter().filter(|x| (from..until).contains(&x[0].as_f64().unwrap())).flat_map(|x| {
            x[1].as_str().unwrap().split("= ").skip(1).filter_map(|t| t.split_whitespace().next()?.replace('−', "-").trim_end_matches([',', ')']).parse().ok()).collect::<Vec<f64>>()
        }).collect()
    }
    pub fn json(&self) -> Value {
        let mut els = self.els.clone();
        // A teacher may add events out of order. The player reads them in order.
        for el in &mut els {
            if let Some(list) = el.get_mut("a").and_then(Value::as_array_mut) {
                list.sort_by(|a, b| a[0].as_f64().unwrap().total_cmp(&b[0].as_f64().unwrap()));
            }
        }
        let mut notes = self.notes.clone();
        notes.sort_by(|a, b| a[0].as_f64().unwrap().total_cmp(&b[0].as_f64().unwrap()));
        json!({"els":els,"notes":notes,"last":self.last,"yaw":self.yaw,"pitch":self.pitch})
    }
}

/// Checks a rectangle of numbers.
fn matrix(v: &Rows, what: &str, least: usize, most: usize) -> Result<(usize, usize), String> {
    let (r, c) = (v.len(), v.first().map_or(0, Vec::len));
    if r < least || c < least || r > most || c > most || v.iter().any(|x| x.len() != c) {
        return Err(format!("{what} must be {least} to {most} rows of the same length, {least} to {most} numbers each"));
    }
    Ok((r, c))
}
/// Checks a plain list. A list written as a column is still a list.
fn list(v: &Rows, what: &str, least: usize, most: usize) -> Result<Vec<f64>, String> {
    let all: Vec<f64> = v.iter().flatten().copied().collect();
    if all.len() < least || all.len() > most {
        return Err(format!("{what} must be one row of {least} to {most} numbers"));
    }
    Ok(all)
}
fn first(v: &Rows, i: usize) -> Option<f64> {
    v.iter().flatten().nth(i).copied()
}
/// A whole number the method needs, kept in range.
fn whole(v: Option<f64>, or: usize, least: usize, most: usize) -> usize {
    v.map_or(or, |x| x.round().max(0.) as usize).clamp(least, most)
}

pub fn run(method: &str, values: &Rows, with: &Rows, names: &[String]) -> Made {
    if values.iter().chain(with).flatten().any(|v| !v.is_finite() || v.abs() > 1e6) {
        return Err("use numbers between -1000000 and 1000000".into());
    }
    let mut s = match method {
        "convolution" => convolution(values, with, names),
        "max_pooling" | "average_pooling" => pooling(values, method == "max_pooling", names),
        "flatten" => flatten(values, names),
        "matrix_multiply" => multiply(values, with, names),
        "dense_layer" => dense(values, with, names),
        "neural_network" => network(values, false, names),
        "backpropagation" => network(values, true, names),
        "relu" | "sigmoid" | "tanh" | "dropout" => elementwise(method, values, with, names),
        "softmax" => softmax(values, names),
        "layer_norm" => layer_norm(values, names),
        "attention" => attention(values, names),
        "embedding_lookup" => embedding(values, with, names),
        "vector_space" => vectors(values, names),
        "recurrent_network" => recurrent(values, with, names),
        "gradient_descent" => descent(values, with),
        "k_means" => k_means(values, with),
        "bubble_sort" | "selection_sort" | "insertion_sort" | "merge_sort" | "quick_sort" => sort(method, values),
        "linear_search" | "binary_search" => search(method, values, with),
        "stack" | "queue" => pile(method == "stack", values, with),
        "linked_list" => linked_list(values, with),
        "hash_table" => hash_table(values, with),
        "binary_search_tree" => search_tree(values),
        "heap" => heap(values),
        "breadth_first_search" | "depth_first_search" => walk(method == "breadth_first_search", values, with, names),
        "shortest_path" => shortest(values, with, names),
        "binary_number" => binary(values),
        "recursion" => recursion(values),
        "lru_cache" => lru(values, with),
        "round_robin" => round_robin(values, with, names),
        "virtual_memory" => paging(values, with, names),
        "two_pointers" => two_pointers(values, with),
        "logic_gates" => gates(values),
        _ => Err(format!("the methods are {}", METHODS.join(", "))),
    }?;
    for v in values.iter().chain(with).flatten() {
        s.numbers.push(*v);
    }
    s.numbers.push(s.last as f64);
    s.numbers.retain(|v| v.is_finite());
    Ok(s)
}

// ---- Network layers ----

fn convolution(v: &Rows, k: &Rows, names: &[String]) -> Made {
    let edge = vec![vec![1., 0., -1.]; 3];
    let k = if k.is_empty() { &edge[..] } else { k };
    let (r, c) = matrix(v, "values", 2, 7)?;
    let (kr, kc) = matrix(k, "with, the filter,", 1, 3)?;
    if kr > r || kc > c {
        return Err("the filter must fit inside the values".into());
    }
    let (or, oc) = (r - kr + 1, c - kc + 1);
    let mut s = Scene::new(16., 48.);
    let (left, right) = (-(c as f64) / 2. - 0.9, oc as f64 / 2. + 0.9);
    let input = s.grid(v, left, 0., "sky");
    let out = s.blank(or, oc, right, 0.);
    s.name(names, 0, [left, r as f64 / 2. + 0.7, 0.]);
    s.name(names, 2, [right, or as f64 / 2. + 0.7, 0.]);
    // The filter floats high enough to leave the numbers under it readable.
    let up = kr as f64 * 1.05 + 0.5;
    let over = |i: usize, j: usize| (left + mid(j, c) + (kc as f64 - 1.) / 2., mid(i, r) + (kr as f64 - 1.) / 2.);
    let (x0, y0) = over(0, 0);
    let mut kernel = vec![];
    for (a, row) in k.iter().enumerate() {
        for (b, w) in row.iter().enumerate() {
            s.know(*w);
            let d = [mid(b, kc), mid(a, kr)];
            kernel.push((s.cube([x0 + d[0], y0 + d[1], up], [0.9, 0.9, 0.14], "violet", &n(*w)), d));
        }
    }
    let name = names.get(1).filter(|t| !t.trim().is_empty()).map(|t| s.add(json!({"k":"tag","p":[x0, y0 - kr as f64 / 2. - 0.45, up + 0.3],"t":t.trim(),"c":"violet","name":true})));
    let corners: Vec<(usize, [f64; 2])> = [[-1., -1.], [1., -1.], [1., 1.], [-1., 1.]].iter().map(|[a, b]| {
        let d = [a * kc as f64 / 2., b * kr as f64 / 2.];
        (s.rod([x0 + d[0], y0 + d[1], up], [x0 + d[0], y0 + d[1], 0.24], 0.03, "violet", false), d)
    }).collect();
    let beam = s.rod([x0, y0, up], [x0, y0, up], 0.07, "mint", true);
    s.hide(beam);
    for i in 0..or {
        for j in 0..oc {
            let t = (i * oc + j) as f64;
            let (x, y) = over(i, j);
            if t > 0. {
                for (id, d) in &kernel {
                    s.go(*id, t + 0.35, 0.35, json!({"p":[x + d[0], y + d[1], up]}));
                }
                for (id, d) in &corners {
                    s.go(*id, t + 0.35, 0.35, json!({"p":[x + d[0], y + d[1], up],"q":[x + d[0], y + d[1], 0.24]}));
                }
                if let Some(id) = name {
                    s.go(id, t + 0.35, 0.35, json!({"p":[x, y - kr as f64 / 2. - 0.45, up + 0.3]}));
                }
            }
            let (mut a, mut b) = (vec![], vec![]);
            for (p, row) in k.iter().enumerate() {
                for (q, w) in row.iter().enumerate() {
                    a.push(v[i + p][j + q]);
                    b.push(*w);
                    s.color(input[i + p][j + q], t + 0.35, "gold");
                    s.color(input[i + p][j + q], t + 1.1, "sky");
                }
            }
            let total: f64 = a.iter().zip(&b).map(|(x, y)| x * y).sum();
            let to = [right + mid(j, oc), mid(i, or), 0.3];
            s.go(beam, t + 0.42, 0.01, json!({"p":[x, y, up],"q":[x, y, up],"o":1}));
            s.go(beam, t + 0.7, 0.28, json!({"q":to}));
            s.go(beam, t + 1.02, 0.1, json!({"o":0}));
            s.fill(out[i][j], t + 0.95, total, "mint");
            s.say(t + 0.35, format!("{} = {}", sum_text(&a, &b), n(total)));
        }
    }
    // The last window stays lit, with nothing left to clear it.
    s.last = or * oc;
    Ok(s)
}

fn pooling(v: &Rows, max: bool, names: &[String]) -> Made {
    let (r, c) = matrix(v, "values", 2, 8)?;
    if r % 2 + c % 2 > 0 {
        return Err("pooling takes 2 × 2 windows, so use an even number of rows and columns".into());
    }
    let mut s = Scene::new(16., 48.);
    let (or, oc) = (r / 2, c / 2);
    let (left, right) = (-(c as f64) / 2. - 0.9, oc as f64 / 2. + 0.9);
    let input = s.grid(v, left, 0., "sky");
    let out = s.blank(or, oc, right, 0.);
    s.name(names, 0, [left, r as f64 / 2. + 0.7, 0.]);
    s.name(names, 1, [right, or as f64 / 2. + 0.7, 0.]);
    for i in 0..or {
        for j in 0..oc {
            let t = (i * oc + j) as f64;
            let cells = [(0, 0), (0, 1), (1, 0), (1, 1)].map(|(a, b)| (v[2 * i + a][2 * j + b], input[2 * i + a][2 * j + b]));
            for (_, id) in cells {
                s.go(id, t + 0.3, 0.3, json!({"c":"gold","s":[0.92, 0.92, 0.5]}));
                s.go(id, t + 1., 0.2, json!({"c":"steel","s":[0.92, 0.92, 0.24]}));
            }
            let all: Vec<String> = cells.iter().map(|(x, _)| n(*x)).collect();
            let result = if max {
                let best = cells.iter().max_by(|a, b| a.0.total_cmp(&b.0)).unwrap();
                s.go(best.1, t + 0.55, 0.2, json!({"c":"coral","s":[0.92, 0.92, 0.8]}));
                s.say(t + 0.3, format!("max({}) = {}", all.join(", "), n(best.0)));
                best.0
            } else {
                let mean = cells.iter().map(|(x, _)| x).sum::<f64>() / 4.;
                s.say(t + 0.3, format!("({}) / 4 = {}", cells.iter().map(|(x, _)| f(*x)).collect::<Vec<_>>().join(" + "), n(mean)));
                mean
            };
            s.fill(out[i][j], t + 0.95, result, "mint");
        }
    }
    s.last = or * oc;
    Ok(s)
}

fn flatten(v: &Rows, names: &[String]) -> Made {
    let (r, c) = matrix(v, "values", 1, 5)?;
    if r * c > 16 {
        return Err("flatten at most 16 numbers".into());
    }
    let mut s = Scene::new(16., 44.);
    let cells = s.grid(v, 0., -(r as f64) / 2. - 0.4, "sky");
    let colors = ["blue", "violet", "coral", "mint", "gold"];
    s.name(names, 0, [-(c as f64) / 2. - 1.2, -(r as f64) / 2. - 0.4, 0.]);
    s.name(names, 1, [0., 2.6, 0.]);
    for i in 0..r {
        for j in 0..c {
            let (t, x) = (i as f64 + 0.5 * j as f64 / c as f64, mid(i * c + j, r * c));
            s.go(cells[i][j], t + 0.3, 0.3, json!({"p":[x * 0.6, 0.4, 1.4],"c":colors[i]}));
            s.go(cells[i][j], t + 0.5, 0.2, json!({"p":[x, 1.6, 0.]}));
        }
        s.say(i as f64 + 0.1, format!("[{}]", v[..=i].iter().flatten().map(|x| n(*x)).collect::<Vec<_>>().join(", ")));
    }
    s.last = r;
    Ok(s)
}

fn multiply(a: &Rows, b: &Rows, names: &[String]) -> Made {
    let (r, m) = matrix(a, "values", 1, 4)?;
    let (m2, c) = matrix(b, "with, the second matrix,", 1, 4)?;
    if m != m2 {
        return Err(format!("values has {m} columns, so with needs {m} rows"));
    }
    let mut s = Scene::new(12., 52.);
    let (x, y) = (-(m as f64) / 2. - c as f64 / 2. - 0.6, -(m as f64) / 2. - r as f64 / 2. - 0.6);
    let left = s.grid(a, x, 0., "sky");
    let top = s.grid(b, 0., y, "violet");
    let out = s.blank(r, c, 0., 0.);
    s.name(names, 0, [x, r as f64 / 2. + 0.7, 0.]);
    s.name(names, 1, [c as f64 / 2. + 0.8, y, 0.]);
    s.name(names, 2, [c as f64 / 2. + 0.8, 0., 0.]);
    for i in 0..r {
        for j in 0..c {
            let t = (i * c + j) as f64;
            let column: Vec<f64> = b.iter().map(|row| row[j]).collect();
            for k in 0..m {
                for (id, back) in [(left[i][k], "sky"), (top[k][j], "violet")] {
                    s.go(id, t + 0.3, 0.2, json!({"c":"gold","s":[0.92, 0.92, 0.5]}));
                    s.go(id, t + 1., 0.15, json!({"c":back,"s":[0.92, 0.92, 0.24]}));
                }
            }
            let total: f64 = a[i].iter().zip(&column).map(|(x, y)| x * y).sum();
            s.fill(out[i][j], t + 0.85, total, "mint");
            s.say(t + 0.25, format!("{} = {}", sum_text(&a[i], &column), n(total)));
        }
    }
    s.last = r * c;
    Ok(s)
}

fn dense(v: &Rows, w: &Rows, names: &[String]) -> Made {
    let x = list(v, "values, the inputs,", 1, 6)?;
    if w.is_empty() || w.len() > 6 || w.iter().any(|row| row.len() != x.len()) {
        return Err(format!("with needs one row of {} weights for each output, 1 to 6 rows", x.len()));
    }
    let mut s = Scene::new(26., 14.);
    let tall = 1.25;
    let at = |i: usize, many: usize| -mid(i, many) * tall;
    let mut rods = vec![];
    for (j, row) in w.iter().enumerate() {
        rods.push(row.iter().enumerate().map(|(i, k)| {
            s.know(*k);
            let c = if *k < 0. { "coral" } else { "blue" };
            let id = s.rod([-2.6, 0., at(i, x.len())], [2.6, 0., at(j, w.len())], 0.03 + 0.05 * k.abs().min(2.), c, false);
            s.els[id]["o"] = json!(0.35);
            id
        }).collect::<Vec<_>>());
    }
    for (i, v) in x.iter().enumerate() {
        s.know(*v);
        s.ball([-2.6, 0., at(i, x.len())], 0.46, "sky", &n(*v));
    }
    let bottom = -(x.len().max(w.len()) as f64) / 2. * tall - 0.5;
    s.name(names, 0, [-2.6, 0., bottom]);
    s.name(names, 1, [0., 0., bottom]);
    s.name(names, 2, [2.6, 0., bottom]);
    for (j, row) in w.iter().enumerate() {
        let t = j as f64;
        let out = s.ball([2.6, 0., at(j, w.len())], 0.5, "paper", "");
        for id in rods.iter().flatten() {
            let mine = rods[j].contains(id);
            s.go(*id, t + 0.25, 0.2, json!({"o":if mine { 1. } else { 0.12 }}));
        }
        let total: f64 = row.iter().zip(&x).map(|(a, b)| a * b).sum();
        s.know(total);
        s.go(out, t + 0.8, 0.3, json!({"c":"mint","t":n(total)}));
        s.say(t + 0.25, format!("{} = {}", sum_text(&x, row), n(total)));
    }
    s.last = w.len();
    Ok(s)
}

fn network(v: &Rows, back: bool, names: &[String]) -> Made {
    let sizes = list(v, "values, the number of neurons in each layer,", 2, 6)?;
    if sizes.iter().any(|x| x.fract() != 0. || *x < 1.) {
        return Err("give each layer a whole number of neurons".into());
    }
    // A layer of 784 is drawn as nine neurons with its real size above it.
    const MOST: usize = 9;
    let large = sizes.iter().any(|x| *x > MOST as f64);
    let mut s = Scene::new(34., 17.);
    let layers = sizes.len();
    let gap = 3.;
    // More than four neurons stand in two or three rows, so a layer is a sheet.
    let places: Vec<Vec<P>> = sizes.iter().enumerate().map(|(l, size)| {
        let many = (*size as usize).min(MOST);
        s.know(*size);
        let wide = if many > 6 { 3 } else if many > 4 { 2 } else { 1 };
        let rows = many.div_ceil(wide);
        (0..many).map(|i| {
            let (row, col) = (i / wide, i % wide);
            let here = if row == rows - 1 { many - row * wide } else { wide };
            [mid(l, layers) * gap, mid(col, here) * 1.25, -mid(row, rows) * 1.15]
        }).collect()
    }).collect();
    let mut wires = vec![];
    for l in 0..layers - 1 {
        let mut here = vec![];
        for p in &places[l] {
            for q in &places[l + 1] {
                let id = s.rod(*p, *q, 0.03, "steel", false);
                s.els[id]["o"] = json!(0.45);
                here.push(id);
            }
        }
        wires.push(here);
    }
    let balls: Vec<Vec<usize>> = places.iter().zip(&sizes).map(|(layer, size)| layer.iter().enumerate().map(|(i, p)| {
        s.ball(*p, 0.42, "paper", if *size > MOST as f64 && i == MOST / 2 { "…" } else { "" })
    }).collect()).collect();
    if large {
        for (l, size) in sizes.iter().enumerate() {
            let high = places[l].iter().map(|p| p[2]).fold(0., f64::max) + 0.9;
            s.tag([mid(l, layers) * gap, 0., high], &n(*size));
        }
    }
    let low = places.iter().flatten().map(|p| p[2]).fold(0., f64::min) - 0.95;
    for (l, _) in places.iter().enumerate() {
        s.name(names, l, [mid(l, layers) * gap, 0., low]);
    }
    // Step 1 lights the input. Every further step carries the signal one layer on.
    for (l, layer) in balls.iter().enumerate() {
        if l > 0 {
            for id in &wires[l - 1] {
                s.go(*id, l as f64 + 0.45, 0.3, json!({"c":"gold","o":0.95,"w":0.06}));
                s.go(*id, l as f64 + 1.1, 0.2, json!({"c":"blue","o":0.5,"w":0.03}));
            }
        }
        for id in layer {
            s.go(*id, l as f64 + 0.9, 0.35, json!({"c":if l == 0 { "sky" } else if l == layers - 1 { "mint" } else { "blue" }}));
        }
    }
    s.last = layers;
    if back {
        // The error goes the other way, and every weight on its path is changed.
        for l in (0..layers).rev() {
            let t = (layers + layers - 1 - l) as f64;
            for id in &balls[l] {
                s.go(*id, t + 0.9, 0.35, json!({"c":"coral"}));
            }
            if l > 0 {
                for id in &wires[l - 1] {
                    s.go(*id, t + 1.45, 0.3, json!({"c":"coral","o":0.95,"w":0.06}));
                    s.go(*id, t + 2.1, 0.2, json!({"c":"violet","o":0.6,"w":0.04}));
                }
            }
        }
        s.last = 2 * layers;
    }
    Ok(s)
}

/// A bar for a value, down from the floor when it is negative.
fn bar(s: &mut Scene, x: f64, y: f64, v: f64, unit: f64, c: &str) -> usize {
    let (p, size) = tall(x, y, v, unit);
    s.cube(p, size, c, &n(v))
}
fn tall(x: f64, y: f64, v: f64, unit: f64) -> (P, P) {
    let h = (v.abs() * unit).max(0.08);
    ([x, y, if v < 0. { -h } else { 0. }], [0.8, 0.8, h])
}
fn unit(v: &[f64], most: f64) -> f64 {
    most / v.iter().fold(1e-9, |a: f64, x| a.max(x.abs()))
}

fn elementwise(method: &str, v: &Rows, with: &Rows, names: &[String]) -> Made {
    let x = list(v, "values", 1, 8)?;
    let mut s = Scene::new(18., 30.);
    let rate = first(with, 0).filter(|r| *r > 0. && *r < 1.).unwrap_or(0.5);
    // Spread the dropped ones out. Which ones go is chance in a real network.
    let gone = (rate * x.len() as f64).round() as usize;
    let dropped = |i: usize| gone > 0 && (i * gone) % x.len() < gone;
    let y: Vec<(f64, String)> = x.iter().enumerate().map(|(i, a)| match method {
        "relu" => (a.max(0.), format!("max(0, {}) = {}", n(*a), n(a.max(0.)))),
        "sigmoid" => (1. / (1. + (-a).exp()), format!("1 / (1 + e^{}) = {}", n(-a), n(1. / (1. + (-a).exp())))),
        "tanh" => (a.tanh(), format!("tanh({}) = {}", n(*a), n(a.tanh()))),
        _ if dropped(i) => (0., format!("{} → 0", n(*a))),
        _ => (a / (1. - rate), format!("{} / (1 − {}) = {}", n(*a), n(rate), n(a / (1. - rate)))),
    }).collect();
    // Bars below zero hang down, so both rows get lower ones and more room.
    let most = if x.iter().any(|a| *a < 0.) { 1.15 } else { 1.7 };
    let up = unit(&x, most);
    let up2 = if matches!(method, "sigmoid" | "tanh") { most } else { up };
    for (i, a) in x.iter().enumerate() {
        s.know(*a);
        let (t, px) = (i as f64, mid(i, x.len()) * 1.15);
        let from = bar(&mut s, px, -2.1, *a, up, "sky");
        s.color(from, t + 0.3, "gold");
        s.color(from, t + 1., "sky");
        let (p, size) = tall(px, 2.1, *a, up);
        let to = s.cube([px, 2.1, 0.], [0.8, 0.8, 0.06], "paper", "");
        s.know(y[i].0);
        s.go(to, t + 0.55, 0.25, json!({"p":p,"s":size,"t":n(*a),"c":"gold"}));
        let (p, size) = tall(px, 2.1, y[i].0, up2);
        s.go(to, t + 0.9, 0.3, json!({"p":p,"s":size,"t":n(y[i].0),"c":if y[i].0 == 0. { "steel" } else { "mint" }}));
        s.say(t + 0.3, y[i].1.clone());
    }
    let side = -(x.len() as f64) * 0.575 - 1.3;
    s.name(names, 0, [side, -2.1, 0.]);
    s.name(names, 1, [side, 2.1, 0.]);
    s.last = x.len();
    Ok(s)
}

/// Three rows of bars: what goes in, the middle result and what comes out.
fn three_rows(rows: [Vec<f64>; 3], says: [Vec<String>; 2], names: &[String]) -> Scene {
    let mut s = Scene::new(18., 34.);
    let m = rows[0].len();
    let most = if rows.iter().flatten().any(|v| *v < 0.) { 0.95 } else { 1.5 };
    for (k, row) in rows.iter().enumerate() {
        let up = unit(row, most);
        for (i, v) in row.iter().enumerate() {
            s.know(*v);
            let (x, y) = (mid(i, m) * 1.15, (k as f64 - 1.) * 2.8);
            if k == 0 {
                bar(&mut s, x, y, *v, up, "sky");
            } else {
                let id = s.cube([x, y, 0.], [0.8, 0.8, 0.06], "paper", "");
                let (p, size) = tall(x, y, *v, up);
                let t = (k - 1) as f64 + 0.85 * (i + 1) as f64 / m as f64;
                s.go(id, t, 0.8 / m as f64, json!({"p":p,"s":size,"t":n(*v),"c":if k == 1 { "gold" } else { "mint" }}));
                s.say(t - 0.8 / m as f64, says[k - 1][i].clone());
            }
        }
        s.name(names, k, [-(m as f64) * 0.575 - 1.4, (k as f64 - 1.) * 2.8, 0.]);
    }
    s.last = 2;
    s
}
fn softmax(v: &Rows, names: &[String]) -> Made {
    let x = list(v, "values", 2, 8)?;
    if x.iter().any(|a| a.abs() > 12.) {
        return Err("softmax grows very fast; use values between -12 and 12".into());
    }
    let e: Vec<f64> = x.iter().map(|a| a.exp()).collect();
    let total: f64 = e.iter().sum();
    let p: Vec<f64> = e.iter().map(|a| a / total).collect();
    let one = x.iter().zip(&e).map(|(a, b)| format!("e^{} = {}", n(*a), n(*b))).collect();
    let two = e.iter().zip(&p).map(|(a, b)| format!("{} / {} = {}", n(*a), n(total), n(*b))).collect();
    let mut s = three_rows([x, e, p], [one, two], names);
    s.know(total);
    Ok(s)
}
fn layer_norm(v: &Rows, names: &[String]) -> Made {
    let x = list(v, "values", 2, 8)?;
    let m = x.iter().sum::<f64>() / x.len() as f64;
    let d: Vec<f64> = x.iter().map(|a| a - m).collect();
    let dev = (d.iter().map(|a| a * a).sum::<f64>() / x.len() as f64).sqrt();
    if dev < 1e-9 {
        return Err("the values are all the same; give values that differ".into());
    }
    let z: Vec<f64> = d.iter().map(|a| a / dev).collect();
    let one = x.iter().zip(&d).map(|(a, b)| format!("{} − {} = {}", n(*a), f(m), n(*b))).collect();
    let two = d.iter().zip(&z).map(|(a, b)| format!("{} / {} = {}", n(*a), n(dev), n(*b))).collect();
    let mut s = three_rows([x, d, z], [one, two], names);
    s.know(m);
    s.know(dev);
    Ok(s)
}

fn attention(v: &Rows, words: &[String]) -> Made {
    let (r, c) = matrix(v, "values, a score of every word for every word,", 2, 6)?;
    let example = "For \"the dog barked\" use labels [\"the\",\"dog\",\"barked\"] and values [[2,1,0],[1,2,1],[0,3,1]]. The last row is barked, and its highest score is for dog";
    if r != c || words.len() != r {
        return Err(format!("attention needs one label per word and a square of scores, not {r} rows, {c} columns and {} labels. {example}", words.len()));
    }
    if words.iter().any(|w| ["query", "key", "value"].contains(&w.trim().trim_end_matches('s').to_lowercase().as_str())) {
        return Err(format!("the labels must be the words of the sentence, and each row holds the scores of one word for every word. {example}"));
    }
    if (0..r).all(|i| (0..c).all(|j| (v[i][j] == 0.) == (i != j))) {
        return Err(format!("every word looks only at itself here, which shows nothing. {example}"));
    }
    let mut s = Scene::new(28., 42.);
    let m = r as f64;
    let step = 1.15;
    for i in 0..r {
        // Rows that already add up to 1 are weights, not scores.
        let total: f64 = v[i].iter().sum();
        let ready = v[i].iter().all(|x| *x >= 0.) && (total - 1.).abs() < 0.03;
        let top = v[i].iter().fold(f64::MIN, |a, b| a.max(*b));
        let e: Vec<f64> = v[i].iter().map(|x| if ready { *x } else { (x - top).exp() }).collect();
        let all: f64 = e.iter().sum();
        let y = mid(i, r) * step;
        let at = s.tag([-m * step / 2. - 0.75, y, 0.], &words[i]);
        s.go(at, i as f64 + 0.3, 0.2, json!({"c":"coral"}));
        s.go(at, i as f64 + 1.1, 0.2, json!({"c":"ink"}));
        let mut parts = vec![];
        let best = (0..c).max_by(|a, b| e[*a].total_cmp(&e[*b])).unwrap();
        for j in 0..c {
            let w = e[j] / all;
            s.know(w);
            let cell = s.cube([mid(j, c) * step, y, 0.], [0.95, 0.95, 0.06], "paper", "");
            s.go(cell, i as f64 + 0.35 + 0.5 * (j + 1) as f64 / m, 0.4, json!({"s":[0.95, 0.95, (w * 1.9).max(0.1)],"t":n(w),
                "c":if j == best { "coral" } else if w > 0.15 { "gold" } else { "sky" }}));
            parts.push(format!("{} {}", words[j], n(w)));
        }
        s.say(i as f64 + 0.3, format!("{} → {}", words[i], parts.join(" · ")));
    }
    for (j, word) in words.iter().enumerate() {
        s.tag([mid(j, c) * step, m * step / 2. + 0.6, 0.], word);
    }
    s.last = r;
    Ok(s)
}

fn embedding(v: &Rows, with: &Rows, words: &[String]) -> Made {
    let (r, c) = matrix(v, "values, one row of numbers per word,", 1, 6)?;
    if words.len() != r {
        return Err(format!("embedding_lookup needs one label for each of the {r} rows"));
    }
    let picks: Vec<usize> = if with.is_empty() { (0..r).collect() } else { with.iter().flatten().map(|x| x.round() as usize).collect() };
    if picks.len() > 6 || picks.iter().any(|p| *p >= r) {
        return Err(format!("with lists up to 6 row numbers from 0 to {}", r - 1));
    }
    let mut s = Scene::new(16., 46.);
    let left = -(c as f64) / 2. - 1.3;
    let cells = s.grid(v, left, 0., "sky");
    let right = c as f64 / 2. + 1.3;
    for (i, word) in words.iter().enumerate() {
        s.tag([left - c as f64 / 2. - 0.75, mid(i, r), 0.], word);
    }
    for (k, row) in picks.iter().enumerate() {
        let t = k as f64;
        for (j, value) in v[*row].iter().enumerate() {
            let (x, y) = (left + mid(j, c), mid(*row, r));
            s.color(cells[*row][j], t + 0.3, "gold");
            s.color(cells[*row][j], t + 1.05, "sky");
            let copy = s.cube([x, y, 0.24], [0.92, 0.92, 0.24], "gold", &n(*value));
            s.hide(copy);
            s.go(copy, t + 0.31, 0.01, json!({"o":1}));
            s.go(copy, t + 0.55, 0.24, json!({"p":[(x + right + mid(j, c)) / 2., (y + mid(k, picks.len())) / 2., 1.9]}));
            s.go(copy, t + 0.85, 0.3, json!({"p":[right + mid(j, c), mid(k, picks.len()), 0.],"c":"mint"}));
        }
        s.say(t + 0.25, format!("{} → [{}]", words[*row], v[*row].iter().map(|x| n(*x)).collect::<Vec<_>>().join(", ")));
    }
    s.last = picks.len();
    Ok(s)
}

fn vectors(v: &Rows, words: &[String]) -> Made {
    let c = v.first().map_or(0, Vec::len);
    if v.is_empty() || v.len() > 8 || !(2..=3).contains(&c) || v.iter().any(|x| x.len() != c) || words.len() != v.len() {
        return Err("vector_space needs 1 to 8 rows of 2 or 3 coordinates, and a label for each row".into());
    }
    let up = unit(&v.iter().flatten().copied().collect::<Vec<_>>(), 3.4);
    let mut s = Scene::new(32., 24.);
    for q in [[3.9, 0., 0.], [0., 3.9, 0.], [0., 0., 3.9]] {
        s.rod([0., 0., 0.], q, 0.03, "steel", true);
    }
    for i in -3..=3 {
        for (p, q) in [([i as f64, -3.5, 0.], [i as f64, 3.5, 0.]), ([-3.5, i as f64, 0.], [3.5, i as f64, 0.])] {
            let id = s.rod(p, q, 0.015, "steel", false);
            s.els[id]["o"] = json!(0.35);
        }
    }
    let colors = ["blue", "coral", "mint", "violet", "gold", "blue", "coral", "mint"];
    let len = |a: &[f64]| a.iter().map(|x| x * x).sum::<f64>().sqrt();
    for (i, row) in v.iter().enumerate() {
        // Depth runs away from the reader, height is the last coordinate.
        let p = [row[0] * up, if c == 3 { -row[1] * up } else { 0. }, row[c - 1] * up];
        let t = i as f64;
        let id = s.rod([0., 0., 0.], [0., 0., 0.], 0.08, colors[i], true);
        s.hide(id);
        s.go(id, t + 0.21, 0.01, json!({"o":1}));
        s.go(id, t + 0.8, 0.55, json!({"q":p}));
        let word = s.tag([p[0] * 1.08, p[1] * 1.08, p[2] * 1.08 + 0.32], &words[i]);
        s.hide(word);
        s.go(word, t + 0.9, 0.15, json!({"o":1}));
        row.iter().for_each(|x| { s.know(*x); });
        if i > 0 && len(row) * len(&v[0]) > 0. {
            let cos = row.iter().zip(&v[0]).map(|(a, b)| a * b).sum::<f64>() / len(row) / len(&v[0]);
            s.know(cos);
            s.say(t + 0.5, format!("cos({}, {}) = {}", words[0], words[i], n(cos)));
        } else {
            s.say(t + 0.3, format!("{} = [{}]", words[i], row.iter().map(|x| n(*x)).collect::<Vec<_>>().join(", ")));
        }
    }
    s.last = v.len();
    Ok(s)
}

fn recurrent(v: &Rows, with: &Rows, names: &[String]) -> Made {
    let x = list(v, "values, the inputs in time order,", 1, 6)?;
    let (w, u) = (first(with, 0).unwrap_or(1.), first(with, 1).unwrap_or(0.5));
    let mut s = Scene::new(22., 20.);
    s.know(w);
    s.know(u);
    let gap = 2.4;
    let mut h = 0.;
    for (i, a) in x.iter().enumerate() {
        s.know(*a);
        let (t, px) = (i as f64, mid(i, x.len()) * gap);
        let input = s.ball([px, 0., -1.9], 0.44, "sky", &n(*a));
        let wire = s.rod([px, 0., -1.45], [px, 0., -0.75], 0.06, "steel", true);
        let cell = s.cube([px, 0., -0.65], [1.25, 1.1, 1.2], "paper", "");
        s.color(input, t + 0.25, "gold");
        s.color(input, t + 1., "sky");
        s.color(wire, t + 0.35, "gold");
        s.color(wire, t + 1., "steel");
        if i > 0 {
            let state = s.rod([px - gap + 0.65, 0., 0.], [px - 0.72, 0., 0.], 0.08, "steel", true);
            s.color(state, t + 0.35, "coral");
        }
        let next = (w * a + u * h).tanh();
        s.know(next);
        s.go(cell, t + 0.8, 0.35, json!({"c":"violet","t":n(next)}));
        s.say(t + 0.3, format!("tanh({}·{} + {}·{}) = {}", f(w), f(*a), f(u), f(h), n(next)));
        h = next;
    }
    let side = mid(0, x.len()) * gap - 1.9;
    s.name(names, 0, [side, 0., -1.9]);
    s.name(names, 1, [side, 0., 0.]);
    s.last = x.len();
    Ok(s)
}

fn descent(v: &Rows, with: &Rows) -> Made {
    let start = [first(v, 0).ok_or("values needs a starting weight, such as [[4, 3]]")?, first(v, 1).unwrap_or(0.)];
    let rate = first(with, 0).unwrap_or(0.1);
    if !(rate > 0. && rate <= 1.5) || start[0].abs() < 1e-6 {
        return Err("gradient_descent needs a start that is not 0 and a learning rate between 0 and 1.5 in with".into());
    }
    // Loss = w². With a second weight the bowl has two directions.
    let reach = start[0].hypot(start[1]) * 1.12;
    let k = 3.4 / reach;
    let z = |x: f64, y: f64| (x * x + y * y) * 0.24;
    let mut s = Scene::new(30., 36.);
    let (rings, turns) = (7, 24);
    for a in 0..rings {
        for b in 0..turns {
            let at = |a: usize, b: usize| {
                let (r, th) = (3.8 * a as f64 / rings as f64, b as f64 * std::f64::consts::TAU / turns as f64);
                let (x, y) = (r * th.cos(), r * th.sin());
                json!([r3(x), r3(y), r3(z(x, y))])
            };
            let mut pts = vec![at(a, b), at(a + 1, b), at(a + 1, b + 1)];
            if a > 0 {
                pts.push(at(a, b + 1));
            }
            let color = ["mint", "mint", "sky", "sky", "blue", "blue", "violet"][a];
            s.els.push(json!({"k":"poly","pts":pts,"c":color}));
        }
    }
    let place = |w: [f64; 2]| {
        let (mut x, mut y) = (w[0] * k, w[1] * k);
        let r = x.hypot(y);
        if r > 4.4 {
            (x, y) = (x * 4.4 / r, y * 4.4 / r);
        }
        [x, y, z(x, y) + 0.2]
    };
    let ball = s.ball(place(start), 0.24, "coral", "");
    let mut w = start;
    let loss = |w: [f64; 2]| w[0] * w[0] + w[1] * w[1];
    s.say(0., format!("w = {} · w² = {}", n(w[0]), n(w[0] * w[0])));
    if start[1] != 0. {
        s.notes.clear();
        s.say(0., format!("w = ({}, {}) · L = {}", n(w[0]), n(w[1]), n(loss(w))));
    }
    s.know(loss(w));
    s.last = 10;
    for i in 0..s.last {
        let next = w.map(|a| a - rate * 2. * a);
        let (p, q) = (place(w), place(next));
        let t = i as f64;
        let trail = s.rod(p, p, 0.05, "ink", false);
        s.hide(trail);
        s.go(trail, t + 0.21, 0.01, json!({"o":0.8}));
        s.go(trail, t + 0.9, 0.7, json!({"q":q}));
        s.go(ball, t + 0.9, 0.7, json!({"p":q}));
        s.say(t + 0.2, if start[1] == 0. {
            format!("{} − {} · {} = {}   (w² = {})", n(w[0]), n(rate), f(2. * w[0]), n(next[0]), n(loss(next)))
        } else {
            format!("w = ({}, {}) · L = {}", n(next[0]), n(next[1]), n(loss(next)))
        });
        for x in [2. * w[0], next[0], next[1], loss(next)] {
            s.know(x);
        }
        w = next;
        if loss(w) > 1e6 {
            s.last = i + 1;
            break;
        }
    }
    Ok(s)
}

fn k_means(v: &Rows, with: &Rows) -> Made {
    if v.len() < 3 || v.len() > 16 || v.iter().any(|p| p.len() != 2) {
        return Err("k_means needs 3 to 16 points as rows [x, y]".into());
    }
    let k = whole(first(with, 0), 2, 2, 3);
    let colors = ["blue", "coral", "mint"];
    let size = |d: usize| {
        let all: Vec<f64> = v.iter().map(|p| p[d]).collect();
        let (lo, hi) = all.iter().fold((f64::MAX, f64::MIN), |(a, b), x| (a.min(*x), b.max(*x)));
        (lo, (hi - lo).max(1e-9))
    };
    let (bx, by) = (size(0), size(1));
    let at = |p: &[f64]| [(p[0] - bx.0) / bx.1 * 7. - 3.5, 2.6 - (p[1] - by.0) / by.1 * 5.2];
    let mut s = Scene::new(20., 42.);
    s.cube([0., 0., -0.2], [8.4, 6.6, 0.15], "paper", "");
    let balls: Vec<usize> = v.iter().map(|p| { let q = at(p); s.ball([q[0], q[1], 0.26], 0.26, "steel", "") }).collect();
    let mut centers: Vec<Vec<f64>> = v[..k].to_vec();
    let pins: Vec<usize> = centers.iter().enumerate().map(|(i, c)| { let q = at(c); s.add(json!({"k":"cone","p":[q[0], q[1], 0.6],"s":[0.34, 0.34, 0.9],"c":colors[i],"t":""})) }).collect();
    let mut group = vec![k; v.len()];
    for step in 0..6 {
        let t = step as f64;
        let near: Vec<usize> = v.iter().map(|p| {
            (0..k).min_by(|a, b| {
                let d = |c: &Vec<f64>| (c[0] - p[0]).powi(2) + (c[1] - p[1]).powi(2);
                d(&centers[*a]).total_cmp(&d(&centers[*b]))
            }).unwrap()
        }).collect();
        if near == group {
            break;
        }
        group = near;
        for (i, g) in group.iter().enumerate() {
            s.go(balls[i], t + 0.15 + 0.35 * (i + 1) as f64 / v.len() as f64, 0.1, json!({"c":colors[*g]}));
        }
        let mut say = vec![];
        for (g, center) in centers.iter_mut().enumerate() {
            let mine: Vec<&Vec<f64>> = v.iter().zip(&group).filter(|(_, x)| **x == g).map(|(p, _)| p).collect();
            if !mine.is_empty() {
                *center = [0, 1].map(|d| mine.iter().map(|p| p[d]).sum::<f64>() / mine.len() as f64).to_vec();
            }
            let q = at(center);
            s.go(pins[g], t + 0.95, 0.35, json!({"p":[q[0], q[1], 0.6]}));
            center.iter().for_each(|x| { s.know(*x); });
            say.push(format!("({}, {})", n(center[0]), n(center[1])));
        }
        s.say(t + 0.6, say.join("   "));
        s.last = step + 1;
    }
    Ok(s)
}

// ---- Algorithms ----

struct Row {
    bars: Vec<usize>,
    order: Vec<usize>,
    size: Vec<P>,
}
impl Row {
    fn x(&self, place: usize) -> f64 {
        mid(place, self.order.len()) * 1.1
    }
    /// Swaps two places. One bar passes in front of the other.
    fn swap(&mut self, s: &mut Scene, a: usize, b: usize, end: f64, over: f64) {
        if a == b {
            return;
        }
        let (i, j) = (self.order[a], self.order[b]);
        let half = (self.x(a) + self.x(b)) / 2.;
        for (id, to, y) in [(i, b, -1.), (j, a, 1.)] {
            s.go(self.bars[id], end - over / 2., over / 2., json!({"p":[half, y, 0.]}));
            s.go(self.bars[id], end, over / 2., json!({"p":[self.x(to), 0., 0.]}));
        }
        self.order.swap(a, b);
    }
}

fn sort(method: &str, v: &Rows) -> Made {
    let x = list(v, "values", 2, 10)?;
    let m = x.len();
    let mut s = Scene::new(20., 27.);
    let low = x.iter().fold(0., |a: f64, b| a.min(*b));
    let up = 2.9 / (x.iter().fold(f64::MIN, |a, b| a.max(*b)) - low).max(1e-9);
    let size: Vec<P> = x.iter().map(|a| [0.86, 0.86, 0.4 + (a - low) * up]).collect();
    let bars = (0..m).map(|i| { s.know(x[i]); s.cube([mid(i, m) * 1.1, 0., 0.], size[i], "sky", &n(x[i])) }).collect();
    let mut row = Row { bars, order: (0..m).collect(), size };
    let is = |row: &Row, place: usize| x[row.order[place]];
    let id = |row: &Row, place: usize| row.bars[row.order[place]];
    match method {
        "bubble_sort" => {
            for pass in 0..m - 1 {
                let (t, many) = (pass as f64, m - 1 - pass);
                let dt = 1. / many as f64;
                let mut moved = false;
                for j in 0..many {
                    let t = t + j as f64 * dt;
                    for p in [j, j + 1] {
                        s.go(id(&row, p), t + 0.25 * dt, 0.2 * dt, json!({"c":"gold"}));
                    }
                    let (a, b) = (is(&row, j), is(&row, j + 1));
                    s.say(t + 0.1 * dt, format!("{} {} {}", n(a), if a > b { ">" } else if a < b { "<" } else { "=" }, n(b)));
                    if a > b {
                        row.swap(&mut s, j, j + 1, t + 0.85 * dt, 0.55 * dt);
                        moved = true;
                    }
                    s.go(id(&row, j), t + dt, 0.1 * dt, json!({"c":"sky"}));
                    s.go(id(&row, j + 1), t + dt, 0.1 * dt, json!({"c":if j + 1 == many { "mint" } else { "sky" }}));
                }
                s.last = pass + 1;
                if !moved || pass == m - 2 {
                    (0..m).for_each(|p| s.color(id(&row, p), t + 1., "mint"));
                    break;
                }
            }
        }
        "selection_sort" => {
            for i in 0..m - 1 {
                let (t, dt) = (i as f64, 0.65 / (m - i) as f64);
                let mut best = i;
                s.go(id(&row, i), t + dt, dt * 0.5, json!({"c":"coral"}));
                for j in i + 1..m {
                    let at = t + (j - i) as f64 * dt;
                    s.go(id(&row, j), at + 0.5 * dt, 0.4 * dt, json!({"c":"gold"}));
                    s.say(at, format!("{} {} {}", n(is(&row, j)), if is(&row, j) < is(&row, best) { "<" } else { "≥" }, n(is(&row, best))));
                    if is(&row, j) < is(&row, best) {
                        s.go(id(&row, best), at + 0.9 * dt, 0.3 * dt, json!({"c":"sky"}));
                        s.go(id(&row, j), at + 0.95 * dt, 0.3 * dt, json!({"c":"coral"}));
                        best = j;
                    } else {
                        s.go(id(&row, j), at + dt, 0.3 * dt, json!({"c":"sky"}));
                    }
                }
                row.swap(&mut s, i, best, t + 0.95, 0.25);
                s.color(id(&row, i), t + 1., "mint");
                s.last = i + 1;
            }
            s.color(id(&row, m - 1), s.last as f64, "mint");
        }
        "insertion_sort" => {
            s.els[row.bars[0]]["c"] = json!("mint");
            for i in 1..m {
                let (t, item) = ((i - 1) as f64, row.order[i]);
                s.go(row.bars[item], t + 0.25, 0.2, json!({"c":"coral","p":[row.x(i), 1.3, 0.]}));
                let to = (0..i).find(|p| is(&row, *p) > x[item]).unwrap_or(i);
                for (k, p) in (to..i).rev().enumerate() {
                    let at = t + 0.3 + 0.4 * (k + 1) as f64 / (i - to) as f64;
                    s.say(at - 0.4 / (i - to) as f64, format!("{} > {}", n(is(&row, p)), n(x[item])));
                    s.go(id(&row, p), at, 0.3 / (i - to) as f64, json!({"p":[row.x(p + 1), 0., 0.]}));
                }
                if to == i {
                    s.say(t + 0.3, format!("{} ≤ {}", n(is(&row, i - 1)), n(x[item])));
                }
                s.go(row.bars[item], t + 0.8, 0.4, json!({"p":[row.x(to), 1.3, 0.]}));
                s.go(row.bars[item], t + 0.95, 0.15, json!({"p":[row.x(to), 0., 0.],"c":"mint"}));
                let item = row.order.remove(i);
                row.order.insert(to, item);
                s.last = i;
            }
        }
        "merge_sort" => {
            let (mut run, mut t) = (1, 0.);
            let colors = ["blue", "coral", "violet", "gold", "sky"];
            for (p, i) in row.order.iter().enumerate() {
                s.els[row.bars[*i]]["c"] = json!(colors[p % 5]);
            }
            while run < m {
                let mut next = vec![];
                for part in row.order.chunks(2 * run) {
                    let mut part = part.to_vec();
                    part.sort_by(|a, b| x[*a].total_cmp(&x[*b]));
                    next.extend(part);
                }
                for (place, item) in next.iter().enumerate() {
                    let at = t + 0.75 * (place + 1) as f64 / m as f64;
                    let done = 2 * run >= m;
                    let color = if done { "mint" } else { colors[(place / (2 * run)) % 5] };
                    s.go(row.bars[*item], at, 0.6 / m as f64, json!({"p":[row.x(place), 2.2, 0.],"c":color}));
                    s.go(row.bars[*item], t + 0.97, 0.15, json!({"p":[row.x(place), 0., 0.]}));
                }
                row.order = next;
                s.say(t + 0.1, row.order.chunks(2 * run).map(|c| format!("[{}]", c.iter().map(|i| n(x[*i])).collect::<Vec<_>>().join(", "))).collect::<Vec<_>>().join(" "));
                run *= 2;
                t += 1.;
            }
            s.last = t as usize;
        }
        _ => {
            let mut parts = vec![(0, m)];
            let mut t: f64 = 0.;
            while let Some((a, b)) = parts.pop() {
                if b - a < 2 {
                    if b > a {
                        s.color(id(&row, a), t.max(0.1), "mint");
                    }
                    continue;
                }
                // The last one is the pivot. Smaller ones go to its left.
                let pivot = row.order[b - 1];
                s.go(row.bars[pivot], t + 0.2, 0.15, json!({"c":"coral","p":[row.x(b - 1), 1.2, 0.]}));
                let (small, big): (Vec<usize>, Vec<usize>) = row.order[a..b - 1].iter().partition(|i| x[**i] < x[pivot]);
                for (k, item) in row.order[a..b - 1].iter().enumerate() {
                    let at = t + 0.2 + 0.4 * (k + 1) as f64 / (b - a) as f64;
                    s.say(at - 0.05, format!("{} {} {}", n(x[*item]), if x[*item] < x[pivot] { "<" } else { "≥" }, n(x[pivot])));
                    s.go(row.bars[*item], at, 0.1, json!({"c":if x[*item] < x[pivot] { "gold" } else { "violet" }}));
                }
                let place = a + small.len();
                let next: Vec<usize> = small.iter().chain([&pivot]).chain(&big).copied().collect();
                row.order[a..b].copy_from_slice(&next);
                for p in a..b {
                    let y = if p == place { 1.2 } else { 0. };
                    s.go(id(&row, p), t + 0.85, 0.22, json!({"p":[row.x(p), y, 0.]}));
                    s.go(id(&row, p), t + 0.97, 0.1, json!({"p":[row.x(p), 0., 0.],"c":if p == place { "mint" } else { "sky" }}));
                }
                t += 1.;
                parts.push((place + 1, b));
                parts.push((a, place));
            }
            // Single leftovers were marked when they were found.
            s.last = t as usize;
            row.bars.iter().for_each(|b| s.color(*b, t, "mint"));
        }
    }
    debug_assert!(row.order.windows(2).all(|p| x[p[0]] <= x[p[1]]) && row.size.len() == m);
    Ok(s)
}

fn search(method: &str, v: &Rows, with: &Rows) -> Made {
    let mut x = list(v, "values", 2, 12)?;
    let goal = first(with, 0).ok_or("put the number to look for in with, such as [[7]]")?;
    let halves = method == "binary_search";
    if halves {
        x.sort_by(f64::total_cmp);
    }
    let m = x.len();
    let mut s = Scene::new(16., 34.);
    let at = |i: usize| mid(i, m) * 1.1;
    let cells: Vec<usize> = x.iter().enumerate().map(|(i, a)| { s.know(*a); s.cube([at(i), 0., 0.], [0.95, 0.95, 0.7], "sky", &n(*a)) }).collect();
    let pin = s.add(json!({"k":"cone","p":[at(0), 0., 1.],"s":[0.3, 0.3, 0.8],"c":"coral","t":""}));
    s.hide(pin);
    let wanted = s.cube([0., 2.2, 0.], [0.95, 0.95, 0.7], "gold", &n(goal));
    s.know(goal);
    let _ = wanted;
    let (mut lo, mut hi, mut step) = (0, m, 0);
    while lo < hi {
        let (t, i) = (step as f64, if halves { (lo + hi - 1) / 2 } else { lo });
        s.go(pin, t + 0.35, 0.3, json!({"p":[at(i), 0., 1.],"o":1}));
        s.color(cells[i], t + 0.5, "gold");
        step += 1;
        let sign = if x[i] == goal { "=" } else if x[i] < goal { "<" } else { ">" };
        s.say(t + 0.35, format!("{} {} {}", n(x[i]), sign, n(goal)));
        if x[i] == goal {
            s.go(cells[i], t + 0.9, 0.3, json!({"c":"mint","s":[0.95, 0.95, 1.1]}));
            s.go(pin, t + 0.9, 0.3, json!({"p":[at(i), 0., 1.4]}));
            break;
        }
        let out = if !halves { i..i + 1 } else if x[i] < goal { lo..i + 1 } else { i..hi };
        for j in out.clone() {
            s.go(cells[j], t + 0.95, 0.35, json!({"o":0.28,"c":"steel"}));
        }
        if !halves || x[i] < goal { lo = out.end } else { hi = out.start }
    }
    s.last = step;
    Ok(s)
}

fn two_pointers(v: &Rows, with: &Rows) -> Made {
    let mut x = list(v, "values", 2, 10)?;
    let goal = first(with, 0).ok_or("put the wanted sum in with, such as [[10]]")?;
    x.sort_by(f64::total_cmp);
    let m = x.len();
    let mut s = Scene::new(16., 34.);
    let at = |i: usize| mid(i, m) * 1.1;
    let cells: Vec<usize> = x.iter().enumerate().map(|(i, a)| { s.know(*a); s.cube([at(i), 0., 0.], [0.95, 0.95, 0.7], "sky", &n(*a)) }).collect();
    let (mut a, mut b, mut step) = (0, m - 1, 0);
    let pins = [("blue", a), ("coral", b)].map(|(c, i)| s.add(json!({"k":"cone","p":[at(i), 0., 1.],"s":[0.3, 0.3, 0.8],"c":c,"t":""})));
    while a < b {
        let (t, sum) = (step as f64, x[a] + x[b]);
        s.know(sum);
        s.go(pins[0], t + 0.35, 0.3, json!({"p":[at(a), 0., 1.]}));
        s.go(pins[1], t + 0.35, 0.3, json!({"p":[at(b), 0., 1.]}));
        step += 1;
        let sign = if sum == goal { "=" } else if sum < goal { "<" } else { ">" };
        s.say(t + 0.35, format!("{} + {} = {} {} {}", n(x[a]), f(x[b]), n(sum), sign, n(goal)).replace(&format!("= {} = ", n(sum)), "= "));
        if sum == goal {
            for i in [a, b] {
                s.go(cells[i], t + 0.9, 0.3, json!({"c":"mint","s":[0.95, 0.95, 1.]}));
            }
            break;
        }
        let out = if sum < goal { a } else { b };
        s.go(cells[out], t + 0.95, 0.3, json!({"o":0.28,"c":"steel"}));
        if sum < goal { a += 1 } else { b -= 1 }
    }
    s.last = step;
    Ok(s)
}

fn pile(stack: bool, v: &Rows, with: &Rows) -> Made {
    let x = list(v, "values", 1, 7)?;
    let out = whole(first(with, 0), 1, 0, x.len());
    let m = x.len();
    let colors = ["blue", "coral", "gold", "mint", "violet", "sky", "steel"];
    let mut s = if stack { Scene::new(28., 18.) } else { Scene::new(18., 28.) };
    if stack {
        s.cube([0., 0., -0.2], [2.4, 2., 0.2], "ink", "");
    } else {
        s.cube([0., 0., -0.2], [m as f64 * 1.15 + 0.4, 1.6, 0.2], "ink", "");
    }
    let place = |i: usize| if stack { [0., 0., i as f64 * 0.72] } else { [mid(i, m) * 1.15, 0., 0.] };
    let size = if stack { [1.9, 1.5, 0.66] } else { [1., 1.2, 1.] };
    let mut ids = vec![];
    for (i, a) in x.iter().enumerate() {
        s.know(*a);
        let from = if stack { [0., 0., m as f64 * 0.72 + 1.2] } else { [m as f64 * 0.575 + 2., 0., 0.] };
        let id = s.cube(from, size, colors[i], &n(*a));
        s.els[id]["f"] = json!(1);
        s.hide(id);
        s.go(id, i as f64 + 0.2, 0.15, json!({"o":1}));
        s.go(id, i as f64 + 0.85, 0.6, json!({"p":place(i)}));
        s.say(i as f64 + 0.2, format!("[{}]", x[..=i].iter().map(|x| n(*x)).collect::<Vec<_>>().join(", ")));
        ids.push(id);
    }
    for k in 0..out {
        let t = (m + k) as f64;
        let i = if stack { m - 1 - k } else { k };
        if stack {
            s.go(ids[i], t + 0.35, 0.3, json!({"p":[0., 0., m as f64 * 0.72 + 0.6]}));
            s.go(ids[i], t + 0.75, 0.4, json!({"p":[3.2, 0., m as f64 * 0.72 + 0.2]}));
        } else {
            s.go(ids[i], t + 0.6, 0.55, json!({"p":[-(m as f64) * 0.575 - 2., 0., 0.]}));
            // Everyone behind moves up.
            for (j, id) in ids.iter().enumerate().skip(k + 1) {
                s.go(*id, t + 0.95, 0.35, json!({"p":place(j - k - 1)}));
            }
        }
        s.go(ids[i], t + 0.9, 0.15, json!({"o":0}));
        let left = if stack { &x[..i] } else { &x[k + 1..] };
        s.say(t + 0.1, format!("{} ← [{}]", n(x[i]), left.iter().map(|x| n(*x)).collect::<Vec<_>>().join(", ")));
    }
    s.last = m + out;
    Ok(s)
}

fn linked_list(v: &Rows, with: &Rows) -> Made {
    let x = list(v, "values", 2, 6)?;
    let m = x.len();
    let new = first(with, 0).ok_or("put the new value and its place in with, such as [[9, 2]]")?;
    let to = whole(first(with, 1), 1, 1, m - 1);
    let mut s = Scene::new(18., 26.);
    let gap = 2.3;
    let at = |i: usize| mid(i, m) * gap;
    for (i, a) in x.iter().enumerate() {
        s.know(*a);
        let id = s.cube([at(i), 0., 0.], [1.25, 1., 0.9], "sky", &n(*a));
        s.els[id]["f"] = json!(1);
    }
    let link = |s: &mut Scene, i: usize| s.rod([at(i) + 0.65, 0., 0.45], [at(i + 1) - 0.7, 0., 0.45], 0.07, "blue", true);
    let links: Vec<usize> = (0..m - 1).map(|i| link(&mut s, i)).collect();
    let x0 = (at(to - 1) + at(to)) / 2.;
    let node = s.cube([x0, 3.4, 0.], [1.25, 1., 0.9], "gold", &n(new));
    s.els[node]["f"] = json!(1);
    s.hide(node);
    s.know(new);
    s.go(node, 0.8, 0.5, json!({"o":1}));
    let on = s.rod([x0 + 0.4, 2.85, 0.8], [x0 + 0.4, 2.85, 0.8], 0.08, "mint", true);
    s.hide(on);
    s.go(on, 1.21, 0.01, json!({"o":1}));
    s.go(on, 1.8, 0.55, json!({"q":[at(to) - 0.35, 0.55, 0.45]}));
    // First the new one points on, then the one before it points to the new one.
    s.go(links[to - 1], 2.8, 0.55, json!({"p":[at(to - 1) + 0.35, 0.5, 0.45],"q":[x0 - 0.35, 2.85, 0.8],"c":"coral"}));
    s.go(node, 2.95, 0.15, json!({"c":"mint"}));
    let after: Vec<String> = x[..to].iter().chain([&new]).chain(&x[to..]).map(|x| n(*x)).collect();
    s.say(0., x.iter().map(|x| n(*x)).collect::<Vec<_>>().join(" → "));
    s.say(1.2, format!("{} → {}", n(new), n(x[to])));
    s.say(2.2, after.join(" → "));
    s.last = 3;
    Ok(s)
}

fn hash_table(v: &Rows, with: &Rows) -> Made {
    let x = list(v, "values, the keys,", 1, 9)?;
    if x.iter().any(|k| k.fract() != 0. || *k < 0.) {
        return Err("use whole, positive numbers as keys".into());
    }
    let b = whole(first(with, 0), 5, 2, 8);
    let mut s = Scene::new(18., 36.);
    let at = |i: usize| mid(i, b) * 1.35;
    let slots: Vec<usize> = (0..b).map(|i| {
        s.know(i as f64);
        s.cube([at(i), -1.4, 0.], [1.15, 1., 0.5], "ink", &i.to_string())
    }).collect();
    let mut used = vec![0; b];
    let start = [0., 3.9, 2.2];
    for (k, key) in x.iter().enumerate() {
        let (t, slot) = (k as f64, (*key as usize) % b);
        s.know(*key);
        let id = s.cube(start, [1., 0.95, 0.5], "gold", &n(*key));
        s.hide(id);
        s.go(id, t + 0.15, 0.12, json!({"o":1}));
        s.color(slots[slot], t + 0.45, "coral");
        s.color(slots[slot], t + 1.05, "ink");
        let y = -0.25 + used[slot] as f64 * 1.05;
        s.go(id, t + 0.6, 0.35, json!({"p":[at(slot), y, 1.8]}));
        s.go(id, t + 0.85, 0.25, json!({"p":[at(slot), y, 0.],"c":if used[slot] > 0 { "violet" } else { "mint" }}));
        used[slot] += 1;
        s.say(t + 0.15, format!("{} mod {} = {}", n(*key), b, slot));
    }
    s.last = x.len();
    Ok(s)
}

fn search_tree(v: &Rows) -> Made {
    let mut x = vec![];
    for a in list(v, "values", 1, 11)? {
        if !x.contains(&a) {
            x.push(a);
        }
    }
    let mut sorted = x.clone();
    sorted.sort_by(f64::total_cmp);
    let px = |a: f64| mid(sorted.iter().position(|b| *b == a).unwrap(), sorted.len()) * 1.05;
    let mut s = Scene::new(14., 16.);
    // Each node: value, children, depth.
    let mut tree: Vec<(f64, [Option<usize>; 2], usize)> = vec![];
    for (k, a) in x.iter().enumerate() {
        s.know(*a);
        let (t, mut path, mut here) = (k as f64, vec![], if tree.is_empty() { None } else { Some(0) });
        while let Some(i) = here {
            path.push(i);
            here = tree[i].1[(*a > tree[i].0) as usize];
        }
        let depth = path.len();
        let spot = [px(*a), 0., -(depth as f64) * 1.25];
        let begin = [px(tree.first().map_or(*a, |r| r.0)), 0.9, 1.5];
        let id = s.ball(begin, 0.47, "gold", &n(*a));
        s.hide(id);
        s.go(id, t + 0.12, 0.1, json!({"o":1}));
        let dt = 0.6 / (depth as f64 + 1.);
        for (j, i) in path.iter().enumerate() {
            let at = t + 0.15 + (j + 1) as f64 * dt;
            s.go(id, at, dt * 0.8, json!({"p":[px(tree[*i].0), 0.95, -(j as f64) * 1.25]}));
            s.say(at - dt * 0.3, format!("{} {} {}", n(*a), if *a < tree[*i].0 { "<" } else { ">" }, n(tree[*i].0)));
        }
        s.go(id, t + 0.85, 0.12, json!({"p":spot,"c":"mint"}));
        s.color(id, t + 1.05, "sky");
        if let Some(parent) = path.last() {
            let up = [px(tree[*parent].0), 0., -((depth - 1) as f64) * 1.25];
            let edge = s.rod(up, spot, 0.06, "steel", false);
            s.hide(edge);
            s.go(edge, t + 0.95, 0.15, json!({"o":1}));
            let me = tree.len();
            let side = (*a > tree[*parent].0) as usize;
            tree[*parent].1[side] = Some(me);
        }
        tree.push((*a, [None, None], depth));
        if depth > 5 {
            return Err("this tree gets more than 6 levels deep; choose another order of values".into());
        }
    }
    s.last = x.len();
    Ok(s)
}

fn heap(v: &Rows) -> Made {
    let x = list(v, "values", 1, 11)?;
    let at = |i: usize| {
        let level = (i + 1).ilog2() as usize;
        let here = 1 << level;
        [mid(i + 1 - here, here) * 8.4 / here as f64, 0., -(level as f64) * 1.35]
    };
    let mut s = Scene::new(14., 16.);
    let mut tree: Vec<usize> = vec![];
    for i in 1..x.len() {
        let edge = s.rod(at((i - 1) / 2), at(i), 0.05, "steel", false);
        s.hide(edge);
        s.go(edge, i as f64 + 0.3, 0.12, json!({"o":1}));
    }
    let balls: Vec<usize> = x.iter().enumerate().map(|(i, a)| {
        s.know(*a);
        let p = at(i);
        let id = s.ball([p[0], 0.9, p[2] - 1.], 0.46, "gold", &n(*a));
        s.hide(id);
        id
    }).collect();
    for k in 0..x.len() {
        let t = k as f64;
        s.go(balls[k], t + 0.12, 0.1, json!({"o":1}));
        s.go(balls[k], t + 0.3, 0.18, json!({"p":at(k)}));
        tree.push(k);
        let (mut i, mut hops) = (k, 0);
        while i > 0 {
            let up = (i - 1) / 2;
            let (a, b) = (x[tree[i]], x[tree[up]]);
            let time = t + 0.35 + 0.18 * hops as f64;
            s.say(time - 0.03, format!("{} {} {}", n(a), if a < b { "<" } else { "≥" }, n(b)));
            if a >= b {
                break;
            }
            let (p, q) = (at(i), at(up));
            let half = |y: f64| [(p[0] + q[0]) / 2., y, (p[2] + q[2]) / 2.];
            for (ball, y, to) in [(tree[i], 0.7, q), (tree[up], -0.7, p)] {
                s.go(balls[ball], time + 0.08, 0.08, json!({"p":half(y)}));
                s.go(balls[ball], time + 0.16, 0.08, json!({"p":to}));
            }
            tree.swap(i, up);
            i = up;
            hops += 1;
        }
        s.color(balls[k], t + 1., "sky");
        for (i, id) in tree.iter().enumerate() {
            s.color(balls[*id], t + 1., if i == 0 { "mint" } else { "sky" });
        }
    }
    s.last = x.len();
    Ok(s)
}

/// Points and connections, placed in rows by their distance from the start.
struct Graph {
    ids: Vec<i64>,
    edges: Vec<(usize, usize, f64)>,
    at: Vec<P>,
    balls: Vec<usize>,
    rods: Vec<usize>,
    start: usize,
}
fn graph(s: &mut Scene, v: &Rows, with: &Rows, names: &[String], weighted: bool) -> Result<Graph, String> {
    let need = if weighted { 3 } else { 2 };
    if v.is_empty() || v.len() > 16 || v.iter().any(|e| e.len() < need) {
        return Err(format!("values lists 1 to 16 connections as rows, {}", if weighted { "[from, to, distance]" } else { "[from, to]" }));
    }
    let mut ids: Vec<i64> = v.iter().flat_map(|e| [e[0] as i64, e[1] as i64]).collect();
    ids.sort();
    ids.dedup();
    if ids.len() > 10 {
        return Err("use at most 10 points".into());
    }
    let place = |x: f64| ids.iter().position(|i| *i == x as i64);
    let edges: Vec<(usize, usize, f64)> = v.iter().map(|e| (place(e[0]).unwrap(), place(e[1]).unwrap(), e.get(2).copied().unwrap_or(1.))).collect();
    if weighted && edges.iter().any(|e| e.2 < 0.) {
        return Err("distances cannot be negative".into());
    }
    let start = match first(with, 0) {
        Some(x) => place(x).ok_or(format!("the start {} is not one of the points", n(x)))?,
        None => 0,
    };
    let mut level = vec![usize::MAX; ids.len()];
    level[start] = 0;
    for _ in 0..ids.len() {
        for (a, b, _) in &edges {
            let low = level[*a].min(level[*b]);
            if low < usize::MAX {
                level[*a] = level[*a].min(low + 1);
                level[*b] = level[*b].min(low + 1);
            }
        }
    }
    let deep = level.iter().filter(|l| **l < usize::MAX).max().copied().unwrap_or(0);
    level.iter_mut().filter(|l| **l == usize::MAX).for_each(|l| *l = deep + 1);
    let at: Vec<P> = (0..ids.len()).map(|i| {
        let mates: Vec<usize> = (0..ids.len()).filter(|j| level[*j] == level[i]).collect();
        let k = mates.iter().position(|j| *j == i).unwrap();
        // Every other one stands back a little, so lines do not hide each other.
        [mid(level[i], deep + 1) * 2.6, if k % 2 == 1 { -0.9 } else { 0.4 }, -mid(k, mates.len()) * if weighted { 2.3 } else { 1.7 }]
    }).collect();
    let rods = edges.iter().map(|(a, b, _)| s.rod(at[*a], at[*b], 0.05, "steel", false)).collect();
    if weighted {
        for (a, b, w) in &edges {
            s.know(*w);
            let p = [0, 1, 2].map(|i| at[*a][i] + (at[*b][i] - at[*a][i]) * 0.45);
            // Beside a road that goes straight up, above any other.
            let steep = (at[*a][0] - at[*b][0]).abs() < 0.5;
            s.tag(if steep { [p[0] + 0.45, p[1], p[2]] } else { [p[0], p[1], p[2] + 0.22] }, &n(*w));
        }
    }
    let balls = (0..ids.len()).map(|i| {
        s.know(ids[i] as f64);
        // One label for each point is its name. Any other labels say something else.
        // Short names fit on the balls. When one does not, all stand below them.
        let name = names.get(i).map(|t| t.trim()).filter(|t| names.len() == ids.len() && !t.is_empty());
        let fits = names.iter().all(|t| t.trim().chars().count() <= 4);
        if let Some(name) = name.filter(|_| !fits) {
            s.add(json!({"k":"tag","p":[at[i][0], at[i][1], at[i][2] - 0.78],"t":name,"c":"ink","name":true}));
        }
        s.ball(at[i], 0.45, "paper", name.filter(|_| fits).unwrap_or(&ids[i].to_string()))
    }).collect();
    Ok(Graph { ids, edges, at, balls, rods, start })
}
impl Graph {
    fn beside(&self, i: usize) -> Vec<(usize, usize)> {
        let mut all: Vec<(usize, usize)> = self.edges.iter().enumerate().filter_map(|(k, (a, b, _))| {
            if *a == i { Some((*b, k)) } else if *b == i { Some((*a, k)) } else { None }
        }).collect();
        all.sort();
        all
    }
}

fn walk(wide: bool, v: &Rows, with: &Rows, names: &[String]) -> Made {
    let mut s = Scene::new(20., 18.);
    let g = graph(&mut s, v, with, names, false)?;
    let (mut line, mut seen, mut order) = (vec![(g.start, None)], vec![false; g.ids.len()], vec![]);
    while !line.is_empty() {
        let (i, by) = if wide { line.remove(0) } else { line.pop().unwrap() };
        if std::mem::replace(&mut seen[i], true) {
            continue;
        }
        let t = order.len() as f64;
        if let Some(edge) = by {
            s.go(g.rods[edge], t + 0.4, 0.3, json!({"c":"coral","w":0.1}));
        }
        s.go(g.balls[i], t + 0.6, 0.25, json!({"c":"coral","s":[0.55, 0.55, 0.55]}));
        s.go(g.balls[i], t + 1.1, 0.2, json!({"c":"mint","s":[0.45, 0.45, 0.45]}));
        order.push(g.ids[i]);
        let mut next = g.beside(i);
        if !wide {
            next.reverse();
        }
        for (j, edge) in next.into_iter().filter(|(j, _)| !seen[*j]) {
            s.color(g.balls[j], t + 0.95, "gold");
            line.push((j, Some(edge)));
        }
        let mut waiting: Vec<i64> = vec![];
        for (j, _) in line.iter().filter(|(j, _)| !seen[*j]) {
            if !waiting.contains(&g.ids[*j]) {
                waiting.push(g.ids[*j]);
            }
        }
        let join = |l: &[i64], by: &str| l.iter().map(i64::to_string).collect::<Vec<_>>().join(by);
        s.say(t + 0.5, format!("{}   [{}]", join(&order, " → "), join(&waiting, ", ")));
    }
    s.last = order.len();
    Ok(s)
}

fn shortest(v: &Rows, with: &Rows, names: &[String]) -> Made {
    let mut s = Scene::new(16., 18.);
    let g = graph(&mut s, v, with, names, true)?;
    let m = g.ids.len();
    let goal = first(with, 1).and_then(|x| g.ids.iter().position(|i| *i == x as i64)).unwrap_or(m - 1);
    let tags: Vec<usize> = (0..m).map(|i| {
        let p = g.at[i];
        s.cube([p[0], p[1] + 0.75, p[2] + 0.72], [0.9, 0.36, 0.4], "gold", if i == g.start { "0" } else { "∞" })
    }).collect();
    tags.iter().for_each(|t| s.els[*t]["f"] = json!(1));
    let (mut d, mut by, mut done, mut step) = (vec![f64::MAX; m], vec![None; m], vec![false; m], 0);
    d[g.start] = 0.;
    while let Some(i) = (0..m).filter(|i| !done[*i] && d[*i] < f64::MAX).min_by(|a, b| d[*a].total_cmp(&d[*b])) {
        done[i] = true;
        let t = step as f64;
        step += 1;
        s.go(g.balls[i], t + 0.3, 0.2, json!({"c":"coral"}));
        s.color(g.balls[i], t + 1., "mint");
        let next: Vec<(usize, usize)> = g.beside(i).into_iter().filter(|(j, _)| !done[*j]).collect();
        s.say(t + 0.15, format!("{}", n(d[i])));
        for (k, (j, edge)) in next.iter().enumerate() {
            let (far, at) = (d[i] + g.edges[*edge].2, t + 0.3 + 0.6 * (k + 1) as f64 / next.len() as f64);
            s.know(far);
            let old = if d[*j] == f64::MAX { "∞".to_owned() } else { n(d[*j]) };
            s.say(at - 0.5 / next.len() as f64, format!("{} + {} = {} {} {}", n(d[i]), n(g.edges[*edge].2), n(far), if far < d[*j] { "<" } else { "≥" }, old));
            s.go(g.rods[*edge], at - 0.05, 0.1, json!({"c":"gold"}));
            if far < d[*j] {
                d[*j] = far;
                by[*j] = Some((i, *edge));
                s.go(tags[*j], at, 0.15, json!({"t":n(far),"c":"sky"}));
            }
            s.go(g.rods[*edge], t + 1., 0.08, json!({"c":"steel"}));
        }
    }
    if d[goal] == f64::MAX {
        return Err("the goal cannot be reached from the start".into());
    }
    // The last step walks back along the best way.
    let (mut i, mut path) = (goal, vec![g.ids[goal]]);
    while let Some((j, edge)) = by[i] {
        s.go(g.rods[edge], step as f64 + 0.6, 0.4, json!({"c":"coral","w":0.12}));
        i = j;
        path.push(g.ids[i]);
    }
    path.reverse();
    s.say(step as f64 + 0.2, format!("{} = {}", path.iter().map(i64::to_string).collect::<Vec<_>>().join(" → "), n(d[goal])));
    s.last = step + 1;
    Ok(s)
}

fn binary(v: &Rows) -> Made {
    let x = first(v, 0).filter(|x| x.fract() == 0. && (0. ..=255.).contains(x)).ok_or("values needs one whole number from 0 to 255, such as [[13]]")? as u32;
    let bits = if x > 15 { 8 } else { 4 };
    let mut s = Scene::new(16., 30.);
    let mut left = x;
    let mut parts: Vec<String> = vec![];
    for i in 0..bits {
        let worth = 1u32 << (bits - 1 - i);
        s.know(worth as f64);
        let (t, px) = (i as f64, mid(i, bits) * 1.2);
        s.tag([px, 1.35, 0.], &worth.to_string());
        let cell = s.cube([px, 0., 0.], [1., 1., 0.16], "steel", "");
        let on = left >= worth;
        s.go(cell, t + 0.7, 0.35, json!({"t":if on { "1" } else { "0" },"c":if on { "gold" } else { "paper" },"s":[1., 1., if on { 1.3 } else { 0.3 }]}));
        if on {
            s.say(t + 0.3, format!("{} − {} = {}", left, worth, left - worth));
            left -= worth;
            s.know(left as f64);
            parts.push(worth.to_string());
        } else {
            s.say(t + 0.3, format!("{left} < {worth}"));
        }
    }
    if !parts.is_empty() {
        s.say(bits as f64 - 0.1, format!("{} = {}", parts.join(" + "), x));
    }
    s.last = bits;
    Ok(s)
}

fn recursion(v: &Rows) -> Made {
    let m = whole(first(v, 0), 4, 1, 6);
    let mut s = Scene::new(26., 16.);
    let colors = ["blue", "violet", "coral", "gold", "sky", "mint"];
    s.cube([0., 0., -0.2], [3.4, 2., 0.2], "ink", "");
    let mut ids = vec![];
    for i in 0..m {
        let k = m - i;
        s.know(k as f64);
        let id = s.cube([0., 0., m as f64 * 0.8 + 1.3], [2.8, 1.6, 0.72], colors[i], &if k > 1 { format!("{k}·f({})", k - 1) } else { "f(1) = 1".into() });
        s.els[id]["f"] = json!(1);
        s.hide(id);
        s.go(id, i as f64 + 0.2, 0.15, json!({"o":1}));
        s.go(id, i as f64 + 0.8, 0.55, json!({"p":[0., 0., i as f64 * 0.8]}));
        s.say(i as f64 + 0.2, if k > 1 { format!("f({k}) = {k} · f({})", k - 1) } else { "f(1) = 1".into() });
        ids.push(id);
    }
    // The answers come back in the opposite order.
    let mut result = 1.;
    for k in 1..=m {
        let (t, id) = ((m + k - 1) as f64, ids[m - k]);
        if k > 1 {
            s.say(t + 0.1, format!("f({k}) = {k} · {} = {}", n(result), n(result * k as f64)));
        }
        result *= k as f64;
        s.know(result);
        s.go(id, t + 0.35, 0.25, json!({"c":"mint","t":n(result)}));
        if k < m {
            s.go(id, t + 0.75, 0.35, json!({"p":[4., 0., (m - k) as f64 * 0.8 + 0.4]}));
            s.go(id, t + 0.95, 0.18, json!({"o":0}));
        }
    }
    s.last = 2 * m;
    Ok(s)
}

fn lru(v: &Rows, with: &Rows) -> Made {
    let x = list(v, "values, the requests in order,", 1, 12)?;
    let room = whole(first(with, 0), 3, 1, 5);
    let mut s = Scene::new(18., 30.);
    let at = |i: usize| [mid(i, room) * 1.4, 0., 0.];
    for i in 0..room {
        s.cube([at(i)[0], 0., -0.15], [1.3, 1.3, 0.12], "ink", "");
    }
    // The newest is on the left, so the one that falls out is on the right.
    let mut held: Vec<(f64, usize)> = vec![];
    let mut hits = 0;
    for (k, a) in x.iter().enumerate() {
        s.know(*a);
        let t = k as f64;
        let found = held.iter().position(|(b, _)| b == a);
        if let Some(p) = found {
            let item = held.remove(p);
            s.go(item.1, t + 0.4, 0.25, json!({"c":"mint","p":[at(p)[0], 0.3, 1.6]}));
            held.insert(0, item);
            hits += 1;
        } else {
            if held.len() == room {
                let (_, old) = held.pop().unwrap();
                s.go(old, t + 0.4, 0.3, json!({"p":[at(room - 1)[0] + 2., 0., -0.6],"c":"coral"}));
                s.go(old, t + 0.5, 0.1, json!({"o":0}));
            }
            let id = s.cube([at(0)[0] - 2.2, 0.3, 1.6], [1., 1., 0.9], "gold", &n(*a));
            s.els[id]["f"] = json!(1);
            s.hide(id);
            s.go(id, t + 0.2, 0.12, json!({"o":1}));
            held.insert(0, (*a, id));
        }
        for (i, (_, id)) in held.iter().enumerate() {
            s.go(*id, t + 0.85, 0.35, json!({"p":at(i)}));
        }
        s.color(held[0].1, t + 1.05, "sky");
        s.know(hits as f64);
        s.say(t + 0.2, format!("{} {}   [{}]", n(*a), if found.is_some() { "✓" } else { "✗" }, held.iter().map(|(b, _)| n(*b)).collect::<Vec<_>>().join(", ")));
    }
    s.know((x.len() - hits) as f64);
    s.last = x.len();
    Ok(s)
}

fn round_robin(v: &Rows, with: &Rows, names: &[String]) -> Made {
    let x = list(v, "values, the time each process needs,", 1, 5)?;
    let q = first(with, 0).unwrap_or(2.);
    let total: f64 = x.iter().sum();
    if x.iter().any(|a| *a <= 0.) || q <= 0. || total / q > 24. || total > 1000. {
        return Err("use times above 0 and a time slice in with that takes at most 24 turns".into());
    }
    let colors = ["blue", "coral", "gold", "mint", "violet"];
    let (m, wide) = (x.len(), 10. / total);
    let word = |i: usize| names.get(i).filter(|t| !t.trim().is_empty()).cloned().unwrap_or(format!("P{}", i + 1));
    let mut s = Scene::new(14., 40.);
    for i in 0..m {
        s.know(x[i]);
        s.cube([0., mid(i, m) * 1.2, -0.1], [10., 1., 0.08], "paper", "");
        s.tag([-5.9, mid(i, m) * 1.2, 0.], &word(i));
    }
    let (mut left, mut line, mut now, mut turn) = (x.clone(), (0..m).collect::<Vec<_>>(), 0., 0);
    while !line.is_empty() {
        let i = line.remove(0);
        let run = left[i].min(q);
        let (t, w) = (turn as f64, run * wide);
        let from = -5. + now * wide;
        let y = mid(i, m) * 1.2;
        let id = s.cube([from, y, 0.], [0.02, 0.9, 0.7], colors[i], "");
        s.hide(id);
        s.go(id, t + 0.11, 0.01, json!({"o":1}));
        s.go(id, t + 0.85, 0.7, json!({"p":[from + w / 2., y, 0.],"s":[w - 0.04, 0.9, 0.7]}));
        s.go(id, t + 0.95, 0.05, json!({"t":n(run)}));
        s.say(t + 0.1, format!("{}: {} − {} = {}", word(i), n(left[i]), n(run), n(left[i] - run)));
        left[i] -= run;
        now += run;
        s.know(left[i]);
        s.know(now);
        s.know(run);
        if left[i] > 1e-9 {
            line.push(i);
        }
        turn += 1;
    }
    s.last = turn;
    Ok(s)
}

fn paging(v: &Rows, with: &Rows, names: &[String]) -> Made {
    let table = list(v, "values, the frame of each page,", 2, 8)?;
    let (size, address) = (first(with, 0).unwrap_or(100.), first(with, 1).unwrap_or(0.));
    if size < 1. || size.fract() != 0. || address < 0. || address.fract() != 0. || table.iter().any(|a| *a < 0. || a.fract() != 0. || *a > 15.) {
        return Err("use whole numbers: frames 0 to 15 in values, and [[page size, address]] in with".into());
    }
    let (page, rest) = ((address / size).floor(), address % size);
    if page as usize >= table.len() {
        return Err(format!("address {} is on page {}, but values has {} pages", n(address), n(page), table.len()));
    }
    let frames = table.iter().fold(0., |a: f64, b| a.max(*b)) as usize + 1;
    let mut s = Scene::new(18., 34.);
    let (m, frame) = (table.len(), table[page as usize]);
    let tall = |i: usize, many: usize| [0., mid(i, many) * 0.85, 0.];
    let cells = |s: &mut Scene, x: f64, many: usize, c: &str, text: &dyn Fn(usize) -> String| -> Vec<usize> {
        (0..many).map(|i| s.cube([x, tall(i, many)[1], 0.], [1.7, 0.78, 0.4], c, &text(i))).collect()
    };
    let pages = cells(&mut s, -4.2, m, "sky", &|i| i.to_string());
    let rows = cells(&mut s, 0., m, "paper", &|i| format!("{i} → {}", n(table[i])));
    let real = cells(&mut s, 4.2, frames, "steel", &|i| i.to_string());
    let low = m.max(frames) as f64 * 0.425 + 0.6;
    for (i, x) in [-4.2, 0., 4.2].iter().enumerate() {
        s.name(names, i, [*x, low, 0.]);
    }
    let p = page as usize;
    s.color(pages[p], 0.8, "gold");
    s.color(rows[p], 1.8, "gold");
    s.color(real[frame as usize], 2.8, "mint");
    let a = s.rod([-3.3, tall(p, m)[1], 0.45], [-3.3, tall(p, m)[1], 0.45], 0.08, "coral", true);
    s.go(a, 1.6, 0.4, json!({"q":[-0.9, tall(p, m)[1], 0.45]}));
    let b = s.rod([0.9, tall(p, m)[1], 0.45], [0.9, tall(p, m)[1], 0.45], 0.08, "coral", true);
    s.go(b, 2.6, 0.4, json!({"q":[3.3, tall(frame as usize, frames)[1], 0.45]}));
    for (id, t) in [(a, 1.2), (b, 2.2)] {
        s.hide(id);
        s.go(id, t, 0.01, json!({"o":1}));
    }
    s.say(0.2, format!("{} = {} · {} + {}", n(address), n(page), n(size), n(rest)));
    s.say(1.2, format!("{} → {}", n(page), n(frame)));
    s.say(2.2, format!("{} · {} + {} = {}", n(frame), n(size), n(rest), n(frame * size + rest)));
    for x in [address, size, page, rest, frame, frame * size, page * size, frame * size + rest] {
        s.know(x);
    }
    s.last = 3;
    Ok(s)
}

fn gates(v: &Rows) -> Made {
    let bits = list(v, "values, the two inputs,", 2, 2)?;
    if bits.iter().any(|b| *b != 0. && *b != 1.) {
        return Err("the two inputs are 0 or 1, such as [[1, 0]]".into());
    }
    let (a, b) = (bits[0] == 1., bits[1] == 1.);
    let all = [("AND", a && b), ("OR", a || b), ("XOR", a != b), ("NAND", !(a && b))];
    let mut s = Scene::new(20., 26.);
    s.know(0.);
    s.know(1.);
    for (i, (name, out)) in all.iter().enumerate() {
        let (t, y) = (i as f64, mid(i, 4) * 1.75);
        let gate = s.cube([0., y, 0.], [1.7, 1.1, 0.8], "paper", name);
        for (k, bit) in [a, b].iter().enumerate() {
            let z = 0.4 - mid(k, 2) * 0.52;
            let id = s.rod([-3., y, z], [-0.9, y, z], 0.07, "steel", true);
            s.color(id, t + 0.4, if *bit { "gold" } else { "ink" });
            s.ball([-3.3, y, z], 0.25, if *bit { "gold" } else { "paper" }, if *bit { "1" } else { "0" });
        }
        s.color(gate, t + 0.6, "violet");
        let wire = s.rod([0.85, y, 0.4], [2.7, y, 0.4], 0.07, "steel", true);
        s.color(wire, t + 0.75, if *out { "gold" } else { "ink" });
        let lamp = s.ball([3.2, y, 0.4], 0.4, "paper", "");
        s.go(lamp, t + 0.95, 0.15, json!({"c":if *out { "gold" } else { "steel" },"t":if *out { "1" } else { "0" }}));
        s.say(t + 0.3, format!("{} {name} {} = {}", a as u8, b as u8, *out as u8));
    }
    s.last = 4;
    Ok(s)
}

/// What every method accepts, for the tests and the library page.
pub fn samples() -> BTreeMap<&'static str, (Vec<Vec<f64>>, Vec<Vec<f64>>, Vec<&'static str>)> {
    let row = |v: &[f64]| vec![v.to_vec()];
    let square = vec![vec![1., 2., 0., 1., 3.], vec![0., 1., 3., 1., 0.], vec![2., 1., 0., 2., 1.], vec![1., 0., 2., 3., 1.], vec![0., 2., 1., 0., 1.]];
    let four = vec![vec![1., 3., 2., 1.], vec![4., 6., 5., 0.], vec![2., 1., 7., 8.], vec![0., 3., 2., 4.]];
    let list = row(&[7., 3., 9., 2., 5., 8.]);
    let roads = vec![vec![1., 2., 4.], vec![1., 3., 1.], vec![3., 2., 2.], vec![2., 4., 5.], vec![3., 4., 8.]];
    let paths = vec![vec![1., 2.], vec![1., 3.], vec![2., 4.], vec![2., 5.], vec![3., 6.]];
    let words = vec!["the", "cat", "sat"];
    BTreeMap::from([
        ("convolution", (square, vec![], vec!["Input", "Filter", "Output"])),
        ("max_pooling", (four.clone(), vec![], vec!["Input", "Output"])),
        ("average_pooling", (four, vec![], vec!["Input", "Output"])),
        ("flatten", (vec![vec![1., 2., 3.], vec![4., 5., 6.]], vec![], vec!["Matrix", "Vector"])),
        ("matrix_multiply", (vec![vec![1., 2.], vec![3., 4.]], vec![vec![5., 6.], vec![7., 8.]], vec!["A", "B", "A · B"])),
        ("dense_layer", (row(&[1., 2., 3.]), vec![vec![0.5, -1., 1.], vec![1., 0., -0.5]], vec!["Inputs", "Weights", "Outputs"])),
        ("neural_network", (row(&[3., 5., 5., 2.]), vec![], vec!["Input", "Hidden", "Hidden", "Output"])),
        ("backpropagation", (row(&[3., 4., 2.]), vec![], vec!["Input", "Hidden", "Output"])),
        ("relu", (row(&[-3., 2., -1., 4., 0.5]), vec![], vec!["Before", "After"])),
        ("sigmoid", (row(&[-3., -1., 0., 1., 3.]), vec![], vec!["Before", "After"])),
        ("tanh", (row(&[-3., -1., 0., 1., 3.]), vec![], vec!["Before", "After"])),
        ("dropout", (row(&[1., 2., 3., 4., 5., 6.]), row(&[0.5]), vec!["Before", "After"])),
        ("softmax", (row(&[2., 1., 0.1]), vec![], vec!["Scores", "e^x", "Chances"])),
        ("layer_norm", (row(&[2., 4., 4., 6.]), vec![], vec!["Values", "Centered", "Normalized"])),
        ("attention", (vec![vec![2., 1., 0.], vec![1., 3., 1.], vec![0., 2., 2.]], vec![], words.clone())),
        ("embedding_lookup", (vec![vec![0.1, 0.9, 0.3], vec![0.8, 0.2, 0.5], vec![0.4, 0.4, 0.7]], row(&[1., 0.]), words)),
        ("vector_space", (vec![vec![3., 1., 2.], vec![2.8, 1.4, 2.2], vec![-1., 3., 0.5]], vec![], vec!["cat", "dog", "car"])),
        ("recurrent_network", (row(&[1., 0., 2.]), row(&[1., 0.5]), vec!["Input", "Memory"])),
        ("gradient_descent", (row(&[4., 3.]), row(&[0.15]), vec![])),
        ("k_means", (vec![vec![1., 1.], vec![1.5, 2.], vec![2., 1.2], vec![8., 8.], vec![9., 7.5], vec![8.5, 9.]], row(&[2.]), vec![])),
        ("bubble_sort", (list.clone(), vec![], vec![])),
        ("selection_sort", (list.clone(), vec![], vec![])),
        ("insertion_sort", (list.clone(), vec![], vec![])),
        ("merge_sort", (list.clone(), vec![], vec![])),
        ("quick_sort", (list.clone(), vec![], vec![])),
        ("linear_search", (list.clone(), row(&[5.]), vec![])),
        ("binary_search", (row(&[1., 3., 4., 7., 9., 12., 15.]), row(&[12.]), vec![])),
        ("stack", (row(&[5., 8., 3., 6.]), row(&[2.]), vec![])),
        ("queue", (row(&[5., 8., 3., 6.]), row(&[2.]), vec![])),
        ("linked_list", (row(&[4., 7., 2., 8.]), row(&[9., 2.]), vec![])),
        ("hash_table", (row(&[17., 22., 8., 42., 5.]), row(&[5.]), vec![])),
        ("binary_search_tree", (row(&[8., 3., 10., 1., 6., 14., 4.]), vec![], vec![])),
        ("heap", (row(&[9., 5., 7., 2., 6., 1.]), vec![], vec![])),
        ("breadth_first_search", (paths.clone(), row(&[1.]), vec![])),
        ("depth_first_search", (paths, row(&[1.]), vec![])),
        ("shortest_path", (roads, row(&[1., 4.]), vec![])),
        ("binary_number", (row(&[13.]), vec![], vec![])),
        ("recursion", (row(&[4.]), vec![], vec![])),
        ("lru_cache", (row(&[1., 2., 3., 1., 4., 2.]), row(&[3.]), vec![])),
        ("round_robin", (row(&[5., 3., 4.]), row(&[2.]), vec!["A", "B", "C"])),
        ("virtual_memory", (row(&[3., 0., 5., 2.]), row(&[100., 230.]), vec!["Pages", "Page table", "Frames"])),
        ("two_pointers", (row(&[1., 3., 4., 6., 9.]), row(&[10.]), vec![])),
        ("logic_gates", (row(&[1., 0.]), vec![], vec![])),
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn play(method: &str) -> (Scene, Value) {
        let all = samples();
        let (v, w, l) = &all[method];
        let s = run(method, v, w, &l.iter().map(|x| x.to_string()).collect::<Vec<_>>()).unwrap_or_else(|e| panic!("{method}: {e}"));
        let j = s.json();
        (s, j)
    }
    /// Where and what an element is once everything has happened.
    fn end(j: &Value) -> Vec<Value> {
        j["els"].as_array().unwrap().iter().map(|el| {
            let mut now = el.clone();
            for change in el["a"].as_array().into_iter().flatten() {
                for (k, v) in change[2].as_object().unwrap() {
                    now[k] = v.clone();
                }
            }
            now
        }).collect()
    }
    fn texts(j: &Value, c: &str) -> Vec<String> {
        end(j).iter().filter(|e| e["c"] == c && e["o"] != json!(0)).map(|e| e["t"].as_str().unwrap_or("").to_owned()).collect()
    }
    fn notes(j: &Value) -> Vec<String> {
        j["notes"].as_array().unwrap().iter().map(|x| x[1].as_str().unwrap().to_owned()).collect()
    }

    /// The drawing tests play the same samples. After a change here:
    /// cargo run --example samples > ../Tests/fixtures/simulations.json
    #[test]
    fn the_drawing_tests_use_these_samples() {
        let saved: Value = serde_json::from_str(include_str!("../../Tests/fixtures/simulations.json")).unwrap();
        assert_eq!(saved, json!(samples()));
    }

    #[test]
    fn every_method_has_a_sample_and_a_finite_scene_that_ends() {
        let all = samples();
        assert_eq!(all.len(), METHODS.len());
        for m in METHODS {
            assert!(all.contains_key(m), "{m}");
            let (s, j) = play(m);
            assert!(s.last > 0 && s.last <= 30, "{m} {}", s.last);
            let els = j["els"].as_array().unwrap();
            assert!(els.len() < 400, "{m} has {} parts", els.len());
            for el in els {
                let mut before = 0.;
                for change in el["a"].as_array().into_iter().flatten() {
                    let t = change[0].as_f64().unwrap();
                    assert!(t >= before, "{m} goes back in time");
                    before = t;
                }
                assert!(!el.to_string().contains("null"), "{m} {el}");
            }
            assert!(serde_json::to_string(&j).unwrap().len() < 120_000, "{m} is too large");
        }
    }

    #[test]
    fn layers_calculate_what_a_library_would() {
        // The expected numbers come from NumPy.
        assert_eq!(texts(&play("convolution").1, "mint"), ["0", "0", "−1", "−2", "−4", "3", "0", "−2", "0"]);
        assert_eq!(texts(&play("max_pooling").1, "mint"), ["6", "5", "3", "8"]);
        assert_eq!(texts(&play("average_pooling").1, "mint"), ["3.5", "2", "1.5", "5.25"]);
        assert_eq!(texts(&play("matrix_multiply").1, "mint"), ["19", "22", "43", "50"]);
        assert_eq!(texts(&play("dense_layer").1, "mint"), ["1.5", "−0.5"]);
        assert_eq!(texts(&play("softmax").1, "mint"), ["0.66", "0.24", "0.1"]);
        assert_eq!(texts(&play("layer_norm").1, "mint"), ["−1.41", "0", "0", "1.41"]);
        assert_eq!(texts(&play("sigmoid").1, "mint"), ["0.05", "0.27", "0.5", "0.73", "0.95"]);
        let relu: Vec<String> = end(&play("relu").1).iter().filter(|e| e["k"] == "box").skip(1).step_by(2).map(|e| e["t"].as_str().unwrap().to_owned()).collect();
        assert_eq!(relu, ["0", "2", "0", "4", "0.5"]);
        let j = play("dropout").1;
        assert_eq!((texts(&j, "mint").len(), texts(&j, "steel").len()), (3, 3));
        assert_eq!(texts(&play("recurrent_network").1, "violet"), ["0.76", "0.36", "0.97"]);
        assert!(notes(&play("vector_space").1).contains(&"cos(cat, dog) = 0.99".to_owned()));
    }

    #[test]
    fn descent_shrinks_or_overshoots_as_the_rate_says() {
        let go = |rate: f64| run("gradient_descent", &[vec![4.]], &[vec![rate]], &[]).unwrap();
        assert!(notes(&go(0.1).json()).contains(&"4 − 0.1 · 8 = 3.2   (w² = 10.24)".to_owned()));
        assert!(notes(&go(1.1).json()).contains(&"4 − 1.1 · 8 = −4.8   (w² = 23.04)".to_owned()));
        assert!(run("gradient_descent", &[vec![0.]], &[], &[]).is_err());
        // The loss is on the board as well, because the voice talks about it.
        let five = run("gradient_descent", &[vec![5.]], &[vec![0.1]], &[]).unwrap();
        assert_eq!(five.results(1., 2.), [3.2, 10.24]);
        assert!(five.told(1.).contains(&16.));
    }

    #[test]
    fn attention_rows_add_up_to_one() {
        let (_, j) = play("attention");
        let all = end(&j);
        let cells: Vec<f64> = all.iter().filter(|e| e["k"] == "box").map(|e| e["t"].as_str().unwrap().parse().unwrap()).collect();
        for row in cells.chunks(3) {
            assert!((row.iter().sum::<f64>() - 1.).abs() < 0.02, "{row:?}");
        }
        assert_eq!(cells[0], 0.67);
        let words: Vec<String> = ["Query", "Key", "Value"].map(String::from).into();
        let same = [vec![1., 0., 0.], vec![0., 1., 0.], vec![0., 0., 1.]];
        assert!(run("attention", &same, &[], &words).err().unwrap().contains("words of the sentence"));
        assert!(run("attention", &same, &[], &["the".into(), "dog".into(), "barked".into()]).err().unwrap().contains("only at itself"));
        // Weights that already add up to 1 are kept as they are.
        let s = run("attention", &[vec![0.7, 0.3], vec![0.2, 0.8]], &[], &["a".into(), "b".into()]).unwrap();
        assert!(notes(&s.json())[0].contains("a 0.7 · b 0.3"));
    }

    #[test]
    fn every_sort_ends_in_order_for_many_lists() {
        let mut seed = 7u64;
        let mut next = || { seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (seed >> 33) as f64 % 20. - 5. };
        for method in ["bubble_sort", "selection_sort", "insertion_sort", "merge_sort", "quick_sort"] {
            for len in 2..=10 {
                for _ in 0..12 {
                    let v: Vec<f64> = (0..len).map(|_| next()).collect();
                    let j = run(method, &[v.clone()], &[], &[]).unwrap().json();
                    let mut bars: Vec<(f64, f64, f64)> = end(&j).iter().map(|e| (e["p"][0].as_f64().unwrap(), e["p"][1].as_f64().unwrap(), e["t"].as_str().unwrap().replace('−', "-").parse().unwrap())).collect();
                    assert!(end(&j).iter().all(|e| e["c"] == "mint"), "{method} {v:?} leaves one unmarked");
                    assert!(bars.iter().all(|b| b.1 == 0.), "{method} {v:?} leaves one outside");
                    bars.sort_by(|a, b| a.0.total_cmp(&b.0));
                    let got: Vec<f64> = bars.iter().map(|b| b.2).collect();
                    let mut want = v.clone();
                    want.sort_by(f64::total_cmp);
                    assert_eq!(got, want, "{method} {v:?}");
                }
            }
        }
    }

    #[test]
    fn searches_and_structures_give_known_answers() {
        assert_eq!(notes(&play("binary_search").1), ["7 < 12", "12 = 12"]);
        assert_eq!(play("linear_search").0.last, 5);
        assert_eq!(run("binary_search", &[vec![9., 1., 5.]], &[vec![4.]], &[]).unwrap().last, 2);
        assert_eq!(notes(&play("stack").1).last().unwrap(), "3 ← [5, 8]");
        assert_eq!(notes(&play("queue").1).last().unwrap(), "8 ← [3, 6]");
        assert_eq!(notes(&play("linked_list").1).last().unwrap(), "4 → 7 → 9 → 2 → 8");
        assert_eq!(notes(&play("hash_table").1)[3], "42 mod 5 = 2");
        assert_eq!(notes(&play("breadth_first_search").1).last().unwrap(), "1 → 2 → 3 → 4 → 5 → 6   []");
        assert_eq!(notes(&play("depth_first_search").1).last().unwrap(), "1 → 2 → 4 → 5 → 3 → 6   []");
        assert_eq!(notes(&play("shortest_path").1).last().unwrap(), "1 → 3 → 2 → 4 = 8");
        assert_eq!(notes(&play("binary_number").1).last().unwrap(), "8 + 4 + 1 = 13");
        assert_eq!(notes(&play("recursion").1).last().unwrap(), "f(4) = 4 · 6 = 24");
        assert_eq!(notes(&play("lru_cache").1), ["1 ✗   [1]", "2 ✗   [2, 1]", "3 ✗   [3, 2, 1]", "1 ✓   [1, 3, 2]", "4 ✗   [4, 1, 3]", "2 ✗   [2, 4, 1]"]);
        assert_eq!(notes(&play("round_robin").1).last().unwrap(), "A: 1 − 1 = 0");
        assert_eq!(notes(&play("virtual_memory").1), ["230 = 2 · 100 + 30", "2 → 5", "5 · 100 + 30 = 530"]);
        assert_eq!(notes(&play("two_pointers").1), ["1 + 9 = 10"]);
        assert_eq!(notes(&play("logic_gates").1), ["1 AND 0 = 0", "1 OR 0 = 1", "1 XOR 0 = 1", "1 NAND 0 = 1"]);
    }

    #[test]
    fn a_heap_keeps_the_smallest_on_top() {
        let (_, j) = play("heap");
        let all = end(&j);
        let mut balls: Vec<(f64, f64, f64)> = all.iter().filter(|e| e["k"] == "ball").map(|e| (e["p"][2].as_f64().unwrap(), e["p"][0].as_f64().unwrap(), e["t"].as_str().unwrap().parse().unwrap())).collect();
        balls.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.total_cmp(&b.1)));
        for i in 1..balls.len() {
            assert!(balls[(i - 1) / 2].2 <= balls[i].2, "{balls:?}");
        }
        assert_eq!(texts(&j, "mint"), ["1"]);
    }

    #[test]
    fn a_large_layer_keeps_its_real_size() {
        let j = run("neural_network", &[vec![784., 128., 10.]], &[], &[]).unwrap().json();
        let sizes: Vec<&str> = j["els"].as_array().unwrap().iter().filter(|e| e["k"] == "tag").map(|e| e["t"].as_str().unwrap()).collect();
        assert_eq!(sizes, ["784", "128", "10"]);
        // The player refuses more than 600 parts.
        let most = run("backpropagation", &[vec![1000.; 6]], &[], &["a", "b", "c", "d", "e", "f"].map(String::from)).unwrap().json();
        assert!(most["els"].as_array().unwrap().len() <= 600);
        assert!(run("neural_network", &[vec![3., 0.]], &[], &[]).is_err());
    }

    #[test]
    fn bad_input_is_explained() {
        for (m, v, w) in [("convolution", vec![vec![1.]], vec![]), ("matrix_multiply", vec![vec![1., 2.]], vec![vec![1., 2.]]),
            ("max_pooling", vec![vec![1., 2., 3.]; 3], vec![]), ("binary_search", vec![vec![1., 2.]], vec![]),
            ("shortest_path", vec![vec![1., 2., 1.], vec![3., 4., 1.]], vec![vec![1., 4.]]), ("binary_number", vec![vec![300.]], vec![]),
            ("attention", vec![vec![1., 2.]; 2], vec![]), ("relu", vec![vec![f64::MAX]], vec![]), ("nothing", vec![vec![1.]], vec![])] {
            assert!(run(m, &v, &w, &[]).is_err(), "{m}");
        }
    }
}
