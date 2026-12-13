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
pub enum Operation {
    Shaper,
    Bed,
}

impl Operation {
    pub fn command(self) -> Call {
        // QIDI's combined M4032 would level the bed before measuring resonance.
        Call::gcode(
            match self {
                Self::Shaper => "TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0",
                Self::Bed => "M4029 R=0",
            }
            .into(),
        )
    }

    fn label(self) -> &'static str {
        match self {
            Self::Shaper => "Measure vibrations",
            Self::Bed => "Level bed",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Ask(Operation),
    Confirm(Operation),
    MeshChecked,
    AdjustZ,
    Restart,
}

/// The screen keeps progress across page changes. Only the matching Moonraker reply can advance a run.
#[derive(Clone, Debug, PartialEq, Default)]
pub enum Progress {
    #[default]
    Ready,
    Running(Operation),
    Failed(Operation, String),
    Interrupted(Operation),
    MeasureAgain,
    FirstLayer,
}

impl Progress {
    pub fn from_fixture(v: &Value) -> Self {
        match v["phase"].as_str() {
            Some("running-shaper") => Self::Running(Operation::Shaper),
            Some("running-bed") => Self::Running(Operation::Bed),
            Some("interrupted-bed") => Self::Interrupted(Operation::Bed),
            Some("first-layer") => Self::FirstLayer,
            _ => Self::Ready,
        }
    }

    fn next(&self, s: &State) -> Option<Operation> {
        match self {
            Self::Running(op) | Self::Failed(op, _) | Self::Interrupted(op) => Some(*op),
            Self::FirstLayer => None,
            Self::MeasureAgain => Some(Operation::Shaper),
            Self::Ready if !saved_shaper(s) => Some(Operation::Shaper),
            Self::Ready => Some(Operation::Bed),
        }
    }

    pub fn allowed(&self, s: &State, op: Operation) -> bool {
        !matches!(self, Self::Running(_)) && self.next(s) == Some(op) && blocked(s, op).is_none()
    }

    pub fn disconnected(&mut self) {
        *self = match self {
            Self::Running(op) | Self::Interrupted(op) => Self::Interrupted(*op),
            Self::Failed(..) => return,
            _ => Self::Ready,
        };
    }

    pub fn finish(&mut self, result: Result<(), &str>) {
        let Self::Running(op) = *self else { return };
        *self = match result {
            Err(message) => Self::Failed(op, message.to_owned()),
            Ok(()) if op == Operation::Shaper => Self::Ready,
            Ok(()) => Self::FirstLayer,
        };
    }
}

fn saved_shaper(s: &State) -> bool {
    let Some(warnings) = s.printer.get("vo_printer_warnings", "warnings").as_array() else { return false };
    s.printer.get("vo_macro_status", "input_shaper")["saved"] == true
        && !warnings.iter().any(|w| {
            matches!(
                w["id"].as_str(),
                Some("input_shaper_after_thr_firmware" | "input_shaper_uncalibrated" | "input_shaper_off")
            )
        })
}

fn blocked(s: &State, op: Operation) -> Option<&'static str> {
    let p = &s.printer;
    if !s.connected || p.klippy != Klippy::Ready || p.text("print_stats", "state").is_empty() {
        return Some("Waiting for the printer.");
    }
    if p.job_active() {
        return Some("Wait for the print to finish.");
    }
    if !matches!(p.text("idle_timeout", "state"), "Ready" | "Idle")
        || ["manual_probe", "bed_screws"].iter().any(|name| p.has(name) && p.get(name, "is_active") != false)
        || crate::data::box_model::derive(s).busy
    {
        return Some("Wait for the printer to finish its current task.");
    }
    match p.get("configfile", "save_config_pending").as_bool() {
        Some(true) => return Some("Save or discard pending settings first."),
        None => return Some("Waiting for the printer."),
        Some(false) => {}
    }
    let has = |cmd: &str| s.commands.iter().any(|name| name == cmd);
    match op {
        Operation::Shaper if !has("SHAPER_CALIBRATE") || !has("SAVE_CONFIG") => Some("Input shaper is unavailable."),
        Operation::Bed if !saved_shaper(s) => Some("Check the input shaper warning before leveling."),
        Operation::Bed if !has("M4029") => Some("Bed leveling is unavailable."),
        Operation::Shaper if !p.has("extruder") || !p.has("heater_bed") => Some("Waiting for the printer."),
        Operation::Shaper if p.heaters(true).iter().any(|h| p.num(&h.object, "target") != Some(0.0)) => {
            Some("Turn off all heaters before measuring vibrations.")
        }
        _ => None,
    }
}

pub fn confirm(ui: &mut Ui<Action>, screen: Rect, op: Operation) {
    let (title, body) = match op {
        Operation::Shaper => ("Measure vibrations?", "The toolhead will move rapidly on both axes. Keep clear until the printer saves the results."),
        Operation::Bed => ("Level the bed?", "The nozzle and bed will heat up and move. The printer will save the mesh and reset the print Z offset to zero."),
    };
    widgets::confirm_body(
        ui,
        screen,
        ui.tr(title),
        ui.tr(body),
        Label::new(ui.tr("Back"), 16.0),
        (Label::new(ui.tr(if op == Operation::Shaper { "Measure" } else { op.label() }), 16.0), ButtonKind::Primary),
        Action::Dismiss,
        Action::Calibration(Act::Confirm(op)),
    );
}

pub fn draw(ui: &mut Ui<Action>, s: &State, progress: &Progress) {
    let current = progress.next(s);
    let steps = [
        (Some(Operation::Shaper), "1. Input shaper"),
        (Some(Operation::Bed), "2. Bed leveling"),
        (None, "3. First layer"),
    ];
    let mut y = CONTENT.y;
    let mut done = true;
    for (op, title) in steps {
        let active = op == current;
        let height = if active { CONTENT.h - 2.0 * (80.0 + 12.0) } else { 80.0 };
        let r = Rect::new(CONTENT.x, y, CONTENT.w, height);
        y = r.bottom() + 12.0;
        widgets::card(ui, r);
        let inner = r.inset(20.0);
        let top = if active { inner.y } else { r.center_y() - 12.0 };
        let ink = if active { ui.theme.accent_ink } else { ui.theme.ink_2 };
        widgets::text(ui, inner.x, top, 24.0, ui.tr(title), TextStyle::new(18.0, BOLD), ink);
        if active {
            done = false;
            current_step(ui, s, progress, op, inner);
        } else if done {
            widgets::text_right(ui, inner.right(), top, 24.0, ui.tr("Saved"), TextStyle::new(15.0, CONTROL), ink);
        }
    }
}

fn current_step(ui: &mut Ui<Action>, s: &State, progress: &Progress, op: Option<Operation>, r: Rect) {
    let mut actions = Vec::with_capacity(2);
    let mut button = |label, kind, action| actions.push((label, kind, action));
    let message = match progress {
        Progress::Running(Operation::Shaper) => "Measuring vibrations. Keep clear of the toolhead.",
        Progress::Running(Operation::Bed) => "Leveling the bed. Keep clear of the hot nozzle and moving parts.",
        Progress::FirstLayer if s.printer.job_active() => {
            button("Adjust Z", ButtonKind::Primary, Action::Calibration(Act::AdjustZ));
            "Adjust the Z offset until the lines touch without gaps or ridges."
        }
        Progress::FirstLayer => {
            button("Choose file", ButtonKind::Primary, Action::Tab(super::Tab::Files));
            button("Start over", ButtonKind::Plain, Action::Calibration(Act::Restart));
            "Print a first-layer test. Adjust Z in Tune until the lines touch without ridges."
        }
        _ => {
            let Some(op) = op else { return };
            if let Some(reason) = blocked(s, op) {
                if op == Operation::Bed && !saved_shaper(s) && blocked(s, Operation::Shaper).is_none() {
                    button("Measure again", ButtonKind::Plain, Action::Calibration(Act::Restart));
                }
                reason
            } else if *progress == Progress::Interrupted(Operation::Bed) {
                button("Mesh checked", ButtonKind::Primary, Action::Calibration(Act::MeshChecked));
                button("Level again", ButtonKind::Plain, Action::Calibration(Act::Ask(op)));
                "Connection lost. Check the new mesh in the web interface under Tune → Bed."
            } else {
                button(op.label(), ButtonKind::Primary, Action::Calibration(Act::Ask(op)));
                if op == Operation::Bed {
                    button("Measure again", ButtonKind::Plain, Action::Calibration(Act::Restart));
                }
                match progress {
                    Progress::Interrupted(_) => "Connection lost. Check the printer before repeating the measurement.",
                    Progress::Failed(..) => "Calibration failed. Check the printer and heaters before trying again.",
                    _ if op == Operation::Shaper => "Clear the bed. The printer will measure vibrations on both axes.",
                    _ => "Fit a clean build plate and remove any prints or tools.",
                }
            }
        }
    };
    let style = TextStyle::new(16.0, CONTROL);
    let warn = matches!(progress, Progress::Interrupted(_) | Progress::Failed(..));
    let color = if warn { ui.theme.warn } else { ui.theme.ink };
    let mut y = r.y + 32.0;
    for line in widgets::wrap(ui, ui.tr(message), &style, r.w, 2) {
        widgets::text(ui, r.x, y, 22.0, &line, style, color);
        y += 22.0;
    }
    if let Progress::Failed(_, error) = progress {
        widgets::text_fit(ui, r.x, y, 20.0, error, TextStyle::new(14.0, CONTROL), ui.theme.ink_2, r.w);
    }
    let mut right = r.right();
    for (label, kind, action) in actions {
        let label = Label::new(ui.tr(label), 16.0);
        let w = label.width(ui).max(156.0) + 16.0;
        let b = Rect::new(right - w, r.bottom() - 56.0, w, 56.0);
        widgets::button(ui, b, kind, label, action, true);
        right = b.x - 12.0;
    }
}
