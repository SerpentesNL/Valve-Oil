//! Guided printer calibration: input shaper, phase correction where the printer has it, a full bed mesh, then the
//! print's existing Z offset controls. Valve Oil UI's Tune → Full calibration runs the same steps.

mod drawing;
mod motion;
pub use motion::Motion;

use super::frame::CONTENT;
use super::Action;
use crate::data::commands::Call;
use crate::data::printer::Klippy;
use crate::data::state::State;
use crate::gfx::geom::Rect;
use crate::gfx::text::TextStyle;
use crate::ui::frame::Ui;
use crate::ui::widgets::{self, ButtonKind, Label, BOLD, CONTROL};
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    InputShaper,
    Phase,
    Bed,
    ZOffset,
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub enum Phase {
    #[default]
    Ready,
    /// The page's own G28 before a step, so the step's status says the printer is homing.
    Homing(Step),
    Running(Step),
    Done(Step),
    Failed(String),
    Interrupted(Step),
}

/// The calibration page's session-only progress. Klipper owns the saved calibration; the screen does not infer a
/// completed command after a lost reply.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct CalibrationView {
    pub phase: Phase,
    pub shaper_done: bool,
    pub phase_done: bool,
    pub bed_done: bool,
    /// Local command generation: an old reply after an interrupted command cannot complete a later run.
    pub command_id: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Run,
    /// Run a step that's already done again.
    Again(Step),
    ConfirmRun,
    ConfirmBed,
    OpenPrintTune,
}

/// Shake&Tune's input shaper calibration, as Valve Oil UI's Motion runs it: each axis's low vibrations shaper, used and
/// saved without restarting Klipper, and a run Motion lists. QIDI's `M4032` levels the bed first, so it isn't used.
pub const INPUT_SHAPER_SCRIPT: &str = "AXES_SHAPER_CALIBRATION AXIS=ALL";
pub const PHASE_SCRIPT: &str = "VO_PHASE_CORRECTION_CALIBRATE";
const PHASE_OBJECT: &str = "vo_phase_correction";

/// After the page's home: Z tilt where the printer has it and Z homed again, as print start does, then a full bed mesh
/// saved as "default". Klipper's own mesh command where QIDI's adaptive `BED_MESH_CALIBRATE` wraps it.
fn bed_script(s: &State) -> String {
    let mesh = if has_command(s, "_BED_MESH_CALIBRATE") { "_BED_MESH_CALIBRATE" } else { "BED_MESH_CALIBRATE" };
    let tilt = if s.printer.has("z_tilt") { "Z_TILT_ADJUST\nG28 Z\n" } else { "" };
    format!("{tilt}{mesh} PROFILE=default\nSAVE_CONFIG RESTART=0")
}

fn script(s: &State, step: Step) -> Option<Call> {
    match step {
        Step::InputShaper => Some(Call::gcode(INPUT_SHAPER_SCRIPT.into())),
        Step::Phase => Some(Call::gcode(PHASE_SCRIPT.into())),
        Step::Bed => Some(Call::gcode(bed_script(s))),
        Step::ZOffset => None,
    }
}

fn shaper_warning(s: &State) -> bool {
    s.printer.get("vo_printer_warnings", "warnings").as_array().into_iter().flatten().any(|w| {
        matches!(
            w["id"].as_str(),
            Some("input_shaper_after_thr_firmware" | "input_shaper_uncalibrated" | "input_shaper_off")
        )
    })
}

fn saved_shaper(s: &State) -> bool {
    s.printer.get("vo_macro_status", "input_shaper")["saved"].as_bool() == Some(true)
}

/// A saved shaper is kept unless a warning says to run it again.
pub fn needs_shaper(s: &State) -> bool {
    !saved_shaper(s) || shaper_warning(s)
}

fn has_command(s: &State, command: &str) -> bool {
    s.commands.iter().any(|c| c == command)
}

/// Phase correction is a step where Valve Oil's Klipper has it and the printer's drivers support it.
pub fn has_phase(s: &State) -> bool {
    has_command(s, "VO_PHASE_CORRECTION_CALIBRATE") && s.printer.get(PHASE_OBJECT, "supported").as_bool() != Some(false)
}

/// A motor never calibrated, or whose driver setup changed since.
fn needs_phase(s: &State) -> bool {
    s.printer
        .get(PHASE_OBJECT, "motors")
        .as_object()
        .into_iter()
        .flatten()
        .any(|(_, m)| matches!(m["why"].as_str(), Some("not calibrated" | "setup changed")))
}

/// Phase correction measuring, started here or anywhere else.
fn phase_active(s: &State) -> bool {
    s.printer.get(PHASE_OBJECT, "active").as_bool() == Some(true) || !s.printer.get(PHASE_OBJECT, "phase").is_null()
}

/// A full bed mesh saved as the profile this page saves, "default".
fn saved_mesh(s: &State) -> bool {
    s.printer.get("bed_mesh", "profiles").get("default").is_some()
}

/// A mesh taken here, or a saved one, unless this page's own mesh was interrupted and wants checking.
fn bed_ready(s: &State, view: &CalibrationView) -> bool {
    view.bed_done || (saved_mesh(s) && view.phase != Phase::Interrupted(Step::Bed))
}

fn shaper_ready(s: &State, view: &CalibrationView) -> bool {
    view.shaper_done || !needs_shaper(s)
}

fn phase_ready(s: &State, view: &CalibrationView) -> bool {
    !has_phase(s) || view.phase_done || !needs_phase(s)
}

pub fn step(s: &State, view: &CalibrationView) -> Step {
    if view.phase == Phase::Interrupted(Step::InputShaper) || !shaper_ready(s, view) {
        Step::InputShaper
    } else if has_phase(s) && (view.phase == Phase::Interrupted(Step::Phase) || !phase_ready(s, view)) {
        Step::Phase
    } else if !bed_ready(s, view) {
        Step::Bed
    } else {
        Step::ZOffset
    }
}

fn busy(view: &CalibrationView) -> bool {
    matches!(view.phase, Phase::Homing(_) | Phase::Running(_))
}

impl CalibrationView {
    /// A step this page started is homing or running. The screen stays awake until it ends.
    pub fn active(&self) -> bool {
        busy(self)
    }

    /// The step this page's command is measuring, past its home.
    pub fn running(&self) -> Option<Step> {
        match self.phase {
            Phase::Running(step) => Some(step),
            _ => None,
        }
    }
}

/// Why the next printer command cannot be sent. The checks run again in the app before any command is sent.
pub fn blocked(s: &State, step: Step) -> Option<&'static str> {
    if !s.connected {
        return Some("Moonraker is offline.");
    }
    if s.printer.klippy != Klippy::Ready {
        return Some("Wait for Klipper to be ready.");
    }
    if s.printer.job_active() {
        return Some("Finish or cancel the print before calibration.");
    }
    if s.printer.text("idle_timeout", "state").eq_ignore_ascii_case("printing") || phase_active(s) {
        return Some("Wait for the current printer operation to finish.");
    }
    if step == Step::InputShaper
        && s.printer.heaters(false).iter().any(|h| s.printer.num(&h.object, "target").unwrap_or(0.0) > 0.0)
    {
        return Some("Set every printer heater target to 0°C first.");
    }
    if s.printer.has("configfile") {
        match s.printer.get("configfile", "save_config_pending").as_bool() {
            Some(false) => {}
            Some(true) => return Some("Save or discard pending configuration changes first."),
            None => return Some("Wait for the configuration status before calibrating."),
        }
    }
    match step {
        Step::InputShaper if !has_command(s, "AXES_SHAPER_CALIBRATION") || !has_command(s, "SAVE_CONFIG") => {
            Some("Input shaper calibration is unavailable on this printer.")
        }
        Step::Bed if !has_command(s, "BED_MESH_CALIBRATE") => Some("A bed mesh is unavailable on this printer."),
        _ => None,
    }
}

fn order(step: Step) -> u8 {
    match step {
        Step::InputShaper => 0,
        Step::Phase => 1,
        Step::Bed => 2,
        Step::ZOffset => 3,
    }
}

/// Whether `target` can start now: the next step, or one already done whose earlier steps are done too. A bed mesh
/// that wasn't confirmed is checked before it runs again.
pub fn can_run(s: &State, view: &CalibrationView, target: Step) -> bool {
    target != Step::ZOffset
        && (target != Step::Phase || has_phase(s))
        && order(target) <= order(step(s, view))
        && blocked(s, target).is_none()
        && !busy(view)
        && !(target == Step::Bed && view.phase == Phase::Interrupted(Step::Bed))
}

/// Starts `target`: its G28 first where the printer isn't homed, else its command. The step counts as done again only
/// once this run finishes.
pub fn run(s: &State, view: &mut CalibrationView, target: Step) -> Option<Call> {
    if !can_run(s, view, target) {
        return None;
    }
    match target {
        Step::InputShaper => view.shaper_done = false,
        Step::Phase => view.phase_done = false,
        Step::Bed => view.bed_done = false,
        Step::ZOffset => {}
    }
    view.command_id = view.command_id.wrapping_add(1);
    if s.printer.text("toolhead", "homed_axes") != "xyz" {
        view.phase = Phase::Homing(target);
        return Some(Call::gcode("G28".into()));
    }
    view.phase = Phase::Running(target);
    script(s, target)
}

/// The printer answered the running command. After the page's G28 it gives the step's own command to send next.
pub fn completed(s: &State, view: &mut CalibrationView) -> Option<Call> {
    match view.phase {
        Phase::Homing(step) => {
            view.phase = Phase::Running(step);
            script(s, step)
        }
        Phase::Running(step) => {
            match step {
                Step::InputShaper => view.shaper_done = true,
                Step::Phase => view.phase_done = true,
                Step::Bed => view.bed_done = true,
                Step::ZOffset => {}
            }
            view.phase = Phase::Done(step);
            None
        }
        _ => None,
    }
}

pub fn failed(view: &mut CalibrationView, message: impl Into<String>) {
    if busy(view) {
        view.phase = Phase::Failed(message.into());
    }
}

pub fn interrupted(view: &mut CalibrationView) {
    if let Phase::Homing(step) | Phase::Running(step) = view.phase {
        view.phase = Phase::Interrupted(step);
    }
}

pub fn confirm_bed(view: &mut CalibrationView) {
    if view.phase == Phase::Interrupted(Step::Bed) {
        view.bed_done = true;
        view.phase = Phase::Done(Step::Bed);
    }
}

/// The confirmation a step asks for: question, what happens, and the button that starts it.
pub fn question(step: Step) -> (&'static str, &'static str) {
    match step {
        Step::InputShaper => (
            "Calibrate input shaper?",
            "The printer homes, then shakes the toolhead along X and Y. Clear the bed first.",
        ),
        Step::Phase => (
            "Calibrate phase correction?",
            "The printer homes, then moves the toolhead fast and loud across the bed. Clear the bed first.",
        ),
        Step::Bed | Step::ZOffset => {
            ("Run full bed mesh?", "The printer homes, then probes the whole bed. Clear the bed first.")
        }
    }
}

fn action(a: Act) -> Action {
    Action::Calibration(a)
}

fn running(view: &CalibrationView, step: Step, measuring: &'static str) -> Option<&'static str> {
    match view.phase {
        Phase::Homing(s) if s == step => Some("Homing…"),
        Phase::Running(s) if s == step => Some(measuring),
        _ => None,
    }
}

pub fn draw(ui: &mut Ui<Action>, s: &State, view: &CalibrationView, motion: &Motion) {
    let current = step(s, view);
    let phase = has_phase(s);
    let area = CONTENT;
    // While input shaper sweeps or the mesh probes, the page shows the measurement in place of the steps.
    if let Some(step) = view.running().filter(|&step| match step {
        Step::InputShaper => true,
        Step::Bed => motion.grid.is_some(),
        Step::Phase | Step::ZOffset => false,
    }) {
        let (title, status, number) = match step {
            Step::InputShaper => ("Input shaper", "Measuring resonance…", 1),
            _ => ("Full bed mesh", "Probing the bed…", if phase { 3 } else { 2 }),
        };
        let counter = format!("{number} / {}", if phase { 4 } else { 3 });
        widgets::text(ui, area.x, area.y, 36.0, ui.tr(title), TextStyle::new(26.0, BOLD), ui.theme.accent_ink);
        drawing::draw(ui, area, step, motion, ui.tr(status), &counter);
        return;
    }
    let shaper_status = running(view, Step::InputShaper, "Measuring resonance…").unwrap_or(if shaper_ready(s, view) {
        "Done"
    } else {
        "Not calibrated"
    });
    let phase_status = running(view, Step::Phase, "Measuring motor ripple…").unwrap_or(if phase_active(s) {
        "Measuring motor ripple…"
    } else if phase_ready(s, view) {
        "Done"
    } else {
        "Not calibrated"
    });
    let bed_status = running(view, Step::Bed, "Probing the bed…").unwrap_or(if bed_ready(s, view) {
        "Done"
    } else if view.phase == Phase::Interrupted(Step::Bed) {
        "Not confirmed"
    } else {
        "Not run here"
    });
    let offset_status =
        if bed_ready(s, view) { "Adjust in Print → Tune during a print" } else { "Run full bed mesh first." };
    let mut rows = vec![(Step::InputShaper, "Input shaper", shaper_status)];
    if phase {
        rows.push((Step::Phase, "Phase correction", phase_status));
    }
    rows.push((Step::Bed, "Full bed mesh", bed_status));
    rows.push((Step::ZOffset, "Print Z offset", offset_status));

    let mut y = area.y;
    for (index, (row, title, status)) in rows.into_iter().enumerate() {
        let r = Rect::new(area.x, y, area.w, 50.0);
        widgets::card(ui, r);
        if row != current && status == "Done" && can_run(s, view, row) {
            let label = if row == Step::Bed { "Mesh again" } else { "Calibrate again" };
            widgets::button(
                ui,
                Rect::new(r.right() - 216.0, r.y + 6.0, 210.0, 38.0),
                ButtonKind::Plain,
                Label::new(ui.tr(label), 14.0),
                action(Act::Again(row)),
                true,
            );
        }
        let title = format!("{}. {}", index + 1, ui.tr(title));
        widgets::text(ui, r.x + 14.0, r.y + 7.0, 20.0, &title, TextStyle::new(16.0, BOLD), ui.theme.ink);
        let color = if status == "Done" {
            ui.theme.good
        } else if row == current {
            ui.theme.accent_ink
        } else {
            ui.theme.ink_2
        };
        widgets::text(ui, r.x + 14.0, r.y + 28.0, 16.0, ui.tr(status), TextStyle::new(13.0, CONTROL), color);
        y += 56.0;
    }
    y += 4.0;

    let detail = match &view.phase {
        Phase::Failed(message) => message.clone(),
        Phase::Interrupted(Step::Bed) => {
            ui.tr("Connection was lost. Check the saved mesh in Valve Oil UI before confirming the bed result.").to_owned()
        }
        Phase::Interrupted(_) => ui
            .tr("The connection was interrupted, so the calibration wasn't confirmed. Check the printer before trying again.")
            .to_owned(),
        _ => ui
            .tr(match current {
                Step::InputShaper => "Shakes the toolhead along X and then Y, measures how the printer resonates, and saves the input shaper that cancels it. Takes about 5 minutes.",
                Step::Phase => "Moves the toolhead along each X and Y motor's diagonal at a range of speeds, measures each motor's ripple, and saves a correction that cancels it. Takes about 12 minutes.",
                Step::Bed => "",
                Step::ZOffset => "Start a print and watch the first layer. If it's too high or too low, adjust Z offset in Print → Tune while it prints. The printer keeps the new offset when the print ends.",
            })
            .to_owned(),
    };
    // The bed step's text is the web's, in parts: Z tilt only where the printer has it.
    let detail = if current == Step::Bed
        && matches!(view.phase, Phase::Ready | Phase::Homing(_) | Phase::Running(_) | Phase::Done(_))
    {
        let mut parts = Vec::new();
        if s.printer.has("z_tilt") {
            parts.push(ui.tr("Levels the bed with Z tilt."));
        }
        parts.push(
            ui.tr("Takes a full bed mesh and saves it as a bed profile named \"default\". Takes about 7 minutes."),
        );
        parts.push(ui.tr(if phase {
            "Run input shaper and phase correction first."
        } else {
            "Run input shaper first."
        }));
        parts.join(" ")
    } else {
        detail
    };
    let style = TextStyle::new(13.0, CONTROL);
    for (index, line) in widgets::wrap(ui, &detail, &style, area.w, 4).iter().enumerate() {
        widgets::text(ui, area.x, y + index as f32 * 18.0, 18.0, line, style, ui.theme.ink_2);
    }

    let (act, button, enabled) = if view.phase == Phase::Interrupted(Step::Bed) {
        (Act::ConfirmBed, "I checked the saved mesh", s.connected && s.printer.klippy == Klippy::Ready)
    } else if current == Step::ZOffset {
        (Act::OpenPrintTune, "Open Print Tune", s.printer.job_active())
    } else {
        let label = match current {
            Step::InputShaper => "Calibrate input shaper",
            Step::Phase => "Calibrate phase correction",
            _ => "Run full bed mesh",
        };
        (Act::Run, label, !busy(view) && blocked(s, current).is_none())
    };
    if enabled {
        widgets::button(
            ui,
            Rect::new(area.right() - 260.0, area.bottom() - 54.0, 260.0, 48.0),
            ButtonKind::Primary,
            Label::new(ui.tr(button), 15.0),
            action(act),
            true,
        );
    }
    // Bed screws, beside the step's button, between prints where the printer has a tool for them.
    let bed_screws = super::bed_screws::available(s) && !s.printer.job_active() && !busy(view);
    if bed_screws {
        super::bed_screws::entry(ui, area.x, area.bottom() - 6.0);
    }
    if let Some(reason) = blocked(s, current).filter(|_| !busy(view) && current != Step::ZOffset) {
        widgets::text(
            ui,
            area.x,
            area.bottom() - if bed_screws { 76.0 } else { 28.0 },
            16.0,
            ui.tr(reason),
            TextStyle::new(12.0, CONTROL),
            ui.theme.warn,
        );
    }
}

pub fn from_fixture(v: &Value) -> CalibrationView {
    let mut view = CalibrationView {
        shaper_done: v["shaper_done"].as_bool().unwrap_or(false),
        phase_done: v["phase_done"].as_bool().unwrap_or(false),
        bed_done: v["bed_done"].as_bool().unwrap_or(false),
        ..CalibrationView::default()
    };
    view.phase = match v["phase"].as_str() {
        Some("homing-shaper") => Phase::Homing(Step::InputShaper),
        Some("running-shaper") => Phase::Running(Step::InputShaper),
        Some("running-phase") => Phase::Running(Step::Phase),
        Some("running-bed") => Phase::Running(Step::Bed),
        Some("done-shaper") => Phase::Done(Step::InputShaper),
        Some("done-bed") => Phase::Done(Step::Bed),
        Some("interrupted-bed") => Phase::Interrupted(Step::Bed),
        Some("failed") => Phase::Failed(v["message"].as_str().unwrap_or("Calibration command failed.").into()),
        _ => Phase::Ready,
    };
    view
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn state(status: Value) -> State {
        let mut s = State {
            connected: true,
            commands: vec![
                "AXES_SHAPER_CALIBRATION".into(),
                "SAVE_CONFIG".into(),
                "BED_MESH_CALIBRATE".into(),
                "_BED_MESH_CALIBRATE".into(),
                "VO_PHASE_CORRECTION_CALIBRATE".into(),
            ],
            ..State::default()
        };
        s.printer.set_objects(&json!({"objects": ["webhooks", "print_stats", "extruder", "heater_bed", "toolhead", "vo_macro_status", "vo_printer_warnings", "vo_phase_correction", "idle_timeout", "configfile"]}));
        s.printer.merge(&status);
        s
    }

    fn idle(extra: Value) -> State {
        let mut s = state(
            json!({"webhooks":{"state":"ready"}, "print_stats":{"state":"standby"}, "extruder":{"target":0}, "heater_bed":{"target":0}, "toolhead":{"homed_axes":""}, "idle_timeout":{"state":"Ready"}, "configfile":{"save_config_pending":false}, "vo_macro_status":{"input_shaper":{"saved":true}}, "vo_printer_warnings":{"warnings":[]}, "vo_phase_correction":{"supported":true, "motors":{"stepper_x":{"why":null}, "stepper_y":{"why":null}}}}),
        );
        s.printer.merge(&extra);
        s
    }

    #[test]
    fn command_contract_preserves_the_order() {
        let s = idle(json!({}));
        assert_eq!(script(&s, Step::InputShaper), Some(Call::gcode("AXES_SHAPER_CALIBRATION AXIS=ALL".into())));
        assert_eq!(script(&s, Step::Phase), Some(Call::gcode("VO_PHASE_CORRECTION_CALIBRATE".into())));
        assert_eq!(
            script(&s, Step::Bed),
            Some(Call::gcode("_BED_MESH_CALIBRATE PROFILE=default\nSAVE_CONFIG RESTART=0".into()))
        );
        assert!(!INPUT_SHAPER_SCRIPT.contains("M4032"));
    }

    #[test]
    fn homes_first_then_sends_the_step() {
        let s = idle(json!({"vo_printer_warnings":{"warnings":[{"id":"input_shaper_after_thr_firmware"}]}}));
        let mut view = CalibrationView::default();
        assert_eq!(run(&s, &mut view, Step::InputShaper), Some(Call::gcode("G28".into())));
        assert_eq!(view.phase, Phase::Homing(Step::InputShaper));
        assert_eq!(completed(&s, &mut view), script(&s, Step::InputShaper));
        assert_eq!(view.phase, Phase::Running(Step::InputShaper));
        assert_eq!(completed(&s, &mut view), None);
        assert!(view.shaper_done);
    }

    #[test]
    fn lost_or_failed_reply_never_completes_a_running_step() {
        let mut view = CalibrationView { phase: Phase::Running(Step::Bed), ..CalibrationView::default() };
        interrupted(&mut view);
        assert_eq!(view.phase, Phase::Interrupted(Step::Bed));
        completed(&idle(json!({})), &mut view);
        assert!(!view.bed_done);
        confirm_bed(&mut view);
        assert!(view.bed_done);
        view.phase = Phase::Homing(Step::Phase);
        interrupted(&mut view);
        assert_eq!(view.phase, Phase::Interrupted(Step::Phase));
        view.phase = Phase::Running(Step::InputShaper);
        failed(&mut view, "Klipper error");
        assert_eq!(view.phase, Phase::Failed("Klipper error".into()));
        assert!(!view.shaper_done);
    }

    #[test]
    fn saved_calibrations_are_kept_unless_a_warning_or_motor_says_otherwise() {
        let s = idle(json!({}));
        assert_eq!(step(&s, &CalibrationView::default()), Step::Bed);
        let meshed = idle(json!({"bed_mesh":{"profiles":{"kamp":{}, "default":{}}}}));
        assert_eq!(step(&meshed, &CalibrationView::default()), Step::ZOffset);
        let interrupted = CalibrationView { phase: Phase::Interrupted(Step::Bed), ..CalibrationView::default() };
        assert_eq!(step(&meshed, &interrupted), Step::Bed);
        assert_eq!(step(&idle(json!({"bed_mesh":{"profiles":{"kamp":{}}}})), &CalibrationView::default()), Step::Bed);
        let s = idle(json!({"vo_phase_correction":{"motors":{"stepper_x":{"why":"not calibrated"}}}}));
        assert_eq!(step(&s, &CalibrationView::default()), Step::Phase);
        let s =
            idle(json!({"vo_phase_correction":{"supported":false, "motors":{"stepper_x":{"why":"not calibrated"}}}}));
        assert_eq!(step(&s, &CalibrationView::default()), Step::Bed);
        let s = idle(json!({"vo_printer_warnings":{"warnings":[{"id":"input_shaper_after_thr_firmware"}]}}));
        assert_eq!(step(&s, &CalibrationView::default()), Step::InputShaper);
    }

    #[test]
    fn a_done_step_runs_again_once_the_steps_before_it_are_done() {
        let s = idle(json!({"toolhead":{"homed_axes":"xyz"}, "bed_mesh":{"profiles":{"default":{}}}}));
        let mut view = CalibrationView::default();
        assert_eq!(step(&s, &view), Step::ZOffset);
        for target in [Step::InputShaper, Step::Phase, Step::Bed] {
            assert!(can_run(&s, &view, target), "{target:?}");
        }
        assert!(!can_run(&s, &view, Step::ZOffset));
        // A mesh run again counts once it finishes, not from the saved one before it.
        assert_eq!(run(&s, &mut view, Step::Bed), script(&s, Step::Bed));
        assert!(!can_run(&s, &view, Step::InputShaper), "one step at a time");
        interrupted(&mut view);
        assert_eq!(step(&s, &view), Step::Bed);
        assert!(!can_run(&s, &view, Step::Bed), "an unconfirmed mesh is checked first");
        assert!(can_run(&s, &view, Step::InputShaper));
        // A later step waits for an earlier one that isn't done.
        let s = idle(
            json!({"vo_printer_warnings":{"warnings":[{"id":"input_shaper_after_thr_firmware"}]}, "bed_mesh":{"profiles":{"default":{}}}}),
        );
        let view = CalibrationView::default();
        assert!(can_run(&s, &view, Step::InputShaper));
        assert!(!can_run(&s, &view, Step::Bed));
        assert!(!can_run(&s, &view, Step::Phase));
    }
}
