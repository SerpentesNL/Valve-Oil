//! Guided printer calibration: input shaper, QIDI's full bed routine, then the print's existing Z offset controls.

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
    Bed,
    ZOffset,
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub enum Phase {
    #[default]
    Ready,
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
    pub bed_done: bool,
    /// Local command generation: an old reply after an interrupted command cannot complete a later run.
    pub command_id: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Run,
    ConfirmRun,
    ConfirmBed,
    OpenPrintTune,
}

/// The direct Klipper sequence avoids QIDI's `M4032`, whose order is not the stock calibration order.
pub const INPUT_SHAPER_SCRIPT: &str = "TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0";
pub const BED_SCRIPT: &str = "M4029 R=0";

pub fn input_shaper() -> Call {
    Call::gcode(INPUT_SHAPER_SCRIPT.into())
}

pub fn bed() -> Call {
    Call::gcode(BED_SCRIPT.into())
}

fn warning_after_thr(s: &State) -> bool {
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

/// A saved shaper is retained unless Valve Oil says THR firmware made it stale.
pub fn needs_shaper(s: &State) -> bool {
    !saved_shaper(s) || warning_after_thr(s)
}

pub fn step(s: &State, view: &CalibrationView) -> Step {
    if view.phase == Phase::Interrupted(Step::InputShaper) || (needs_shaper(s) && !view.shaper_done) {
        Step::InputShaper
    } else if !view.bed_done {
        Step::Bed
    } else {
        Step::ZOffset
    }
}

fn has_command(s: &State, command: &str) -> bool {
    s.commands.iter().any(|c| c == command)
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
    if s.printer.text("idle_timeout", "state").eq_ignore_ascii_case("printing") {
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
        Step::InputShaper if !has_command(s, "SHAPER_CALIBRATE") || !has_command(s, "SAVE_CONFIG") => {
            Some("Input shaper calibration is unavailable on this printer.")
        }
        Step::Bed if !has_command(s, "M4029") => Some("QIDI full bed leveling is unavailable on this printer."),
        _ => None,
    }
}

pub fn run(s: &State, view: &mut CalibrationView) -> Option<Call> {
    let next = step(s, view);
    if blocked(s, next).is_some()
        || matches!(next, Step::ZOffset)
        || matches!(view.phase, Phase::Running(_) | Phase::Interrupted(Step::Bed))
    {
        return None;
    }
    view.command_id = view.command_id.wrapping_add(1);
    view.phase = Phase::Running(next);
    Some(match next {
        Step::InputShaper => input_shaper(),
        Step::Bed => bed(),
        Step::ZOffset => return None,
    })
}

pub fn completed(view: &mut CalibrationView) {
    let Phase::Running(step) = view.phase else { return };
    match step {
        Step::InputShaper => view.shaper_done = true,
        Step::Bed => view.bed_done = true,
        Step::ZOffset => {}
    }
    view.phase = Phase::Done(step);
}

pub fn failed(view: &mut CalibrationView, message: impl Into<String>) {
    if matches!(view.phase, Phase::Running(_)) {
        view.phase = Phase::Failed(message.into());
    }
}

pub fn interrupted(view: &mut CalibrationView) {
    if let Phase::Running(step) = view.phase {
        view.phase = Phase::Interrupted(step);
    }
}

pub fn confirm_bed(view: &mut CalibrationView) {
    if view.phase == Phase::Interrupted(Step::Bed) {
        view.bed_done = true;
        view.phase = Phase::Done(Step::Bed);
    }
}

fn action(a: Act) -> Action {
    Action::Calibration(a)
}

fn line(ui: &mut Ui<Action>, r: Rect, title: &'static str, status: &'static str, current: bool) {
    widgets::card(ui, r);
    widgets::text(ui, r.x + 14.0, r.y + 11.0, 20.0, ui.tr(title), TextStyle::new(16.0, BOLD), ui.theme.ink);
    let color = if current { ui.theme.accent_ink } else { ui.theme.ink_2 };
    widgets::text(ui, r.x + 14.0, r.y + 35.0, 16.0, ui.tr(status), TextStyle::new(13.0, CONTROL), color);
}

pub fn draw(ui: &mut Ui<Action>, s: &State, view: &CalibrationView) {
    let current = step(s, view);
    let area = CONTENT;
    widgets::text(ui, area.x, area.y, 26.0, ui.tr("Full calibration"), TextStyle::new(20.0, BOLD), ui.theme.ink);
    let mut y = area.y + 36.0;
    let row =
        |ui: &mut Ui<Action>, y, title, status, now| line(ui, Rect::new(area.x, y, area.w, 58.0), title, status, now);
    row(
        ui,
        y,
        "1. Input shaper",
        if needs_shaper(s) {
            if view.shaper_done {
                "Done"
            } else {
                "Required"
            }
        } else {
            "Saved calibration kept"
        },
        current == Step::InputShaper,
    );
    y += 66.0;
    row(
        ui,
        y,
        "2. Full bed leveling",
        if view.bed_done { "Done" } else { "Next after input shaper" },
        current == Step::Bed,
    );
    y += 66.0;
    row(
        ui,
        y,
        "3. Print Z offset",
        if view.bed_done { "Use Tune during a first-layer print" } else { "Available after bed leveling" },
        current == Step::ZOffset,
    );
    y += 74.0;

    let (detail, button, enabled) = match &view.phase {
        Phase::Running(Step::InputShaper) => (ui.tr("Input shaper calibration is running. Keep clear of the printer.").to_owned(), "Running…", false),
        Phase::Running(Step::Bed) => (ui.tr("QIDI homes, cleans the nozzle, tilts and meshes the bed. It resets the saved print offset.").to_owned(), "Running…", false),
        Phase::Done(Step::InputShaper) => (ui.tr("Input shaper saved. Run full bed leveling next.").to_owned(), "Run full bed leveling", blocked(s, Step::Bed).is_none()),
        Phase::Done(Step::Bed) => (ui.tr("Bed leveling saved. Start a first-layer print, then set the print Z offset in Tune.").to_owned(), "Open Print Tune", s.printer.job_active()),
        Phase::Failed(message) => (message.clone(), if current == Step::InputShaper { "Run input shaper" } else { "Run full bed leveling" }, blocked(s, current).is_none()),
        Phase::Interrupted(Step::Bed) => (ui.tr("Connection was lost. Check the saved mesh in Valve Oil UI before confirming the bed result.").to_owned(), "I checked the saved mesh", s.connected && s.printer.klippy == Klippy::Ready),
        Phase::Interrupted(Step::InputShaper | Step::ZOffset) => (ui.tr("Connection or Klipper restarted before the save was confirmed. Check the printer before manually running this step again.").to_owned(), "Run input shaper", blocked(s, current).is_none()),
        _ if current == Step::InputShaper => (ui.tr("Turns off heaters, homes with G28, runs SHAPER_CALIBRATE, then saves without requesting a restart.").to_owned(), "Run input shaper", blocked(s, current).is_none()),
        _ if current == Step::Bed => (ui.tr("Runs QIDI M4029 R=0. Q2 firmware may restart even though it ignores R=0.").to_owned(), "Run full bed leveling", blocked(s, current).is_none()),
        _ => (ui.tr("The existing Print → Tune Z-offset controls are available only while a print is active.").to_owned(), "Open Print Tune", s.printer.job_active()),
    };
    let style = TextStyle::new(13.0, CONTROL);
    for (index, line) in widgets::wrap(ui, &detail, &style, area.w, 3).iter().enumerate() {
        widgets::text(ui, area.x, y + index as f32 * 18.0, 18.0, line, style, ui.theme.ink_2);
    }
    let act = if view.phase == Phase::Interrupted(Step::Bed) {
        Act::ConfirmBed
    } else if current == Step::ZOffset {
        Act::OpenPrintTune
    } else {
        Act::Run
    };
    if enabled {
        widgets::button(
            ui,
            Rect::new(area.right() - 230.0, area.bottom() - 54.0, 230.0, 48.0),
            ButtonKind::Primary,
            Label::new(ui.tr(button), 15.0),
            action(act),
            true,
        );
    }
    if let Some(reason) = blocked(s, current).filter(|_| !matches!(view.phase, Phase::Running(_))) {
        widgets::text(
            ui,
            area.x,
            area.bottom() - 28.0,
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
        bed_done: v["bed_done"].as_bool().unwrap_or(false),
        ..CalibrationView::default()
    };
    view.phase = match v["phase"].as_str() {
        Some("running-shaper") => Phase::Running(Step::InputShaper),
        Some("running-bed") => Phase::Running(Step::Bed),
        Some("done-shaper") => Phase::Done(Step::InputShaper),
        Some("done-bed") => Phase::Done(Step::Bed),
        Some("interrupted") => Phase::Interrupted(Step::Bed),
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
            commands: vec!["SHAPER_CALIBRATE".into(), "SAVE_CONFIG".into(), "M4029".into()],
            ..State::default()
        };
        s.printer.set_objects(&json!({"objects": ["webhooks", "print_stats", "extruder", "heater_bed", "vo_macro_status", "vo_printer_warnings", "idle_timeout", "configfile"]}));
        s.printer.merge(&status);
        s
    }

    #[test]
    fn command_contract_preserves_qidi_order() {
        assert_eq!(
            input_shaper(),
            Call::gcode("TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0".into())
        );
        assert_eq!(bed(), Call::gcode("M4029 R=0".into()));
        assert!(!INPUT_SHAPER_SCRIPT.contains("M4032"));
    }

    #[test]
    fn lost_or_failed_reply_never_completes_a_running_step() {
        let mut view = CalibrationView { phase: Phase::Running(Step::Bed), ..CalibrationView::default() };
        interrupted(&mut view);
        assert_eq!(view.phase, Phase::Interrupted(Step::Bed));
        completed(&mut view);
        assert!(!view.bed_done);
        confirm_bed(&mut view);
        assert!(view.bed_done);
        view.phase = Phase::Running(Step::InputShaper);
        failed(&mut view, "Klipper error");
        assert_eq!(view.phase, Phase::Failed("Klipper error".into()));
        assert!(!view.shaper_done);
    }

    #[test]
    fn saved_shaper_skips_only_without_thr_warning() {
        let mut s = state(
            json!({"webhooks":{"state":"ready"}, "print_stats":{"state":"standby"}, "extruder":{"target":0}, "heater_bed":{"target":0}, "idle_timeout":{"state":"Ready"}, "configfile":{"save_config_pending":false}, "vo_macro_status":{"input_shaper":{"saved":true}}, "vo_printer_warnings":{"warnings":[]}}),
        );
        assert_eq!(step(&s, &CalibrationView::default()), Step::Bed);
        s.printer.merge(&json!({"vo_printer_warnings":{"warnings":[{"id":"input_shaper_after_thr_firmware"}]}}));
        assert_eq!(step(&s, &CalibrationView::default()), Step::InputShaper);
    }
}
