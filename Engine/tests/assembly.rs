use serde_json::{Value, json};
use sketchling_engine::{board, drawing};

fn example(name: &str) -> Value {
    let f = std::fs::read(format!("../Drawing/examples/{name}.json")).unwrap();
    serde_json::from_slice::<Value>(&f).unwrap()["request"].take()
}
fn run(r: &Value) -> anyhow::Result<Value> {
    drawing::compile(&serde_json::to_vec(r)?)
}

#[test]
fn teachers_can_describe_an_assembly_only_when_available() {
    let ctx = board::Context::default();
    assert!(board::compile(example("gears"), Some(&ctx), false).is_err());
    let schema = board::form("quick", true).to_string();
    assert!(schema.contains("\"assembly\"") && schema.contains("\"draw\""));
    let plain = board::form("quick", false).to_string();
    assert!(!plain.contains("\"assembly\"") && plain.contains("\"draw\""));
    let mut r = example("pulley");
    r["views"]
        .as_array_mut()
        .unwrap()
        .push(example("objects")["views"][0].clone());
    assert!(run(&r).is_err());
}

#[test]
fn invalid_topology_and_out_of_range_motions_are_rejected() {
    for (name, i, key, value) in [
        ("pump", 0, "parent", json!("piston")),
        ("pump", 1, "id", json!("rod")),
        ("pump", 2, "onload", json!("x")),
        ("pump", 2, "shape", json!("svg")),
        ("pump", 2, "label", json!("<g>")),
        ("pump", 2, "travel", json!(2000)),
        ("pump", 2, "color", json!("url(x)")),
        ("pump", 2, "joint", json!("mesh")),
        ("gears", 0, "w", json!(55)),
        ("gears", 1, "w", json!(10.5)),
        ("gears", 1, "parent", json!("")),
        ("gears", 0, "shape", json!("disc")),
        ("pulley", 0, "joint", json!("fixed")),
        ("pulley", 2, "joint", json!("left")),
        ("pulley", 2, "joint", json!("fixed")),
        ("pulley", 1, "shape", json!("bar")),
        ("lever", 2, "joint", json!("flow")),
        ("lever", 2, "joint", json!("split")),
        ("lever", 2, "joint", json!("scale")),
        ("lever", 2, "joint", json!("trace")),
    ] {
        let mut r = example(name);
        r["views"][0]["parts"][i][key] = value;
        assert!(run(&r).is_err(), "{name} {i} {key}");
    }
    let mut r = example("lever");
    r["views"][0]["drive"] = json!("missing");
    assert!(run(&r).is_err());
    let mut r = example("gears");
    r["steps"][2]["do"][0]["to"] = json!(0);
    r["steps"][4]["do"][0]["to"] = json!(0);
    assert!(run(&r).is_err());
}

#[test]
fn detached_marker_is_repaired_without_moving_the_rest() {
    let mut r = example("lever");
    let clean = run(&r).unwrap();
    assert_eq!(clean["drawing"]["views"][0]["adjustments"], json!([]));
    r["views"][0]["parts"][3]["x"] = json!(300);
    let unit = run(&r).unwrap();
    let view = &unit["drawing"]["views"][0];
    assert_eq!(view["parts"][3]["x"], 150.0);
    assert_eq!(view["adjustments"][0]["part"], "long");
    assert_eq!(view["parts"][2], clean["drawing"]["views"][0]["parts"][2]);
}

#[test]
fn only_parts_can_be_drawn_and_each_stroke_gets_one_sound() {
    let mut r = example("gears");
    let u = run(&r).unwrap();
    let d = &u["drawing"];
    let event = d["events"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["op"] == "draw")
        .unwrap();
    assert_eq!(
        d["effects"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|e| e["event"] == event["id"] && e["when"] == "during")
            .count(),
        1
    );
    r["steps"][1]["do"][0]["what"] = json!("travel");
    assert!(run(&r).is_err());
}

#[test]
fn arm_is_turned_to_meet_its_axle_and_a_stroke_starts_at_rest() {
    let part = |id: &str, shape: &str, joint: &str, parent: &str, y: f64, w: f64, h: f64, travel: f64| {
        json!({"id":id,"label":id,"shape":shape,"color":"blue","joint":joint,"parent":parent,"x":0,"y":y,"w":w,"h":h,"travel":travel})
    };
    let r = json!({"composition":"board@1","title":"Wiper","answer":"It sweeps.",
        "numbers":[{"id":"sweep","label":"Sweep","unit":"°","is":"example","value":110}],
        "views":[{"kind":"assembly","id":"m","drive":"sweep","parts":[
            part("motor","disc","rotate","",0.,14.,14.,110.), part("arm","bar","fixed","motor",-60.,120.,8.,0.)]}],
        "steps":[{"say":"The arm sweeps.","do":[{"op":"set","what":"sweep","to":110,"on":"sweeps"}]}]});
    let unit = run(&r).unwrap();
    let arm = &unit["drawing"]["views"][0]["parts"][1];
    assert_eq!((arm["w"].as_f64(), arm["h"].as_f64()), (Some(8.), Some(120.)));
    assert_eq!(unit["drawing"]["subject"].as_array().unwrap().iter().find(|n| n["id"] == "sweep").unwrap()["range"], json!([0., 110.]));
    // A horizontal arm that already meets its axle is left alone.
    let mut flat = r.clone();
    flat["views"][0]["parts"][1]["y"] = json!(0);
    flat["views"][0]["parts"][1]["x"] = json!(60);
    assert_eq!(run(&flat).unwrap()["drawing"]["views"][0]["parts"][1]["w"], json!(120.));
}

#[test]
fn a_part_is_drawn_before_the_voice_points_at_it() {
    let mut r = example("gears");
    r["steps"] = json!([
        {"say":"Here is the driver.","do":[{"op":"draw","what":"driver","on":"driver"}]},
        {"say":"Look at the driven gear now.","do":[
            {"op":"focus","what":"driven","on":"Look"},{"op":"draw","what":"driven","on":"driven gear"},
            {"op":"set","what":"travel","to":360,"on":"now"}]}]);
    let parts = r["views"][0]["parts"].as_array().unwrap();
    let (first, second) = (parts[0]["id"].clone(), parts[1]["id"].clone());
    let drive = r["views"][0]["drive"].clone();
    r["steps"][0]["do"][0]["what"] = first;
    r["steps"][1]["do"][0]["what"] = second.clone();
    r["steps"][1]["do"][1]["what"] = second.clone();
    r["steps"][1]["do"][2]["what"] = drive;
    let unit = run(&r).unwrap();
    let ops: Vec<_> = unit["drawing"]["events"].as_array().unwrap().iter()
        .filter(|e| e["target"] == second)
        .map(|e| (e["op"].as_str().unwrap().to_owned(), e["at"].clone()))
        .collect();
    assert_eq!(ops, [("draw".to_owned(), json!([1, 0])), ("focus".to_owned(), json!([1, 0]))]);
}

#[test]
fn an_arm_measured_from_its_axle_starts_there() {
    let part = |id: &str, shape: &str, joint: &str, parent: &str, y: f64, w: f64, h: f64, travel: f64| {
        json!({"id":id,"label":id,"shape":shape,"color":"blue","joint":joint,"parent":parent,"x":0,"y":y,"w":w,"h":h,"travel":travel})
    };
    let build = |arm: f64, mid: f64, tip: f64| {
        let r = json!({"composition":"board@1","title":"Wiper","answer":"It sweeps.",
            "numbers":[{"id":"sweep","label":"Sweep","unit":"°","is":"example","value":0}],
            "views":[{"kind":"assembly","id":"m","drive":"sweep","parts":[
                part("motor","disc","rotate","",0.,14.,14.,110.), part("arm","bar","fixed","motor",arm,10.,120.,0.),
                part("mid","disc","fixed","arm",mid,10.,10.,0.), part("tip","disc","fixed","arm",tip,10.,10.,0.)]}],
            "steps":[{"say":"The arm sweeps.","do":[{"op":"set","what":"sweep","to":110,"on":"sweeps"}]}]});
        let unit = run(&r).unwrap();
        let parts = unit["drawing"]["views"][0]["parts"].as_array().unwrap().clone();
        [1, 2, 3].map(|i| parts[i]["y"].as_f64().unwrap())
    };
    assert_eq!(build(0., -60., -120.), [-60., 0., -60.]);
    // Correct arms and a bar that really turns around its middle stay as they are.
    assert_eq!(build(-60., 0., -60.), [-60., 0., -60.]);
    assert_eq!(build(0., 30., -60.), [0., 30., -60.]);
}

#[test]
fn a_cut_sentence_and_a_map_of_the_same_parts_are_sent_back() {
    let clean = example("gears");
    assert!(run(&clean).is_ok());
    let mut cut = clean.clone();
    let last = cut["steps"].as_array().unwrap().len() - 1;
    let say = cut["steps"][last]["say"].as_str().unwrap().trim_end_matches(['.', '!', '?']).to_owned();
    cut["steps"][last]["say"] = json!(say);
    assert!(run(&cut).unwrap_err().to_string().contains("stops in the middle of a sentence"));
    let mut twice = clean.clone();
    twice["things"] = json!([0, 1].map(|i| json!({"id":format!("t{i}"),"label":clean["views"][0]["parts"][i]["label"],"icon":"gear","note":"","side":""})));
    // Cards for exactly the same parts are those parts. A half-repeated map is a question.
    let views = run(&twice).unwrap()["drawing"]["views"].clone();
    assert_eq!(views, run(&clean).unwrap()["drawing"]["views"]);
    twice["things"].as_array_mut().unwrap().push(json!({"id":"crank","label":"A crank","icon":"gear","note":"","side":""}));
    assert!(run(&twice).unwrap_err().to_string().contains("repeats the parts"));
}

#[test]
fn an_arm_held_at_its_end_turns_around_that_end() {
    let part = |id: &str, shape: &str, joint: &str, parent: &str, y: f64, w: f64, h: f64, travel: f64| {
        json!({"id":id,"label":id,"shape":shape,"color":"blue","joint":joint,"parent":parent,"x":0,"y":y,"w":w,"h":h,"travel":travel})
    };
    let joints = |y: f64| {
        let r = json!({"composition":"board@1","title":"Wiper","answer":"It sweeps.",
            "numbers":[{"id":"sweep","label":"Sweep","unit":"°","is":"example","value":0}],
            "views":[{"kind":"assembly","id":"m","drive":"sweep","parts":[
                part("motor","disc","fixed","",0.,16.,16.,0.), part("arm","bar","rotate","motor",y,10.,100.,110.)]}],
            "steps":[{"say":"The arm sweeps.","do":[{"op":"set","what":"sweep","to":110,"on":"sweeps"}]}]});
        let unit = run(&r).unwrap();
        let parts = unit["drawing"]["views"][0]["parts"].as_array().unwrap().clone();
        [0, 1].map(|i| (parts[i]["joint"].as_str().unwrap().to_owned(), parts[i]["travel"].as_f64().unwrap()))
    };
    let turned = [("rotate".to_owned(), 110.), ("fixed".to_owned(), 0.)];
    assert_eq!(joints(-50.), turned);
    // A propeller is held at its middle, so it keeps its own turn.
    assert_eq!(joints(0.), [("fixed".to_owned(), 0.), ("rotate".to_owned(), 110.)]);
}

#[test]
fn a_swing_is_hinged_on_whatever_holds_it() {
    let build = |joint: &str, post: Value, arm: [f64; 5], marks: &[f64]| {
        let part = |id: &str, shape: &str, joint: &str, parent: &str, v: [f64; 5]| {
            json!({"id":id,"label":id,"shape":shape,"color":"blue","joint":joint,"parent":parent,"x":v[0],"y":v[1],"w":v[2],"h":v[3],"travel":v[4]})
        };
        let mut parts = vec![post, part("arm", "bar", joint, "post", arm)];
        for (i, x) in marks.iter().enumerate() {
            parts.push(part(&format!("m{i}"), "disc", "fixed", "arm", [*x, 0., 10., 10., 0.]));
        }
        let r = json!({"composition":"board@1","title":"Arm","answer":"It swings.",
            "numbers":[{"id":"go","label":"Go","unit":"%","is":"example","value":0}],
            "views":[{"kind":"assembly","id":"m","drive":"go","parts":parts}],
            "steps":[{"say":"The arm swings.","do":[{"op":"set","what":"go","to":100,"on":"swings"}]}]});
        run(&r).map(|u| u["drawing"]["views"][0].clone())
    };
    let post = json!({"id":"post","label":"Post","shape":"block","color":"steel","joint":"fixed","parent":"","x":0,"y":0,"w":10,"h":100,"travel":0});
    let axle = json!({"id":"post","label":"Axle","shape":"disc","color":"steel","joint":"rotate","parent":"","x":0,"y":0,"w":16,"h":16,"travel":45});
    let get = |v: &Value, i: usize, k: &str| v["parts"][i][k].as_f64().unwrap();
    // Correct: the right end of a 120 wide arm touches the post.
    let good = build("hingeRightSwingDown", post.clone(), [-60., -40., 120., 10., 45.], &[]).unwrap();
    assert_eq!((get(&good, 1, "x"), good["adjustments"].as_array().unwrap().len()), (-60., 0));
    // On the wrong side, with a signed angle, or written upright.
    let wrong = build("hingeRightSwingDown", post.clone(), [60., -40., 10., 120., -45.], &[]).unwrap();
    assert_eq!(["x", "y", "w", "h", "travel"].map(|k| get(&wrong, 1, k)), [-65., -40., 120., 10., 45.]);
    // Centered on an axle that also turns, with markers measured from that axle.
    let both = build("hingeLeftSwingUp", axle, [0., 0., 120., 10., 45.], &[60., 120.]).unwrap();
    assert_eq!(both["parts"][0]["joint"], "fixed");
    assert_eq!([1, 2, 3].map(|i| get(&both, i, "x")), [60., 0., 60.]);
    assert!(build("hingeLeftSwingUp", post, [60., 0., 120., 10., 300.], &[]).is_err());
}

/// A machine as a teacher writes it: parts, one drive and one step that moves it.
fn machine(numbers: Value, parts: Vec<Value>, to: f64) -> Value {
    json!({"composition":"board@1","title":"Machine","answer":"It moves.","numbers":numbers,
        "views":[{"kind":"assembly","id":"m","drive":"go","parts":parts}],
        "steps":[{"say":"The arm moves.","do":[{"op":"set","what":"go","to":to,"on":"moves"}]}]})
}
fn part(id: &str, shape: &str, joint: &str, parent: &str, v: [f64; 5]) -> Value {
    json!({"id":id,"label":id,"shape":shape,"color":"blue","joint":joint,"parent":parent,"x":v[0],"y":v[1],"w":v[2],"h":v[3],"travel":v[4]})
}
fn go() -> Value {
    json!([{"id":"go","label":"Go","unit":"°","is":"example","value":0}])
}

#[test]
fn an_arm_written_as_rotate_stays_on_a_block_that_holds_its_end() {
    let joint = |hold: Value, arm: [f64; 5]| {
        let view = run(&machine(go(), vec![hold, part("arm", "bar", "rotate", "hold", arm)], 110.)).unwrap()["drawing"]["views"][0].clone();
        (view["parts"][1]["joint"].as_str().unwrap().to_owned(), view["parts"][1]["travel"].as_f64().unwrap())
    };
    let block = || part("hold", "block", "fixed", "", [0., 0., 30., 30., 0.]);
    let to = |name: &str, travel: f64| (name.to_owned(), travel);
    // The four ends, clockwise and back.
    assert_eq!(joint(block(), [0., -55., 10., 110., 110.]), to("hingeBottomSwingRight", 110.));
    assert_eq!(joint(block(), [0., -55., 10., 110., -110.]), to("hingeBottomSwingLeft", 110.));
    assert_eq!(joint(block(), [0., 55., 10., 110., 60.]), to("hingeTopSwingLeft", 60.));
    assert_eq!(joint(block(), [55., 0., 110., 10., -60.]), to("hingeLeftSwingUp", 60.));
    assert_eq!(joint(block(), [-55., 0., 110., 10., 60.]), to("hingeRightSwingUp", 60.));
    // Held at its middle, resting on a support, or going all the way round.
    assert_eq!(joint(block(), [0., 0., 110., 10., 60.]), to("rotate", 60.));
    assert_eq!(joint(block(), [0., -20., 110., 10., 20.]), to("rotate", 20.));
    assert_eq!(joint(block(), [0., -55., 10., 110., 360.]), to("hingeBottomSwingRight", 360.));
}

#[test]
fn a_seesaw_on_its_own_support_keeps_turning_around_the_middle() {
    let parts = vec![part("ground", "block", "fixed", "", [0., 60., 300., 10., 0.]), part("stand", "triangle", "fixed", "ground", [0., -25., 40., 40., 0.]),
        part("board", "bar", "rotate", "ground", [0., -50., 240., 10., 15.])];
    let view = run(&machine(go(), parts, 15.)).unwrap()["drawing"]["views"][0].clone();
    assert_eq!(view["parts"][2]["joint"], "rotate");
}

#[test]
fn several_blades_turn_with_their_shaft() {
    let blade = |id: &str, v: [f64; 5]| part(id, "bar", "rotate", "hub", v);
    let parts = vec![part("tower", "block", "fixed", "", [0., 80., 16., 160., 0.]), part("hub", "disc", "fixed", "tower", [0., -80., 20., 20., 0.]),
        blade("a", [0., -40., 10., 80., 90.]), blade("b", [40., 0., 80., 10., 90.])];
    let view = run(&machine(go(), parts, 90.)).unwrap()["drawing"]["views"][0].clone();
    let joints: Vec<&str> = view["parts"].as_array().unwrap().iter().map(|p| p["joint"].as_str().unwrap()).collect();
    assert_eq!(joints, ["fixed", "rotate", "fixed", "fixed"]);
}

#[test]
fn a_machine_can_be_moved_by_a_number_that_was_not_listed() {
    let arm = |id: &str| vec![part("post", "block", "fixed", "", [0., 0., 10., 100., 0.]), part(id, "bar", "hingeLeftSwingUp", "post", [65., -40., 120., 10., 45.])];
    let number = |r: &Value| {
        let unit = run(r).unwrap();
        let drive = unit["drawing"]["views"][0]["drive"].clone();
        unit["drawing"]["subject"].as_array().unwrap().iter().find(|n| n["id"] == drive).unwrap().clone()
    };
    let n = number(&machine(json!([]), arm("arm"), 45.));
    assert_eq!((n["id"].as_str(), n["unit"].as_str(), &n["initial"], &n["range"]), (Some("go"), Some("°"), &json!(0.), &json!([0., 45.])));
    // The same name for the drive and the arm. Half a turn is not in degrees here.
    let n = number(&machine(json!([]), arm("go"), 100.));
    assert_eq!((n["id"].as_str(), n["unit"].as_str(), &n["range"]), (Some("go_move"), Some(""), &json!([0., 100.])));
    // Nothing says how far it goes, so that is still a question for the teacher.
    assert!(run(&machine(json!([]), arm("arm"), 0.)).unwrap_err().to_string().contains("must be the id of a number"));
}

#[test]
fn a_part_can_be_named_by_its_place() {
    let r = example("pulley");
    let mut numbered = r.clone();
    let view = r["views"][0]["id"].as_str().unwrap().to_owned();
    let ids: Vec<Value> = r["views"][0]["parts"].as_array().unwrap().iter().map(|p| p["id"].clone()).collect();
    let mut changed = 0;
    for step in numbered["steps"].as_array_mut().unwrap() {
        for c in step["do"].as_array_mut().unwrap() {
            if let Some(i) = ids.iter().position(|id| *id == c["what"]) {
                c["what"] = json!(format!("{view}.{}", i + 1));
                changed += 1;
            }
        }
    }
    assert!(changed > 0);
    assert_eq!(run(&numbered).unwrap()["drawing"], run(&r).unwrap()["drawing"]);
    numbered["steps"][0]["do"][0]["what"] = json!(format!("{view}.9"));
    assert!(run(&numbered).is_err());
}

#[test]
fn order_and_rope_ends_are_put_right() {
    let parts = vec![part("tip", "disc", "fixed", "arm", [60., 0., 10., 10., 0.]), part("arm", "bar", "hingeLeftSwingUp", "post", [65., -40., 120., 10., 45.]),
        part("post", "block", "fixed", "", [0., 0., 10., 100., 0.])];
    let view = run(&machine(go(), parts, 45.)).unwrap()["drawing"]["views"][0].clone();
    let ids: Vec<&str> = view["parts"].as_array().unwrap().iter().map(|p| p["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["post", "arm", "tip"]);
    let mut r = example("pulley");
    let good = run(&r).unwrap();
    for p in r["views"][0]["parts"].as_array_mut().unwrap() {
        if p["shape"] == "weight" {
            p["parent"] = json!("");
        }
    }
    assert_eq!(run(&r).unwrap()["drawing"]["views"], good["drawing"]["views"]);
    // Teachers also call the pulley a disc or a wheel, and its weights blocks.
    for (wheel, weight) in [("disc", "weight"), ("wheel", "block")] {
        let mut r = example("pulley");
        for p in r["views"][0]["parts"].as_array_mut().unwrap() {
            p["shape"] = json!(if p["shape"] == "weight" { weight } else { wheel });
        }
        assert_eq!(run(&r).unwrap()["drawing"]["views"][0]["parts"], good["drawing"]["views"][0]["parts"], "{wheel} {weight}");
    }
    // Too high for its stroke, and too wide to pass the other weight.
    r["views"][0]["parts"][1]["y"] = json!(-20);
    r["views"][0]["parts"][2]["w"] = json!(125);
    let unit = run(&r).unwrap();
    let parts = &unit["drawing"]["views"][0]["parts"];
    let n = |i: usize, k: &str| parts[i][k].as_f64().unwrap();
    let rises = if parts[1]["joint"] == "left" { n(0, "travel").max(0.) } else { (-n(0, "travel")).max(0.) };
    assert_eq!((n(1, "y"), n(2, "w")), (n(1, "h") / 2. + 10. + rises, n(0, "w") - 2.));
}
