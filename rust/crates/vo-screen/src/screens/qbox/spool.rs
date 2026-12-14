//! A slot's Spoolman spool (mockups `spoolman-pick*` and `spoolman-weight`, approved 2026-12-12): Spoolman's unarchived
//! spools with VO UI's material filter, sort, and search, No spool first, and the slot's own spool marked. One tap gives
//! the slot that spool, after VO UI's questions, with VO UI's command. The slot's spool has a pencil that sets the
//! filament left on it in Spoolman with the keypad. VO UI's Spool selection (`components/spoolman/SpoolSelectionDialog.tsx`)
//! does the same.
//!
//! The list is Spoolman's, read when the page opens (`State::spool_list`) and dropped when it's left.

use super::{BoxAction, Effect, Page};
use crate::data::commands;
use crate::data::format;
use crate::data::i18n::Language;
use crate::data::qbox::{slot_label, EXTERNAL_SLOT};
use crate::data::spoolman::{self as sm, Check, SortOrder, Spool};
use crate::data::state::{SpoolList, State};
use crate::gfx::color::Color;
use crate::gfx::geom::Rect;
use crate::gfx::icons::Icon;
use crate::gfx::text::TextStyle;
use crate::screens::frame::{CONTENT, RAIL};
use crate::screens::Action;
use crate::ui::frame::Ui;
use crate::ui::keyboard::{self, Keys};
use crate::ui::keypad::{self, KeypadLook};
use crate::ui::picker::{self, Choice};
use crate::ui::step::{Ring, Step};
use crate::ui::toggle;
use crate::ui::widgets::{self, lh, ButtonKind, Label, BOLD, CONTROL, REGULAR, SEMIBOLD};

/// The spool page's state, part of the Box tab's view.
#[derive(Clone, Debug, PartialEq)]
pub struct SpoolPage {
    pub slot: usize,
    /// Klipper has no `vo_spoolman`, so the choice sets Moonraker's active spool (VO UI's Change spool).
    pub active_only: bool,
    pub material: Option<String>,
    pub search: String,
    /// The keyboard, while the search is typed.
    pub keys: Option<Keys>,
    pub picker: Option<Picker>,
    /// A choice waiting on VO UI's questions: the spool (None for none) and the questions still to answer.
    pub ask: Option<(Option<u64>, Vec<Check>)>,
    /// Weight to edit, entry and whether the next digit replaces it.
    pub weight: Option<(Weight, String, bool)>,
    pub list_y: f32,
    /// How far the list was scrolled when the finger went down on it.
    pub drag: Option<f32>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Weight {
    Remaining(u64),
    Starting,
}

impl Weight {
    fn max(self, s: &State) -> u32 {
        match self {
            Self::Remaining(id) => spool_in_list(s, id).and_then(|sp| sp.initial_weight).unwrap_or(0.0).round() as u32,
            Self::Starting => 100_000,
        }
    }
}

/// A list of choices over the page.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Picker {
    Material,
    Sort,
}

/// What a touch on the spool page asks for.
#[derive(Clone, Debug, PartialEq)]
pub enum SpoolAct {
    /// A material, or every material.
    Material(Option<String>),
    /// Open a picker.
    Pick(Picker),
    /// Sort by a key; the key already chosen turns the order round.
    Sort(String),
    ClosePicker,
    /// Open the keyboard for the search.
    Search,
    Key(keyboard::Key),
    SearchDone,
    SearchClear,
    /// Give the slot this spool, or none.
    Choose(Option<u64>),
    /// Answer the question shown.
    Answer(bool),
    /// Open the keypad for the filament left on this spool.
    Weigh(u64),
    AutoCreate(bool),
    StartingWeight,
    WeighKey(keypad::Key),
}

impl From<SpoolAct> for Action {
    fn from(a: SpoolAct) -> Action {
        Action::Box(BoxAction::Spool(a))
    }
}

/// The most characters the search takes.
const SEARCH_LIMIT: usize = 40;
/// The most digits the filament left takes: up to 99999 g.
const WEIGHT_DIGITS: usize = 5;

impl SpoolPage {
    pub fn open(s: &State, slot: usize) -> SpoolPage {
        SpoolPage {
            slot,
            active_only: sm::slot_spools(&s.printer).is_none(),
            material: None,
            search: String::new(),
            keys: None,
            picker: None,
            ask: None,
            weight: None,
            list_y: 0.0,
            drag: None,
        }
    }

    /// The spool the slot has now, or the active spool without `vo_spoolman`.
    pub fn current(&self, s: &State) -> Option<u64> {
        match sm::slot_spools(&s.printer) {
            Some(ss) if !self.active_only => ss.spools.get(&self.slot).copied(),
            _ => s.spool.as_ref().map(|sp| sp.id),
        }
    }

    /// Something is open over the list: the keyboard, a picker, a question, or the keypad.
    pub fn covered(&self) -> bool {
        self.keys.is_some() || self.picker.is_some() || self.ask.is_some() || self.weight.is_some()
    }

    /// Back closes what's open over the list first.
    pub fn back(&mut self) {
        self.keys = None;
        self.picker = None;
        self.ask = None;
        self.weight = None;
    }
}

/// The top bar's title.
pub fn title(slot: usize, language: Language) -> String {
    match (slot == EXTERNAL_SLOT, language) {
        (true, Language::English) => "External spool · Spoolman".into(),
        (true, Language::Russian) => "Внешняя катушка · Spoolman".into(),
        (false, Language::English) => format!("Box {} · {} spool", slot / 4 + 1, slot_label(slot)),
        (false, Language::Russian) => format!("Box {} · катушка {}", slot / 4 + 1, slot_label(slot)),
    }
}

/// The spools shown, filtered and sorted.
pub fn shown(s: &State, p: &SpoolPage) -> Vec<Spool> {
    sm::selectable(s.spool_list.spools(), &p.search, p.material.as_deref(), &s.spool_sort)
}

fn spool_in_list(s: &State, id: u64) -> Option<&Spool> {
    s.spool_list.spools().iter().find(|sp| sp.id == id).or_else(|| s.slot_spools.get(&id))
}

/// Whether the slot's filament is at the toolhead, so a change during a print is checked as VO UI checks it.
fn loaded(s: &State, p: &SpoolPage) -> bool {
    match sm::slot_spools(&s.printer) {
        Some(ss) if !p.active_only => ss.loaded == Some(p.slot),
        // VO UI's Change spool is the active spool's, always checked.
        _ => true,
    }
}

/// What choosing sends.
fn choose(p: &SpoolPage, spool: Option<u64>) -> Effect {
    if p.active_only {
        Effect::Send(commands::active_spool(spool))
    } else {
        Effect::Send(commands::slot_spool(p.slot, spool))
    }
}

/// Only printers that report both fields support registration. Zero uses the catalog.
fn registration(s: &State) -> Option<(bool, u64)> {
    if !s.spoolman || !s.connected || s.printer.klippy != crate::data::printer::Klippy::Ready {
        return None;
    }
    let st = s.printer.status.get(sm::OBJECT)?;
    Some((st["auto_create"].as_bool()?, st["starting_weight"].as_u64().filter(|g| *g <= 100_000)?))
}

/// VO UI's `registrationCommand`: the switch alone keeps the saved starting weight, and a weight of 0 uses the
/// catalog's.
fn configure(on: bool, weight: Option<u32>) -> Effect {
    super::gcode(match weight {
        Some(grams) => format!("VO_SPOOLMAN_SLOT AUTO_CREATE=1 WEIGHT={grams}"),
        None => format!("VO_SPOOLMAN_SLOT AUTO_CREATE={}", u8::from(on)),
    })
}

/// Carries out a spool page action. The page closes after a choice, as VO UI's dialog does.
pub fn act(page: &mut Page, s: &State, a: SpoolAct) -> Vec<Effect> {
    let Page::Spool(p) = page else { return Vec::new() };
    match a {
        SpoolAct::Material(m) => {
            p.material = m;
            p.picker = None;
            p.list_y = 0.0;
        }
        SpoolAct::Pick(which) => p.picker = Some(which),
        SpoolAct::ClosePicker => p.picker = None,
        SpoolAct::Sort(key) => {
            p.picker = None;
            let order = if s.spool_sort.key == key {
                SortOrder { key, desc: !s.spool_sort.desc }
            } else {
                SortOrder { key, desc: false }
            };
            p.list_y = 0.0;
            return vec![Effect::Sort(order)];
        }
        SpoolAct::Search => p.keys = Some(Keys::new(&p.search, SEARCH_LIMIT)),
        SpoolAct::Key(k) => {
            if let Some(keys) = &mut p.keys {
                keys.press(k);
            }
        }
        SpoolAct::SearchDone => {
            if let Some(keys) = p.keys.take() {
                p.search = keys.text.trim().to_string();
                p.list_y = 0.0;
            }
        }
        SpoolAct::SearchClear => {
            p.search.clear();
            p.list_y = 0.0;
        }
        SpoolAct::Choose(spool) => {
            if spool.is_some_and(|id| spool_in_list(s, id).is_none()) {
                return Vec::new();
            }
            let meta = s.meta.get(s.printer.text("print_stats", "filename"));
            let chosen = spool.and_then(|id| spool_in_list(s, id));
            let questions = sm::questions(chosen, loaded(s, p), &s.printer, meta, s.spool_warn);
            if questions.is_empty() {
                let effect = choose(p, spool);
                *page = Page::Slots;
                return vec![effect, Effect::SpoolRows];
            }
            p.ask = Some((spool, questions));
        }
        SpoolAct::Answer(go) => {
            let Some((spool, mut left)) = p.ask.take() else { return Vec::new() };
            if !go {
                return Vec::new();
            }
            left.remove(0);
            if left.is_empty() {
                let effect = choose(p, spool);
                *page = Page::Slots;
                return vec![effect, Effect::SpoolRows];
            }
            p.ask = Some((spool, left));
        }
        SpoolAct::AutoCreate(on) => {
            if registration(s).is_some_and(|(current, _)| current != on) {
                return vec![configure(on, None)];
            }
        }
        SpoolAct::StartingWeight => {
            if let Some((true, grams)) = registration(s) {
                p.weight = Some((Weight::Starting, grams.to_string(), true));
            }
        }
        SpoolAct::Weigh(id) => {
            if let Some(sp) = spool_in_list(s, id).filter(|sp| sp.weighable()) {
                let now = sp.remaining_weight.unwrap_or(0.0).max(0.0).round() as u64;
                p.weight = Some((Weight::Remaining(id), now.to_string(), true));
            }
        }
        SpoolAct::WeighKey(key) => {
            let Some((kind, entry, selected)) = &mut p.weight else { return Vec::new() };
            let max = kind.max(s);
            match key {
                keypad::Key::Cancel => p.weight = None,
                keypad::Key::Card | keypad::Key::Off => {}
                keypad::Key::Set => {
                    if let Some(g) = entry.parse::<u32>().ok().filter(|g| *g <= max) {
                        let effect = match *kind {
                            Weight::Remaining(id) => Effect::SpoolWeight(id, g),
                            Weight::Starting if matches!(registration(s), Some((true, _))) => configure(true, Some(g)),
                            Weight::Starting => return Vec::new(),
                        };
                        p.weight = None;
                        return vec![effect];
                    }
                }
                keypad::Key::Digit(_) | keypad::Key::Delete => {
                    let from = if *selected && matches!(key, keypad::Key::Digit(_)) { "" } else { entry.as_str() };
                    let digits = if *kind == Weight::Starting { 6 } else { WEIGHT_DIGITS };
                    *entry = keypad::press_to(from, key, digits);
                    *selected = false;
                }
            }
        }
    }
    Vec::new()
}

// ---- layout -------------------------------------------------------------------------------------------------------

const GAP: f32 = 12.0;
const TOP_H: f32 = 44.0;
const ROW_H: f32 = 64.0;
const NONE_H: f32 = 52.0;
const ROW_GAP: f32 = 6.0;
const CHIP_GAP: f32 = 8.0;
const CHIP_STYLE: TextStyle = TextStyle::new(15.0, CONTROL);

/// Where the list scrolls.
fn viewport(s: &State) -> Rect {
    let rows = if registration(s).is_some() { 2.0 } else { 1.0 };
    let top = CONTENT.y + rows * (TOP_H + GAP);
    Rect::new(CONTENT.x, top, CONTENT.w, CONTENT.bottom() - top)
}

fn list_height(n: usize) -> f32 {
    NONE_H + n as f32 * (ROW_H + ROW_GAP)
}

/// How far the list scrolls.
pub fn max_scroll(s: &State, p: &SpoolPage) -> f32 {
    (list_height(shown(s, p).len()) - viewport(s).h).max(0.0)
}

/// A finger went down at (x, y): remembers the scroll when it's on the list.
pub fn press(p: &mut SpoolPage, s: &State, x: f32, y: f32) {
    p.drag = (!p.covered() && viewport(s).contains(x, y)).then_some(p.list_y);
}

/// A drag scrolls the list it started on. True when it moved.
pub fn drag(p: &mut SpoolPage, s: &State, from: (f32, f32), to: (f32, f32)) -> bool {
    let Some(base) = p.drag else { return false };
    let value = (base + from.1 - to.1).clamp(0.0, max_scroll(s, p));
    let moved = value != p.list_y;
    p.list_y = value;
    moved
}

/// The material choice's label.
fn material_label(ui: &Ui<Action>, m: Option<&str>) -> String {
    m.map_or_else(|| ui.tr("All materials").to_string(), String::from)
}

fn sort_label(key: &str) -> &'static str {
    sm::SORT_KEYS.iter().find(|(k, _)| *k == key).map_or("Last used", |(_, label)| label)
}

/// "412 g" and "of 1 kg".
fn amounts(sp: &Spool, language: Language) -> (String, Option<String>) {
    let left = sp.remaining_weight.map_or_else(|| "—".to_string(), |w| format::weight(w.max(0.0), language));
    let of = sp.initial_weight.map(|w| match language {
        Language::English => format!("of {}", format::weight(w, language)),
        Language::Russian => format!("из {}", format::weight(w, language)),
    });
    (left, of)
}

/// VO UI's `SpoolIcon`: the filament color in a ring showing how much is left, `size` across, centred at (cx, cy).
pub fn ring_spool(ui: &mut Ui<Action>, cx: f32, cy: f32, size: f32, spool: Option<&Spool>) {
    let t = ui.theme;
    let stroke = (size / 16.0).max(2.5);
    let r = size / 2.0 - stroke / 2.0;
    ui.push(Step::Circle { cx, cy, r, fill: None, stroke: Some((t.line, stroke, None)) });
    if let Some(left) = spool.and_then(Spool::left).filter(|l| *l > 0.0) {
        let n = (64.0 * left).ceil().max(2.0) as usize;
        let sweep = std::f32::consts::TAU * left as f32;
        let points: Vec<(f32, f32)> = (0..=n)
            .map(|i| {
                let a = -std::f32::consts::FRAC_PI_2 + sweep * i as f32 / n as f32;
                (cx + r * a.cos(), cy + r * a.sin())
            })
            .collect();
        ui.push(Step::Polyline { points: points.into(), color: t.accent, width: stroke, dash: None });
    }
    let inner = size - 2.0 * stroke - 4.0;
    widgets::spool(ui, cx, cy, inner, spool.and_then(|sp| sp.color), spool.is_some(), false);
}

// ---- drawing ------------------------------------------------------------------------------------------------------

/// Draws the page under the frame: the filters and the list, or the keyboard while the search is typed.
pub fn draw(ui: &mut Ui<Action>, s: &State, p: &SpoolPage) {
    if let Some(keys) = &p.keys {
        search_page(ui, keys);
        return;
    }
    let v = viewport(s);
    let hits = ui.hit_count();
    list(ui, s, p, v);
    crate::screens::files::mask(ui, v, RAIL, 800.0);
    ui.clip_hits(hits, v);
    top_row(ui, s, p);
    if let Some((on, grams)) = registration(s) {
        let row = Rect::new(CONTENT.x, CONTENT.y + TOP_H + GAP, CONTENT.w, TOP_H);
        let tx = row.center_x() - GAP - toggle::WIDTH;
        let y = row.center_y() - lh(16.0) / 2.0;
        let label = ui.tr("Auto-create spools from tags");
        widgets::text_fit(
            ui,
            row.x,
            y,
            lh(16.0),
            label,
            TextStyle::new(16.0, SEMIBOLD),
            ui.theme.ink,
            tx - GAP - row.x,
        );
        toggle::toggle(
            ui,
            tx,
            row.center_y() - toggle::HEIGHT / 2.0,
            on,
            toggle::target(tx, row.center_y() - toggle::HEIGHT / 2.0),
            SpoolAct::AutoCreate(!on).into(),
            true,
        );
        if on {
            let value = if grams == 0 { ui.tr("Catalog").to_string() } else { format!("{grams} g") };
            let button = Rect::new(row.center_x() + GAP, row.y, row.w / 2.0 - GAP, row.h);
            let text = format!("{} · {value}", ui.tr("Starting weight"));
            widgets::button(
                ui,
                button,
                ButtonKind::Plain,
                Label::new(&text, 15.0),
                SpoolAct::StartingWeight.into(),
                true,
            );
        }
    }
}

/// The material chips (or one button for them when they don't fit), the sort, and a search's text with its clear.
fn top_row(ui: &mut Ui<Action>, s: &State, p: &SpoolPage) {
    let t = ui.theme;
    let r = Rect::new(CONTENT.x, CONTENT.y, CONTENT.w, TOP_H);
    if !p.search.is_empty() {
        let clear = Rect::new(r.right() - 48.0, r.y, 48.0, TOP_H);
        let field = Rect::new(r.x, r.y, clear.x - CHIP_GAP - r.x, TOP_H);
        widgets::rounded(ui, field, 12.0, t.inset);
        ui.push(Step::Icon {
            icon: Icon::Search,
            x: field.x + 12.0,
            y: field.center_y() - 9.0,
            size: 18.0,
            color: t.ink_3,
        });
        let style = TextStyle::new(16.0, SEMIBOLD);
        widgets::text_fit(
            ui,
            field.x + 38.0,
            field.center_y() - lh(16.0) / 2.0,
            lh(16.0),
            &p.search,
            style,
            t.ink,
            field.w - 50.0,
        );
        ui.hit(field, SpoolAct::Search.into());
        widgets::button(
            ui,
            clear,
            ButtonKind::Plain,
            Label::new("", 16.0).icon(Icon::X, 20.0),
            SpoolAct::SearchClear.into(),
            true,
        );
        return;
    }
    let order = &s.spool_sort;
    let icon = if order.desc { Icon::ArrowDownWideNarrow } else { Icon::ArrowUpNarrowWide };
    let sort_text = ui.tr(sort_label(&order.key)).to_string();
    let sort_w = 12.0 + 18.0 + 6.0 + ui.measure(&sort_text, &CHIP_STYLE) + 12.0;
    let sort = Rect::new(r.right() - sort_w, r.y, sort_w, TOP_H);
    widgets::button(
        ui,
        sort,
        ButtonKind::Plain,
        Label::new(&sort_text, 15.0).icon(icon, 18.0),
        SpoolAct::Pick(Picker::Sort).into(),
        true,
    );
    let mats = sm::materials(s.spool_list.spools());
    if mats.len() < 2 {
        return;
    }
    let room = sort.x - GAP - r.x;
    let labels: Vec<Option<String>> = std::iter::once(None).chain(mats.iter().cloned().map(Some)).collect();
    let widths: Vec<f32> =
        labels.iter().map(|m| 32.0 + ui.measure(&material_label(ui, m.as_deref()), &CHIP_STYLE)).collect();
    let total = widths.iter().sum::<f32>() + CHIP_GAP * (widths.len() as f32 - 1.0);
    if total <= room {
        let mut x = r.x;
        for (m, w) in labels.iter().zip(widths) {
            let kind = if *m == p.material { ButtonKind::On } else { ButtonKind::Plain };
            let label = material_label(ui, m.as_deref());
            widgets::button(
                ui,
                Rect::new(x, r.y, w, TOP_H),
                kind,
                Label::new(&label, 15.0),
                SpoolAct::Material(m.clone()).into(),
                true,
            );
            x += w + CHIP_GAP;
        }
    } else {
        let label = material_label(ui, p.material.as_deref());
        let w = (16.0 + ui.measure(&label, &CHIP_STYLE) + 8.0 + 18.0 + 14.0).min(room);
        let kind = if p.material.is_some() { ButtonKind::On } else { ButtonKind::Plain };
        let b = Rect::new(r.x, r.y, w, TOP_H);
        widgets::button(ui, b, kind, Label::new(&label, 15.0), SpoolAct::Pick(Picker::Material).into(), true);
    }
}

/// No spool, then the spools, or why there are none.
fn list(ui: &mut Ui<Action>, s: &State, p: &SpoolPage, v: Rect) {
    let t = ui.theme;
    let message = |ui: &mut Ui<Action>, text: &str, error: Option<&str>| {
        let style = TextStyle::new(16.0, SEMIBOLD);
        let w = ui.measure(text, &style).min(v.w);
        let y = v.y + 40.0;
        widgets::text_fit(ui, v.center_x() - w / 2.0, y, lh(16.0), text, style, t.ink_3, v.w);
        if let Some(e) = error.filter(|e| !e.is_empty()) {
            let st = TextStyle::new(13.0, REGULAR);
            for (i, line) in widgets::wrap(ui, e, &st, v.w - 80.0, 3).iter().enumerate() {
                let lw = ui.measure(line, &st);
                widgets::text(
                    ui,
                    v.center_x() - lw / 2.0,
                    y + lh(16.0) + 6.0 + i as f32 * lh(13.0),
                    lh(13.0),
                    line,
                    st,
                    t.ink_3,
                );
            }
        }
    };
    match &s.spool_list {
        SpoolList::Closed | SpoolList::Loading => return message(ui, ui.tr("Loading…"), None),
        SpoolList::Failed(e) => return message(ui, ui.tr("Spoolman server not available."), Some(e)),
        SpoolList::Loaded(_) => {}
    }
    let spools = shown(s, p);
    let scroll = p.list_y.clamp(0.0, max_scroll(s, p));
    let current = p.current(s);
    let slots = sm::slot_spools(&s.printer).unwrap_or_default();
    let mut y = v.y - scroll;
    // No spool.
    let none = Rect::new(v.x, y, v.w, NONE_H);
    widgets::rounded(ui, none, 12.0, t.inset);
    ring_spool(ui, none.x + 12.0 + 15.0, none.center_y(), 30.0, None);
    let style = TextStyle::new(16.0, SEMIBOLD);
    widgets::text(
        ui,
        none.x + 12.0 + 30.0 + 12.0,
        none.center_y() - lh(16.0) / 2.0,
        lh(16.0),
        ui.tr("No spool"),
        style,
        t.ink_2,
    );
    ui.hit(none, SpoolAct::Choose(None).into());
    y += NONE_H + ROW_GAP;
    if spools.is_empty() {
        let st = TextStyle::new(16.0, SEMIBOLD);
        let text = ui.tr("No spools found");
        let w = ui.measure(text, &st);
        widgets::text(ui, v.center_x() - w / 2.0, y + 30.0, lh(16.0), text, st, t.ink_3);
    }
    for sp in &spools {
        let r = Rect::new(v.x, y, v.w, ROW_H);
        y += ROW_H + ROW_GAP;
        if r.bottom() < v.y || r.y > v.bottom() {
            continue;
        }
        let here = Some(sp.id) == current;
        let slot = slots.spools.iter().find(|(_, id)| **id == sp.id).map(|(slot, _)| *slot);
        row(ui, s, r, sp, here, slot);
    }
    let extra = max_scroll(s, p);
    if extra > 0.0 {
        let height = v.h * v.h / (v.h + extra);
        let r = Rect::new(v.right() + 4.0, v.y + scroll / extra * (v.h - height), 3.0, height);
        ui.push(Step::Box { r, radius: 1.5, fill: t.ink_3, ring: None });
    }
}

/// A spool's row: its ring, name and slot, details, and what's left, with the pencil on the slot's own spool.
fn row(ui: &mut Ui<Action>, s: &State, r: Rect, sp: &Spool, here: bool, slot: Option<usize>) {
    let t = ui.theme;
    let language = s.language();
    if here {
        ui.push(Step::Box { r, radius: 12.0, fill: t.accent_tint, ring: Some(Ring::inset(t.accent, 1.5)) });
    } else {
        widgets::rounded(ui, r, 12.0, t.inset);
    }
    ui.hit(r, SpoolAct::Choose(Some(sp.id)).into());
    ring_spool(ui, r.x + 12.0 + 21.0, r.center_y(), 42.0, Some(sp));
    let mut right = r.right() - 12.0;
    if here && sp.weighable() {
        let b = Rect::new(right - 44.0, r.center_y() - 22.0, 44.0, 44.0);
        widgets::button(
            ui,
            b,
            ButtonKind::Plain,
            Label::new("", 16.0).icon(Icon::Pencil, 18.0),
            SpoolAct::Weigh(sp.id).into(),
            true,
        );
        right = b.x - 12.0;
    }
    let (left, of) = amounts(sp, language);
    let top = r.center_y() - (lh(16.0) * 0.95 + lh(13.0)) / 2.0;
    let lw = widgets::text_right(ui, right, top, lh(16.0), &left, TextStyle::new(16.0, BOLD), t.ink);
    let mut amount_w = right - lw;
    if let Some(of) = &of {
        let ow = right
            - widgets::text_right(ui, right, top + lh(16.0), lh(13.0), of, TextStyle::new(13.0, REGULAR), t.ink_3);
        amount_w = amount_w.max(ow);
    }
    let tx = r.x + 12.0 + 42.0 + 12.0;
    let tw = right - amount_w - 12.0 - tx;
    let name_style = TextStyle::new(16.0, BOLD);
    let label = slot.map(slot_label);
    let pill_w = label.as_ref().map_or(0.0, |l| super::parts::pill_width(ui, l, 12.0) + 8.0);
    let nw = widgets::text_fit(ui, tx, top, lh(16.0), &sp.name, name_style, t.ink, tw - pill_w);
    if let Some(l) = &label {
        let (fill, ink) = if here { (t.accent_tint, t.accent_ink) } else { (Color::TRANSPARENT, t.ink) };
        super::parts::pill(ui, tx + nw + 8.0, top + (lh(16.0) - lh(12.0) - 8.0) / 2.0, l, 12.0, fill, ink);
    }
    let used = match (sp.last_used, language) {
        (Some(at), Language::English) => format!("Last used {}", format::ago(at, s.now, language)),
        (Some(at), Language::Russian) => format!("Использована {}", format::ago(at, s.now, language)),
        (None, _) => ui.tr("Never used").to_string(),
    };
    let mut details = vec![format!("#{}", sp.id)];
    details.extend(sp.material.clone());
    details.extend(sp.location.clone());
    details.push(used);
    details.extend(sp.comment.clone());
    let st = TextStyle::new(13.0, REGULAR);
    widgets::text_fit(ui, tx, top + lh(16.0), lh(13.0), &details.join(" · "), st, t.ink_2, tw);
}

/// The search's field with Done, and the keyboard.
fn search_page(ui: &mut Ui<Action>, keys: &Keys) {
    let t = ui.theme;
    let (top, board) = CONTENT.split_top(52.0, 10.0);
    let done_w = 110.0;
    let field = Rect::new(top.x, top.y, top.w - done_w - 8.0, top.h);
    ui.push(Step::Box { r: field, radius: 12.0, fill: t.inset, ring: Some(Ring::inset(t.accent, 1.5)) });
    ui.push(Step::Icon {
        icon: Icon::Search,
        x: field.x + 14.0,
        y: field.center_y() - 10.0,
        size: 20.0,
        color: t.ink_3,
    });
    let style = TextStyle::new(20.0, SEMIBOLD);
    let x = field.x + 44.0;
    let w =
        widgets::text_fit(ui, x, field.center_y() - lh(20.0) / 2.0, lh(20.0), &keys.text, style, t.ink, field.w - 60.0);
    ui.push(Step::Box {
        r: Rect::new(x + w + 1.0, field.center_y() - 13.0, 2.0, 26.0),
        radius: 0.0,
        fill: t.accent,
        ring: None,
    });
    let done = Rect::new(field.right() + 8.0, top.y, done_w, top.h);
    widgets::button(ui, done, ButtonKind::Primary, Label::new(ui.tr("Done"), 16.0), SpoolAct::SearchDone.into(), true);
    keyboard::keyboard(ui, board, keys, |k| SpoolAct::Key(k).into());
}

/// What's drawn over the frame: a picker, a question, or the keypad.
pub fn over(ui: &mut Ui<Action>, s: &State, p: &SpoolPage) {
    let screen = Rect::new(0.0, 0.0, 800.0, 480.0);
    if let Some(which) = p.picker {
        match which {
            Picker::Material => {
                let mats = sm::materials(s.spool_list.spools());
                let labels: Vec<(Option<String>, String)> = std::iter::once(None)
                    .chain(mats.into_iter().map(Some))
                    .map(|m| (m.clone(), material_label(ui, m.as_deref())))
                    .collect();
                let choices: Vec<Choice<Action>> = labels
                    .iter()
                    .map(|(m, label)| Choice {
                        label,
                        action: SpoolAct::Material(m.clone()).into(),
                        chosen: *m == p.material,
                    })
                    .collect();
                picker::picker(ui, screen, ui.tr("Material"), &choices, SpoolAct::ClosePicker.into());
            }
            Picker::Sort => {
                let labels: Vec<(&str, String)> =
                    sm::SORT_KEYS.iter().map(|(k, label)| (*k, ui.tr(label).to_string())).collect();
                let choices: Vec<Choice<Action>> = labels
                    .iter()
                    .map(|(k, label)| Choice {
                        label,
                        action: SpoolAct::Sort(k.to_string()).into(),
                        chosen: s.spool_sort.key == *k,
                    })
                    .collect();
                picker::picker(ui, screen, ui.tr("Sort by"), &choices, SpoolAct::ClosePicker.into());
            }
        }
    }
    if let Some((_, left)) = &p.ask {
        if let Some(check) = left.first() {
            let (title, cancel, go) = (ui.tr("Confirm"), ui.tr("Cancel"), ui.tr("Continue"));
            let body = ui.tr(check.text());
            widgets::confirm_body(
                ui,
                screen,
                title,
                body,
                Label::new(cancel, 16.0),
                (Label::new(go, 16.0), ButtonKind::Primary),
                SpoolAct::Answer(false).into(),
                SpoolAct::Answer(true).into(),
            );
        }
    }
    if let Some((kind, entry, selected)) = &p.weight {
        let max = kind.max(s);
        let (title, range) = match (*kind, s.language()) {
            (Weight::Starting, _) => {
                (ui.tr("Starting weight").to_string(), ui.tr("0 (catalog) to 100000 g").to_string())
            }
            (Weight::Remaining(id), Language::English) => {
                (format!("Filament left on spool #{id}"), format!("0 to {max} g"))
            }
            (Weight::Remaining(id), Language::Russian) => {
                (format!("Остаток филамента на катушке #{id}"), format!("От 0 до {max} g"))
            }
        };
        let value = entry.parse::<u32>().ok();
        let look = KeypadLook {
            title: &title,
            range: &range,
            entry,
            selected: *selected,
            error: value.is_some_and(|v| v > max),
            can_set: value.is_some_and(|v| v <= max)
                && (*kind != Weight::Starting || matches!(registration(s), Some((true, _)))),
            off: false,
        };
        keypad::keypad(ui, screen, &look, |k| SpoolAct::WeighKey(k).into());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_name_the_slot() {
        assert_eq!(title(1, Language::English), "Box 1 · 1B spool");
        assert_eq!(title(EXTERNAL_SLOT, Language::English), "External spool · Spoolman");
        assert_eq!(title(5, Language::Russian), "Box 2 · катушка 2B");
    }
}
