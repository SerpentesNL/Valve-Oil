//! Full calibration. One confirmation covers both existing printer routines.

mod drawing;
mod motion;
pub use motion::Motion;

use super::frame::CONTENT;
use super::Action;
use crate::data::commands::Call;
use crate::data::printer::Klippy;
use crate::data::state::State;
use crate::gfx::geom::Rect;
use crate::gfx::icons::Icon;
use crate::gfx::text::TextStyle;
use crate::ui::frame::Ui;
use crate::ui::widgets::{self, ButtonKind, Label, BOLD, CONTROL};
use serde_json::Value;
use std::time::{Duration, Instant};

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
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Ask,
    Confirm,
    Done,
}

#[derive(Clone, Debug, PartialEq, Default)]
pub enum Progress {
    #[default]
    Ready,
    Running(Operation),
    // The save reply and the subscription reporting the saved shaper can arrive in either order.
    Saving(Instant),
    Failed(Operation, String),
    Interrupted(Operation),
    Complete,
}

impl Progress {
    pub fn from_fixture(v: &Value) -> Self {
        match v["phase"].as_str() {
            Some("running-shaper") => Self::Running(Operation::Shaper),
            Some("running-bed") => Self::Running(Operation::Bed),
            Some("interrupted-bed") => Self::Interrupted(Operation::Bed),
            Some("complete") => Self::Complete,
            _ => Self::Ready,
        }
    }

    pub fn active(&self) -> bool {
        matches!(self, Self::Running(_) | Self::Saving(_))
    }

    pub fn allowed(&self, s: &State) -> bool {
        !self.active() && *self != Self::Complete && blocked(s).is_none()
    }

    pub fn disconnected(&mut self) {
        *self = match self {
            Self::Running(op) => Self::Interrupted(*op),
            Self::Saving(_) => Self::Interrupted(Operation::Shaper),
            Self::Complete => Self::Ready,
            _ => return,
        };
    }

    pub fn finish(&mut self, result: Result<(), &str>) {
        let Self::Running(op) = *self else { return };
        *self = match result {
            Err(message) => Self::Failed(op, message.to_owned()),
            Ok(()) if op == Operation::Shaper => Self::Saving(Instant::now() + Duration::from_secs(5)),
            Ok(()) => Self::Complete,
        };
    }

    pub fn deadline(&self) -> Option<Instant> {
        if let Self::Saving(until) = self {
            Some(*until)
        } else {
            None
        }
    }

    pub fn advance(&mut self, s: &State, now: Instant) -> Option<Call> {
        let Self::Saving(until) = *self else { return None };
        if now >= until || unsafe_to_move(s).is_some() {
            *self = Self::Interrupted(Operation::Shaper);
        } else if saved_shaper(s) && blocked(s).is_none() {
            *self = Self::Running(Operation::Bed);
            return Some(Operation::Bed.command());
        }
        None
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

fn unsafe_to_move(s: &State) -> Option<&'static str> {
    let p = &s.printer;
    if !s.connected || p.klippy != Klippy::Ready || p.text("print_stats", "state").is_empty() {
        return Some("Waiting for the printer.");
    }
    if p.job_active() {
        return Some("Wait for the print to finish.");
    }
    if ["manual_probe", "bed_screws"].iter().any(|name| p.has(name) && p.get(name, "is_active") != false)
        || crate::data::box_model::derive(s).busy
    {
        return Some("Wait for the printer to finish its current task.");
    }
    let has = |cmd: &str| s.commands.iter().any(|name| name == cmd);
    if !has("SHAPER_CALIBRATE") || !has("SAVE_CONFIG") || !has("M4029") {
        return Some("Full calibration is unavailable.");
    }
    if !p.has("extruder") || !p.has("heater_bed") {
        return Some("Waiting for the printer.");
    }
    if p.heaters(true).iter().any(|h| p.num(&h.object, "target") != Some(0.0)) {
        return Some("Turn off all heaters before measuring vibrations.");
    }
    None
}

fn blocked(s: &State) -> Option<&'static str> {
    if let Some(reason) = unsafe_to_move(s) {
        return Some(reason);
    }
    let p = &s.printer;
    if !matches!(p.text("idle_timeout", "state"), "Ready" | "Idle") {
        return Some("Wait for the printer to finish its current task.");
    }
    match p.get("configfile", "save_config_pending").as_bool() {
        Some(true) => return Some("Save or discard pending settings first."),
        None => return Some("Waiting for the printer."),
        Some(false) => {}
    }
    None
}

pub fn confirm(ui: &mut Ui<Action>, screen: Rect) {
    widgets::confirm_body(
        ui, screen, ui.tr("Start full calibration?"),
        ui.tr("The toolhead will move rapidly. The nozzle and bed will heat up. The printer will save both results and reset the print Z offset to zero."),
        Label::new(ui.tr("Back"), 16.0),
        (Label::new(ui.tr("Start"), 16.0), ButtonKind::Primary),
        Action::Dismiss, Action::Calibration(Act::Confirm),
    );
}

pub fn draw(ui: &mut Ui<Action>, s: &State, progress: &Progress, motion: &Motion) {
    use Operation::{Bed, Shaper};
    use Progress::*;
    let (title, detail) = match progress {
        Ready => ("Full calibration", "Fit a clean build plate and remove any prints or tools."),
        Running(Shaper) => ("Measuring vibrations", "Keep clear of the toolhead."),
        Saving(_) => ("Saving measurements", "Wait for the printer to save both axes."),
        Running(Bed) => ("Leveling the bed", "Keep clear of the hot nozzle and moving parts."),
        Complete => ("Calibration complete", "The printer saved the input shaper settings and bed mesh."),
        Interrupted(Bed) => ("Result unconfirmed", "Check the saved mesh in the browser under Tune → Bed."),
        Interrupted(Shaper) => {
            ("Result unconfirmed", "Bed leveling did not start. Check the printer before trying again.")
        }
        Failed(..) => ("Calibration failed", "Check the printer and heaters before trying again."),
    };
    widgets::card(ui, CONTENT);
    let r = CONTENT.inset(28.0);
    let color = match progress {
        Failed(..) | Interrupted(_) => ui.theme.warn,
        Complete => ui.theme.good,
        _ => ui.theme.ink,
    };
    widgets::text(ui, r.x, r.y, 36.0, ui.tr(title), TextStyle::new(26.0, BOLD), color);
    if let Running(op) = progress {
        if drawing::draw(ui, r, *op, motion, ui.tr(detail)) {
            return;
        }
    }
    let style = TextStyle::new(18.0, CONTROL);
    for (i, line) in widgets::wrap(ui, ui.tr(detail), &style, r.w, 2).iter().enumerate() {
        widgets::text(ui, r.x, r.y + 44.0 + i as f32 * 24.0, 24.0, line, style, ui.theme.ink_2);
    }
    if let Failed(_, error) = progress {
        widgets::text_fit(ui, r.x, r.y + 94.0, 20.0, error, TextStyle::new(15.0, CONTROL), ui.theme.warn, r.w);
    }
    for (op, title, icon, dy) in
        [(Shaper, "Input shaper", Icon::Move, 128.0), (Bed, "Bed leveling", Icon::Layers, 196.0)]
    {
        let saved = *progress == Complete
            || (op == Shaper && matches!(progress, Running(Bed) | Failed(Bed, _) | Interrupted(Bed)));
        let active = *progress == Running(op) || (op == Shaper && matches!(progress, Saving(_)));
        let y = r.y + dy;
        let (icon, ink, fill) = if saved {
            (Icon::Check, ui.theme.good, ui.theme.good_tint)
        } else if active {
            (Icon::LoaderCircle, ui.theme.accent_ink, ui.theme.accent_tint)
        } else {
            (icon, ui.theme.ink_2, ui.theme.surface)
        };
        let badge = Rect::new(r.x, y, 48.0, 48.0);
        widgets::rounded(ui, badge, 24.0, fill);
        widgets::centered_label(ui, badge, &Label::new("", 16.0).icon(icon, 26.0), CONTROL, 0.0, ink);
        widgets::text(
            ui,
            r.x + 64.0,
            y,
            48.0,
            ui.tr(title),
            TextStyle::new(20.0, BOLD),
            if active { ink } else { ui.theme.ink },
        );
        if saved {
            widgets::text_right(ui, r.right(), y, 48.0, ui.tr("Saved"), style, ink);
        }
    }
    if progress.active() {
        return;
    }
    let (label, action) = if *progress == Complete {
        ("Done", Act::Done)
    } else if let Some(reason) = blocked(s) {
        for (i, line) in widgets::wrap(ui, ui.tr(reason), &style, r.w, 2).iter().enumerate() {
            widgets::text(ui, r.x, r.bottom() - 56.0 + i as f32 * 24.0, 24.0, line, style, ui.theme.warn);
        }
        return;
    } else {
        ("Start calibration", Act::Ask)
    };
    let label = Label::new(ui.tr(label), 18.0);
    let w = label.width(ui).max(168.0) + 32.0;
    let button = Rect::new(r.right() - w, r.bottom() - 56.0, w, 56.0);
    widgets::button(ui, button, ButtonKind::Primary, label, Action::Calibration(action), true);
}
