use serde_json::{Value, json};
use sketchling_engine::{assets, board, drawing};

fn room() -> Value {
    serde_json::from_str::<Value>(include_str!("../../Drawing/examples/objects.json")).unwrap()["request"].take()
}

fn run(request: &Value) -> anyhow::Result<Value> {
    drawing::compile(&serde_json::to_vec(request)?)
}

#[test]
fn local_aliases_win_before_requesting_external_art() {
    let mut request = room();
    let items = &mut request["views"][0]["items"];
    items[0]["asset"] = json!("كنبة");
    items[3]["asset"] = json!("custom");
    items[3]["label"] = json!("Houseplant");
    items[4]["asset"] = json!("sleeping cat");
    let output = run(&request).unwrap();
    let items = &output["drawing"]["views"][0]["items"];
    assert_eq!(items[0]["asset"], "sofa");
    assert_eq!(items[3]["asset"], "plant");
    assert_eq!(items[4]["asset"], "cat.curled");
    assert_eq!(items[4]["version"], 1);
    assert_eq!(items[4]["at"], "desk.under");
    assert_eq!(output["drawing"]["subject"].as_array().unwrap().len(), 5);
}

#[test]
fn spoken_cue_finds_an_arabic_noun_with_a_joined_conjunction() {
    let mut request = room();
    request["steps"][0] = json!({"say":"بص هنا والكنبة جنب الترابيزة.","do":[
        {"on":"الكنبة","op":"show","what":"couch"},
        {"on":"الترابيزة","op":"show","what":"desk"}
    ]});
    assert_eq!(
        run(&request).unwrap()["drawing"]["events"][0]["at"],
        json!([0, 2])
    );
    // One cue that is not in the sentence only costs a moment of timing. When most
    // are wrong, the changes probably belong to another sentence.
    request["steps"][0]["do"][0]["on"] = json!("القطة");
    assert_eq!(run(&request).unwrap()["drawing"]["events"][0]["at"], json!([0, 0]));
    for step in request["steps"].as_array_mut().unwrap() {
        for change in step["do"].as_array_mut().unwrap() {
            change["on"] = json!("القطار");
        }
    }
    assert!(run(&request).unwrap_err().to_string().contains("must copy words"));
}

#[test]
fn picture_capability_governs_both_schema_and_live_compilation() {
    let mut ctx = board::Context {
        depth: "detailed".into(),
        ..Default::default()
    };
    let error = board::compile(room(), Some(&ctx), false)
        .unwrap_err()
        .join(" ");
    assert!(error.contains("pictures are not available"));
    ctx.pictures = true;
    board::compile(room(), Some(&ctx), false).unwrap();
    let mut ungrounded = room();
    ungrounded["views"][0]["items"][4]["label"] = json!("Cat weighing 872 kg");
    assert!(board::compile(ungrounded, Some(&ctx), false).is_err());
    let schema = board::form("detailed", true);
    let views = schema["properties"]["views"]["items"]["anyOf"]
        .as_array()
        .unwrap();
    let picture = views
        .iter()
        .find(|v| v["properties"]["kind"]["enum"][0] == "picture")
        .unwrap();
    let item = &picture["properties"]["items"]["items"];
    assert_eq!(item["properties"]["asset"]["enum"], json!(assets::names()));
    assert_eq!(item["additionalProperties"], false);
    assert!(
        !board::form("detailed", false)
            .to_string()
            .contains("cat.curled")
    );
}

#[test]
fn reject_unknown_or_unsafe_objects_and_impossible_placements() {
    for (index, key, value) in [
        (3, "at", "desk.under"),
        (1, "at", "desk.top"),
        (3, "at", "sofa.top"),
        (3, "at", "desk.left"),
        (3, "at", "fern.top"),
        (3, "asset", "missing.artwork"),
        (3, "asset", "<script>"),
        (3, "svg", "<svg/>"),
        (4, "label", "<img>"),
        (4, "id", "desk"),
        (4, "id", "x.y"),
        (4, "drive", "desk"),
    ] {
        let mut r = room();
        r["views"][0]["items"][index][key] = json!(value);
        assert!(run(&r).is_err(), "{index} {key} {value}");
    }
    let mut r = room();
    r["views"][0]["items"][3]["at"] = json!("floor");
    r["views"][0]["items"][4]["at"] = json!("floor");
    assert!(run(&r).is_err());
}

#[test]
fn motion_needs_a_joint_and_a_real_input() {
    let mut pump = serde_json::from_str::<Value>(include_str!("../../Tests/fixtures/legacy-pump.json"))
        .unwrap()["request"]
        .take();
    let output = run(&pump).unwrap();
    let input = output["drawing"]["subject"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == "travel")
        .unwrap();
    assert_eq!(input["explore"], true);
    assert_eq!(input["range"], json!([0.0, 100.0]));
    pump["views"][0]["items"][0]["asset"] = json!("bulb");
    assert!(run(&pump).is_err());
    pump["views"][0]["items"][0]["asset"] = json!("pump");
    pump["views"][0]["items"][0]["drive"] = json!("missing");
    assert!(run(&pump).is_err());
}

#[test]
fn one_custom_object_requires_an_independent_fallback() {
    let mut r = room();
    r["views"][0]["items"][3] =
        json!({"id":"fern","asset":"custom","at":"desk.top","label":"Brass telescope"});
    assert_eq!(
        run(&r).unwrap()["drawing"]["views"][0]["items"][3]["asset"],
        "custom"
    );
    r["views"][0]["items"][4]["asset"] = json!("custom");
    assert!(run(&r).is_err());
    let mut only = json!({"composition":"board@1","title":"Telescope","answer":"A tube on a stand.",
        "views":[{"id":"scene","kind":"picture","idea":"Telescope on a tripod","items":[
            {"id":"scope","asset":"custom","label":"Brass telescope"}]}],
        "steps":[{"say":"Look at the telescope.","do":[{"op":"show","what":"scope","on":"telescope"}]}]});
    let error = run(&only).unwrap_err().to_string();
    assert!(error.contains("nothing to draw"), "{error}");
    only["views"].as_array_mut().unwrap().push(
        json!({"id":"parts","kind":"table","head":["Part","Role"],"rows":[["Tripod","Support"]]}),
    );
    run(&only).unwrap();
}
