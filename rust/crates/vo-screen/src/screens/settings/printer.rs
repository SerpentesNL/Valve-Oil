//! Settings → Printer: Valve Oil's printer settings VO UI shows in its Settings → Printer, saved on the printer with
//! `SAVE_VARIABLE` as VO UI saves them, and a way to the timelapse's settings (VO UI's Settings → Timelapse). Motors off
//! when idle, and the auxiliary fan's speed while the chamber heats, are rows of choices, drawn as Screen's Sleep when
//! idle, as is what a Box slot runout does, with a Box. The load alert's tune opens a list, as VO UI's `<select>`, with
//! Play beside it, and its light is a switch, as is the light when a print finishes.

use super::{open_button, row, Act, Choose};
use crate::data::box_model::{runout_mode, RunoutMode};
use crate::data::printer::{Klippy, Printer};
use crate::data::qbox;
use crate::data::state::State;
use crate::gfx::geom::Rect;
use crate::gfx::icons::Icon;
use crate::gfx::text::TextStyle;
use crate::screens::frame::{CONTENT, RAIL};
use crate::screens::scroll;
use crate::screens::Action;
use crate::ui::frame::Ui;
use crate::ui::picker::{self, Choice};
use crate::ui::toggle;
use crate::ui::widgets::{self, lh, ButtonKind, Label, CONTROL, SEMIBOLD};

/// `vo_motors_off_minutes`' choices (`MOTORS_OFF_MINUTES` in VO UI's `state/vo-settings.ts`); 0 is never.
pub const MOTORS_OFF_CHOICES: [u32; 5] = [0, 5, 10, 30, 60];
const MOTORS_OFF_DEFAULT: u32 = 5;

/// The saved minutes as VO UI reads them: one of the choices, or the default for anything else.
pub fn motors_off_minutes(p: &Printer) -> u32 {
    let v = p.variable("vo_motors_off_minutes");
    let n = v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()));
    MOTORS_OFF_CHOICES.into_iter().find(|m| n == Some(*m as f64)).unwrap_or(MOTORS_OFF_DEFAULT)
}

/// `vo_chamber_heat_aux_fan`'s speeds in % (`CHAMBER_HEAT_AUX_FAN` in VO UI's `state/vo-settings.ts`); 0 is off.
pub const CHAMBER_AUX_FAN_CHOICES: [u32; 5] = [0, 25, 50, 75, 100];
const CHAMBER_AUX_FAN_DEFAULT: u32 = 50;

/// The saved speed as VO UI reads it: one of the choices, or the default for anything else.
pub fn chamber_aux_fan(p: &Printer) -> u32 {
    let v = p.variable("vo_chamber_heat_aux_fan");
    let n = v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()));
    CHAMBER_AUX_FAN_CHOICES.into_iter().find(|m| n == Some(*m as f64)).unwrap_or(CHAMBER_AUX_FAN_DEFAULT)
}

/// The chamber's auxiliary fan row shows with a chamber heater and an auxiliary fan (VO UI's `when`).
fn chamber_aux_fan_row(p: &Printer) -> bool {
    p.has("heater_generic chamber") && p.has("fan_generic auxiliary_cooling_fan")
}

/// `vo_load_alert_tune`'s choices (`LOAD_ALERT_TUNES` in VO UI's `state/vo-settings.ts`) with VO UI's names.
pub const TUNES: [(&str, &str); 7] = [
    ("fanfare", "Fanfare"),
    ("chime", "Chime"),
    ("cuckoo", "Cuckoo"),
    ("arcade", "Arcade"),
    ("robot", "Robot"),
    ("waltz", "Waltz"),
    ("off", "Off"),
];
const TUNE_DEFAULT: &str = "fanfare";

/// The saved tune as VO UI reads it: one of the choices, or the default for anything else.
pub fn tune(p: &Printer) -> &'static str {
    let v = p.variable("vo_load_alert_tune");
    let saved = v.as_str().map(|s| s.trim().to_lowercase());
    TUNES.iter().map(|(id, _)| *id).find(|id| saved.as_deref() == Some(*id)).unwrap_or(TUNE_DEFAULT)
}

/// A saved switch as VO UI reads one: `default` while unsaved.
fn switch(p: &Printer, name: &str, default: bool) -> bool {
    match p.variable(name) {
        serde_json::Value::Null => default,
        serde_json::Value::String(s) => {
            ["1", "true", "yes", "on", "enable", "enabled"].contains(&s.trim().to_lowercase().as_str())
        }
        serde_json::Value::Bool(b) => *b,
        v => v.as_f64().is_some_and(|n| n != 0.0),
    }
}

/// Whether the load alert lights the RGB light: on unless saved off.
pub fn alert_light(p: &Printer) -> bool {
    switch(p, "vo_load_alert_light", true)
}

/// Whether the RGB light breathes when a print finishes: on unless saved off.
pub fn finish_light(p: &Printer) -> bool {
    switch(p, "vo_finish_light", true)
}

/// The finished print light's row shows with `vo_finish_light` and the RGB light (VO UI's `when`).
fn finish_light_row(p: &Printer) -> bool {
    p.has("vo_finish_light") && p.has("neopixel RGB")
}

const FINISH_LIGHT_TITLE: &str = "Breathe the RGB light when a print finishes";

/// The runout row shows with `vo_box_runout_continue` and a Box (VO UI's `when`).
fn runout_row(p: &Printer) -> bool {
    p.has("vo_box_runout_continue") && qbox::box_count(p) > 0
}

const RUNOUT_TITLE: &str = "When a spool runs out";

/// The load alert's rows show (VO UI's `when`): the tune with `vo_load_alert`, the light also with the RGB light.
fn alert_rows(p: &Printer) -> (bool, bool) {
    let tune = p.has("vo_load_alert");
    (tune, tune && p.has("neopixel RGB"))
}

const ROW: f32 = 61.0;
const GAP: f32 = 12.0;

fn control_row_height(ui: &Ui<Action>, width: f32, title: &'static str, controls: f32) -> f32 {
    let needed = ui.measure(ui.tr(title), &TextStyle::new(16.0, SEMIBOLD)) + controls + GAP;
    ROW + if needed > width - 32.0 { lh(16.0) + 6.0 } else { 0.0 }
}

fn control_row(ui: &mut Ui<Action>, card: Rect, title: &'static str) -> Rect {
    if card.h > ROW {
        row(ui, Rect::new(card.x, card.y, card.w, card.h - ROW + 12.0), title, None, true);
        Rect::new(card.x + 16.0, card.bottom() - ROW + 6.0, card.w - 32.0, ROW - 12.0)
    } else {
        row(ui, card, title, None, true)
    }
}

/// Each choice's value and label, and the width of its button.
fn choice_widths<T>(ui: &Ui<Action>, choices: &[(T, String)]) -> (Vec<f32>, f32) {
    let widths: Vec<f32> = choices.iter().map(|(_, l)| 32.0 + ui.measure(l, &TextStyle::new(16.0, CONTROL))).collect();
    let total = widths.iter().sum::<f32>() + 6.0 * (widths.len() - 1) as f32;
    (widths, total)
}

fn choice_row_height<T>(ui: &Ui<Action>, title: &'static str, choices: &[(T, String)]) -> f32 {
    control_row_height(ui, viewport().w, title, choice_widths(ui, choices).1)
}

/// A card titled `title` with a button for each choice at its right, the chosen one on. Returns the card's bottom.
fn choice_row<T: Copy + PartialEq>(
    ui: &mut Ui<Action>,
    y: f32,
    title: &'static str,
    choices: &[(T, String)],
    chosen: T,
    act: fn(T) -> Act,
    enabled: bool,
) -> f32 {
    let c = viewport();
    let (widths, controls_w) = choice_widths(ui, choices);
    let card = Rect::new(c.x, y, c.w, control_row_height(ui, c.w, title, controls_w));
    widgets::card(ui, card);
    let r = control_row(ui, card, title);
    let mut x = r.right() - controls_w;
    for ((value, label), w) in choices.iter().zip(&widths) {
        let kind = if *value == chosen { ButtonKind::On } else { ButtonKind::Plain };
        let b = Rect::new(x, r.center_y() - 22.0, *w, 44.0);
        widgets::button(ui, b, kind, Label::new(label, 16.0), Action::Settings(act(*value)), enabled);
        x += w + 6.0;
    }
    card.bottom()
}

const MOTORS_OFF_TITLE: &str = "Motors off when idle";
const CHAMBER_AUX_FAN_TITLE: &str = "Auxiliary fan while the chamber heats";
const TUNE_TITLE: &str = "External spool load tune";

fn motors_off_choices(ui: &Ui<Action>, s: &State) -> Vec<(u32, String)> {
    MOTORS_OFF_CHOICES
        .iter()
        .map(|m| {
            let label = match (s.language(), *m) {
                (_, 0) => ui.tr("Never").to_string(),
                (crate::data::i18n::Language::English, _) => format!("{m} m"),
                (crate::data::i18n::Language::Russian, _) => format!("{m} мин"),
            };
            (*m, label)
        })
        .collect()
}

fn runout_choices(ui: &Ui<Action>) -> Vec<(RunoutMode, String)> {
    RunoutMode::ALL
        .into_iter()
        .map(|m| {
            let label = match m {
                RunoutMode::Pause => "Pause",
                RunoutMode::Type => "Same type",
                RunoutMode::TypeColor => "Same type and color",
            };
            (m, ui.tr(label).to_string())
        })
        .collect()
}

fn chamber_aux_fan_choices(ui: &Ui<Action>) -> Vec<(u32, String)> {
    CHAMBER_AUX_FAN_CHOICES
        .iter()
        .map(|p| (*p, if *p == 0 { ui.tr("Off").to_string() } else { format!("{p}%") }))
        .collect()
}

/// The load alert's tune: its name, and the widths of Play and of the tune's button.
fn tune_widths(ui: &Ui<Action>, s: &State) -> (&'static str, f32, f32) {
    let chosen = tune(&s.printer);
    let name = TUNES.iter().find(|(id, _)| *id == chosen).map_or("", |(_, n)| *n);
    let play_w = 32.0 + 16.0 + 8.0 + ui.measure(ui.tr("Play"), &TextStyle::new(16.0, CONTROL));
    let tune_w = 56.0 + ui.measure(ui.tr(name), &TextStyle::new(16.0, CONTROL));
    (name, play_w, tune_w)
}

fn tune_row_height(ui: &Ui<Action>, s: &State) -> f32 {
    let (_, play_w, tune_w) = tune_widths(ui, s);
    control_row_height(ui, viewport().w, TUNE_TITLE, play_w + 8.0 + tune_w)
}

/// The cards' heights, top to bottom, for the rows this printer shows.
fn card_heights(ui: &Ui<Action>, s: &State) -> Vec<f32> {
    let mut cards = vec![choice_row_height(ui, MOTORS_OFF_TITLE, &motors_off_choices(ui, s))];
    if chamber_aux_fan_row(&s.printer) {
        cards.push(choice_row_height(ui, CHAMBER_AUX_FAN_TITLE, &chamber_aux_fan_choices(ui)));
    }
    if runout_row(&s.printer) {
        cards.push(choice_row_height(ui, RUNOUT_TITLE, &runout_choices(ui)));
    }
    let (has_tune, has_light) = alert_rows(&s.printer);
    if has_tune {
        cards.push(tune_row_height(ui, s) + if has_light { ROW } else { 0.0 });
    }
    if finish_light_row(&s.printer) {
        cards.push(ROW);
    }
    if s.timelapse.present {
        cards.push(ROW);
    }
    cards
}

/// The part of Settings → Printer that scrolls.
pub fn viewport() -> Rect {
    CONTENT
}

/// How far Settings → Printer's rows overflow its viewport.
pub fn max_scroll(ui: &Ui<Action>, s: &State) -> f32 {
    let cards = card_heights(ui, s);
    let content = cards.iter().sum::<f32>() + GAP * (cards.len() - 1) as f32;
    scroll::overflow(content, viewport().h)
}

/// Draw Settings → Printer scrolled by `scroll` and clipped to its viewport, so off-screen controls cannot be tapped.
pub fn draw(ui: &mut Ui<Action>, s: &State, scroll: f32) {
    let scroll = scroll.clamp(0.0, max_scroll(ui, s));
    let hits = ui.hit_count();
    draw_rows(ui, s, viewport().y - scroll);
    scroll::clip(ui, viewport(), hits, RAIL);
}

fn draw_rows(ui: &mut Ui<Action>, s: &State, top: f32) {
    let c = viewport();
    let ready = s.printer.klippy == Klippy::Ready;
    let minutes = motors_off_choices(ui, s);
    let chosen = motors_off_minutes(&s.printer);
    let enabled = ready && s.printer.has("vo_motors_off");
    let mut y = choice_row(ui, top, MOTORS_OFF_TITLE, &minutes, chosen, Act::MotorsOff, enabled) + GAP;

    if chamber_aux_fan_row(&s.printer) {
        let speeds = chamber_aux_fan_choices(ui);
        let chosen = chamber_aux_fan(&s.printer);
        y = choice_row(ui, y, CHAMBER_AUX_FAN_TITLE, &speeds, chosen, Act::ChamberAuxFan, ready) + GAP;
    }

    if runout_row(&s.printer) {
        let modes = runout_choices(ui);
        y = choice_row(ui, y, RUNOUT_TITLE, &modes, runout_mode(&s.printer), Act::BoxRunout, ready) + GAP;
    }

    let (has_tune, has_light) = alert_rows(&s.printer);
    if has_tune {
        let chosen = tune(&s.printer);
        let (name, play_w, _) = tune_widths(ui, s);
        let play_label = Label::new(ui.tr("Play"), 16.0).icon(Icon::Play, 16.0);
        let height = tune_row_height(ui, s);
        let card = Rect::new(c.x, y, c.w, height + if has_light { ROW } else { 0.0 });
        widgets::card(ui, card);
        let r = control_row(ui, Rect::new(c.x, y, c.w, height), TUNE_TITLE);
        let play = Rect::new(r.right() - play_w, r.center_y() - 22.0, play_w, 44.0);
        let can_play = ready && chosen != "off";
        widgets::button(ui, play, ButtonKind::Plain, play_label, Action::Settings(Act::PlayTune), can_play);
        open_button(
            ui,
            play.x - 8.0,
            r.center_y(),
            ui.tr(name),
            Action::Settings(Act::Choose(Some(Choose::Tune))),
            ready,
        );
        if has_light {
            let at = Rect::new(c.x, y + height, c.w, ROW);
            let r = row(ui, at, "Light the RGB light while a load waits", None, false);
            let on = alert_light(&s.printer);
            let (tx, ty) = (r.right() - toggle::WIDTH, r.center_y() - toggle::HEIGHT / 2.0);
            toggle::toggle(ui, tx, ty, on, at, Action::Settings(Act::AlertLight(!on)), ready);
        }
        y = card.bottom() + GAP;
    }

    if finish_light_row(&s.printer) {
        let card = Rect::new(c.x, y, c.w, ROW);
        widgets::card(ui, card);
        let r = row(ui, card, FINISH_LIGHT_TITLE, None, true);
        let on = finish_light(&s.printer);
        let (tx, ty) = (r.right() - toggle::WIDTH, r.center_y() - toggle::HEIGHT / 2.0);
        toggle::toggle(ui, tx, ty, on, card, Action::Settings(Act::FinishLight(!on)), ready);
        y = card.bottom() + GAP;
    }

    if s.timelapse.present {
        let card = Rect::new(c.x, y, c.w, ROW);
        widgets::card(ui, card);
        let r = row(ui, card, "Timelapse", None, true);
        let shown = match &s.timelapse.settings {
            Some(_) if s.timelapse.enabled() => ui.tr("On"),
            Some(_) => ui.tr("Off"),
            None => ui.tr("Settings"),
        };
        open_button(ui, r.right(), r.center_y(), shown, Action::Settings(Act::Timelapse), s.connected);
    }
}

/// The tune's list, over the pane.
pub fn choices(ui: &mut Ui<Action>, s: &State, choose: Option<Choose>) {
    if choose != Some(Choose::Tune) {
        return;
    }
    let chosen = tune(&s.printer);
    let list: Vec<Choice<Action>> = TUNES
        .iter()
        .map(|(id, name)| Choice {
            label: ui.tr(name),
            action: Action::Settings(Act::Tune(id.to_string())),
            chosen: *id == chosen,
        })
        .collect();
    let screen = Rect::new(0.0, 0.0, 800.0, 480.0);
    picker::picker(ui, screen, ui.tr("External spool load tune"), &list, Action::Settings(Act::Choose(None)));
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_the_saved_minutes_as_vo_ui_does() {
        let mut p = Printer::default();
        p.set_objects(&json!({"objects": ["save_variables"]}));
        assert_eq!(motors_off_minutes(&p), 5, "unsaved");
        for (saved, shown) in [(json!(30), 30), (json!(0), 0), (json!(60.0), 60), (json!(15), 5), (json!("soon"), 5)] {
            p.merge(&json!({"save_variables": {"variables": {"vo_motors_off_minutes": saved}}}));
            assert_eq!(motors_off_minutes(&p), shown, "{saved}");
        }
    }

    fn frame(language: crate::data::i18n::Language, scroll: f32) -> crate::ui::frame::Frame<Action> {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/settings-printer.json");
        let (mut s, _) = crate::fixture::load(&path).unwrap();
        s.system.prefs.language = language;
        let look = crate::screens::Look::new(&s.identity);
        let fonts = crate::gfx::text::Fonts::new();
        let mut ui = Ui::new(&fonts, &look.theme, None).language(language);
        draw(&mut ui, &s, scroll);
        ui.finish()
    }

    #[test]
    fn printer_scroll_keeps_every_control_reachable_and_clipped() {
        use crate::data::i18n::Language;
        for language in [Language::English, Language::Russian] {
            let (top, bottom) = (frame(language, 0.0), frame(language, f32::MAX));
            let mut expected: Vec<Action> =
                MOTORS_OFF_CHOICES.iter().map(|m| Action::Settings(Act::MotorsOff(*m))).collect();
            expected.extend(CHAMBER_AUX_FAN_CHOICES.iter().map(|p| Action::Settings(Act::ChamberAuxFan(*p))));
            expected.extend(RunoutMode::ALL.map(|m| Action::Settings(Act::BoxRunout(m))));
            expected.extend([
                Action::Settings(Act::PlayTune),
                Action::Settings(Act::Choose(Some(Choose::Tune))),
                Action::Settings(Act::AlertLight(false)),
                Action::Settings(Act::FinishLight(false)),
                Action::Settings(Act::Timelapse),
            ]);
            for action in expected {
                assert!(
                    [top.hits.as_slice(), bottom.hits.as_slice()].into_iter().flatten().any(|(_, a)| *a == action),
                    "{language:?}: {action:?} is unreachable"
                );
            }
            for frame in [&top, &bottom] {
                assert!(frame.hits.iter().all(|(r, _)| {
                    r.x >= viewport().x
                        && r.right() <= viewport().right()
                        && r.y >= viewport().y
                        && r.bottom() <= viewport().bottom()
                }));
            }
        }
    }

    #[test]
    fn reads_the_chamber_aux_fan_speed_as_vo_ui_does() {
        let mut p = Printer::default();
        p.set_objects(
            &json!({"objects": ["save_variables", "heater_generic chamber", "fan_generic auxiliary_cooling_fan"]}),
        );
        assert_eq!(chamber_aux_fan(&p), 50, "unsaved");
        assert!(chamber_aux_fan_row(&p));
        for (saved, shown) in
            [(json!(0), 0), (json!(100.0), 100), (json!("25"), 25), (json!(40), 50), (json!("fast"), 50)]
        {
            p.merge(&json!({"save_variables": {"variables": {"vo_chamber_heat_aux_fan": saved}}}));
            assert_eq!(chamber_aux_fan(&p), shown, "{saved}");
        }
        p.set_objects(&json!({"objects": ["save_variables", "fan_generic auxiliary_cooling_fan"]}));
        assert!(!chamber_aux_fan_row(&p), "no chamber heater");
    }

    #[test]
    fn reads_the_load_alert_as_vo_ui_does() {
        let mut p = Printer::default();
        p.set_objects(&json!({"objects": ["save_variables", "vo_load_alert"]}));
        assert_eq!((tune(&p), alert_light(&p)), ("fanfare", true), "unsaved");
        assert_eq!(alert_rows(&p), (true, false), "no RGB light");
        for (saved, shown) in
            [(json!("Robot "), "robot"), (json!("off"), "off"), (json!("loud"), "fanfare"), (json!(3), "fanfare")]
        {
            p.merge(&json!({"save_variables": {"variables": {"vo_load_alert_tune": saved}}}));
            assert_eq!(tune(&p), shown, "{saved}");
        }
        for (saved, on) in [(json!(0), false), (json!(1), true), (json!("off"), false), (json!("yes"), true)] {
            p.merge(&json!({"save_variables": {"variables": {"vo_load_alert_light": saved}}}));
            assert_eq!(alert_light(&p), on, "{saved}");
        }
        p.set_objects(&json!({"objects": ["vo_load_alert", "neopixel RGB"]}));
        assert_eq!(alert_rows(&p), (true, true));
        p.set_objects(&json!({"objects": ["neopixel RGB"]}));
        assert_eq!(alert_rows(&p), (false, false));
    }

    #[test]
    fn reads_the_finish_light_as_vo_ui_does() {
        let mut p = Printer::default();
        p.set_objects(&json!({"objects": ["save_variables", "vo_finish_light"]}));
        assert!(finish_light(&p), "unsaved");
        assert!(!finish_light_row(&p), "no RGB light");
        for (saved, on) in [(json!(0), false), (json!(1), true), (json!("off"), false), (json!("yes"), true)] {
            p.merge(&json!({"save_variables": {"variables": {"vo_finish_light": saved}}}));
            assert_eq!(finish_light(&p), on, "{saved}");
        }
        p.set_objects(&json!({"objects": ["vo_finish_light", "neopixel RGB"]}));
        assert!(finish_light_row(&p));
        p.set_objects(&json!({"objects": ["neopixel RGB"]}));
        assert!(!finish_light_row(&p), "no module");
    }

    #[test]
    fn reads_the_runout_setting_as_vo_ui_does() {
        let mut p = Printer::default();
        p.set_objects(&json!({"objects": ["save_variables", "vo_box_runout_continue"]}));
        assert_eq!(runout_mode(&p), RunoutMode::Pause, "nothing saved or reported");
        assert!(!runout_row(&p), "no Box");
        p.merge(&json!({"vo_box_runout_continue": {"mode": "type"}}));
        assert_eq!(runout_mode(&p), RunoutMode::Type, "in use while unsaved");
        for (saved, shown) in [
            (json!(" Type_Color "), RunoutMode::TypeColor),
            (json!("pause"), RunoutMode::Pause),
            (json!("type"), RunoutMode::Type),
            (json!("later"), RunoutMode::Type),
            (json!(1), RunoutMode::Type),
        ] {
            p.merge(&json!({"save_variables": {"variables": {"vo_box_runout": saved, "box_count": 1}}}));
            assert_eq!(runout_mode(&p), shown, "{saved}");
        }
        assert!(runout_row(&p));
        p.set_objects(&json!({"objects": ["save_variables"]}));
        assert!(!runout_row(&p), "no vo_box_runout_continue");
    }
}
