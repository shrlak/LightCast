use serde_json::{Value, json};

use crate::handle;

fn ok(req: Value) -> Value {
    match handle(&req) {
        Ok(v) => v,
        Err(e) => panic!("{req} failed: {e}"),
    }
}

#[test]
fn the_byte_interface_answers_json() {
    let out = crate::call_bytes(br#"{"op":"version"}"#);
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert_eq!(v["ok"]["engine"], crate::VERSION);
    let bad: Value = serde_json::from_slice(&crate::call_bytes(b"not json")).unwrap();
    assert!(bad["err"].as_str().unwrap().contains("bad request"));
    let unknown: Value = serde_json::from_slice(&crate::call_bytes(br#"{"op":"nope"}"#)).unwrap();
    assert!(unknown["err"].is_string());
}

#[test]
fn every_preset_shape_builds() {
    let cat = ok(json!({"op": "shapes.catalog"}));
    let list = cat.as_array().unwrap();
    assert!(list.len() >= 180, "DeckCraft ships 183 presets, got {}", list.len());
    for p in list {
        let name = p["name"].as_str().unwrap();
        let g = ok(json!({"op": "shape.geometry", "name": name, "w": 300.0, "h": 200.0}));
        let paths = g["paths"].as_array().unwrap();
        assert!(!paths.is_empty(), "{name} has no outline");
        assert!(paths.iter().all(|p| p["d"].as_str().unwrap().starts_with('M')), "{name} path");
    }
}

#[test]
fn an_adjust_handle_drag_changes_the_shape() {
    let g = ok(json!({"op": "shape.geometry", "name": "roundRect", "w": 400.0, "h": 200.0}));
    let h = &g["handles"][0];
    assert_eq!(h["index"], 0);
    let adj = ok(json!({"op": "shape.adjust", "name": "roundRect", "w": 400.0, "h": 200.0, "adj": [], "index": 0, "x": 100.0, "y": 0.0}));
    let v = adj[0].as_f64().unwrap();
    assert!(v > 16667.0, "dragging the corner handle inwards rounds more: {v}");
    // Unknown names fall back to a rectangle rather than failing.
    let r = ok(json!({"op": "shape.geometry", "name": "noSuchShape", "w": 10.0, "h": 10.0}));
    assert_eq!(r["paths"].as_array().unwrap().len(), 1);
}

#[test]
fn align_and_distribute_move_by_the_drawn_bounds() {
    let boxes = json!([
        {"id": "a", "x": 100, "y": 100, "w": 100, "h": 50},
        {"id": "b", "x": 400, "y": 300, "w": 200, "h": 50},
        {"id": "c", "x": 1000, "y": 500, "w": 100, "h": 50}
    ]);
    let left = ok(json!({"op": "arrange.align", "boxes": boxes, "edge": "left", "to": "selection", "slideW": 1440, "slideH": 1080}));
    assert_eq!(left[1]["dx"], -300.0);
    let slide = ok(json!({"op": "arrange.align", "boxes": [{"id": "a", "x": 100, "y": 100, "w": 100, "h": 50}], "edge": "center", "to": "selection", "slideW": 1440, "slideH": 1080}));
    assert_eq!(slide[0]["dx"], 570.0, "one object centres on the slide");
    let dist = ok(json!({"op": "arrange.distribute", "boxes": boxes, "dir": "horizontal", "to": "selection", "slideW": 1440, "slideH": 1080}));
    // Gaps: total span 100..1100 = 1000, widths 400 → two gaps of 300; b moves to 500.
    let b = dist.as_array().unwrap().iter().find(|x| x["id"] == "b").unwrap();
    assert_eq!(b["dx"], 100.0);
}

#[test]
fn ordering_follows_powerpoint() {
    let ids = json!(["a", "b", "c", "d"]);
    assert_eq!(ok(json!({"op": "arrange.order", "ids": ids, "sel": ["b"], "how": "front"})), json!(["a", "c", "d", "b"]));
    assert_eq!(ok(json!({"op": "arrange.order", "ids": ids, "sel": ["c"], "how": "back"})), json!(["c", "a", "b", "d"]));
    assert_eq!(ok(json!({"op": "arrange.order", "ids": ids, "sel": ["b"], "how": "forward"})), json!(["a", "c", "b", "d"]));
    assert_eq!(ok(json!({"op": "arrange.order", "ids": ids, "sel": ["a"], "how": "backward"})), json!(["a", "b", "c", "d"]));
}

#[test]
fn resizing_a_rotated_box_keeps_the_opposite_corner() {
    let b = json!({"id": "x", "x": 0, "y": 0, "w": 200, "h": 100, "rot": 90});
    let r = ok(json!({"op": "geom.resize", "box": b, "handle": "e", "dx": 0, "dy": 50}));
    // Rotated 90°, the east handle points down: dragging down 50 widens by 50.
    assert!((r["w"].as_f64().unwrap() - 250.0).abs() < 1e-6);
    assert!((r["h"].as_f64().unwrap() - 100.0).abs() < 1e-6);
    let s = ok(json!({"op": "geom.resize", "box": {"id": "y", "x": 0, "y": 0, "w": 200, "h": 100}, "handle": "se", "dx": 200, "dy": 0, "keepAspect": true}));
    assert!((s["h"].as_f64().unwrap() - 200.0).abs() < 1e-6, "Shift keeps 2:1");
    assert_eq!(s["x"], 0.0);
    let rot = ok(json!({"op": "geom.rotateTo", "box": {"id": "z", "x": 0, "y": 0, "w": 100, "h": 100}, "x": 100, "y": 50, "snap": true}));
    assert_eq!(rot, 90.0);
}

#[test]
fn hit_testing_and_marquee() {
    let boxes = json!([{"id": "back", "x": 0, "y": 0, "w": 500, "h": 500}, {"id": "front", "x": 100, "y": 100, "w": 100, "h": 100}]);
    assert_eq!(ok(json!({"op": "geom.hit", "boxes": boxes, "x": 150, "y": 150})), "front");
    assert_eq!(ok(json!({"op": "geom.hit", "boxes": boxes, "x": 400, "y": 400})), "back");
    assert_eq!(ok(json!({"op": "geom.hit", "boxes": boxes, "x": 900, "y": 900})), Value::Null);
    assert_eq!(ok(json!({"op": "geom.marquee", "boxes": boxes, "x": 50, "y": 50, "w": 200, "h": 200})), json!(["front"]));
    let snap = ok(json!({"op": "geom.snap", "box": {"id": "m", "x": 713, "y": 300, "w": 0, "h": 10}, "others": [], "slideW": 1440, "slideH": 1080}));
    assert_eq!(snap["x"], 720.0);
    assert_eq!(snap["guides"]["v"], json!([720.0]));
}

#[test]
fn animations_build_click_steps() {
    let spec = json!({
        "anims": [
            {"elementId": "t", "effect": "fade", "class": "entrance", "start": "click", "durationMs": 500},
            {"elementId": "p", "effect": "fly", "class": "entrance", "option": "b", "start": "after", "durationMs": 500},
            {"elementId": "t", "effect": "spin", "class": "emphasis", "start": "click", "durationMs": 1000}
        ],
        "boxes": [{"id": "t", "x": 100, "y": 100, "w": 400, "h": 200}, {"id": "p", "x": 600, "y": 600, "w": 300, "h": 200}],
        "slideW": 1440, "slideH": 1080
    });
    let mut req = spec.clone();
    req["op"] = json!("anim.prepare");
    let p = ok(req);
    assert_eq!(p["steps"], 2);
    let key = p["key"].as_str().unwrap().to_string();
    let before = ok(json!({"op": "anim.sample", "key": key, "step": 0, "t": 0.0}));
    assert_eq!(before["t"]["visible"], false, "an entrance waits for its click");
    assert_eq!(before["p"]["visible"], false);
    let mid = ok(json!({"op": "anim.sample", "key": key, "step": 0, "t": 0.25}));
    let o = mid["t"]["opacity"].as_f64().unwrap();
    assert!(o > 0.05 && o < 0.95, "half way through a fade: {o}");
    let done = ok(json!({"op": "anim.sample", "key": key, "step": 2, "t": 0.0}));
    assert_eq!(done["p"]["visible"], true);
    assert!(done["p"]["dy"].as_f64().unwrap().abs() < 1e-6, "flown in");
    let cat = ok(json!({"op": "anim.catalog"}));
    assert!(cat.as_array().unwrap().len() > 60);
}

/// Effect Options › 부드럽게 시작 / 종료 (DeckCraft 886ba4b7): an eased fade is behind a linear one early on.
#[test]
fn animations_take_their_easing() {
    let at = |ease: Value| {
        let mut a = json!({"elementId": "t", "effect": "fade", "class": "entrance", "start": "with", "durationMs": 1000});
        if let (Some(a), Some(e)) = (a.as_object_mut(), ease.as_object()) {
            a.extend(e.clone());
        }
        let spec = json!({"anims": [a], "boxes": [{"id": "t", "x": 0, "y": 0, "w": 100, "h": 100}], "slideW": 1440, "slideH": 1080});
        ok(json!({"op": "anim.sample", "spec": spec, "step": 0, "t": 0.2}))["t"]["opacity"].as_f64().unwrap()
    };
    let linear = at(json!({}));
    let eased = at(json!({"smoothStart": 0.5, "smoothEnd": 0.5}));
    assert!(eased < linear - 0.02, "smooth start holds the fade back: {eased} vs {linear}");
    // Out of range is taken as no easing.
    assert!((at(json!({"smoothStart": 7.0, "bounceEnd": -1.0})) - at(json!({"smoothStart": 1.0}))).abs() < 1e-9);
}

/// Desaturate (DeckCraft 8667029f, 669aa15c, 11f10a85, bed4db6f): a text box grays its text only, a
/// filled shape with text grays both, a shape without text grays itself.
#[test]
fn desaturate_grays_text_and_fill_as_the_object_has_them() {
    let anim = |id: &str| json!({"elementId": id, "effect": "desaturate", "class": "emphasis", "start": "with", "durationMs": 500});
    let spec = json!({
        "anims": [anim("box"), anim("shape"), anim("plain")],
        "boxes": [
            {"id": "box", "x": 0, "y": 0, "w": 100, "h": 100, "text": true, "textBox": true, "fill": "#ff0000"},
            {"id": "shape", "x": 0, "y": 0, "w": 100, "h": 100, "text": true, "fill": "#ff0000"},
            {"id": "plain", "x": 0, "y": 0, "w": 100, "h": 100}
        ],
        "slideW": 1440, "slideH": 1080
    });
    let s = ok(json!({"op": "anim.sample", "spec": spec, "step": 1, "t": 0.0}));
    let g = |id: &str, k: &str| s[id][k].as_f64().unwrap();
    assert_eq!((g("box", "textGray"), g("box", "fillGray")), (1.0, 0.0));
    assert_eq!((g("shape", "textGray"), g("shape", "fillGray")), (1.0, 1.0));
    assert_eq!((g("plain", "textGray"), g("plain", "fillGray")), (0.0, 1.0));
}

#[test]
fn a_by_paragraph_build_takes_a_click_per_paragraph() {
    // Three top paragraphs, the second with a deeper one under it and a blank line after.
    let paras = json!([
        {"level": 0, "filled": true}, {"level": 0, "filled": true}, {"level": 1, "filled": true},
        {"level": 0, "filled": false}, {"level": 0, "filled": true}
    ]);
    let spec = |start: &str| json!({
        "anims": [{"elementId": "t", "effect": "fade", "class": "entrance", "start": start, "durationMs": 500, "sequence": "paragraph"}],
        "boxes": [{"id": "t", "x": 100, "y": 100, "w": 400, "h": 400, "paras": paras}],
        "slideW": 1440, "slideH": 1080
    });
    let mut req = spec("click");
    req["op"] = json!("anim.prepare");
    let p = ok(req);
    assert_eq!(p["steps"], 3, "one click per top paragraph");
    let fx = p["effects"].as_array().unwrap();
    assert_eq!(fx.iter().map(|e| e["paragraph"].as_u64().unwrap()).collect::<Vec<_>>(), vec![0, 1, 4]);
    assert_eq!(fx.iter().map(|e| e["step"].as_u64().unwrap()).collect::<Vec<_>>(), vec![0, 1, 2]);
    let key = p["key"].as_str().unwrap().to_string();
    let at = |step: usize| ok(json!({"op": "anim.sample", "key": key, "step": step, "t": 0.0}));
    let s1 = at(1);
    assert_eq!(s1["t"]["visible"], true, "the box itself stays put");
    assert_eq!(s1["t#0"]["visible"], true);
    assert_eq!(s1["t#1"]["visible"], false);
    assert_eq!(s1["t#2"]["visible"], false, "a deeper paragraph follows its parent");
    assert_eq!(s1["t#3"]["visible"], false);
    let s2 = at(2);
    assert_eq!(s2["t#2"]["visible"], true);
    assert_eq!(s2["t#4"]["visible"], false);
    assert_eq!(at(3)["t#4"]["visible"], true);
    // After Previous: one step, the paragraphs one after another.
    let mut req = spec("after");
    req["op"] = json!("anim.prepare");
    let p = ok(req);
    assert_eq!(p["steps"], 1);
    let starts: Vec<f64> = p["effects"].as_array().unwrap().iter().map(|e| e["start"].as_f64().unwrap()).collect();
    assert!(starts[0] < starts[1] && starts[1] < starts[2], "{starts:?}");
}

#[test]
fn a_triggered_effect_plays_on_its_own_sequence() {
    // "t" fades in on a click on the button "b"; "p" is on the slide's clicks.
    let spec = json!({
        "anims": [
            {"elementId": "p", "effect": "fade", "class": "entrance", "start": "click", "durationMs": 500},
            {"elementId": "t", "effect": "fade", "class": "entrance", "start": "click", "durationMs": 500, "trigger": "b"},
            {"elementId": "t", "effect": "spin", "class": "emphasis", "start": "click", "durationMs": 1000, "trigger": "b", "rewind": true, "repeat": 4294967295u32}
        ],
        "boxes": [{"id": "t", "x": 100, "y": 100, "w": 400, "h": 200}, {"id": "p", "x": 600, "y": 600, "w": 300, "h": 200}, {"id": "b", "x": 0, "y": 900, "w": 200, "h": 100}],
        "slideW": 1440, "slideH": 1080
    });
    let mut req = spec.clone();
    req["op"] = json!("anim.prepare");
    let p = ok(req);
    assert_eq!(p["steps"], 1, "triggered effects are not slide clicks");
    assert_eq!(p["triggers"][0]["elementId"], "b");
    assert_eq!(p["triggers"][0]["steps"], 2);
    assert!(p["effects"].as_array().unwrap().iter().any(|e| e["trigger"] == "b"));
    assert!(p["effects"].as_array().unwrap().iter().any(|e| e["trigger"].is_null()));
    let key = p["key"].as_str().unwrap().to_string();
    let main_done = ok(json!({"op": "anim.sample", "key": key, "step": 1, "t": 0.0}));
    assert_eq!(main_done["t"]["visible"], false, "not played until the trigger is clicked");
    let clicked = ok(json!({"op": "anim.sample", "key": key, "step": 1, "t": 0.0, "triggers": [{"elementId": "b", "step": 1, "t": 0.0}]}));
    assert_eq!(clicked["t"]["visible"], true);
}

#[test]
fn table_cells_keep_their_other_settings_through_edits() {
    let mut t = ok(json!({"op": "table.edit", "table": {}, "action": "new", "r": 2, "c": 2}));
    t["rows"][1][1]["anchor"] = json!("bottom");
    t["rows"][1][1]["dir"] = json!("vert270");
    t["effect"] = json!("bevel");
    let ins = ok(json!({"op": "table.edit", "table": t, "action": "insertRowAbove", "r": 0, "c": 0}));
    assert_eq!(ins["rows"][2][1]["anchor"], "bottom");
    assert_eq!(ins["rows"][2][1]["dir"], "vert270");
    assert_eq!(ins["effect"], "bevel");
    assert!(ins["rows"][0][1].get("anchor").is_none(), "a new row takes no look from its neighbours");
}

#[test]
fn transitions_give_frames() {
    let cat = ok(json!({"op": "transition.catalog"}));
    assert!(cat.as_array().unwrap().len() >= 45);
    for t in cat.as_array().unwrap() {
        let kind = t["id"].as_str().unwrap();
        let f = ok(json!({"op": "transition.frame", "kind": kind, "t": 0.5, "aspect": 4.0 / 3.0}));
        assert!(f["layers"].is_array(), "{kind}");
    }
    let end = ok(json!({"op": "transition.frame", "kind": "push", "option": "l", "t": 1.0}));
    assert_eq!(end["layers"].as_array().unwrap().len(), 1);
    assert_eq!(end["layers"][0]["source"], "New");
}

#[test]
fn tables_edit_and_style() {
    let t = ok(json!({"op": "table.edit", "table": {}, "action": "new", "r": 3, "c": 3}));
    assert_eq!(t["rows"].as_array().unwrap().len(), 3);
    let mut t = t;
    t["rows"][0][0]["text"] = json!("A");
    t["rows"][0][1]["text"] = json!("B");
    t["rows"][1][0]["fill"] = json!("#ff0000");
    let merged = ok(json!({"op": "table.edit", "table": t, "action": "merge", "r": 0, "c": 0, "r1": 0, "c1": 1}));
    assert_eq!(merged["rows"][0][0]["text"], "A\nB");
    assert_eq!(merged["rows"][0][0]["span"], 2);
    assert_eq!(merged["rows"][0][1]["hMerge"], true);
    let ins = ok(json!({"op": "table.edit", "table": merged, "action": "insertRowAbove", "r": 1, "c": 0}));
    assert_eq!(ins["rows"].as_array().unwrap().len(), 4);
    assert_eq!(ins["rows"][2][0]["fill"], "#ff0000", "a cell's own look moves with it");
    let lay = ok(json!({"op": "table.layout", "table": ins, "w": 900, "h": 400}));
    let cells = lay["cells"].as_array().unwrap();
    assert_eq!(cells[0]["w"], 600.0, "the merged header spans two columns");
    assert_eq!(cells[0]["bold"], true);
    assert!(ok(json!({"op": "table.styles"})).as_array().unwrap().len() > 30);
}

#[test]
fn charts_draw_svg() {
    for kind in ["column", "columnStacked", "bar", "barStacked", "line", "area", "pie", "doughnut", "scatter"] {
        let c = ok(json!({"op": "chart.svg", "kind": kind, "title": "출석", "categories": ["1월", "2월", "3월"],
            "series": [{"name": "청년부", "values": [12, 18, 15]}, {"name": "장년부", "values": [30, 28, 35]}], "w": 800, "h": 500, "dataLabels": true}));
        let svg = c["svg"].as_str().unwrap();
        assert!(svg.starts_with("<svg") && svg.ends_with("</svg>"), "{kind}");
        assert!(svg.contains("출석"));
    }
    assert_eq!(crate::chart::nice_axis(0.0, 35.0, 5), (0.0, 40.0, 10.0));
}

#[test]
fn pie_labels_show_values_or_percentages_and_custom_schemes_colour_slices() {
    let req = |values: bool| json!({"op": "chart.svg", "kind": "pie", "categories": ["A", "B"], "series": [{"name": "S", "values": [30, 10]}],
        "w": 400, "h": 300, "dataLabels": true, "labelValues": values,
        "scheme": "custom:Deck|#000000,#ffffff,#1f497d,#eeece1,#4f81bd,#c0504d,#9bbb59,#8064a2,#4bacc6,#f79646,#0000ff,#800080"});
    let pct = ok(req(false))["svg"].as_str().unwrap().to_string();
    assert!(pct.contains(">75%<") && pct.contains(">25%<"));
    let val = ok(req(true))["svg"].as_str().unwrap().to_string();
    assert!(val.contains(">30<") && val.contains(">10<") && !val.contains("75%"));
    let low = val.to_ascii_lowercase();
    assert!(low.contains("#4f81bd") && low.contains("#c0504d"), "slices take the deck's accents");
}

#[test]
fn colours_and_contrast() {
    let p = ok(json!({"op": "color.palette"}));
    assert_eq!(p["theme"].as_array().unwrap().len(), 10);
    assert_eq!(p["theme"][0]["shades"].as_array().unwrap().len(), 5);
    assert_eq!(p["standard"].as_array().unwrap().len(), 10);
    let c = ok(json!({"op": "color.contrast", "fg": "#ffffff", "bg": "#000000"}));
    assert_eq!(c["ratio"], 21.0);
    assert!(ok(json!({"op": "color.schemes"})).as_array().unwrap().len() >= 8);
    assert_eq!(ok(json!({"op": "color.shapeStyles"})).as_array().unwrap().len(), 42);
}

#[test]
fn find_and_replace_in_korean() {
    let items = json!([{"key": "s1", "text": "주 예수 사랑해요\n예수 예수"}, {"key": "s2", "text": "Jesus loves me, JESUS"}]);
    let hits = ok(json!({"op": "find.search", "items": items, "query": "예수"}));
    assert_eq!(hits.as_array().unwrap().len(), 3);
    assert_eq!(hits[0]["start"], 2);
    let ci = ok(json!({"op": "find.search", "items": items, "query": "jesus"}));
    assert_eq!(ci.as_array().unwrap().len(), 2);
    let cs = ok(json!({"op": "find.search", "items": items, "query": "jesus", "matchCase": true}));
    assert_eq!(cs.as_array().unwrap().len(), 0);
    let rep = ok(json!({"op": "find.replace", "items": items, "query": "예수", "replacement": "주님"}));
    assert_eq!(rep["count"], 3);
    assert_eq!(rep["items"][0]["text"], "주 주님 사랑해요\n주님 주님");
    let whole = ok(json!({"op": "find.search", "items": [{"key": "a", "text": "사랑 사랑해"}], "query": "사랑", "wholeWord": true}));
    assert_eq!(whole.as_array().unwrap().len(), 1);
}

/// Whole-word search keeps combining marks inside the word (DeckCraft ce733bef): "cafe" is not a whole word of
/// "cafe\u{301}ine", nor "사랑" of "사랑\u{302E}" (a Hangul tone mark), and Replace follows Find.
#[test]
fn whole_word_find_keeps_combining_marks_in_the_word() {
    let items = json!([{"key": "a", "text": "cafe\u{301}ine cafe! café"}, {"key": "b", "text": "사랑\u{302E} 사랑"}]);
    let hits = ok(json!({"op": "find.search", "items": items, "query": "cafe", "wholeWord": true}));
    assert_eq!(hits.as_array().unwrap().len(), 1);
    assert_eq!((hits[0]["key"].as_str(), hits[0]["start"].as_u64(), hits[0]["end"].as_u64()), (Some("a"), Some(9), Some(13)));
    let ko = ok(json!({"op": "find.search", "items": items, "query": "사랑", "wholeWord": true}));
    assert_eq!(ko.as_array().unwrap().len(), 1);
    assert_eq!(ko[0]["start"], 4);
    let hebrew = ok(json!({"op": "find.search", "items": [{"key": "h", "text": "אבְג אב!"}], "query": "אב", "wholeWord": true}));
    assert_eq!(hebrew.as_array().unwrap().len(), 1);
    assert_eq!(hebrew[0]["start"], 5);
    let rep = ok(json!({"op": "find.replace", "items": items, "query": "cafe", "replacement": "tea", "wholeWord": true}));
    assert_eq!(rep["count"], 1);
    assert_eq!(rep["items"][0]["text"], "cafe\u{301}ine tea! café");
}

#[test]
fn ink_smooths_and_turns_into_shapes() {
    let mut pts = vec![];
    for i in 0..=40 {
        pts.push([100.0 + i as f64 * 5.0, 100.0]);
    }
    for i in 0..=20 {
        pts.push([300.0, 100.0 + i as f64 * 5.0]);
    }
    for i in 0..=40 {
        pts.push([300.0 - i as f64 * 5.0, 200.0]);
    }
    for i in 0..=20 {
        pts.push([100.0, 200.0 - i as f64 * 5.0]);
    }
    let s = ok(json!({"op": "ink.smooth", "points": pts, "tolerance": 1.0}));
    assert!(s["d"].as_str().unwrap().starts_with('M'));
    assert!(s["points"].as_u64().unwrap() < 20);
    let r = ok(json!({"op": "ink.recognize", "points": pts}));
    assert_eq!(r["kind"], "rect");
    assert!(crate::icons::count() > 50);
    let icons = ok(json!({"op": "icons.catalog"}));
    assert!(icons[0]["d"].is_array());
}

#[test]
fn every_smartart_layout_lays_out() {
    let cat = ok(json!({"op": "smartart.catalog"}));
    let layouts = cat["layouts"].as_array().unwrap();
    assert_eq!(layouts.len(), 45);
    let nodes = json!([
        {"text": "기도", "level": 0}, {"text": "말씀", "level": 1}, {"text": "찬양", "level": 0},
        {"text": "교제", "level": 0}, {"text": "섬김", "level": 1}
    ]);
    for l in layouts {
        let id = l["id"].as_str().unwrap();
        for style in ["flat", "subtle", "polished"] {
            let r = ok(json!({"op": "smartart.layout", "kind": id, "nodes": nodes, "style": style, "colors": "colorful", "x": 100, "y": 100, "w": 1200, "h": 800}));
            let shapes = r["shapes"].as_array().unwrap();
            assert!(!shapes.is_empty(), "{id}");
            for s in shapes {
                assert!(s["shape"].is_string() || s["custom"].is_object(), "{id}: {s}");
                assert!(s["w"].as_f64().unwrap() > 0.0 || s["h"].as_f64().unwrap() > 0.0, "{id}");
            }
            assert!(shapes.iter().any(|s| s["text"].as_str().is_some_and(|t| t.contains("기도"))), "{id} shows its text");
        }
    }
    let lines = ok(json!({"op": "smartart.fromLines", "lines": ["A", "\tB", "C"]}));
    assert_eq!(lines[1]["level"], 1);
}

#[test]
fn merge_shapes_like_powerpoint() {
    let a = json!({"shape": "rect", "x": 0, "y": 0, "w": 100, "h": 100});
    let b = json!({"shape": "ellipse", "x": 50, "y": 0, "w": 100, "h": 100});
    let area = |r: &Value| r["w"].as_f64().unwrap() * r["h"].as_f64().unwrap();
    let union = ok(json!({"op": "shape.merge", "mode": "union", "shapes": [a, b]}));
    assert_eq!(union.as_array().unwrap().len(), 1);
    assert!((union[0]["w"].as_f64().unwrap() - 150.0).abs() < 1.0);
    let inter = ok(json!({"op": "shape.merge", "mode": "intersect", "shapes": [a, b]}));
    assert!((inter[0]["w"].as_f64().unwrap() - 50.0).abs() < 1.0, "{inter}");
    let sub = ok(json!({"op": "shape.merge", "mode": "subtract", "shapes": [a, b]}));
    assert!(area(&sub[0]) <= 100.0 * 100.0 + 1.0);
    let frag = ok(json!({"op": "shape.merge", "mode": "fragment", "shapes": [a, b]}));
    assert_eq!(frag.as_array().unwrap().len(), 3);
    let comb = ok(json!({"op": "shape.merge", "mode": "combine", "shapes": [a, b]}));
    assert!(comb[0]["path"].as_str().unwrap().matches('M').count() >= 2, "the overlap is cut out");
    // A rotated star still merges.
    let star = json!({"shape": "star5", "x": 20, "y": 20, "w": 60, "h": 60, "rot": 30});
    assert_eq!(ok(json!({"op": "shape.merge", "mode": "union", "shapes": [a, star]})).as_array().unwrap().len(), 1);
    let path = ok(json!({"op": "shape.toPath", "shape": {"shape": "heart", "x": 0, "y": 0, "w": 100, "h": 80}}));
    assert!(path["path"].as_str().unwrap().contains('C'), "curves are kept for Edit Points");
}

#[test]
fn connectors_glue_to_sites() {
    let a = json!({"shape": "rect", "x": 0, "y": 0, "w": 100, "h": 100});
    let b = json!({"shape": "rect", "x": 300, "y": 0, "w": 100, "h": 100});
    let c = ok(json!({"op": "shape.connect", "from": a, "to": b}));
    assert_eq!(c["x0"], 100.0);
    assert_eq!(c["y0"], 50.0);
    assert_eq!(c["x1"], 300.0);
    assert_eq!(ok(json!({"op": "shape.sites", "shape": a})).as_array().unwrap().len(), 4);
    // The sites the app asks for (`fromSite` / `toSite`, camelCase) are the ones used.
    let asked = ok(json!({"op": "shape.connect", "from": a, "to": b, "fromSite": 2, "toSite": 0}));
    assert_eq!((asked["fromSite"].as_u64(), asked["toSite"].as_u64()), (Some(2), Some(0)));
    let sites = ok(json!({"op": "shape.sites", "shape": a}));
    assert_eq!((asked["x0"].clone(), asked["y0"].clone()), (sites[2][0].clone(), sites[2][1].clone()));
}

#[test]
fn thesaurus_and_picture_catalogs() {
    let t = ok(json!({"op": "review.thesaurus", "word": "Goals"}));
    assert!(!t.as_array().unwrap().is_empty());
    let p = ok(json!({"op": "picture.catalog"}));
    assert_eq!(p["artistic"].as_array().unwrap().len(), 7);
    assert!(p["recolor"].as_array().unwrap().len() >= 19);
}

#[test]
fn text_warp_guides_and_smooth_corners() {
    let cat = ok(json!({"op": "text.warpCatalog"}));
    assert_eq!(cat.as_array().unwrap().len(), 40);
    let arch = ok(json!({"op": "text.warpGuides", "preset": "textArchUp", "w": 400.0, "h": 200.0}));
    assert_eq!(arch["bands"][0]["kind"], "follow");
    let inflate = ok(json!({"op": "text.warpGuides", "preset": "textInflate", "w": 400.0, "h": 200.0}));
    let top = inflate["bands"][0]["top"].as_array().unwrap();
    // Inflate: the top guide bulges up in the middle.
    let mid = top[top.len() / 2][1].as_f64().unwrap();
    let end = top[0][1].as_f64().unwrap();
    assert!(mid < end, "{mid} {end}");
    let sq = ok(json!({"op": "shape.smoothCorners", "w": 200.0, "h": 100.0, "smoothing": 0.6}));
    assert!(sq["path"].as_str().unwrap().contains('C'));
}

#[test]
fn a_custom_scheme_from_a_theme_file_is_used() {
    let s = crate::color::scheme_named(Some("custom:Church|#000000,#ffffff,#1f2a44,#e7e6e6,#c00000,#ed7d31,#a5a5a5,#ffc000,#5b9bd5,#70ad47,#0563c1,#954f72"));
    assert_eq!(s.name, "Church");
    assert_eq!(crate::color::hex(s.colors[4]).to_lowercase(), "#c00000");
}

// ── Chart types beyond column/bar/line/pie ───────────────────────────────────────────────────

fn svg_of(v: Value) -> String {
    let mut req = json!({"op": "chart.svg", "w": 800, "h": 500});
    for (k, x) in v.as_object().unwrap() {
        req[k] = x.clone();
    }
    ok(req)["svg"].as_str().unwrap().to_string()
}

fn count(s: &str, pat: &str) -> usize {
    s.matches(pat).count()
}

const ALL_KINDS: [&str; 27] = [
    "column", "columnStacked", "columnPercent", "bar", "barStacked", "barPercent", "line", "lineMarkers", "lineStacked", "area", "areaStacked", "pie", "doughnut",
    "scatter", "bubble", "radar", "radarFilled", "stock", "surface", "histogram", "pareto", "boxWhisker", "waterfall", "funnel", "treemap", "sunburst", "combo",
];

#[test]
fn every_chart_kind_draws_a_document() {
    for kind in ALL_KINDS {
        let svg = svg_of(json!({"kind": kind, "title": "차트", "categories": ["가", "나", "다", "라"],
            "series": [{"name": "A", "values": [4, 2.5, 3, 5]}, {"name": "B", "values": [2, 4, 1.5, 3]}, {"name": "C", "values": [3, 3, 4, 2]}, {"name": "D", "values": [5, 1, 2, 4]}],
            "dataLabels": true, "upDownBars": true}));
        assert!(svg.starts_with("<svg") && svg.ends_with("</svg>"), "{kind}");
        assert!(svg.contains("차트"), "{kind} keeps its title");
        assert!(!svg.contains("NaN") && !svg.contains("inf"), "{kind} has finite coordinates");
    }
    // Empty and degenerate data never panic.
    for kind in ALL_KINDS {
        let _ = svg_of(json!({"kind": kind, "categories": [], "series": []}));
        let _ = svg_of(json!({"kind": kind, "categories": ["a"], "series": [{"name": "x", "values": [0]}]}));
    }
}

#[test]
fn waterfall_floats_and_totals_stand() {
    let svg = svg_of(json!({"kind": "waterfall", "categories": ["시작", "증가", "감소", "합계"], "series": [{"name": "금액", "values": [100, 50, -30, 120]}],
        "subtotals": [0, 3], "dataLabels": true}));
    // Three connectors (between four bars) and the zero line.
    assert_eq!(count(&svg, "stroke-opacity=\"0.5\""), 3);
    for t in ["증가", "감소", "합계"] {
        assert!(svg.contains(t));
    }
    assert!(svg.contains(">-30<"), "the decrease keeps its sign as a label");
}

#[test]
fn histogram_bins_by_count_and_size() {
    let obs = [1, 2, 2, 3, 4, 5, 9];
    let by_count = svg_of(json!({"kind": "histogram", "categories": [], "series": [{"name": "값", "values": obs}], "binCount": 4, "dataLabels": true, "legend": false}));
    assert!(by_count.contains("[1, 3]") && by_count.contains("(3, 5]"), "bin labels as Excel writes them");
    // 4 bars (counts 4, 2, 0, 1), touching, with a thin white outline.
    assert_eq!(count(&by_count, "stroke=\"#ffffff\" stroke-opacity=\"0.7\""), 4, "the empty bin is a zero-height bar");
    let by_size = svg_of(json!({"kind": "histogram", "categories": [], "series": [{"name": "값", "values": obs}], "binSize": 5, "legend": false}));
    assert_eq!(count(&by_size, "stroke=\"#ffffff\" stroke-opacity=\"0.7\""), 2);
}

#[test]
fn pareto_sorts_bins_and_adds_a_cumulative_line_on_a_percent_axis() {
    let svg = svg_of(json!({"kind": "pareto", "categories": [], "series": [{"name": "값", "values": [1, 2, 2, 3, 4, 5, 9, 9, 9]}], "binCount": 3, "dataLabels": true}));
    assert!(svg.contains("100%") && svg.contains("누적 %"));
    assert!(svg.contains("<circle"), "the cumulative line has markers");
}

#[test]
fn box_whisker_draws_a_box_per_group_and_series() {
    let svg = svg_of(json!({"kind": "boxWhisker", "categories": ["A", "A", "A", "A", "A", "A", "B", "B", "B", "B", "B", "B"],
        "series": [{"name": "s", "values": [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 90]}], "legend": false}));
    assert_eq!(count(&svg, "fill-opacity=\"0.85\""), 2, "one box per group");
    assert!(count(&svg, "<circle") >= 1, "the 90 is an outlier");
    let inc = svg_of(json!({"kind": "boxWhisker", "inclusiveQuartiles": true, "categories": ["A", "A", "A", "A", "A"], "series": [{"name": "s", "values": [1, 2, 3, 4, 100]}]}));
    let exc = svg_of(json!({"kind": "boxWhisker", "inclusiveQuartiles": false, "categories": ["A", "A", "A", "A", "A"], "series": [{"name": "s", "values": [1, 2, 3, 4, 100]}]}));
    assert_ne!(inc, exc, "the quartile method changes the boxes");
}

#[test]
fn hierarchies_draw_groups_and_leaves() {
    let req = |kind: &str| json!({"kind": kind, "categories": ["1월", "2월", "3월", "4월"], "categoryLevels": [["1분기", "", "", "2분기"]],
        "series": [{"name": "값", "values": [4, 3, 2, 5]}], "dataLabels": true, "legend": false});
    let tm = svg_of(req("treemap"));
    // Two groups and four leaves.
    assert_eq!(count(&tm, "<rect"), 6);
    assert!(tm.contains("1분기") && tm.contains("2분기"));
    let sb = svg_of(req("sunburst"));
    assert_eq!(count(&sb, "<path"), 6, "two groups and four leaves");
    // A flat treemap is one tile per category.
    let flat = svg_of(json!({"kind": "treemap", "categories": ["a", "b", "c"], "series": [{"name": "v", "values": [5, 3, 2]}], "legend": false}));
    assert_eq!(count(&flat, "<rect"), 3);
}

#[test]
fn squarify_tiles_the_area_in_proportion() {
    use crate::chart_ex::{Rect, squarify};
    let area = Rect { x0: 0.0, y0: 0.0, x1: 600.0, y1: 400.0 };
    let tiles = squarify(&[6.0, 6.0, 4.0, 3.0, 2.0, 2.0, 1.0], area);
    let total: f64 = tiles.iter().map(Rect::area).sum();
    assert!((total - 240_000.0).abs() < 1.0, "the tiles cover the area");
    assert!((tiles[0].area() / 240_000.0 - 6.0 / 24.0).abs() < 1e-6, "a tile's share is its value's share");
    assert_eq!(squarify(&[0.0, -1.0], area), vec![Rect::ZERO; 2]);
}

#[test]
fn funnel_radar_stock_surface_bubble_combo() {
    let funnel = svg_of(json!({"kind": "funnel", "categories": ["방문", "가입", "구매"], "series": [{"name": "v", "values": [100, 60, 20]}]}));
    assert_eq!(count(&funnel, "<rect"), 3);
    let radar = svg_of(json!({"kind": "radar", "categories": ["a", "b", "c", "d", "e"], "series": [{"name": "s", "values": [1, 2, 3, 4, 5]}], "legend": false}));
    assert_eq!(count(&radar, "<circle"), 5);
    let filled = svg_of(json!({"kind": "radarFilled", "categories": ["a", "b", "c"], "series": [{"name": "s", "values": [1, 2, 3]}]}));
    assert!(filled.contains("fill-opacity=\"0.55\""));
    assert!(!svg_of(json!({"kind": "radar", "categories": ["a", "b"], "series": [{"name": "s", "values": [1, 2]}], "legend": false})).contains("<path"), "two spokes draw no polygon");
    let hlc = json!({"kind": "stock", "categories": ["월", "화"], "series": [{"name": "고가", "values": [58, 60]}, {"name": "저가", "values": [11, 12]}, {"name": "종가", "values": [43, 40]}]});
    let mut hlc = hlc;
    hlc["gridlines"] = json!(false);
    assert_eq!(count(&svg_of(hlc), "<line"), 5, "a high-low line and a close dash per day, and the zero line");
    let ohlc = json!({"kind": "stock", "upDownBars": true, "categories": ["월", "화"], "series": [{"name": "시가", "values": [20, 40]}, {"name": "고가", "values": [58, 60]}, {"name": "저가", "values": [11, 12]}, {"name": "종가", "values": [43, 30]}]});
    let svg = svg_of(ohlc);
    assert!(svg.contains("fill=\"#ffffff\" stroke") && svg.contains("fill=\"#404040\""), "rose is white, fell is dark");
    let surf = svg_of(json!({"kind": "surface", "categories": ["1", "2", "3"], "series": [{"name": "a", "values": [1, 5, 9]}, {"name": "b", "values": [2, 6, 10]}]}));
    assert!(count(&surf, "<rect") >= 6);
    let bubble = svg_of(json!({"kind": "bubble", "categories": [], "series": [{"name": "s", "values": [3, 5, 2], "xValues": [1, 2, 3], "sizes": [10, 40, 20]}]}));
    assert_eq!(count(&bubble, "fill-opacity=\"0.6\""), 3);
    let combo = svg_of(json!({"kind": "combo", "categories": ["a", "b", "c"],
        "series": [{"name": "매출", "values": [10, 20, 30]}, {"name": "비율", "values": [1, 2, 3], "kind": "lineMarkers", "secondaryAxis": true}]}));
    // Three markers on the line, and one on its legend key.
    assert!(count(&combo, "<circle") == 4, "line with markers over columns");
}

#[test]
fn percent_stacks_run_to_one_hundred() {
    let svg = svg_of(json!({"kind": "columnPercent", "categories": ["a", "b"], "series": [{"name": "x", "values": [1, 3]}, {"name": "y", "values": [3, 1]}]}));
    assert!(svg.contains(">100%<") && svg.contains(">0%<"));
    let stacked_area = svg_of(json!({"kind": "areaStacked", "categories": ["a", "b"], "series": [{"name": "x", "values": [1, 3]}, {"name": "y", "values": [3, 1]}]}));
    assert!(stacked_area.contains(">4<"), "the axis reaches the stacked total");
}

#[test]
fn palettes_and_gridlines() {
    let base = json!({"kind": "column", "categories": ["a"], "series": [{"name": "x", "values": [1]}]});
    let colourful = svg_of(base.clone());
    let mut mono = base.clone();
    mono["palette"] = json!("monochrome3");
    assert_ne!(colourful, svg_of(mono), "a monochrome palette uses one accent");
    let mut none = base;
    none["gridlines"] = json!(false);
    assert_eq!(count(&svg_of(none), "stroke-opacity=\"0.25\""), 0);
    assert!(count(&colourful, "stroke-opacity=\"0.25\"") > 0);
}

#[test]
fn major_gridlines_take_the_charts_own_line() {
    // DeckCraft bd94d004, aaff7ad3, e11a2f2f: the value axis' gridlines use the imported line's colour, width and dash,
    // a radar's gridline polygons too; unset, they stay the default (text colour at 25 %).
    let base = json!({"kind": "column", "categories": ["a", "b"], "series": [{"name": "x", "values": [1, 5]}]});
    let default = svg_of(base.clone());
    let grids = count(&default, "stroke-opacity=\"0.25\"");
    assert!(grids > 0);
    let mut styled = base.clone();
    styled["gridline"] = json!({"color": "#cbd5e1", "width": 2, "dash": "dash"});
    let svg = svg_of(styled);
    assert_eq!(count(&svg, r##"stroke="#cbd5e1" stroke-width="2" stroke-dasharray="8 6""##), grids, "every major gridline is styled");
    assert_eq!(count(&svg, "stroke-opacity=\"0.25\""), 0);
    // A colour that could not be read keeps the default colour, and still the width and dash.
    let mut no_colour = base.clone();
    no_colour["gridline"] = json!({"width": 4, "dash": "sysDot"});
    assert_eq!(count(&svg_of(no_colour), r#"stroke-opacity="0.25" stroke-width="4" stroke-dasharray="4 4""#), grids);
    // A hairline (width 0) is still drawn.
    let mut hair = base.clone();
    hair["gridline"] = json!({"color": "#ff0000", "width": 0});
    assert_eq!(count(&svg_of(hair), r##"stroke="#ff0000" stroke-width="0.5""##), grids);
    // Switched off, nothing is drawn whatever the line.
    let mut off = base;
    off["gridlines"] = json!(false);
    off["gridline"] = json!({"color": "#ff0000"});
    assert_eq!(count(&svg_of(off), "#ff0000"), 0);
    // Horizontal bars and radar gridlines take it too.
    let bar = svg_of(json!({"kind": "bar", "categories": ["a"], "series": [{"name": "x", "values": [3]}], "gridline": {"color": "#00aa00"}}));
    assert!(count(&bar, r##"<line"##) > 0 && bar.contains(r##"stroke="#00aa00""##));
    let radar = svg_of(json!({"kind": "radar", "categories": ["a", "b", "c"], "series": [{"name": "s", "values": [1, 2, 3]}], "gridline": {"color": "#00aa00", "dash": "dot"}}));
    assert!(count(&radar, r##"fill="none" stroke="#00aa00" stroke-dasharray="1 2""##) > 0, "radar gridline polygons");
    // A colour is escaped into the SVG.
    let evil = svg_of(json!({"kind": "column", "categories": ["a"], "series": [{"name": "x", "values": [1]}], "gridline": {"color": "\"/><script>"}}));
    assert!(!evil.contains("<script>"));
}

#[test]
fn align_and_distribute_refuse_values_they_do_not_name() {
    let boxes = json!([{"id": "a", "x": 0, "y": 0, "w": 100, "h": 50}, {"id": "b", "x": 300, "y": 0, "w": 100, "h": 50}, {"id": "c", "x": 700, "y": 0, "w": 100, "h": 50}]);
    let err = |req: serde_json::Value| -> String { handle(&req).err().unwrap_or_else(|| panic!("{req} was not refused")) };
    assert!(err(json!({"op": "arrange.align", "boxes": boxes, "edge": "sideways", "to": "selection", "slideW": 1440, "slideH": 1080})).contains("edge"));
    assert!(err(json!({"op": "arrange.align", "boxes": boxes, "edge": "left", "to": "page", "slideW": 1440, "slideH": 1080})).contains("`to`"));
    assert!(err(json!({"op": "arrange.distribute", "boxes": boxes, "dir": "diagonal", "to": "selection", "slideW": 1440, "slideH": 1080})).contains("dir"));
    assert!(err(json!({"op": "arrange.distribute", "boxes": boxes, "dir": "vertical", "to": "all", "slideW": 1440, "slideH": 1080})).contains("`to`"));
    // a `dir` that merely starts with "v" is no longer vertical, and a left-out `to` still works
    assert!(err(json!({"op": "arrange.distribute", "boxes": boxes, "dir": "vert", "slideW": 1440, "slideH": 1080})).contains("dir"));
    assert!(handle(&json!({"op": "arrange.distribute", "boxes": boxes, "dir": "horizontal", "slideW": 1440, "slideH": 1080})).is_ok());
}

/// The `y` of the `<text>` whose content is `body`, if any.
fn text_y(svg: &str, body: &str) -> Option<f64> {
    let end = svg.find(&format!(">{body}</text>"))?;
    let start = svg[..end].rfind("<text")?;
    let tag = &svg[start..end];
    let y = tag.split(" y=\"").nth(1)?.split('"').next()?;
    y.parse().ok()
}

/// Like [`text_y`], for a centred `<text>` only (a data label, not an axis label).
fn data_label_y(svg: &str, body: &str) -> Option<f64> {
    let mut rest = svg;
    while let Some(end) = rest.find(&format!(">{body}</text>")) {
        let start = rest[..end].rfind("<text")?;
        let tag = &rest[start..end];
        if tag.contains("text-anchor=\"middle\"") {
            return tag.split(" y=\"").nth(1)?.split('"').next()?.parse().ok();
        }
        rest = &rest[end + 1..];
    }
    None
}

#[test]
fn charts_are_laid_out_as_deckcraft_lays_them_out() {
    // A bar chart's first category is at the bottom, as in PowerPoint.
    let svg = svg_of(json!({"kind": "bar", "categories": ["첫째", "둘째"], "legend": false, "series": [{"name": "값", "values": [3, 5]}]}));
    assert!(text_y(&svg, "첫째").unwrap() > text_y(&svg, "둘째").unwrap());
    // The title is in regular weight, at the file's size when given.
    let svg = svg_of(json!({"kind": "column", "title": "출석", "titleSize": 40, "categories": ["가"], "series": [{"name": "값", "values": [90]}]}));
    let start = svg.find(">출석</text>").and_then(|e| svg[..e].rfind("<text")).unwrap();
    let tag = &svg[start..svg.find(">출석</text>").unwrap()];
    assert!(tag.contains("font-size=\"40\"") && !tag.contains("font-weight"), "{tag}");
    // As many major units as fit: a wide, low chart gets fewer gridlines than a tall one.
    let lines = |w: u32, h: u32| svg_of(json!({"kind": "column", "w": w, "h": h, "fontSize": 20, "categories": ["가"], "legend": false, "series": [{"name": "값", "values": [90]}]})).matches("<line").count();
    assert!(lines(800, 200) < lines(800, 600), "{} vs {}", lines(800, 200), lines(800, 600));
}

/// A long chart title wraps, the plot starts under its last line, and in a chart too small for it the title is clipped
/// so the axis labels and a plot keep their room (DeckCraft 4d961fea, 9195d752, 327877a7, 40f0c445).
#[test]
fn long_chart_titles_wrap_reserve_their_height_and_leave_the_plot_room() {
    use crate::chart::{Area, auto_plot_bottom, title_advance, wrap_title};
    let two = wrap_title("A chart title wrapping onto two lines", 260.0, 18.0);
    let three = wrap_title("A much longer chart title that should wrap into three lines at this width", 260.0, 18.0);
    assert!(two.len() >= 2 && three.len() > two.len(), "{two:?} {three:?}");
    assert!(two.iter().chain(&three).all(|l| crate::chart::tw(l, 18.0) <= 260.0));
    // Hangul with no spaces still breaks, and a line break in the title starts a line.
    let ko = wrap_title("이번주청년부예배출석인원과새가족등록현황", 200.0, 20.0);
    assert!(ko.len() >= 2 && ko.concat() == "이번주청년부예배출석인원과새가족등록현황", "{ko:?}");
    assert_eq!(wrap_title("출석\n현황", 500.0, 20.0), vec!["출석", "현황"]);

    // The plot sits under the wrapped title: its top gridline is below the title's last line.
    let req = |title: &str, w: u32, h: u32| svg_of(json!({"kind": "column", "title": title, "w": w, "h": h, "legend": false, "categories": ["가"], "series": [{"name": "값", "values": [90]}]}));
    let short = req("출석", 400, 300);
    assert!(!short.contains("<tspan") && !short.contains("clipPath"));
    let long = req("2026년 상반기 청년부 주일 예배 출석 인원과 새가족 등록 현황 그리고 소그룹 참여율 비교", 400, 300);
    assert!(long.matches("<tspan").count() >= 2, "{long}");
    let last_line = long.split("<tspan").skip(1).filter_map(|t| t.split(" y=\"").nth(1)?.split('"').next()?.parse::<f64>().ok()).fold(0.0, f64::max);
    let first_grid = long.split("<line").skip(1).filter_map(|t| t.split(" y1=\"").nth(1)?.split('"').next()?.parse::<f64>().ok()).fold(f64::INFINITY, f64::min);
    assert!(first_grid > last_line, "grid {first_grid} under title line {last_line}");
    assert!(!long.contains("clipPath"));

    // Too small for the whole title: it is clipped, and a plot keeps a positive height.
    let tiny = req("아주 긴 차트 제목이 이 작은 차트에 다 들어가지 않을 때 그림 영역이 남는지 확인합니다 정말 깁니다", 160, 120);
    assert!(tiny.contains("<clipPath") && tiny.contains("clip-path=\"url(#ct"), "{tiny}");
    let (fs, free) = (13.0, 80.0);
    let advance = title_advance(free, 6, 18.0, fs);
    assert!(free - advance >= fs * 3.7 + 1.0 - 1e-9);
    let area = Area { x0: 0.0, y0: 0.0, x1: 20.0, y1: 4.0 };
    assert!(auto_plot_bottom(area, 18.0) - (area.y0 + 18.0 * 0.4) >= 1.0 - 1e-9);
}

#[test]
fn line_series_label_each_point_with_its_own_value_above_it() {
    // A stacked line: each label shows the point's own value, not the running total (DeckCraft #2066).
    let svg = svg_of(json!({"kind": "lineStacked", "categories": ["1월", "2월", "3월"], "legend": false, "dataLabels": true,
        "series": [{"name": "가", "values": [7, 9, 11]}, {"name": "나", "values": [24, 26, 22]}]}));
    for v in ["7", "9", "11", "24", "26", "22"] {
        assert!(text_y(&svg, v).is_some(), "label {v} in {svg}");
    }
    // (Data labels are centred over their point; the value axis' labels stand right-aligned beside it.)
    for total in ["31", "35", "33"] {
        assert!(data_label_y(&svg, total).is_none(), "stacked total {total} shown");
    }
    // The second series sits above the first, so its label does too.
    assert!(text_y(&svg, "24").unwrap() < text_y(&svg, "7").unwrap());
    // With markers the label stands just above its point.
    let svg = svg_of(json!({"kind": "lineMarkers", "categories": ["가"], "legend": false, "dataLabels": true,
        "series": [{"name": "값", "values": [37]}]}));
    let cy: f64 = svg.split("<circle").nth(1).unwrap().split(" cy=\"").nth(1).unwrap().split('"').next().unwrap().parse().unwrap();
    let y = text_y(&svg, "37").unwrap();
    assert!(y < cy && cy - y < 40.0, "label at {y}, point at {cy}");
    // No value labels unless asked.
    let svg = svg_of(json!({"kind": "lineMarkers", "categories": ["가"], "legend": false, "series": [{"name": "값", "values": [37]}]}));
    assert!(text_y(&svg, "37").is_none());
}

#[test]
fn tables_past_the_cell_cap_are_refused_or_clamped() {
    use deckcraft_model::table::MAX_CELLS;
    // One wide row and many empty ones: padding them out would allocate their product.
    let mut rows = vec![json!([]); 2_000];
    rows[0] = Value::Array(vec![json!({"text": "x"}); 1_000]);
    let huge = json!({"rows": rows, "cols": [], "heights": []});
    let edit = handle(&json!({"op": "table.edit", "table": huge, "action": "insertRowBelow", "r": 0, "c": 0}));
    assert!(edit.unwrap_err().contains("refused"));
    let lay = ok(json!({"op": "table.layout", "table": huge, "w": 900, "h": 400}));
    assert_eq!(lay["cells"].as_array().unwrap().len(), MAX_CELLS, "drawn within the cap");
    // A table at the cap refuses another row or column; a normal one still grows.
    let full = json!({"rows": vec![Value::Array(vec![json!({"text": ""}); 1_000]); MAX_CELLS / 1_000]});
    for action in ["insertRowAbove", "insertColRight"] {
        let r = handle(&json!({"op": "table.edit", "table": full, "action": action, "r": 0, "c": 0}));
        assert!(r.unwrap_err().contains("limit"), "{action}");
    }
    let small = ok(json!({"op": "table.edit", "table": {}, "action": "new", "r": 3, "c": 3}));
    let grown = ok(json!({"op": "table.edit", "table": small, "action": "insertRowBelow", "r": 0, "c": 0}));
    assert_eq!(grown["rows"].as_array().unwrap().len(), 4);
    // A merge whose spans from the file would grow the rectangle a row per pass is refused at its work bound.
    let spans = json!({"rows": vec![Value::Array(vec![json!({"text": "", "rowSpan": 2}); 10]); 1_000]});
    let merged = ok(json!({"op": "table.edit", "table": spans, "action": "merge", "r": 998, "c": 0, "r1": 999, "c1": 9}));
    assert_eq!(merged["rows"].as_array().unwrap().len(), 1_000);
}

// ── DeckCraft 0175c6c2 / ca819f14 / 6df9331b: legend keys ───────────────────────────────────────

#[test]
fn a_line_chart_legend_key_is_the_series_line() {
    let line = svg_of(json!({"kind": "line", "categories": ["a", "b"], "series": [{"name": "A", "values": [1, 2], "color": "#ff0000"}, {"name": "B", "values": [2, 1], "color": "#0000ff"}]}));
    assert!(line.contains(r##"<line x1="##) && line.contains(r##"stroke="#ff0000""##), "the key is a stroke of the series colour: {line}");
    assert!(!line.contains(r##"fill="#ff0000"/>"##), "and not a filled square");
    // With markers, a marker sits on the key's line.
    let markers = svg_of(json!({"kind": "lineMarkers", "categories": ["a", "b"], "series": [{"name": "A", "values": [1, 2], "color": "#ff0000"}], "dataLabels": false}));
    let key_at = markers.find(r##"<line x1="##).expect("line key");
    assert!(markers[key_at..].starts_with("<line") && markers[key_at..].split("<text").next().unwrap().contains("<circle"), "the marker is on the key: {markers}");
    // A column chart keeps its squares; a combo's line series gets a line key and its column series a square.
    let col = svg_of(json!({"kind": "column", "categories": ["a"], "series": [{"name": "A", "values": [1], "color": "#ff0000"}]}));
    assert!(col.contains(r##"fill="#ff0000"/><text"##), "{col}");
    let combo = svg_of(json!({"kind": "combo", "categories": ["a", "b"], "series": [
        {"name": "C", "values": [1, 2], "color": "#00ff00", "kind": "column"},
        {"name": "L", "values": [2, 1], "color": "#ff0000", "kind": "line"}]}));
    assert!(combo.contains(r##"fill="#00ff00"/><text"##) && combo.contains(r##"stroke="#ff0000" stroke-width"##), "{combo}");
    // Radar (lines, with a marker at each point) shows a line key with its marker; filled radar keeps the square.
    let radar = svg_of(json!({"kind": "radar", "categories": ["a", "b", "c"], "series": [{"name": "A", "values": [1, 2, 3], "color": "#ff0000"}]}));
    assert!(radar.contains(r##"<line x1="##), "{radar}");
    assert_eq!(count(&radar, "<circle"), 4, "three point markers and the key's: {radar}");
    let filled = svg_of(json!({"kind": "radarFilled", "categories": ["a", "b", "c"], "series": [{"name": "A", "values": [1, 2, 3], "color": "#ff0000"}]}));
    assert!(filled.contains(r##"fill="#ff0000"/><text"##), "{filled}");
}

#[test]
fn pie_slices_and_legend_keys_take_the_point_colours() {
    let svg = svg_of(json!({"kind": "pie", "categories": ["a", "b", "c"], "series": [{"name": "S", "values": [3, 2, 1], "pointColors": ["#ff00ff", null, "#00ffff"]}]}));
    assert_eq!(count(&svg, r##"fill="#ff00ff""##), 2, "the slice and its legend key: {svg}");
    assert_eq!(count(&svg, r##"fill="#00ffff""##), 2, "{svg}");
    // Without point colours the palette is used, slice and key alike.
    let plain = svg_of(json!({"kind": "doughnut", "categories": ["a", "b"], "series": [{"name": "S", "values": [3, 2]}]}));
    assert!(!plain.contains("#ff00ff"));
}

/// DeckCraft 76c05c12 / d3161f6b / 63d1d2e5 / f0c202dc / c86eee03 / f65e481c: an inserted column is as wide as
/// its neighbour, the other widths stay (the table grows by it) unless `keepWidth`, and it takes the neighbour's
/// formatting (not its text); a covered neighbour is formatted as its merge anchor.
#[test]
fn table_insert_column_copies_the_neighbours_width_and_formatting() {
    let mut t = ok(json!({"op": "table.edit", "table": {}, "action": "new", "r": 2, "c": 2}));
    t["cols"] = json!([1.0, 3.0]);
    t["rows"][0][1] = json!({"text": "B", "fill": "#ff0000", "bold": true, "align": "center", "anchor": "bottom", "dir": "vert270",
        "runs": [[{"text": "B", "bold": true}]], "borders": {"t": {"color": "#000000", "width": 2}}});
    t["rows"][1][0]["text"] = json!("x");
    let right = ok(json!({"op": "table.edit", "table": t, "action": "insertColRight", "r": 0, "c": 1}));
    assert_eq!(right["cols"], json!([1.0, 3.0, 3.0]), "neighbour's width, the others stay");
    let n = &right["rows"][0][2];
    assert_eq!(n["fill"], "#ff0000");
    assert_eq!(n["bold"], true);
    assert_eq!(n["align"], "center");
    assert_eq!(n["anchor"], "bottom");
    assert_eq!(n["dir"], "vert270");
    assert_eq!(n["borders"]["t"]["width"], 2);
    assert_eq!(n["text"], "", "formatting only, no text");
    assert!(n.get("runs").is_none(), "no runs either");
    assert_eq!(right["rows"][0][1]["text"], "B", "the neighbour keeps its own");
    let left = ok(json!({"op": "table.edit", "table": t, "action": "insertColLeft", "r": 0, "c": 1}));
    assert_eq!(left["cols"], json!([1.0, 3.0, 3.0]), "insert left also takes the neighbour's (not the left column's) width");
    assert_eq!(left["rows"][0][1]["fill"], "#ff0000");
    assert_eq!(left["rows"][0][2]["text"], "B");
    let kept = ok(json!({"op": "table.edit", "table": t, "action": "insertColRight", "r": 0, "c": 1, "keepWidth": true}));
    let sum: f64 = kept["cols"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).sum();
    assert!((sum - 4.0).abs() < 1e-9, "keepWidth keeps the total: {}", kept["cols"]);
    assert!(handle(&json!({"op": "table.edit", "table": t, "action": "insertColRight", "r": 0, "c": 1, "keepWidth": "yes"})).is_err(), "a mistyped keepWidth is refused");

    // A covered neighbour resolves to its merge anchor, horizontally and vertically.
    let mut m = ok(json!({"op": "table.edit", "table": {}, "action": "new", "r": 3, "c": 3}));
    m["rows"][0][0] = json!({"text": "A", "fill": "#00ff00"});
    m["rows"][2][0] = json!({"text": "C", "fill": "#0000ff"});
    let m = ok(json!({"op": "table.edit", "table": m, "action": "merge", "r": 0, "c": 0, "r1": 1, "c1": 1}));
    let ins = ok(json!({"op": "table.edit", "table": m, "action": "insertColRight", "r": 0, "c": 1}));
    assert_eq!(ins["rows"][0][2]["fill"], "#00ff00", "horizontal cover → anchor");
    assert_eq!(ins["rows"][1][2]["fill"], "#00ff00", "vertical and horizontal cover → anchor");
    assert_eq!(ins["rows"][2][2]["fill"], json!(null), "row 2's neighbour (2,1) is plain");
    assert_eq!(ins["rows"][0][2]["text"], "", "the anchor's text is not copied per row");
    assert_eq!(ins["rows"][0][0]["text"], "A");
    // A column inserted inside a merge widens it (the merge spans the neighbour and the next column).
    let inside = ok(json!({"op": "table.edit", "table": m, "action": "insertColRight", "r": 0, "c": 0}));
    assert_eq!(inside["rows"][0][0]["span"], 3);
    assert_eq!(inside["rows"][0][1]["hMerge"], true);
    assert_eq!(inside["rows"][0][1]["fill"], "#00ff00");
}

/// Non-zero winding of slide point (`px`, `py`) in a merge result (a box and `M…L…Z` polygons in it),
/// as the slide fills a custom path.
fn merged_winding(r: &Value, px: f64, py: f64) -> i32 {
    let (ox, oy) = (r["x"].as_f64().unwrap(), r["y"].as_f64().unwrap());
    let nums: Vec<f64> = r["path"].as_str().unwrap().split(|c: char| c == ' ' || c.is_ascii_alphabetic()).filter(|t| !t.is_empty()).map(|t| t.parse().unwrap()).collect();
    let mut rings: Vec<Vec<[f64; 2]>> = vec![];
    let mut k = 0;
    for tok in r["path"].as_str().unwrap().split(' ') {
        match tok.chars().next() {
            Some('M') => rings.push(vec![]),
            Some('Z') | None => continue,
            _ => {}
        }
        if tok.starts_with('M') || tok.starts_with('L') {
            rings.last_mut().unwrap().push([nums[k] + ox, nums[k + 1] + oy]);
            k += 2;
        }
    }
    let mut w = 0;
    for ring in &rings {
        for i in 0..ring.len() {
            let (a, b) = (ring[i], ring[(i + 1) % ring.len()]);
            let side = (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]);
            if a[1] <= py && b[1] > py && side > 0.0 {
                w += 1;
            } else if a[1] > py && b[1] <= py && side < 0.0 {
                w -= 1;
            }
        }
    }
    w
}

/// DeckCraft ea6ddf70 · f03c1bc0: a donut's even-odd hole stays empty through every merge.
#[test]
fn every_merge_keeps_a_donut_hole_empty() {
    let ring = json!({"shape": "donut", "x": 100, "y": 100, "w": 200, "h": 200});
    for (mode, cutter) in [
        ("union", json!({"shape": "rect", "x": 400, "y": 100, "w": 40, "h": 40})),
        ("combine", json!({"shape": "rect", "x": 400, "y": 100, "w": 40, "h": 40})),
        ("subtract", json!({"shape": "rect", "x": 400, "y": 100, "w": 40, "h": 40})),
        ("intersect", json!({"shape": "rect", "x": 50, "y": 50, "w": 300, "h": 300})),
        ("fragment", json!({"shape": "rect", "x": 400, "y": 100, "w": 40, "h": 40})),
    ] {
        let out = ok(json!({"op": "shape.merge", "mode": mode, "shapes": [ring, cutter]}));
        let out = out.as_array().unwrap();
        let filled = |x: f64, y: f64| out.iter().filter(|r| merged_winding(r, x, y) != 0).count();
        assert_eq!(filled(135.0, 135.0), 1, "{mode}: the ring stays filled");
        assert_eq!(filled(200.0, 200.0), 0, "{mode}: the hole stays empty");
    }
    // Fragment: one ring (with its hole) and one rectangle.
    let frag = ok(json!({"op": "shape.merge", "mode": "fragment", "shapes": [ring, {"shape": "rect", "x": 400, "y": 100, "w": 40, "h": 40}]}));
    assert_eq!(frag.as_array().unwrap().len(), 2);
}

/// DeckCraft 268c989c: Fragment gives each disconnected part its own shape (a ring cut by a cross
/// is four quarters, not one shape per region).
#[test]
fn fragment_splits_disconnected_parts() {
    let ring = json!({"shape": "donut", "x": 100, "y": 100, "w": 200, "h": 200});
    let across = json!({"shape": "rect", "x": 80, "y": 190, "w": 240, "h": 20});
    let down = json!({"shape": "rect", "x": 190, "y": 80, "w": 20, "h": 240});
    let out = ok(json!({"op": "shape.merge", "mode": "fragment", "shapes": [ring, across, down]}));
    let out = out.as_array().unwrap();
    let at = |x: f64, y: f64| out.iter().position(|r| merged_winding(r, x, y) != 0);
    let quarters: std::collections::HashSet<_> = [(135.0, 135.0), (265.0, 135.0), (135.0, 265.0), (265.0, 265.0)].iter().map(|&(x, y)| at(x, y).expect("a quarter")).collect();
    assert_eq!(quarters.len(), 4, "each quarter of the ring is its own shape");
    assert!(at(200.0, 200.0).is_some(), "the cutters still cover the centre");
    for r in out {
        assert_eq!(r["path"].as_str().unwrap().matches('M').count(), 1, "every fragment is one connected part: {r}");
    }
}

/// DeckCraft aa43f55b: with nothing that cuts it, Fragment still separates a union's parts.
#[test]
fn fragment_separates_an_uncut_union() {
    let left = json!({"shape": "rect", "x": 100, "y": 100, "w": 40, "h": 40});
    let right = json!({"shape": "rect", "x": 220, "y": 100, "w": 40, "h": 40});
    let union = ok(json!({"op": "shape.merge", "mode": "union", "shapes": [left, right]}));
    assert_eq!(union.as_array().unwrap().len(), 1);
    let empty = json!({"path": "", "x": 0, "y": 0, "w": 10, "h": 10});
    let frag = ok(json!({"op": "shape.merge", "mode": "fragment", "shapes": [union[0], empty]}));
    assert_eq!(frag.as_array().unwrap().len(), 2, "{frag}");
    assert!(ok(json!({"op": "shape.merge", "mode": "fragment", "shapes": [empty, empty]})).as_array().unwrap().is_empty());
    // An area-less first operand: the other one is the only fragment.
    let one = ok(json!({"op": "shape.merge", "mode": "fragment", "shapes": [empty, {"shape": "rect", "x": 0, "y": 0, "w": 10, "h": 10}]}));
    assert_eq!(one.as_array().unwrap().len(), 1);
}

/// DeckCraft b774a93d · 80065e2f · 80ec074a: which site pairs run through either shape, judged on
/// the outline (a triangle's slanted side site is inside its box but on its outline).
#[test]
fn site_crossings_judge_the_outline_not_the_box() {
    let header = json!({"shape": "rect", "x": 0, "y": 0, "w": 400, "h": 50});
    let child = json!({"shape": "rect", "x": 300, "y": 100, "w": 100, "h": 50});
    let m = ok(json!({"op": "shape.siteCrossings", "from": header, "to": child}));
    assert_eq!(m.as_array().unwrap().len(), 4);
    assert_eq!(m[3][1], true, "header right to child left enters the child through its top");
    assert_eq!(m[2][1], false, "header bottom to child left crosses neither");
    let tri = json!({"shape": "triangle", "x": 0, "y": 0, "w": 100, "h": 100});
    let rect = json!({"shape": "rect", "x": 300, "y": 25, "w": 100, "h": 50});
    assert_eq!(ok(json!({"op": "shape.siteCrossings", "from": tri, "to": rect}))[5][1], false);
    let a = json!({"shape": "rect", "x": 0, "y": 0, "w": 100, "h": 100});
    let touching = json!({"shape": "rect", "x": 100, "y": 0, "w": 100, "h": 100});
    assert_eq!(ok(json!({"op": "shape.siteCrossings", "from": a, "to": touching}))[3][1], false, "one shared point crosses nothing");
}
