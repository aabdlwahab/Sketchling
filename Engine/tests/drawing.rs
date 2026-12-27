use serde_json::{Value, json};
use sketchling_engine::drawing::{LIMIT, compile};

fn request(name: &str) -> Value {
    let file = std::fs::read(format!("../Drawing/examples/{name}.json")).unwrap();
    serde_json::from_slice::<Value>(&file).unwrap()["request"].take()
}
fn run(v: &Value) -> anyhow::Result<Value> {
    compile(&serde_json::to_vec(v)?)
}

#[test]
fn all_saved_requests_compile_deterministically() {
    for id in ["area", "session", "hiding", "answer", "objects", "pump", "gears", "pulley", "lever"] {
        let r = request(id);
        let u = run(&r).unwrap();
        assert_eq!(u, run(&r).unwrap());
        assert!(u["answer"].is_string());
        if id == "answer" {
            assert!(u.get("drawing").is_none());
        } else {
            assert_eq!(u["drawing"]["version"], "drawing.v1");
        }
    }
}
#[test]
fn supports_one_still_view_or_multiple_linked_views() {
    let mut r = json!({"composition":"square-copies@1","show":["equation"],"scale":3,"side":{"value":1.23,"unit":"ft"},"cues":[]});
    let u = run(&r).unwrap();
    assert_eq!(u["drawing"]["events"], json!([]));
    assert_eq!(u["drawing"]["subject"][2]["unit"], "ft²");
    r["cues"] = json!(["grow"]);
    r["show"] = json!(["table", "square", "plot"]);
    assert_eq!(run(&r).unwrap()["drawing"]["events"][0]["to"], 3.69);
}
#[test]
fn denies_untrusted_input() {
    for (k, v) in [
        ("markup", json!("<script>")),
        ("side", json!({"value":1,"unit":"s"})),
        ("scale", json!(7)),
        ("scale", json!(2.5)),
        ("show", json!(["plot", "plot"])),
        ("show", json!(["picture"])),
        ("cues", json!(["tiles"])),
    ] {
        let mut r = request("area");
        r[k] = v;
        assert!(run(&r).is_err(), "{k}");
    }
    assert!(compile(&vec![b' '; LIMIT + 1]).is_err());
    let mut r = request("session");
    r["sessionId"] = json!("<img>");
    assert!(run(&r).is_err());
    for id in ["answer", "session"] {
        let mut r = request(id);
        r["source"]["quote"] = json!("not in this source");
        assert!(run(&r).is_err());
    }
}
#[test]
fn invalid_effects_fail_before_playback() {
    for fx in [
        json!({"event":"missing","sound":"tap"}),
        json!({"event":"grow","sound":"https://example.com"}),
        json!({"event":"grow","sound":"tap","gain":1.1}),
        json!({"event":"tiles","sound":"tap","when":"end"}),
        json!({"event":"grow","sound":"tap","when":"during"}),
        json!({"event":"tiles","sound":"tap","when":"start"}),
    ] {
        let mut r = request("area");
        r["effects"].as_array_mut().unwrap().push(fx);
        assert!(run(&r).is_err());
    }
}
#[test]
fn odds_are_independent_of_observation() {
    let mut r = request("hiding");
    r["sofaPercent"] = json!(85);
    let u = run(&r).unwrap();
    assert_eq!(u["drawing"]["subject"][0]["observed"], "table");
    assert_eq!(u["drawing"]["subject"][2]["value"], 15);
    r["sofaPercent"] = json!(100);
    assert!(run(&r).is_err());
}
