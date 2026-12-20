use serde::Deserialize;
use std::{
    cell::RefCell,
    ptr::null_mut,
    sync::OnceLock,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::Manager;
use windows_sys::Win32::{
    Foundation::*, Graphics::Gdi::*, System::LibraryLoader::GetModuleHandleW,
    UI::WindowsAndMessaging::*,
};

#[derive(Deserialize, Default)]
#[serde(default)]
struct Snapshot {
    enabled: bool,
    prefer: bool,
    at: u64,
    end: u64,
    stamp: String,
    header: String,
    lines: Vec<String>,
    goals: Vec<String>,
    tasks: Vec<String>,
    capture: bool,
}
struct View {
    hwnd: HWND,
    clock: HWND,
    fonts: Vec<HFONT>,
    bg: HBRUSH,
    end: u64,
}
thread_local! {static VIEW:RefCell<Option<View>>=const {RefCell::new(None)};}
static HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn load(app: &tauri::AppHandle) -> Snapshot {
    if app
        .path()
        .app_local_data_dir()
        .is_ok_and(|p| p.join("paused.flag").exists())
    {
        return Snapshot::default();
    }
    crate::vault::get(app, "quick")
        .ok()
        .and_then(|v| serde_json::from_str(&v).ok())
        .unwrap_or_default()
}
pub fn preference(app: &tauri::AppHandle) -> bool {
    let v = load(app);
    v.enabled && v.prefer
}
pub fn dismiss() {
    let h = VIEW.with(|v| v.borrow().as_ref().map(|s| s.hwnd));
    if let Some(hwnd) = h {
        unsafe {
            DestroyWindow(hwnd);
        }
    }
}
unsafe extern "system" fn procedure(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_COMMAND if w == 101 || w == 102 => {
            dismiss();
            if let Some(app) = HANDLE.get() {
                crate::runtime::reveal(app, w == 102);
            }
            0
        }
        WM_CTLCOLORSTATIC => {
            let brush = VIEW.with(|v| v.borrow().as_ref().map(|s| s.bg));
            if let Some(bg) = brush {
                SetBkColor(w as HDC, 0x191b1e);
                let id = GetDlgCtrlID(l as HWND);
                SetTextColor(
                    w as HDC,
                    if id == 10 {
                        0x5f8aff
                    } else if id == 20 {
                        0xa9b7c6
                    } else {
                        0xe9f6ff
                    },
                );
                bg as LRESULT
            } else {
                DefWindowProcW(hwnd, msg, w, l)
            }
        }
        WM_ERASEBKGND => {
            if let Some(bg) = VIEW.with(|v| v.borrow().as_ref().map(|s| s.bg)) {
                let mut rect = RECT::default();
                GetClientRect(hwnd, &mut rect);
                FillRect(w as HDC, &rect, bg);
                1
            } else {
                DefWindowProcW(hwnd, msg, w, l)
            }
        }
        WM_TIMER => {
            let target = VIEW.with(|v| v.borrow().as_ref().map(|s| (s.clock, s.end)));
            if let Some((clock, end)) = target {
                let left = end.saturating_sub(now()).div_ceil(1000);
                let text = if left == 0 {
                    KillTimer(hwnd, 1);
                    "Session complete".into()
                } else {
                    format!("{:02}:{:02}", left / 60, left % 60)
                };
                SetWindowTextW(clock, wide(&text).as_ptr());
            }
            0
        }
        WM_DESTROY => {
            KillTimer(hwnd, 1);
            if let Some(view) = VIEW.with(|v| v.borrow_mut().take()) {
                for f in view.fonts {
                    DeleteObject(f);
                }
                DeleteObject(view.bg);
            }
            0
        }
        _ => DefWindowProcW(hwnd, msg, w, l),
    }
}
pub fn open(app: &tauri::AppHandle, probe: bool) -> bool {
    if app.get_webview_window("main").is_some() {
        return false;
    }
    let mut snapshot = load(app);
    if probe {
        snapshot = Snapshot {
            enabled: true,
            at: now(),
            end: now() + 3000000,
            header: "2 of 6 complete".into(),
            lines: vec!["09:00   Study".into(); 4],
            tasks: vec!["Read".into(); 3],
            goals: vec!["Course   30%".into(); 3],
            ..Default::default()
        };
    }
    if !snapshot.enabled || now().saturating_sub(snapshot.at) > 24 * 3600000 {
        return false;
    }
    let _ = HANDLE.set(app.clone());
    unsafe {
        if let Some(h) = VIEW.with(|v| v.borrow().as_ref().map(|s| s.hwnd)) {
            ShowWindow(h, SW_RESTORE);
            SetForegroundWindow(h);
            return true;
        }
        let class = wide("RustydayTodayV3");
        let module = GetModuleHandleW(null_mut());
        let wc = WNDCLASSW {
            lpfnWndProc: Some(procedure),
            lpszClassName: class.as_ptr(),
            hInstance: module,
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..Default::default()
        };
        RegisterClassW(&wc);
        let h = CreateWindowExW(
            0,
            class.as_ptr(),
            wide("RUSTYDAY  ·  Today").as_ptr(),
            WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            476,
            608,
            null_mut(),
            null_mut(),
            module,
            null_mut(),
        );
        if h.is_null() {
            return false;
        }
        let bg = CreateSolidBrush(0x191b1e);
        let fonts: Vec<HFONT> = [(17, 400), (17, 700), (24, 700), (15, 400)]
            .iter()
            .map(|&(size, weight)| {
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
        let add = |text: &str, id: i32, x: i32, y: i32, width: i32, height: i32, font: usize| {
            let button = id >= 100;
            let style = WS_CHILD | WS_VISIBLE | if button { WS_TABSTOP } else { 0x4080 };
            let child = CreateWindowExW(
                0,
                wide(if button { "BUTTON" } else { "STATIC" }).as_ptr(),
                wide(text).as_ptr(),
                style,
                x,
                y,
                width,
                height,
                h,
                id as HMENU,
                module,
                null_mut(),
            );
            SendMessageW(child, WM_SETFONT, fonts[font] as usize, 0);
            child
        };
        add("RUSTYDAY", 10, 23, 18, 228, 34, 2);
        let clock = add("Today", 10, 286, 18, 156, 34, 2);
        add(&snapshot.header, 20, 24, 52, 413, 25, 0);
        let mut y = 91;
        for (heading, lines, limit) in [
            ("SCHEDULE", snapshot.lines, 4),
            ("CHECKLIST", snapshot.tasks, 3),
            ("GOALS", snapshot.goals, 3),
        ] {
            add(heading, 10, 24, y, 415, 24, 1);
            y += 25;
            let n = lines.len().min(limit);
            if n == 0 {
                add("No open items", 20, 24, y, 415, 22, 0);
            }
            for (i, line) in lines.iter().take(limit).enumerate() {
                add(line, 30, 24, y + (i as i32) * 24, 415, 23, 0);
            }
            y += limit as i32 * 24 + 12;
        }
        add(
            &format!(
                "Saved at {}  ·  Open the planner to refresh",
                snapshot.stamp
            ),
            20,
            24,
            455,
            415,
            26,
            3,
        );
        add("Open planner", 101, 24, 498, 195, 41, 1);
        if snapshot.capture {
            add("Quick capture", 102, 235, 498, 195, 41, 1);
        }
        let end = snapshot.end;
        VIEW.with(|v| {
            *v.borrow_mut() = Some(View {
                hwnd: h,
                bg,
                fonts,
                clock,
                end,
            })
        });
        if end > 0 {
            SetTimer(h, 1, 1000, None);
            SendMessageW(h, WM_TIMER, 1, 0);
        }
        if !probe {
            ShowWindow(h, SW_SHOW);
            UpdateWindow(h);
        }
        true
    }
}
