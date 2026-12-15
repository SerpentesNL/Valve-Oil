use super::*;
use crate::app::{tests::app, Event, Touch};
use crate::data::i18n::Language;
use crate::screens::{self, Tab};
use crate::ui::frame::{Frame, MemoryPanel, Renderer};
use crate::ui::step::Step;
use serde_json::json;
use std::{path::Path, time::Duration};

fn runout() -> App {
    let mut a = app();
    (a.state, a.view) = crate::fixture::load(Path::new("tests/fixtures/runout.json")).unwrap();
    a.state.system.prefs.language = Language::Russian;
    let p = &mut a.state.printer;
    let mut vars = p.get("save_variables", "variables").clone();
    vars["box_count"] = json!(2);
    p.merge(&json!({"save_variables":{"variables":vars},"vo_box_runout_continue":{"runout_slot":3,"choices":[0,1,2,3,4,16]}}));
    a.after_status();
    a
}
fn frame(a: &App) -> Frame<Action> {
    screens::build(&a.state, &a.look, &a.view, &a.renderer.fonts, None)
}
fn labels(a: &App) -> String {
    frame(a)
        .items
        .into_iter()
        .filter_map(|item| match item.step {
            Step::Text { text, .. } => Some(text),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join(" ")
}
fn tap(a: &mut App, action: PrintAction) {
    let action = Action::Print(action);
    let f = frame(a);
    let rect = f.hits.iter().find(|(_, hit)| *hit == action).unwrap().0;
    let (x, y) = (rect.center_x(), rect.center_y());
    assert_eq!(f.hit_at(x, y), Some(action));
    a.draw(Instant::now());
    for touch in [Touch::Down(x, y), Touch::Up(x, y)] {
        a.handle(Event::Touch(touch, Instant::now()));
    }
    assert!(a.draw_if_due(Instant::now()));
}
fn requests(a: &App) -> usize {
    a.pending.values().filter(|r| matches!(r, Req::Print(_))).count()
}

#[test]
fn ordinary_external_pause_keeps_its_resume_button() {
    let mut a = app();
    (a.state, a.view) = crate::fixture::load(Path::new("tests/fixtures/printing-paused-external.json")).unwrap();
    a.state.system.prefs.language = Language::Russian;
    assert!(labels(&a).contains("Филамент на внешней катушке закончился"));
    assert!(frame(&a).hits.iter().any(|(_, act)| *act == Action::Resume));
    a.act(Action::Resume);
    assert!(a.view.print.resume_sent.is_some());
    assert_eq!(a.view.print.recovery, Default::default());
}

#[test]
fn runout_first_frame_and_delayed_reply() {
    let mut a = runout();
    let first = labels(&a);
    assert!(first.contains("Выберите катушку") && first.contains("Загрузить и продолжить"), "{first}");
    for label in ["Рекомендуется", "Новая катушка", "Внешняя катушка", "Повторить попытку с 1D"]
    {
        assert!(first.contains(label), "{first}");
    }
    tap(&mut a, PrintAction::SpoolPage(1));
    assert_eq!(requests(&a), 0);
    tap(&mut a, PrintAction::Continue(4));
    let waiting = labels(&a);
    assert!(waiting.contains("2A") && waiting.contains("Ждём ответа принтера"), "{waiting}");
    for action in [Action::Tune, Action::Cancel, Action::Stop] {
        assert!(a.hits.iter().any(|(_, hit)| *hit == action));
    }
    assert!(!a
        .hits
        .iter()
        .any(|(_, hit)| matches!(hit, Action::Print(PrintAction::Continue(_) | PrintAction::RetryRunout))));
    a.print_act(PrintAction::Continue(3));
    a.resume();
    assert_eq!(requests(&a), 1);
    let id = *a.pending.iter().find(|(_, r)| matches!(r, Req::Print(_))).unwrap().0;
    a.moonraker(crate::data::moonraker::Incoming::Reply { id, result: Ok(Value::Null) });
    assert_eq!(waiting, labels(&a));
    let (_, at) = a.view.print.recovery.pending.unwrap();
    a.print_tick(at + BUSY_AT_MOST);
    assert!(labels(&a).contains("не подтвердил запрос"));
    assert!(a.view.print.due().is_none());
    a.print_act(PrintAction::Continue(4));
    assert_eq!(requests(&a), 0);
    a.moonraker(crate::data::moonraker::Incoming::Disconnected);
    assert!(labels(&a).contains("не подтвердил запрос"));
    a.state.connected = true;
    a.reply(
        Req::Subscribe,
        json!({"status":{"vo_box_runout_continue":{"runout":true,"runout_slot":3,"choices":[3,16]}}}),
    );
    assert!(labels(&a).contains("Выберите катушку"));
    assert_eq!(requests(&a), 0);
}

#[test]
fn runout_only_shows_the_reported_step_for_the_selected_slot() {
    let mut a = runout();
    tap(&mut a, PrintAction::Continue(3));
    assert!(labels(&a).contains("1D"));
    let status = |a: &mut App, v: Value| a.notify("notify_status_update", json!([v, 0]));
    status(
        &mut a,
        json!({"vo_box_runout_continue":{"continuing":3},"vo_pause_timeout":{"resuming":true},
        "multi_color_controller":{"operation":{"active_slot":"slot0"},"task":{"current_step":"BOX_HEAT"}},"extruder":{"temperature":116,"target":245}}),
    );
    assert!(!labels(&a).contains("Нагрев сопла"));
    status(&mut a, json!({"multi_color_controller":{"operation":{"active_slot":"slot3"}}}));
    let hot = labels(&a);
    assert!(hot.contains("116 / 245 °C") && hot.contains("Нагрев сопла") && !hot.contains("Вставьте"), "{hot}");
    status(&mut a, json!({"multi_color_controller":{"task":{"current_step":"BOX_LOAD"}}}));
    assert!(labels(&a).contains("Загрузка"));
    status(
        &mut a,
        json!({"vo_box_runout_continue":{"continuing":-1,"error":"Load failed"},"vo_pause_timeout":{"resuming":false}}),
    );
    assert!(labels(&a).contains("Load failed"));
    tap(&mut a, PrintAction::Continue(16));
    assert!(labels(&a).contains("Вставьте филамент после нагрева сопла"));
    let (_, at) = a.view.print.recovery.pending.unwrap();
    a.print_reply(Reply::Runout(at), Some("Rejected"));
    assert!(labels(&a).contains("Rejected"));
    tap(&mut a, PrintAction::RetryRunout);
    a.print_reply(Reply::Runout(at), Some("Late"));
    assert!(labels(&a).contains("Ждём ответа принтера"));
    status(&mut a, json!({"vo_pause_timeout":{"resuming":true}}));
    assert!(labels(&a).contains("Возобновление печати"));
    status(&mut a, json!({"print_stats":{"state":"printing"}}));
    assert_eq!(a.view.print.recovery, Default::default());
    assert!(!labels(&a).contains("Возобновление печати"));
}

#[test]
fn runout_animation_only_damages_the_indicator() {
    for (w, h) in [(800, 480), (480, 272)] {
        let mut a = runout();
        tap(&mut a, PrintAction::Continue(0));
        use crate::gfx::geom::Scale;
        let scale = if w == 800 { Scale::of_800x480() } else { Scale::of_480x272() };
        let mut renderer = Renderer::with_scale(scale);
        let mut panel = MemoryPanel::new(w, h);
        let bg = a.look.theme.page;
        let due = a.sampler.due();
        a.print_tick(Instant::now());
        renderer.draw(frame(&a).items, bg, &mut panel);
        let at = a.view.print.due().unwrap();
        a.print_tick(at);
        let stats = renderer.draw(frame(&a).items, bg, &mut panel);
        assert!(stats.pixels > 0 && stats.pixels < 160 * 160, "{stats:?}");
        let mut full = MemoryPanel::new(w, h);
        Renderer::with_scale(scale).draw(frame(&a).items, bg, &mut full);
        assert!(panel.bgra == full.bgra);
        assert_eq!(due, a.sampler.due());
        a.view.standby = true;
        a.print_tick(at);
        assert!(a.view.print.due().is_none());
        a.view.standby = false;
        a.view.tab = Tab::Files;
        a.print_tick(at + Duration::from_secs(1));
        assert!(a.view.print.due().is_none());
    }
}
