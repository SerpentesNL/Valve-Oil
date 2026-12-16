//! The bed mesh's area and probe points (`vo_bed_mesh_grid`, issue #744), read as VO UI reads them
//! (`meshGridStatus`, `meshGridValues`, and `meshGridRange` in `ui/src/state/vo-settings.ts`) and as the Klipper module
//! takes them at its next start (`installer/klipper/extras/bed_mesh_grid.py`).

use super::printer::Printer;
use serde_json::Value;

/// The Klipper object, whose status is printer.cfg's own `[bed_mesh]` values and the limits, or empty while it can't
/// set the mesh.
pub const OBJECT: &str = "vo_bed_mesh_grid";

/// One of the three settings.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Field {
    /// `mesh_min`, saved as `vo_bed_mesh_min`.
    Min,
    /// `mesh_max`, saved as `vo_bed_mesh_max`.
    Max,
    /// `probe_count`, saved as `vo_bed_mesh_probe_count`.
    Count,
}

impl Field {
    pub const ALL: [Field; 3] = [Field::Min, Field::Max, Field::Count];

    /// The saved variable.
    pub fn variable(self) -> &'static str {
        match self {
            Field::Min => "vo_bed_mesh_min",
            Field::Max => "vo_bed_mesh_max",
            Field::Count => "vo_bed_mesh_probe_count",
        }
    }

    /// The `[bed_mesh]` option, as the module's status names it.
    fn option(self) -> &'static str {
        match self {
            Field::Min => "mesh_min",
            Field::Max => "mesh_max",
            Field::Count => "probe_count",
        }
    }

    fn index(self) -> usize {
        self as usize
    }
}

pub type Pair = [f64; 2];

/// What the module reports and the values Klipper builds the mesh from at its next start.
#[derive(Clone, Debug, PartialEq)]
pub struct Grid {
    /// printer.cfg's own mesh_min, mesh_max, and probe_count, by [`Field`].
    pub configured: [Pair; 3],
    /// The probe counts Klipper takes for the configured algorithm.
    pub limits: Pair,
    /// The area's smallest side, in mm.
    pub min_span: f64,
    /// The values in effect: each saved one the module takes, else printer.cfg's.
    pub values: [Pair; 3],
}

/// `[x, y]` of finite numbers, whole ones for a count; None for anything else (a JSON bool isn't a number).
fn pair(raw: &Value, whole: bool) -> Option<Pair> {
    let list = raw.as_array().filter(|l| l.len() == 2)?;
    let n = |v: &Value| v.as_f64().filter(|n| n.is_finite() && (!whole || n.fract() == 0.0));
    Some([n(&list[0])?, n(&list[1])?])
}

/// The grid, or None while the module isn't there or can't set the mesh (an empty status).
pub fn read(p: &Printer) -> Option<Grid> {
    if !p.has(OBJECT) {
        return None;
    }
    let status = |field: &str| p.get(OBJECT, field);
    let configured = [
        pair(status(Field::Min.option()), false)?,
        pair(status(Field::Max.option()), false)?,
        pair(status(Field::Count.option()), true)?,
    ];
    let limits = pair(status("probe_count_limits"), true)?;
    let min_span = status("min_span").as_f64().filter(|n| n.is_finite())?;
    let saved = |f: Field| pair(p.variable(f.variable()), f == Field::Count);
    let count = saved(Field::Count).filter(|c| c.iter().all(|n| (limits[0]..=limits[1]).contains(n)));
    let mut values = [
        saved(Field::Min).unwrap_or(configured[0]),
        saved(Field::Max).unwrap_or(configured[1]),
        count.unwrap_or(configured[2]),
    ];
    let inside = (0..2).all(|i| {
        values[0][i] >= configured[0][i] && values[1][i] <= configured[1][i] && values[1][i] - values[0][i] >= min_span
    });
    if !inside {
        values[0] = configured[0];
        values[1] = configured[1];
    }
    Some(Grid { configured, limits, min_span, values })
}

impl Grid {
    pub fn value(&self, f: Field) -> Pair {
        self.values[f.index()]
    }

    pub fn configured(&self, f: Field) -> Pair {
        self.configured[f.index()]
    }

    /// Whether the value in effect isn't printer.cfg's, so going back to it applies.
    pub fn differs(&self, f: Field) -> bool {
        self.value(f) != self.configured(f)
    }

    /// What the X (0) or Y (1) of `f` can be set to, given the others, in whole mm or points.
    pub fn range(&self, f: Field, axis: usize) -> (f64, f64) {
        let (low, high) = match f {
            Field::Count => (self.limits[0], self.limits[1]),
            Field::Min => (self.configured[0][axis], self.values[1][axis] - self.min_span),
            Field::Max => (self.values[0][axis] + self.min_span, self.configured[1][axis]),
        };
        (low.ceil(), high.floor())
    }

    /// `f`'s pair with `axis` set to `value`, the other axis as it is.
    pub fn with(&self, f: Field, axis: usize, value: f64) -> Pair {
        let mut out = self.value(f);
        out[axis] = value;
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn printer(variables: Value) -> Printer {
        let mut p = Printer::default();
        p.set_objects(&json!({"objects": ["save_variables", OBJECT]}));
        p.merge(&json!({
            OBJECT: {"mesh_min": [15.0, 15.0], "mesh_max": [305.0, 305.0], "probe_count": [7, 7],
                     "probe_count_limits": [4, 11], "min_span": 20.0},
            "save_variables": {"variables": variables},
        }));
        p
    }

    #[test]
    fn reads_the_mesh_as_vo_ui_and_the_module_do() {
        let g = read(&printer(json!({}))).unwrap();
        assert_eq!(g.values, [[15.0, 15.0], [305.0, 305.0], [7.0, 7.0]], "unsaved");
        assert!(Field::ALL.iter().all(|f| !g.differs(*f)));

        let g = read(&printer(json!({"vo_bed_mesh_min": [30, 20.5], "vo_bed_mesh_max": [290, 305],
                                     "vo_bed_mesh_probe_count": [11, 9]})))
        .unwrap();
        assert_eq!(g.values, [[30.0, 20.5], [290.0, 305.0], [11.0, 9.0]]);
        assert!(g.differs(Field::Min) && g.differs(Field::Max) && g.differs(Field::Count));

        // Counts outside the limits, not whole, not a pair, or not numbers keep printer.cfg's.
        for count in [json!([3, 3]), json!([12, 7]), json!([9.5, 9]), json!([9]), json!([true, 9]), json!("9,9")] {
            assert_eq!(read(&printer(json!({"vo_bed_mesh_probe_count": count}))).unwrap().values[2], [7.0, 7.0]);
        }
        // An area off printer.cfg's, or under min_span a side, keeps both corners.
        for (low, high) in [([10, 15], [305, 305]), ([15, 15], [306, 305]), ([200, 15], [219, 305])] {
            let g = read(&printer(json!({"vo_bed_mesh_min": low, "vo_bed_mesh_max": high}))).unwrap();
            assert_eq!((g.values[0], g.values[1]), ([15.0, 15.0], [305.0, 305.0]), "{low:?} {high:?}");
        }
        // An unreadable corner leaves only itself.
        let g = read(&printer(json!({"vo_bed_mesh_min": [15, "x"], "vo_bed_mesh_max": [290, 290]}))).unwrap();
        assert_eq!((g.values[0], g.values[1]), ([15.0, 15.0], [290.0, 290.0]));
        // A saved value equal to printer.cfg's offers no reset.
        let g = read(&printer(json!({"vo_bed_mesh_probe_count": [7, 7]}))).unwrap();
        assert!(!g.differs(Field::Count));
    }

    #[test]
    fn hidden_without_the_module_or_with_its_empty_status() {
        let mut p = Printer::default();
        p.set_objects(&json!({"objects": ["save_variables"]}));
        assert_eq!(read(&p), None, "no module");
        p.set_objects(&json!({"objects": ["save_variables", OBJECT]}));
        p.merge(&json!({OBJECT: {}}));
        assert_eq!(read(&p), None, "the mesh can't be set");
    }

    #[test]
    fn ranges_follow_the_other_corner_in_whole_mm() {
        let g = read(&printer(json!({"vo_bed_mesh_max": [290, 300]}))).unwrap();
        assert_eq!(g.range(Field::Min, 0), (15.0, 270.0));
        assert_eq!(g.range(Field::Min, 1), (15.0, 280.0));
        assert_eq!(g.range(Field::Max, 0), (35.0, 305.0));
        assert_eq!(g.range(Field::Count, 1), (4.0, 11.0));
        assert_eq!(g.with(Field::Max, 1, 250.0), [290.0, 250.0]);
        let mut p = printer(json!({}));
        p.merge(&json!({OBJECT: {"mesh_min": [15.5, 15.0]}}));
        assert_eq!(read(&p).unwrap().range(Field::Min, 0), (16.0, 285.0));
    }
}
