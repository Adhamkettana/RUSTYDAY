//! Interactive local Today window. Advanced routes release this window before mounting WebView2.
use crate::daycore::{now, step};
use serde_json::{json, Value};
use std::{cell::RefCell, ptr::null_mut, sync::OnceLock};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::{
    Foundation::*, Graphics::Gdi::*, System::LibraryLoader::GetModuleHandleW,
    UI::WindowsAndMessaging::*,
};

const W: i32 = 1040;
const H: i32 = 688;
const BG: u32 = 0x191613;
const PANEL: u32 = 0x25211e;
const SOFT: u32 = 0x38312d;
const INK: u32 = 0xebf3fa;
const FAINT: u32 = 0xb7b8bd;
const RUST: u32 = 0x598aff;
const MINT: u32 = 0xb1d493;
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn rect(x: i32, y: i32, w: i32, h: i32) -> RECT {
    RECT {
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
    }
}
fn txt<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or("")
}
fn num(v: &Value, key: &str) -> u64 {
    v[key].as_u64().unwrap_or(0)
}
fn yes(v: &Value, key: &str) -> bool {
    v[key].as_bool().unwrap_or(false)
}
fn rows<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v[key].as_array().map(Vec::as_slice).unwrap_or_default()
}
type Action = (&'static str, String);
struct Page {
    hwnd: HWND,
    edit: HWND,
    fonts: Vec<HFONT>,
    data: Value,
    hits: Vec<(RECT, Action)>,
    busy: bool,
}
thread_local! {static PAGE:RefCell<Option<Page>>=const {RefCell::new(None)};}
static APP: OnceLock<AppHandle> = OnceLock::new();
struct Canvas<'a> {
    dc: HDC,
    fonts: &'a [HFONT],
    hits: &'a mut Vec<(RECT, Action)>,
}
impl Canvas<'_> {
    unsafe fn panel(&self, x: i32, y: i32, w: i32, h: i32, color: u32) {
        let b = CreateSolidBrush(color);
        let old = SelectObject(self.dc, b);
        RoundRect(self.dc, x, y, x + w, y + h, 14, 14);
        SelectObject(self.dc, old);
        DeleteObject(b);
    }
    unsafe fn label(&self, x: i32, y: i32, w: i32, s: &str, font: usize, ink: u32) {
        let old = SelectObject(self.dc, self.fonts[font]);
        SetTextColor(self.dc, ink);
        DrawTextW(
            self.dc,
            wide(s).as_ptr(),
            -1,
            &mut rect(x, y, w, if font == 3 { 48 } else { 30 }),
            DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX | DT_END_ELLIPSIS,
        );
        SelectObject(self.dc, old);
    }
    unsafe fn button(
        &mut self,
        x: i32,
        y: i32,
        w: i32,
        s: &str,
        a: &'static str,
        id: &str,
        accent: bool,
    ) {
        self.panel(x, y, w, 31, if accent { RUST } else { SOFT });
        self.label(x + 10, y, w - 16, s, 1, if accent { BG } else { INK });
        self.hits.push((rect(x, y, w, 31), (a, id.to_string())));
    }
}
unsafe fn paint(page: &mut Page, dc: HDC) {
    let mut bounds: RECT = Default::default();
    GetClientRect(page.hwnd, &mut bounds);
    let saved = SaveDC(dc);
    SetMapMode(dc, MM_ANISOTROPIC);
    SetWindowExtEx(dc, W, H, null_mut());
    SetViewportExtEx(dc, bounds.right, bounds.bottom, null_mut());
    SetBkMode(dc, TRANSPARENT as i32);
    SelectObject(dc, GetStockObject(NULL_PEN));
    let bg = CreateSolidBrush(BG);
    FillRect(dc, &rect(0, 0, W, H), bg);
    DeleteObject(bg);
    page.hits.clear();
    let mut c = Canvas {
        dc,
        fonts: &page.fonts,
        hits: &mut page.hits,
    };
    let v = &page.data;
    let ar = yes(v, "ar");
    let tr = |en: &'static str, arabic: &'static str| if ar { arabic } else { en };
    c.label(26, 18, 168, "RUSTYDAY", 2, RUST);
    let linked = yes(v, "linked");
    c.label(
        198,
        19,
        if linked { 216 } else { 305 },
        txt(v, "stats"),
        1,
        FAINT,
    );
    if linked {
        let ok = STATE.load(Ordering::Relaxed);
        c.label(
            416,
            19,
            92,
            match ok {
                1 => tr("Synced", "متزامن"),
                2 => tr("Retrying", "إعادة المحاولة"),
                _ => tr("Sync…", "مزامنة"),
            },
            1,
            if ok == 1 { MINT } else { RUST },
        );
    }
    for (i, (label, route)) in [
        (tr("Planner", "المخطط"), "Today"),
        (tr("Schedule", "الجدول"), "Schedule"),
        (tr("Goals", "الأهداف"), "Goals"),
        (tr("Assistant", "المساعد"), "Assistant"),
        (tr("Settings", "الإعدادات"), "Settings"),
    ]
    .iter()
    .enumerate()
    {
        c.button(512 + i as i32 * 102, 18, 95, label, "open", route, false);
    }
    c.panel(22, 69, 626, 123, PANEL);
    c.label(41, 82, 452, txt(v, "brief"), 2, INK);
    if yes(v, "wake") {
        c.button(
            503,
            82,
            127,
            if yes(v, "awake") {
                tr("Review day", "راجع اليوم")
            } else {
                tr("I’m awake", "صحيت")
            },
            "day",
            "",
            false,
        );
    }
    if yes(v, "capture") {
        c.button(
            503,
            134,
            127,
            tr("Review +", "راجع وأضف"),
            "capture",
            "",
            true,
        );
    } else {
        c.label(
            41,
            133,
            416,
            tr("Quick capture is off", "الإضافة السريعة متوقفة"),
            1,
            FAINT,
        )
    }
    c.panel(662, 69, 356, 123, PANEL);
    if yes(v, "focus") {
        c.label(680, 79, 310, txt(v, "name"), 1, FAINT);
        let end = num(v, "end");
        let sec = if end > 0 {
            end.saturating_sub(now()).div_ceil(1000)
        } else {
            num(v, "left")
        };
        c.label(
            679,
            116,
            151,
            &format!("{:02}:{:02}", sec / 60, sec % 60),
            3,
            INK,
        );
        let run = yes(v, "running");
        let label = if !run {
            tr("Focus", "ابدأ")
        } else if sec == 0 {
            tr("Review", "راجع")
        } else if end > 0 {
            tr("Pause", "وقّف")
        } else {
            tr("Resume", "كمّل")
        };
        c.button(
            826,
            126,
            91,
            label,
            if run && sec == 0 { "finish" } else { "timer" },
            "",
            true,
        );
        if run {
            c.button(925, 126, 76, tr("Finish", "إنهاء"), "finish", "", false)
        }
    }
    c.panel(22, 207, 485, 406, PANEL);
    c.label(42, 225, 240, tr("Checklist", "المهام"), 2, INK);
    let slot = num(v, "page");
    if slot > 0 {
        c.button(316, 225, 37, "‹", "prev", "", false)
    }
    if slot + 1 < num(v, "pages") {
        c.button(359, 225, 37, "›", "next", "", false)
    }
    if yes(v, "showTasks") {
        c.button(
            405,
            225,
            83,
            tr("View all", "الكل"),
            "open",
            "Checklist",
            false,
        )
    }
    for (i, t) in rows(v, "tasks").iter().enumerate() {
        let y = 271 + i as i32 * 42;
        let done = yes(t, "done");
        c.button(
            41,
            y,
            36,
            if done { "✓" } else { "○" },
            "check",
            txt(t, "id"),
            done,
        );
        c.label(
            91,
            y,
            304,
            txt(t, "title"),
            0,
            if done { FAINT } else { INK },
        );
        if !done && yes(v, "focus") && !yes(v, "running") {
            c.button(
                406,
                y,
                81,
                tr("Focus", "تركيز"),
                "focusItem",
                txt(t, "id"),
                false,
            )
        }
    }
    if rows(v, "tasks").is_empty() {
        c.label(
            42,
            281,
            416,
            tr("No tasks to show", "مفيش مهام للعرض"),
            0,
            FAINT,
        )
    }
    c.panel(521, 207, 497, 199, PANEL);
    c.label(540, 222, 278, tr("Coming up", "الخطوات الجاية"), 2, INK);
    c.button(
        865,
        222,
        132,
        tr("Full schedule", "الجدول كامل"),
        "open",
        "Schedule",
        false,
    );
    for (i, b) in rows(v, "plan").iter().take(4).enumerate() {
        let y = 263 + 32 * i as i32;
        c.label(
            541,
            y,
            132,
            &format!("{} – {}", txt(b, "time"), txt(b, "end")),
            1,
            if txt(b, "kind") == "event" {
                MINT
            } else {
                RUST
            },
        );
        c.label(681, y, 314, txt(b, "title"), 0, INK);
    }
    c.panel(521, 418, 497, 195, PANEL);
    c.label(540, 431, 265, tr("Goal progress", "تقدم الأهداف"), 2, INK);
    if yes(v, "compare") {
        c.button(
            865,
            431,
            132,
            tr("Compare plans", "قارن الخطط"),
            "scenarios",
            "",
            false,
        )
    }
    for (i, g) in rows(v, "goals").iter().take(3).enumerate() {
        let y = 477 + i as i32 * 43;
        c.label(541, y, 192, txt(g, "name"), 0, INK);
        let progress = g["fraction"].as_f64().unwrap_or(0.).clamp(0., 1.);
        c.panel(747, y + 12, 106, 7, SOFT);
        if progress > 0. {
            c.panel(747, y + 12, (106. * progress) as i32, 7, MINT)
        }
        c.label(864, y, 57, &format!("{:.0}%", 100. * progress), 1, FAINT);
        if !yes(g, "blocked") {
            c.button(931, y, 62, "+ 1", "record", txt(g, "id"), false)
        }
    }
    if yes(v, "week") {
        c.button(27, 635, 109, tr("This week", "الأسبوع"), "week", "", false);
    }
    if yes(v, "extend") {
        c.button(144, 635, 79, tr("+ 5 min", "+ ٥ د"), "extend", "", false);
    }
    if !txt(v, "undo").is_empty() {
        c.button(
            231,
            635,
            114,
            tr("Undo entry", "تراجع"),
            "undo",
            txt(v, "undo"),
            false,
        );
    }
    if let Some(n) = rows(v, "notices").first() {
        c.label(356, 635, 512, txt(n, "title"), 1, INK);
        if yes(n, "dismiss") {
            c.button(
                882,
                635,
                123,
                tr("Dismiss", "تجاهل"),
                "dismiss",
                txt(n, "id"),
                false,
            )
        }
    } else {
        c.label(356, 635, 646, txt(v, "warning"), 1, RUST)
    }
    RestoreDC(dc, saved);
}
fn policy(app: &AppHandle) -> Option<(String, Value)> {
    if app.get_webview_window("main").is_some()
        || (!crate::runtime::verifying()
            && app
                .path()
                .app_local_data_dir()
                .ok()?
                .join("paused.flag")
                .exists())
    {
        return None;
    }
    let raw = crate::vault::get(app, "home").ok()?;
    let p: Value = serde_json::from_str(&raw).ok()?;
    (p["platform"] == "windows"
        && crate::cloud::matches(&raw, &crate::vault::get(app, "account").ok()?))
    .then_some((raw, p))
}
fn run(app: &AppHandle, action: &str, value: &str, slot: usize) -> Option<Value> {
    let (policy, p) = policy(app)?;
    let raw = crate::vault::get(app, "planner").ok()?;
    let mut out = step(&raw, &p, action, value, slot)?;
    if let Some(update) = out["update"].as_str() {
        crate::vault::commit_home(app, &policy, &raw, update).ok()?;
        NEXT.store(now() + 500, Ordering::Relaxed);
        out["update"] = Value::Null;
    }
    if out["view"].is_object() {
        out["view"]["linked"] = json!(!txt(&p, "owner").is_empty());
        let v = &out["view"];
        crate::companion::home_timer(app.clone(), num(v, "end"), yes(v, "notify"));
    }
    Some(out)
}
unsafe fn message(h: HWND, text: &str, confirm: bool) -> bool {
    MessageBoxW(
        h,
        wide(text).as_ptr(),
        wide("RUSTYDAY").as_ptr(),
        if confirm {
            MB_YESNO | MB_DEFBUTTON2
        } else {
            MB_OK
        },
    ) == IDYES
}
unsafe fn handle(h: HWND, (a, mut id): Action) {
    let Some(app) = APP.get() else { return };
    let Some((edit, slot, ar)) = PAGE.with(|p| {
        let mut borrow = p.borrow_mut();
        let view = borrow.as_mut()?;
        if view.busy {
            return None;
        }
        view.busy = true;
        Some((
            view.edit,
            num(&view.data, "page") as usize,
            yes(&view.data, "ar"),
        ))
    }) else {
        return;
    };
    let a = if a == "open" && matches!(id.as_str(), "Goals" | "Schedule" | "Checklist") {
        let route = match id.as_str() {
            "Goals" => "Goals",
            "Schedule" => "Schedule",
            _ => "Checklist",
        };
        id.clear();
        route
    } else {
        a
    };
    if a == "open" {
        crate::runtime::reveal_route(app, false, &id);
        return;
    }
    let page = match a {
        "next" => slot + 1,
        "prev" => slot.saturating_sub(1),
        _ => slot,
    };
    if a == "capture" {
        let mut buf = [0u16; 181];
        let len = GetWindowTextW(edit, buf.as_mut_ptr(), 181);
        id = String::from_utf16_lossy(&buf[..len.max(0) as usize]);
    }
    if a == "undo" {
        let title = PAGE.with(|p| {
            p.borrow()
                .as_ref()
                .map(|v| txt(&v.data, "undoTitle").to_string())
                .unwrap_or_default()
        });
        if !message(
            h,
            &format!(
                "{}\n{title}",
                if ar {
                    "تتراجع عن الإضافة؟"
                } else {
                    "Undo this entry?"
                }
            ),
            true,
        ) || IsWindow(h) == 0
        {
            PAGE.with(|p| {
                if let Some(v) = p.borrow_mut().as_mut() {
                    v.busy = false
                }
            });
            return;
        }
    }
    let mut result = run(app, a, &id, page);
    while let Some(info) = result.as_ref().and_then(|r| r.get("panel")) {
        let menu = CreatePopupMenu();
        if menu.is_null() {
            result = None;
            break;
        }
        for line in std::iter::once(txt(info, "title")).chain(txt(info, "body").lines()) {
            AppendMenuW(
                menu,
                MF_STRING | MF_DISABLED,
                0,
                wide(&line.replace('&', "&&")).as_ptr(),
            );
        }
        AppendMenuW(menu, MF_SEPARATOR, 0, null_mut());
        for (i, o) in rows(info, "options").iter().enumerate() {
            AppendMenuW(
                menu,
                MF_STRING,
                i + 1,
                wide(&txt(o, "label").replace('&', "&&")).as_ptr(),
            );
        }
        let mut cursor = POINT::default();
        GetCursorPos(&mut cursor);
        let selected = TrackPopupMenu(
            menu,
            TPM_RETURNCMD | TPM_NONOTIFY,
            cursor.x,
            cursor.y,
            0,
            h,
            null_mut(),
        );
        DestroyMenu(menu);
        if selected <= 0 || IsWindow(h) == 0 {
            PAGE.with(|p| {
                if let Some(v) = p.borrow_mut().as_mut() {
                    v.busy = false
                }
            });
            return;
        }
        let Some(option) = rows(info, "options").get(selected as usize - 1) else {
            result = None;
            break;
        };
        result = run(app, txt(option, "action"), txt(option, "value"), page);
    }
    if let Some(info) = result.as_ref().and_then(|r| r.get("review")) {
        let credit = txt(info, "credit");
        let question = if credit.is_empty() {
            format!("{}\n\n{}?", txt(info, "title"), txt(info, "save"))
        } else if ar {
            format!(
                "{}\n\nنعم · {}\nلا · {}",
                txt(info, "title"),
                credit,
                txt(info, "save")
            )
        } else {
            format!(
                "{}\n\nYes · {}\nNo · {}",
                txt(info, "title"),
                credit,
                txt(info, "save")
            )
        };
        let selected = MessageBoxW(
            h,
            wide(&question).as_ptr(),
            wide("RUSTYDAY").as_ptr(),
            if credit.is_empty() {
                MB_OKCANCEL | MB_DEFBUTTON2
            } else {
                MB_YESNOCANCEL | MB_DEFBUTTON3
            },
        );
        if selected == IDCANCEL || selected == 0 || IsWindow(h) == 0 {
            PAGE.with(|p| {
                if let Some(v) = p.borrow_mut().as_mut() {
                    v.busy = false
                }
            });
            return;
        }
        result = run(
            app,
            if selected == IDYES {
                "creditTime"
            } else {
                "saveTime"
            },
            txt(info, "token"),
            page,
        );
    }
    if let Some(n) = result
        .as_ref()
        .map(|r| num(&r["view"], "breakOffer"))
        .filter(|n| *n > 0)
    {
        let question = if ar {
            format!("تبدأ راحة {n} دقيقة؟")
        } else {
            format!("Start a {n} min break?")
        };
        if message(h, &question, true) && IsWindow(h) != 0 {
            result = run(app, "break", &n.to_string(), page);
        }
    }
    if let Some(out) = result.as_ref() {
        let preview = txt(&out["view"], "preview");
        if !preview.is_empty() {
            let title = if ar {
                "تحب تحفظ التغيير؟"
            } else {
                "Save this change?"
            };
            if message(h, &format!("{title}\n\n{preview}"), true) && IsWindow(h) != 0 {
                result = run(app, "approve", txt(&out["view"], "approval"), page);
                if result
                    .as_ref()
                    .is_some_and(|r| r["view"].is_object() && txt(&r["view"], "message").is_empty())
                {
                    SetWindowTextW(edit, wide("").as_ptr());
                }
            }
        }
    }
    if IsWindow(h) == 0 {
        return;
    }
    match result {
        Some(mut out) if out["view"].is_object() => {
            let v = out["view"].take();
            let m = txt(&v, "message");
            if !m.is_empty() {
                message(h, m, false);
            }
            ShowWindow(edit, if yes(&v, "capture") { SW_SHOW } else { SW_HIDE });
            PAGE.with(|p| {
                if let Some(view) = p.borrow_mut().as_mut() {
                    view.data = v
                }
            });
            InvalidateRect(h, null_mut(), 0);
        }
        Some(out) if out["comparison"].is_array() => {
            message(h, txt(&out, "report"), false);
        }
        Some(out) => crate::runtime::reveal_route(app, false, txt(&out, "route")),
        None => {
            if a != "refresh" {
                message(
                    h,
                    "Could not confirm this change. Check the planner before retrying.",
                    false,
                );
            }
            crate::runtime::reveal(app, false);
        }
    }
    PAGE.with(|p| {
        if let Some(v) = p.borrow_mut().as_mut() {
            v.busy = false
        }
    });
}
unsafe extern "system" fn procedure(h: HWND, msg: u32, w: usize, l: isize) -> isize {
    match msg {
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = Default::default();
            let dc = BeginPaint(h, &mut ps);
            PAGE.with(|p| {
                if let Some(v) = p.borrow_mut().as_mut() {
                    paint(v, dc)
                }
            });
            EndPaint(h, &ps);
            0
        }
        WM_LBUTTONUP => {
            let mut bounds: RECT = Default::default();
            GetClientRect(h, &mut bounds);
            let x = (l as i16 as i32) * W / bounds.right.max(1);
            let y = ((l >> 16) as i16 as i32) * H / bounds.bottom.max(1);
            let hit = PAGE.with(|p| {
                p.borrow()
                    .as_ref()?
                    .hits
                    .iter()
                    .find(|(r, _)| x >= r.left && x < r.right && y >= r.top && y < r.bottom)
                    .map(|(_, cmd)| cmd.clone())
            });
            if let Some(a) = hit {
                handle(h, a)
            }
            0
        }
        WM_TIMER => {
            if IsIconic(h) == 0 {
                tick_cloud(h);
                let (refresh, running) = PAGE.with(|p| {
                    p.borrow()
                        .as_ref()
                        .map(|v| {
                            (
                                num(&v.data, "summaryAt") / 60000 != now() / 60000,
                                num(&v.data, "end") > 0,
                            )
                        })
                        .unwrap_or_default()
                });
                if refresh {
                    handle(h, ("refresh", String::new()))
                } else if running {
                    let mut b: RECT = Default::default();
                    GetClientRect(h, &mut b);
                    InvalidateRect(
                        h,
                        &rect(
                            b.right * 675 / W,
                            b.bottom * 110 / H,
                            b.right * 330 / W,
                            b.bottom * 60 / H,
                        ),
                        0,
                    );
                }
            }
            0
        }
        WM_DESTROY => {
            KillTimer(h, 1);
            PAGE.with(|p| {
                if let Some(v) = p.borrow_mut().take() {
                    for f in v.fonts {
                        DeleteObject(f);
                    }
                }
            });
            0
        }
        _ => DefWindowProcW(h, msg, w, l),
    }
}
fn hwnd() -> Option<HWND> {
    PAGE.with(|p| p.borrow().as_ref().map(|v| v.hwnd))
}
pub fn dismiss() {
    if let Some(h) = hwnd() {
        unsafe {
            DestroyWindow(h);
        }
    }
}
pub fn open(app: &AppHandle, probe: bool) -> bool {
    if let Some(h) = hwnd() {
        unsafe {
            ShowWindow(h, SW_RESTORE);
            SetForegroundWindow(h);
        }
        return true;
    }
    let Some(mut out) = run(app, "refresh", "", 0) else {
        return false;
    };
    let data = out["view"].take();
    if !data.is_object() {
        return false;
    }
    crate::today::dismiss();
    let _ = APP.set(app.clone());
    unsafe {
        let module = GetModuleHandleW(null_mut());
        let class = wide("RustydayLocalPlanner");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(procedure),
            lpszClassName: class.as_ptr(),
            hInstance: module,
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..Default::default()
        };
        RegisterClassW(&wc);
        let style = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN;
        let mut area = RECT::default();
        SystemParametersInfoW(SPI_GETWORKAREA, 0, (&mut area as *mut RECT).cast(), 0);
        let mut border = rect(0, 0, W, H);
        AdjustWindowRect(&mut border, style, 0);
        let width = border.right - border.left;
        let height = border.bottom - border.top;
        let scale = 1f64
            .min((area.right - area.left) as f64 / width as f64)
            .min((area.bottom - area.top) as f64 / height as f64)
            .max(0.5);
        let h = CreateWindowExW(
            0,
            class.as_ptr(),
            wide("RUSTYDAY  ·  Today").as_ptr(),
            style,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            (width as f64 * scale) as i32,
            (height as f64 * scale) as i32,
            null_mut(),
            null_mut(),
            module,
            null_mut(),
        );
        if h.is_null() {
            return false;
        }
        let mut b: RECT = Default::default();
        GetClientRect(h, &mut b);
        let edit = CreateWindowExW(
            WS_EX_CLIENTEDGE,
            wide("EDIT").as_ptr(),
            null_mut(),
            WS_CHILD | WS_TABSTOP | ES_AUTOHSCROLL as u32,
            40 * b.right / W,
            133 * b.bottom / H,
            446 * b.right / W,
            33 * b.bottom / H,
            h,
            null_mut(),
            module,
            null_mut(),
        );
        if edit.is_null() {
            DestroyWindow(h);
            return false;
        }
        let fonts: Vec<_> = [(17, 400), (15, 600), (21, 700), (39, 600)]
            .into_iter()
            .map(|(size, weight)| {
                CreateFontW(
                    -size,
                    0,
                    0,
                    0,
                    weight,
                    0,
                    0,
                    0,
                    1,
                    0,
                    0,
                    5,
                    0,
                    wide("Segoe UI").as_ptr(),
                )
            })
            .collect();
        SendMessageW(edit, WM_SETFONT, fonts[0] as usize, 0);
        SendMessageW(edit, 0x00c5, 180, 0); // EM_SETLIMITTEXT
        let hint = wide(if yes(&data, "ar") {
            "مهمة أو معاد"
        } else {
            "Task or time range   ·   Review notes 20 min"
        });
        SendMessageW(edit, 0x1501, 1, hint.as_ptr() as isize); // EM_SETCUEBANNER
        if yes(&data, "capture") {
            ShowWindow(edit, SW_SHOW);
        }
        PAGE.with(|p| {
            p.replace(Some(Page {
                hwnd: h,
                edit,
                data,
                fonts,
                hits: vec![],
                busy: false,
            }))
        });
        NEXT.store(0, Ordering::Relaxed);
        STATE.store(0, Ordering::Relaxed);
        SetTimer(h, 1, 1000, None);
        if probe {
            let dc = GetDC(h);
            let mem = CreateCompatibleDC(dc);
            let bitmap = CreateCompatibleBitmap(dc, b.right, b.bottom);
            let old = SelectObject(mem, bitmap);
            PAGE.with(|p| paint(p.borrow_mut().as_mut().unwrap(), mem));
            SelectObject(mem, old);
            DeleteObject(bitmap);
            DeleteDC(mem);
            ReleaseDC(h, dc);
        } else {
            ShowWindow(h, SW_SHOW);
            SetForegroundWindow(h);
        }
        true
    }
}
pub fn probe(app: &AppHandle, count: usize) -> bool {
    for (slot, value) in [
        ("home", json!({"platform":"windows"}).to_string()),
        ("planner", crate::daycore::fixture(count)),
    ] {
        if crate::vault::vault_set(app.clone(), slot.into(), value).is_err() {
            return false;
        }
    }
    for (a, id) in [
        ("save", "Class notes 25 min"),
        ("check", "task-1"),
        ("record", "study"),
        ("focusItem", "task-2"),
        ("timer", ""),
    ] {
        if run(app, a, id, 0).is_none() {
            return false;
        }
    }
    if !open(app, true) {
        return false;
    }
    PAGE.with(|p| {
        p.borrow().as_ref().is_some_and(|v| {
            v.hits.len() > 10
                && yes(&v.data, "running")
                && num(&v.data, "end") == 0
                && num(&v.data, "left") > 0
                && num(&v.data, "pages") == ((count + 1) as u64).div_ceil(8)
        })
    })
}

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
static NEXT: AtomicU64 = AtomicU64::new(0);
static STATE: AtomicU64 = AtomicU64::new(0);
static BUSY: AtomicBool = AtomicBool::new(false);
unsafe fn tick_cloud(h: HWND) {
    if NEXT.load(Ordering::Relaxed) > now()
        || !PAGE.with(|v| {
            v.borrow()
                .as_ref()
                .is_some_and(|p| !p.busy && yes(&p.data, "linked"))
        })
    {
        return;
    }
    let Some(app) = APP.get() else { return };
    let Some((policy_raw, p)) = policy(app) else {
        return;
    };
    let Ok(session) = crate::vault::get(app, "account") else {
        return;
    };
    let Ok(raw) = crate::vault::get(app, "planner") else {
        return;
    };
    if BUSY.swap(true, Ordering::Acquire) {
        return;
    }
    NEXT.store(now() + 25000, Ordering::Relaxed);
    let handle = h as usize;
    std::thread::spawn(move || {
        let active = || {
            crate::vault::get(app, "home").ok().as_ref() == Some(&policy_raw)
                && crate::vault::get(app, "account").ok().as_ref() == Some(&session)
                && app.get_webview_window("main").is_none()
        };
        let out = crate::cloud::sync(&p, &session, &raw, active);
        if matches!(out, Err(crate::cloud::Failure::Expired)) && active() {
            match crate::cloud::renew(&p, &session) {
                Ok(fresh) => {
                    let _ = crate::vault::rotate(app, &session, &fresh);
                    NEXT.store(0, Ordering::Relaxed);
                    BUSY.store(false, Ordering::Release);
                    return;
                }
                Err(crate::cloud::Failure::Network) => {
                    STATE.store(2, Ordering::Relaxed);
                    BUSY.store(false, Ordering::Release);
                    return;
                }
                Err(_) => {}
            }
        }
        let _ = app.run_on_main_thread(move || {
            BUSY.store(false, Ordering::Release);
            let h = handle as HWND;
            if !PAGE.with(|v| v.borrow().as_ref().is_some_and(|p| p.hwnd == h && !p.busy))
                || !policy(app).is_some_and(|v| v.0 == policy_raw)
                || crate::vault::get(app, "account").ok() != Some(session)
            {
                return;
            }
            match out {
                Ok(out) => {
                    if out["more"] == true {
                        NEXT.store(now() + 1000, Ordering::Relaxed)
                    }
                    if let Some(data) = out["update"].as_str() {
                        if crate::vault::commit_home(app, &policy_raw, &raw, data).is_err() {
                            NEXT.store(now() + 1000, Ordering::Relaxed);
                            return;
                        }
                        handle_refresh(h);
                    }
                    STATE.store(1, Ordering::Relaxed)
                }
                Err(crate::cloud::Failure::Expired) => crate::runtime::reveal(app, false),
                Err(_) => STATE.store(2, Ordering::Relaxed),
            }
            if IsWindow(h) != 0 {
                InvalidateRect(h, null_mut(), 0);
            }
        });
    });
}
unsafe fn handle_refresh(h: HWND) {
    handle(h, ("refresh", String::new()))
}
