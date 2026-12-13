//! Reading a tag from a spool on empty Box rollers without feeding filament. The reader can see neighboring spools,
//! so the operator always chooses the candidate that belongs to the slot.

use super::BoxAction;
use crate::data::printer::Printer;
use crate::gfx::color::Color;
use crate::gfx::geom::Rect;
use crate::gfx::text::TextStyle;
use crate::screens::Action;
use crate::ui::frame::Ui;
use crate::ui::step::Step;
use crate::ui::widgets::{self, lh, ButtonKind, Label, BOLD, REGULAR, SEMIBOLD};

/// A scan waiting for confirmation or started by this screen.
#[derive(Clone, Debug, PartialEq)]
pub enum Run {
    Confirm { slot: usize },
    Running { slot: usize, after: u64, page: usize },
}

impl Run {
    pub fn slot(&self) -> usize {
        match self {
            Run::Confirm { slot } | Run::Running { slot, .. } => *slot,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Tag {
    pub tag: String,
    pub hits: u64,
    pub sets_name: Option<String>,
    pub colors: Vec<Color>,
}

#[derive(Clone, Debug, PartialEq)]
struct Job {
    run: u64,
    action: String,
    test: bool,
    slot: String,
    running: bool,
    error: bool,
    tags: Vec<Tag>,
    scan_id: Option<String>,
    result_is_null: bool,
}

pub enum Status {
    Waiting,
    Running,
    Candidates { scan_id: String, tags: Vec<Tag> },
    Empty,
    Failed,
    Expired,
}

fn lowercase_hex(value: &str, length: usize) -> bool {
    value.len() == length && value.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn color(value: &str) -> Option<Color> {
    let hex = value.strip_prefix('#').unwrap_or(value);
    (hex.len() == 6 && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .then(|| Color::parse(&format!("#{hex}")))
        .flatten()
}

fn job(p: &Printer) -> Option<Job> {
    let value = p.get("vo_box_rfid", "job");
    let object = value.as_object()?;
    let tags = object
        .get("tags")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|value| {
            let tag = value["tag"].as_str()?.to_string();
            lowercase_hex(&tag, 8).then_some(Tag {
                hits: value["hits"].as_u64().filter(|n| *n > 0)?,
                sets_name: match (value["brand"].as_str(), value["material"].as_str()) {
                    (Some(brand), Some(material)) => Some(format!("{brand} {material}")),
                    _ => value["sets_name"].as_str().map(String::from),
                },
                colors: value["colors"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|value| value.as_str().and_then(color))
                    .collect(),
                tag,
            })
        })
        .collect();
    Some(Job {
        run: object.get("run")?.as_u64()?,
        action: object.get("action").and_then(serde_json::Value::as_str).unwrap_or("").to_string(),
        test: object.get("test").and_then(serde_json::Value::as_bool).unwrap_or(true),
        slot: object.get("slot").and_then(serde_json::Value::as_str).unwrap_or("").to_string(),
        running: object.get("running").and_then(serde_json::Value::as_bool).unwrap_or(true),
        error: object.get("error").is_some_and(|error| !error.is_null()),
        tags,
        scan_id: object.get("scan_id").and_then(serde_json::Value::as_str).map(String::from),
        result_is_null: object.get("result").is_some_and(serde_json::Value::is_null),
    })
}

/// The counter the next scan must name.
pub fn run(p: &Printer) -> u64 {
    job(p).map_or(0, |job| job.run)
}

/// Slots Klipper says can scan without feeding filament. Ignore malformed and duplicate values.
pub fn eligible(p: &Printer, slot: usize) -> bool {
    p.get("vo_box_rfid", "job")["run"].is_u64()
        && p.get("vo_box_rfid", "scan_slots").as_array().is_some_and(|slots| {
            slots
                .iter()
                .filter_map(serde_json::Value::as_u64)
                .filter_map(|slot| usize::try_from(slot).ok())
                .any(|value| value == slot)
        })
}

fn mine(p: &Printer, run: &Run) -> Option<Job> {
    let Run::Running { slot, after, .. } = run else { return None };
    let expected = after.checked_add(1)?;
    job(p).filter(|job| {
        job.run == expected && job.action == "scan" && !job.test && job.slot == crate::data::qbox::slot_label(*slot)
    })
}

/// The status this screen's scan can use. Any later job, a restart, an invalid result, or an accepted result expires it.
pub fn status(p: &Printer, run: &Run) -> Status {
    let Run::Running { after, .. } = run else { return Status::Expired };
    let current = job(p);
    let Some(job) = mine(p, run) else {
        return match current {
            Some(job) if job.run == *after => Status::Waiting,
            _ => Status::Expired,
        };
    };
    if job.running {
        return Status::Running;
    }
    if job.error {
        return Status::Failed;
    }
    let Some(scan_id) = job.scan_id.filter(|id| lowercase_hex(id, 16)) else {
        return Status::Expired;
    };
    if !job.result_is_null || !eligible(p, run.slot()) {
        return Status::Expired;
    }
    if job.tags.is_empty() {
        Status::Empty
    } else {
        Status::Candidates { scan_id, tags: job.tags }
    }
}

/// Whether this is still an unexpired candidate from this screen's scan.
pub fn can_accept(p: &Printer, run: &Run, tag: &str) -> Option<String> {
    match status(p, run) {
        Status::Candidates { scan_id, tags } if tags.iter().any(|candidate| candidate.tag == tag) => Some(scan_id),
        _ => None,
    }
}

fn title(ui: &Ui<Action>, slot: usize, kind: &str) -> String {
    match ui.locale() {
        crate::data::i18n::Language::English => format!("{kind} {}", crate::data::qbox::slot_label(slot)),
        crate::data::i18n::Language::Russian => {
            format!("{} {}", crate::data::i18n::text(ui.locale(), kind), crate::data::qbox::slot_label(slot))
        }
    }
}

pub fn draw(ui: &mut Ui<Action>, p: &Printer, run: &Run) {
    let screen = Rect::new(0.0, 0.0, 800.0, 480.0);
    match run {
        Run::Confirm { slot } => {
            let label = crate::data::qbox::slot_label(*slot);
            let (title, body) = match ui.locale() {
                crate::data::i18n::Language::English => (
                    format!("Read the tag in {label}?"),
                    format!(
                        "The Box will turn the spool in {label} without feeding filament. The reader also sees nearby spools."
                    ),
                ),
                crate::data::i18n::Language::Russian => (
                    format!("Считать метку в {label}?"),
                    format!(
                        "Box повернёт катушку {label} без подачи филамента. Считыватель видит и соседние катушки."
                    ),
                ),
            };
            widgets::confirm_body(
                ui,
                screen,
                &title,
                &body,
                Label::new(ui.tr("Cancel"), 16.0),
                (Label::new(ui.tr("Scan"), 16.0), ButtonKind::Primary),
                BoxAction::ScanClose.into(),
                BoxAction::ScanStart.into(),
            );
        }
        Run::Running { slot, page, .. } => match status(p, run) {
            Status::Waiting | Status::Running => message(
                ui,
                screen,
                &title(ui, *slot, "Scanning"),
                ui.tr("The Box is turning the spool without feeding filament."),
                false,
            ),
            Status::Empty => message(
                ui,
                screen,
                &title(ui, *slot, "Scan"),
                ui.tr("No tag was found. Move the spool or turn it over before scanning again."),
                false,
            ),
            Status::Failed => message(ui, screen, &title(ui, *slot, "Scan"), ui.tr("The scan failed."), true),
            Status::Expired => {
                message(ui, screen, &title(ui, *slot, "Scan"), ui.tr("This scan is no longer available."), true)
            }
            Status::Candidates { scan_id: _, tags } => candidates(ui, screen, *slot, *page, tags),
        },
    }
}

fn message(ui: &mut Ui<Action>, screen: Rect, title: &str, body: &str, bad: bool) {
    let t = ui.theme;
    let body_style = TextStyle::new(15.0, REGULAR);
    let lines = widgets::wrap(ui, body, &body_style, 420.0, 5);
    let h = 20.0 + lh(19.0) + 12.0 + lines.len() as f32 * lh(15.0) + 20.0 + 52.0 + 20.0;
    widgets::dim(ui, screen);
    ui.hit(screen, BoxAction::ScanClose.into());
    let card = screen.center(460.0, h);
    widgets::card(ui, card);
    let inner = card.inset(20.0);
    widgets::text(ui, inner.x, inner.y, lh(19.0), title, TextStyle::new(19.0, BOLD), if bad { t.bad } else { t.ink });
    for (index, line) in lines.iter().enumerate() {
        widgets::text(
            ui,
            inner.x,
            inner.y + lh(19.0) + 12.0 + index as f32 * lh(15.0),
            lh(15.0),
            line,
            body_style,
            t.ink_2,
        );
    }
    let button = Rect::new(inner.x, inner.bottom() - 52.0, inner.w, 52.0);
    widgets::button(
        ui,
        button,
        ButtonKind::Primary,
        Label::new(ui.tr("Close"), 16.0),
        BoxAction::ScanClose.into(),
        true,
    );
}

pub(super) const TAGS_PER_PAGE: usize = 4;

fn candidates(ui: &mut Ui<Action>, screen: Rect, slot: usize, page: usize, tags: Vec<Tag>) {
    let t = ui.theme;
    let title = match ui.locale() {
        crate::data::i18n::Language::English => format!("Choose {}’s tag", crate::data::qbox::slot_label(slot)),
        crate::data::i18n::Language::Russian => format!("Выберите метку {}", crate::data::qbox::slot_label(slot)),
    };
    let body = ui.tr("The reader also sees nearby spools.");
    let pages = tags.len().div_ceil(TAGS_PER_PAGE);
    let page = page.min(pages.saturating_sub(1));
    let tags: Vec<Tag> = tags.into_iter().skip(page * TAGS_PER_PAGE).take(TAGS_PER_PAGE).collect();
    let navigation_h = if pages > 1 { 52.0 } else { 0.0 };
    let h = 20.0 + lh(19.0) + lh(15.0) + 12.0 + tags.len() as f32 * 60.0 + navigation_h + 12.0 + 44.0 + 20.0;
    widgets::dim(ui, screen);
    ui.hit(screen, BoxAction::ScanClose.into());
    let card = screen.center(560.0, h);
    widgets::card(ui, card);
    let inner = card.inset(20.0);
    widgets::text(ui, inner.x, inner.y, lh(19.0), &title, TextStyle::new(19.0, BOLD), t.ink);
    widgets::text(ui, inner.x, inner.y + lh(19.0), lh(15.0), body, TextStyle::new(15.0, REGULAR), t.ink_2);
    let mut y = inner.y + lh(19.0) + lh(15.0) + 12.0;
    for tag in tags {
        let row = Rect::new(inner.x, y, inner.w, 52.0);
        widgets::rounded(ui, row, 10.0, t.inset);
        let use_w = 138.0;
        let use_button = Rect::new(row.right() - use_w, row.y + 4.0, use_w - 4.0, 44.0);
        let text_w = use_button.x - 24.0 - row.x - 14.0 * tag.colors.len().min(4) as f32;
        let name = tag.sets_name.as_deref().unwrap_or_else(|| ui.tr("Unknown filament"));
        widgets::text_fit(ui, row.x + 12.0, row.y + 5.0, lh(15.0), name, TextStyle::new(15.0, SEMIBOLD), t.ink, text_w);
        let hex = tag.colors.first().map_or_else(String::new, |c| format!("#{:02X}{:02X}{:02X} · ", c.r, c.g, c.b));
        let hits = match ui.locale() {
            crate::data::i18n::Language::English => format!("{hex}{} · Hits: {}", tag.tag, tag.hits),
            crate::data::i18n::Language::Russian => format!("{hex}{} · Считываний: {}", tag.tag, tag.hits),
        };
        widgets::text_fit(
            ui,
            row.x + 12.0,
            row.y + 28.0,
            lh(13.0),
            &hits,
            TextStyle::new(13.0, REGULAR),
            t.ink_3,
            text_w,
        );
        let mut x = use_button.x - 8.0;
        for color in tag.colors.iter().take(4).rev() {
            x -= 14.0;
            ui.push(Step::Circle {
                cx: x + 5.0,
                cy: row.center_y(),
                r: 5.0,
                fill: Some(*color),
                stroke: Some((t.line_strong, 1.0, None)),
            });
        }
        let label = match ui.locale() {
            crate::data::i18n::Language::English => format!("Use for {}", crate::data::qbox::slot_label(slot)),
            crate::data::i18n::Language::Russian => format!("Для {}", crate::data::qbox::slot_label(slot)),
        };
        widgets::button(
            ui,
            use_button,
            ButtonKind::Primary,
            Label::new(&label, 14.0),
            BoxAction::ScanUse(tag.tag).into(),
            true,
        );
        y += 60.0;
    }
    if pages > 1 {
        let (previous, next) = Rect::new(inner.x, y, inner.w, 44.0).split_left((inner.w - 8.0) / 2.0, 8.0);
        widgets::button(
            ui,
            previous,
            ButtonKind::Plain,
            Label::new(ui.tr("Back"), 15.0),
            BoxAction::ScanPage(false).into(),
            page > 0,
        );
        widgets::button(
            ui,
            next,
            ButtonKind::Plain,
            Label::new(ui.tr("More"), 15.0),
            BoxAction::ScanPage(true).into(),
            page + 1 < pages,
        );
    }
    let close = Rect::new(inner.x, inner.bottom() - 44.0, inner.w, 44.0);
    widgets::button(ui, close, ButtonKind::Plain, Label::new(ui.tr("Close"), 15.0), BoxAction::ScanClose.into(), true);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn printer(job: serde_json::Value) -> Printer {
        let mut printer = Printer::default();
        printer.merge(&json!({"vo_box_rfid": {"scan_slots": [1], "job": job}}));
        printer
    }

    #[test]
    fn scan_results_require_the_exact_current_job_and_safe_values() {
        let run = Run::Running { slot: 1, after: 0, page: 0 };
        let p = printer(json!({
            "run": 1, "action": "scan", "test": false, "slot": "1B", "running": false, "error": null,
            "scan_id": "0123456789abcdef", "result": null,
            "tags": [
                {"tag": "deadbeef", "hits": 37, "sets_name": "PLA", "colors": ["ff0000", "#00ff00"], "uid": "never shown"},
                {"tag": "DEADBEEF", "hits": 1}
            ]
        }));
        let Status::Candidates { scan_id, tags } = status(&p, &run) else { panic!("valid scan result") };
        assert_eq!(scan_id, "0123456789abcdef");
        assert_eq!(tags.len(), 1);
        assert_eq!(tags[0].tag, "deadbeef");
        assert_eq!(tags[0].colors, vec![Color::hex(0xff0000), Color::hex(0x00ff00)]);
        assert_eq!(can_accept(&p, &run, "deadbeef"), Some("0123456789abcdef".into()));
        assert_eq!(can_accept(&p, &run, "DEADBEEF"), None);

        let mut blocked = p;
        blocked.merge(&json!({"vo_box_rfid": {"scan_slots": []}}));
        assert_eq!(can_accept(&blocked, &run, "deadbeef"), None);
        let stale = printer(json!({"run": 2, "action": "scan", "test": false, "slot": "1B", "running": false}));
        assert!(matches!(status(&stale, &run), Status::Expired));
        let invalid_result = printer(json!({
            "run": 1, "action": "scan", "test": false, "slot": "1B", "running": false,
            "scan_id": "0123456789abcdef", "result": true, "tags": [{"tag": "deadbeef", "hits": 1}]
        }));
        assert!(matches!(status(&invalid_result, &run), Status::Expired));
    }
}
