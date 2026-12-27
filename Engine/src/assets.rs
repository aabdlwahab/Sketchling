//! Compile picture instances against the same manifest the offline player embeds.
//! A host resolves "custom" separately. No teacher can supply paths or markup.
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

fn catalog() -> &'static serde_json::Map<String, Value> {
    static CATALOG: OnceLock<serde_json::Map<String, Value>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../../Drawing/assets/catalog.json"))
            .expect("valid bundled illustration catalog")
    })
}

pub fn names() -> Vec<&'static str> {
    catalog()
        .keys()
        .map(String::as_str)
        .chain(["custom"])
        .collect()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Item {
    pub id: String,
    asset: String,
    pub label: String,
    #[serde(default)]
    at: String,
    #[serde(default)]
    pub drive: String,
}

fn resolve(item: &Item) -> Option<&'static str> {
    let name = item.asset.trim();
    if let Some((id, _)) = catalog().get_key_value(name) {
        return Some(id);
    }
    let query = if name == "custom" {
        item.label.trim()
    } else {
        name
    };
    for (id, spec) in catalog() {
        if id.eq_ignore_ascii_case(query)
            || spec["aliases"]
                .as_array()
                .unwrap()
                .iter()
                .any(|a| a.as_str().unwrap().eq_ignore_ascii_case(query))
        {
            return Some(id);
        }
    }
    (name == "custom").then_some("custom")
}

pub fn compile(
    id: &str,
    idea: &str,
    items: &[Item],
    input: impl Fn(&str) -> bool,
) -> Result<Value, String> {
    let idea = idea.trim();
    if idea.is_empty() || idea.chars().count() > 300 || idea.contains(['<', '>']) {
        return Err("describe the picture in 1 to 300 plain characters".into());
    }
    if items.len() > 6 {
        return Err("a picture holds up to six objects".into());
    }
    // Only one missing object can be drawn on request, and nothing is known about
    // its shape, so nothing can stand on it.
    let unknown: Vec<&str> = items.iter().filter(|i| resolve(i) == Some("custom")).map(|i| i.id.as_str()).collect();
    let on_unknown = items.iter().any(|i| i.at.split_once('.').is_some_and(|(parent, _)| unknown.contains(&parent.trim())));
    if unknown.len() > 1 || on_unknown {
        return Err("this scene needs objects that are not in the asset list. Leave the picture out. Show its parts as things joined by links, or as an assembly when their motion matters".into());
    }
    let mut instances = Vec::new();
    let mut placed = HashMap::new();
    let mut taken = HashSet::new();
    let mut roots = 0;
    for item in items {
        let asset = resolve(item)
            .ok_or_else(|| format!("unknown asset {}. Use a catalog ID or custom", item.asset))?;
        let spec = catalog().get(asset);
        let at = item.at.trim();
        if item.label.trim().is_empty()
            || item.label.chars().count() > 60
            || item.label.contains(['<', '>'])
        {
            return Err(format!("{} needs a short object name", item.id));
        }
        if at.is_empty() || at == "floor" {
            roots += 1;
        } else {
            let (parent, slot) = at.split_once('.').ok_or("use floor or objectId.anchor")?;
            let parent_asset: &&str = placed
                .get(parent)
                .ok_or_else(|| format!("place {parent} before {}", item.id))?;
            let valid = catalog()
                .get(*parent_asset)
                .and_then(|p| p["anchors"].get(slot))
                .is_some();
            if !valid {
                return Err(format!("{} has no {slot} anchor", parent_asset));
            }
            if !taken.insert(at) {
                return Err(format!("the space at {at} is already occupied"));
            }
        }
        let drive = item.drive.trim();
        if !drive.is_empty() && !(input(drive) && spec.is_some_and(|s| s["joints"].is_object())) {
            return Err(format!(
                "{} needs an input number and a movable asset for drive",
                item.id
            ));
        }
        placed.insert(item.id.as_str(), asset);
        instances.push(json!({"id":item.id,"asset":asset,"at":if at.is_empty(){"floor"}else{at},
            "label":item.label.trim(),"drive":drive,"version":spec.map(|s|s["version"].clone()).unwrap_or(json!(1))}));
    }
    if roots > 3 {
        return Err("use up to three floor positions".into());
    }
    Ok(json!({"id":id,"kind":"picture@1","idea":idea,"items":instances}))
}
