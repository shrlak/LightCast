//! Shape Format › Merge Shapes (union, combine, fragment, intersect, subtract) and Edit Points'
//! first step (a preset's outline as an editable path). The merge rules are DeckCraft's
//! (`crates/engine/src/cmd/merge.rs`, MIT OR Apache-2.0), with the `i_overlay` crate as there.

use deckcraft_geom::preset;
use deckcraft_geom::{Affine, BezPath, PathEl, Point, Vec2};
use i_overlay::core::fill_rule::FillRule;
use i_overlay::core::overlay_rule::OverlayRule;
use i_overlay::float::overlay::FloatOverlay;
use i_overlay::float::single::SingleFloatOverlay;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::shapes::svg_path;
use crate::{Res, fin, to_value};

/// Closed polygons (slide pixels) describing a filled area (non-zero winding).
type Area = Vec<Vec<[f64; 2]>>;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ShapeIn {
    /// Preset name; or a custom outline in `path` drawn in a `pathW`×`pathH` box.
    #[serde(default)]
    pub shape: Option<String>,
    #[serde(default)]
    pub adj: Vec<f64>,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub path_w: Option<f64>,
    #[serde(default)]
    pub path_h: Option<f64>,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    #[serde(default)]
    pub rot: f64,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
}

/// The object's local box → slide: flip about the centre, rotate about the centre, place.
fn affine(s: &ShapeIn) -> Affine {
    let (w, h) = (fin(s.w, 1.0), fin(s.h, 1.0));
    let c = Vec2::new(fin(s.x, 0.0) + w / 2.0, fin(s.y, 0.0) + h / 2.0);
    Affine::translate(c)
        * Affine::rotate(fin(s.rot, 0.0).to_radians())
        * Affine::scale_non_uniform(if s.flip_h { -1.0 } else { 1.0 }, if s.flip_v { -1.0 } else { 1.0 })
        * Affine::translate(Vec2::new(-w / 2.0, -h / 2.0))
}

/// The object's outline in its own box.
fn outline(s: &ShapeIn) -> Vec<BezPath> {
    filled_paths(s).into_iter().map(|(p, _)| p).collect()
}

/// The object's filled paths in its own box, each with whether it fills even-odd (a donut's or a
/// frame's hole). A custom path fills non-zero, as the slide draws it.
fn filled_paths(s: &ShapeIn) -> Vec<(BezPath, bool)> {
    let (w, h) = (fin(s.w, 1.0).max(0.01), fin(s.h, 1.0).max(0.01));
    if let Some(d) = &s.path {
        let Ok(p) = BezPath::from_svg(d) else { return vec![] };
        let (pw, ph) = (s.path_w.unwrap_or(w).max(0.01), s.path_h.unwrap_or(h).max(0.01));
        return vec![(Affine::scale_non_uniform(w / pw, h / ph) * p, false)];
    }
    let name = s.shape.as_deref().unwrap_or("rect");
    match preset::build(name, w, h, &s.adj) {
        Some(g) => g.paths.into_iter().filter(|p| p.fill != preset::FillMode::None).map(|p| (p.path, p.even_odd)).collect(),
        None => vec![],
    }
}

fn flatten(path: &BezPath, a: Affine, out: &mut Area) {
    let mut cur: Vec<[f64; 2]> = vec![];
    let flush = |cur: &mut Vec<[f64; 2]>, out: &mut Area| {
        if cur.len() > 2 {
            out.push(std::mem::take(cur));
        } else {
            cur.clear();
        }
    };
    deckcraft_geom::preset_flatten(path, &mut |el| match el {
        PathEl::MoveTo(p) => {
            flush(&mut cur, out);
            let q = a * p;
            cur.push([q.x, q.y]);
        }
        PathEl::LineTo(p) => {
            let q = a * p;
            cur.push([q.x, q.y]);
        }
        PathEl::ClosePath => flush(&mut cur, out),
        _ => {}
    });
    flush(&mut cur, out);
}

/// The object's filled area on the slide. A shape with an even-odd path (a donut) has its contours
/// turned into exterior/hole winding first, so every operation, which combines contours under the
/// non-zero rule, keeps the hole empty (DeckCraft ea6ddf70 · f03c1bc0).
fn area_of(s: &ShapeIn) -> Area {
    let a = affine(s);
    let paths = filled_paths(s);
    let mut out = vec![];
    if paths.iter().any(|(_, eo)| *eo) {
        for (p, eo) in paths {
            let mut contours = Area::new();
            flatten(&p, a, &mut contours);
            if !contours.is_empty() {
                let rule = if eo { FillRule::EvenOdd } else { FillRule::NonZero };
                out.extend(FloatOverlay::with_subj(&contours).overlay(OverlayRule::Subject, rule).into_iter().flatten());
            }
        }
    } else {
        for (p, _) in paths {
            flatten(&p, a, &mut out);
        }
    }
    out
}

/// `a` and `b` overlaid: one area per connected part, each an exterior with its holes.
fn overlay_components(a: &Area, b: &Area, rule: OverlayRule) -> Vec<Area> {
    a.overlay(b, rule, FillRule::NonZero)
        .into_iter()
        .map(|mut part| {
            part.retain(|c| c.len() > 2);
            part
        })
        .collect()
}

fn overlay(a: &Area, b: &Area, rule: OverlayRule) -> Area {
    if a.is_empty() && matches!(rule, OverlayRule::Union | OverlayRule::Xor) {
        return b.clone();
    }
    if b.is_empty() {
        return if matches!(rule, OverlayRule::Intersect) { vec![] } else { a.clone() };
    }
    overlay_components(a, b, rule).into_iter().flatten().collect()
}

fn area_size(a: &Area) -> f64 {
    a.iter()
        .map(|c| {
            let n = c.len();
            (0..n).map(|i| c[i][0] * c[(i + 1) % n][1] - c[(i + 1) % n][0] * c[i][1]).sum::<f64>() / 2.0
        })
        .sum::<f64>()
        .abs()
}

/// DeckCraft's merge: one area per resulting shape.
pub fn merge_areas(op: &str, areas: &[Area]) -> Vec<Area> {
    let Some((first, rest)) = areas.split_first() else { return vec![] };
    let fold = |rule| rest.iter().fold(first.clone(), |acc, b| overlay(&acc, b, rule));
    let out = match op {
        "union" => vec![fold(OverlayRule::Union)],
        "combine" => vec![fold(OverlayRule::Xor)],
        "intersect" => vec![fold(OverlayRule::Intersect)],
        "subtract" => {
            let others = rest.iter().fold(Area::new(), |acc, b| overlay(&acc, b, OverlayRule::Union));
            vec![overlay(first, &others, OverlayRule::Difference)]
        }
        // Fragment with nothing to cut by (the others have no area): the first one's connected
        // parts still come apart (DeckCraft aa43f55b).
        _ if rest.iter().all(Vec::is_empty) => {
            if first.is_empty() { vec![] } else { FloatOverlay::with_subj(first).overlay(OverlayRule::Subject, FillRule::NonZero) }
        }
        _ => {
            // Each region stays whole for the next cut; at the end its connected parts become
            // separate shapes, each with its holes (DeckCraft 268c989c).
            let mut pieces = vec![vec![first.clone()]];
            let mut covered = first.clone();
            for b in rest.iter().filter(|b| !b.is_empty()) {
                let mut next = vec![];
                for piece in pieces {
                    let area: Area = piece.into_iter().flatten().collect();
                    next.push(overlay_components(&area, b, OverlayRule::Intersect));
                    next.push(overlay_components(&area, b, OverlayRule::Difference));
                }
                next.push(overlay_components(b, &covered, OverlayRule::Difference));
                covered = overlay(&covered, b, OverlayRule::Union);
                pieces = next;
            }
            pieces.into_iter().flatten().collect()
        }
    };
    out.into_iter().filter(|a| area_size(a) > 0.01).collect()
}

/// An area as a box on the slide and SVG path data relative to it.
fn area_shape(area: &Area) -> Option<Value> {
    let pts = area.iter().flatten();
    let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
    for p in pts {
        x0 = x0.min(p[0]);
        y0 = y0.min(p[1]);
        x1 = x1.max(p[0]);
        y1 = y1.max(p[1]);
    }
    if !(x1 > x0 && y1 > y0) {
        return None;
    }
    let f = |v: f64| {
        let s = format!("{v:.2}");
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    };
    let mut d = String::new();
    for c in area {
        for (i, p) in c.iter().enumerate() {
            d += &format!("{}{} {} ", if i == 0 { "M" } else { "L" }, f(p[0] - x0), f(p[1] - y0));
        }
        d += "Z ";
    }
    Some(json!({ "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0, "path": d.trim_end(), "pathW": x1 - x0, "pathH": y1 - y0 }))
}

#[derive(Deserialize)]
pub struct MergeReq {
    /// union | combine | fragment | intersect | subtract
    pub mode: String,
    /// In selection order: the first one's look is kept.
    pub shapes: Vec<ShapeIn>,
}

/// `[{x, y, w, h, path, pathW, pathH}]`: the merged shapes.
pub fn merge(r: MergeReq) -> Res {
    if !matches!(r.mode.as_str(), "union" | "combine" | "fragment" | "intersect" | "subtract") {
        return Err(format!("unknown merge {}", r.mode));
    }
    if r.shapes.len() < 2 {
        return Err("select two or more shapes".into());
    }
    let areas: Vec<Area> = r.shapes.iter().map(area_of).collect();
    to_value(merge_areas(&r.mode, &areas).iter().filter_map(area_shape).collect::<Vec<_>>())
}

#[derive(Deserialize)]
pub struct ToPathReq {
    pub shape: ShapeIn,
}

/// Edit Points on a preset: its outline as path data in its own box (curves kept).
pub fn to_path(r: ToPathReq) -> Res {
    let paths = outline(&r.shape);
    let mut all = BezPath::new();
    for p in paths {
        all.extend(p.iter());
    }
    Ok(json!({ "path": svg_path(&all), "pathW": fin(r.shape.w, 1.0), "pathH": fin(r.shape.h, 1.0) }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectReq {
    pub from: ShapeIn,
    pub to: ShapeIn,
    /// Connection site index on each shape (`fromSite` / `toSite`, as the app sends them); none = the nearest pair.
    #[serde(default, alias = "from_site")]
    pub from_site: Option<usize>,
    #[serde(default, alias = "to_site")]
    pub to_site: Option<usize>,
}

/// The slide positions of a shape's connection sites (the blue dots a connector glues to).
fn sites(s: &ShapeIn) -> Vec<Point> {
    let (w, h) = (fin(s.w, 1.0).max(0.01), fin(s.h, 1.0).max(0.01));
    let local: Vec<Point> = match (&s.path, preset::build(s.shape.as_deref().unwrap_or("rect"), w, h, &s.adj)) {
        (None, Some(g)) if !g.sites.is_empty() => g.sites,
        _ => vec![Point::new(w / 2.0, 0.0), Point::new(0.0, h / 2.0), Point::new(w / 2.0, h), Point::new(w, h / 2.0)],
    };
    let a = affine(s);
    local.into_iter().map(|p| a * p).collect()
}

/// Where a connector between two shapes runs: `{x0, y0, x1, y1, fromSite, toSite}`.
pub fn connect(r: ConnectReq) -> Res {
    let (a, b) = (sites(&r.from), sites(&r.to));
    if a.is_empty() || b.is_empty() {
        return Err("no connection sites".into());
    }
    let pick = |v: &[Point], i: Option<usize>| i.and_then(|i| v.get(i).copied().map(|p| (i, p)));
    let (fi, fp, ti, tp) = match (pick(&a, r.from_site), pick(&b, r.to_site)) {
        (Some((fi, fp)), Some((ti, tp))) => (fi, fp, ti, tp),
        _ => {
            let mut best = (0, a[0], 0, b[0], f64::MAX);
            for (i, p) in a.iter().enumerate() {
                for (j, q) in b.iter().enumerate() {
                    let d = (*p - *q).hypot();
                    if d < best.4 {
                        best = (i, *p, j, *q, d);
                    }
                }
            }
            (best.0, best.1, best.2, best.3)
        }
    };
    to_value(json!({ "x0": fp.x, "y0": fp.y, "x1": tp.x, "y1": tp.y, "fromSite": fi, "toSite": ti }))
}

#[derive(Deserialize)]
pub struct SitesReq {
    pub shape: ShapeIn,
}

pub fn sites_of(r: SitesReq) -> Res {
    to_value(sites(&r.shape).iter().map(|p| [p.x, p.y]).collect::<Vec<_>>())
}

#[derive(Deserialize)]
pub struct CrossingsReq {
    pub from: ShapeIn,
    pub to: ShapeIn,
}

/// `crossings[i][j]`: whether the straight segment from `from`'s site i to `to`'s site j runs
/// through the inside of either shape (DeckCraft b774a93d · 80065e2f · 80ec074a · 0a96d35d). The
/// app's default connection sites (`connectorSites`) leave a facing pair that does for the
/// best-aligned pair that does not.
pub fn site_crossings(r: CrossingsReq) -> Res {
    let (a, b) = (sites(&r.from), sites(&r.to));
    let on_slide = |s: &ShapeIn| {
        let m = affine(s);
        filled_paths(s).into_iter().map(|(p, eo)| (m * p, eo)).collect::<Vec<_>>()
    };
    let (pa, pb) = (on_slide(&r.from), on_slide(&r.to));
    let rows: Vec<Vec<bool>> = a.iter().map(|p| b.iter().map(|q| crosses_paths(*p, *q, &pa) || crosses_paths(*p, *q, &pb)).collect()).collect();
    to_value(json!(rows))
}

/// Whether the segment p0–p1 passes through the inside of one of `paths` (slide space, each with
/// its even-odd flag). The outline, not the box: sites sit on it, and a preset's can be well inside
/// its box (a triangle's slanted edge, an ellipse's diagonal point). The segment's crossings with
/// each flattened path split it into pieces, and a piece whose middle is inside that path under its
/// own fill rule, and not on its edge (measured on the curve, not its chord), means it ran through.
/// Each path is judged on its own, as the slide fills them, so paths of opposite winding cannot
/// cancel; a zero-length segment, or one that only grazes an edge or a corner, crosses nothing.
fn crosses_paths(p0: Point, p1: Point, paths: &[(BezPath, bool)]) -> bool {
    use deckcraft_geom::KurboShape;
    use kurbo::ParamCurveNearest;
    let d = p1 - p0;
    if d.hypot2() <= 1e-12 {
        return false;
    }
    paths.iter().any(|(path, even_odd)| {
        let mut edges: Vec<(Point, Point)> = Vec::new();
        let (mut start, mut last) = (Point::ZERO, Point::ZERO);
        deckcraft_geom::preset_flatten(path, &mut |el| match el {
            PathEl::MoveTo(q) => {
                start = q;
                last = q;
            }
            PathEl::LineTo(q) => {
                edges.push((last, q));
                last = q;
            }
            PathEl::ClosePath => {
                edges.push((last, start));
                last = start;
            }
            _ => {}
        });
        let mut ts = vec![0.0f64, 1.0];
        for (q0, q1) in &edges {
            let e = *q1 - *q0;
            let den = d.x * e.y - d.y * e.x;
            if den.abs() <= 1e-12 {
                continue;
            }
            let r = *q0 - p0;
            let t = (r.x * e.y - r.y * e.x) / den;
            let u = (r.x * d.y - r.y * d.x) / den;
            if t > 1e-9 && t < 1.0 - 1e-9 && (-1e-9..=1.0 + 1e-9).contains(&u) {
                ts.push(t);
            }
        }
        ts.sort_by(f64::total_cmp);
        ts.windows(2).any(|w| {
            if w[1] - w[0] <= 1e-6 {
                return false;
            }
            let m = p0 + d * ((w[0] + w[1]) / 2.0);
            let inside = if *even_odd { path.winding(m) % 2 != 0 } else { path.winding(m) != 0 };
            inside && path.segments().map(|seg| seg.nearest(m, 1e-6).distance_sq.sqrt()).fold(f64::MAX, f64::min) > 1e-6
        })
    })
}

#[cfg(test)]
mod crossing_tests {
    use super::crosses_paths;
    use deckcraft_geom::{BezPath, Point};

    /// A rectangle outline; `clockwise` false reverses the winding.
    fn rect(x0: f64, y0: f64, x1: f64, y1: f64, clockwise: bool) -> BezPath {
        let corners = if clockwise { vec![(x0, y0), (x1, y0), (x1, y1), (x0, y1)] } else { vec![(x0, y0), (x0, y1), (x1, y1), (x1, y0)] };
        let mut p = BezPath::new();
        p.move_to(corners[0]);
        for c in &corners[1..] {
            p.line_to(*c);
        }
        p.close_path();
        p
    }

    #[test]
    fn a_segment_on_a_boundary_is_not_crossing() {
        let a = vec![(rect(0.0, 0.0, 100.0, 100.0, true), false)];
        assert!(!crosses_paths(Point::new(100.0, 50.0), Point::new(100.0, 50.0), &a), "a zero-length segment");
        assert!(!crosses_paths(Point::new(50.0, 0.0), Point::new(150.0, 0.0), &a), "along an edge");
        assert!(crosses_paths(Point::new(-10.0, 50.0), Point::new(110.0, 50.0), &a), "through the middle");
    }

    #[test]
    fn separately_filled_paths_of_opposite_winding_do_not_cancel() {
        let (p0, p1) = (Point::new(-10.0, 50.0), Point::new(110.0, 50.0));
        let paths = vec![(rect(0.0, 0.0, 100.0, 100.0, true), false), (rect(0.0, 0.0, 100.0, 100.0, false), false)];
        assert!(crosses_paths(p0, p1, &paths));
    }

    #[test]
    fn boundary_distance_follows_the_curve_not_its_chord() {
        let mut curved = BezPath::new();
        curved.move_to((0.0, 0.0));
        curved.line_to((100.0, 0.0));
        curved.quad_to((100.1, 50.0), (100.0, 100.0));
        curved.line_to((0.0, 100.0));
        curved.close_path();
        let (p0, p1) = (Point::new(100.0, 50.0), Point::new(100.0, 100.0));
        assert!(crosses_paths(p0, p1, &[(curved, false)]), "inside the curve's bulge");
        assert!(!crosses_paths(p0, p1, &[(rect(0.0, 0.0, 100.0, 100.0, true), false)]), "along a straight edge");
    }
}
