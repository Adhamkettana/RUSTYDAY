use std::{
    sync::{
        mpsc::{self, RecvTimeoutError, Sender},
        OnceLock,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;
#[derive(Clone, Default, serde::Deserialize)]
pub struct Mode {
    end: u64,
    notify: bool,
    floating: bool,
    overlay: bool,
    hide: bool,
    key: u32,
    corner: bool,
    label: String,
}
static TX: OnceLock<Sender<Mode>> = OnceLock::new();
#[tauri::command]
pub fn companion(app: AppHandle, mode: Mode) {
    let tx = TX.get_or_init(|| {
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || worker(app, rx));
        tx
    });
    let _ = tx.send(mode);
}
pub fn probe(app: AppHandle) {
    companion(
        app,
        Mode {
            end: now() + 3000000,
            ..Default::default()
        },
    )
}
static READY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn widget_probe(app: AppHandle) {
    companion(
        app,
        Mode {
            end: now() + 3000000,
            floating: true,
            ..Default::default()
        },
    )
}
pub fn widget_ready() -> bool {
    READY.load(std::sync::atomic::Ordering::Relaxed)
}
pub fn stop() {
    if let Some(tx) = TX.get() {
        let _ = tx.send(Mode::default());
    }
}
#[repr(C)]
#[derive(Default)]
struct Msg {
    hwnd: isize,
    message: u32,
    wp: usize,
    lp: isize,
    time: u32,
    x: i32,
    y: i32,
    extra: u32,
}
#[repr(C)]
#[derive(Default)]
struct Rect {
    l: i32,
    t: i32,
    r: i32,
    b: i32,
}
#[repr(C)]
#[derive(Default)]
struct Info {
    size: u32,
    screen: Rect,
    work: Rect,
    flags: u32,
}
#[link(name = "user32")]
extern "system" {
    fn RegisterHotKey(hwnd: isize, id: i32, mods: u32, key: u32) -> i32;
    fn UnregisterHotKey(hwnd: isize, id: i32) -> i32;
    fn PeekMessageW(msg: *mut Msg, hwnd: isize, min: u32, max: u32, remove: u32) -> i32;
    fn TranslateMessage(msg: *const Msg) -> i32;
    fn DispatchMessageW(msg: *const Msg) -> isize;
    fn CreateWindowExW(
        ex: u32,
        class: *const u16,
        title: *const u16,
        style: u32,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        parent: isize,
        menu: isize,
        instance: isize,
        param: isize,
    ) -> isize;
    fn DestroyWindow(hwnd: isize) -> i32;
    fn SetWindowTextW(hwnd: isize, title: *const u16) -> i32;
    fn SetWindowPos(hwnd: isize, after: isize, x: i32, y: i32, cx: i32, cy: i32, flags: u32)
        -> i32;
    fn ShowWindow(hwnd: isize, cmd: i32) -> i32;
    fn GetForegroundWindow() -> isize;
    fn MonitorFromWindow(hwnd: isize, flags: u32) -> isize;
    fn GetMonitorInfoW(mon: isize, info: *mut Info) -> i32;
    fn GetWindowRect(hwnd: isize, rect: *mut Rect) -> i32;
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn worker(app: AppHandle, rx: mpsc::Receiver<Mode>) {
    let mut mode = Mode::default();
    let mut last = 0;
    let mut key = 0;
    let mut panel = 0;
    let mut shown = String::new();
    loop {
        let wait = if key != 0 {
            150
        } else if mode.floating || (mode.overlay && mode.end > 0) {
            750
        } else if mode.end > now() {
            (mode.end - now().min(mode.end)).clamp(10, 30000)
        } else {
            3600000
        };
        match rx.recv_timeout(Duration::from_millis(wait)) {
            Ok(m) => {
                mode = m;
                while let Ok(newer) = rx.try_recv() {
                    mode = newer;
                }
            }
            Err(RecvTimeoutError::Timeout) => (),
            Err(_) => return,
        }
        let remaining = mode.end.saturating_sub(now()).div_ceil(1000);
        if mode.end != 0 && remaining == 0 && mode.end != last {
            last = mode.end;
            if mode.notify
                && now().saturating_sub(mode.end) < 120000
                && app.get_webview_window("main").is_none()
            {
                let _ = app
                    .notification()
                    .builder()
                    .title("RUSTYDAY")
                    .body("Session finished. Review your time.")
                    .show();
            }
        }
        // All USER32 calls and the window's message queue belong to this one thread.
        unsafe {
            if key != mode.key {
                if key != 0 {
                    UnregisterHotKey(0, 87);
                }
                key = 0;
                if (65..=90).contains(&mode.key) && RegisterHotKey(0, 87, 0x4003, mode.key) != 0 {
                    key = mode.key;
                } else if mode.key != 0 {
                    use tauri::Emitter;
                    let _ = app.emit("shortcut-error", ());
                    mode.key = 0;
                }
            }
            let mut msg = Msg::default();
            while PeekMessageW(&mut msg, 0, 0, 0, 1) != 0 {
                if msg.message == 0x312 && msg.wp == 87 {
                    let a = app.clone();
                    let _ = app.run_on_main_thread(move || crate::runtime::reveal(&a, true));
                } else {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
            if !(mode.floating || (mode.overlay && remaining > 0)) {
                if panel != 0 {
                    DestroyWindow(panel);
                    panel = 0;
                    shown.clear();
                }
                continue;
            }
            let fg = GetForegroundWindow();
            let mut info = Info {
                size: std::mem::size_of::<Info>() as u32,
                ..Default::default()
            };
            if GetMonitorInfoW(MonitorFromWindow(fg, 2), &mut info) == 0 {
                continue;
            }
            let mut r = Rect::default();
            let s = info.screen;
            if mode.hide
                && GetWindowRect(fg, &mut r) != 0
                && r.l <= s.l
                && r.t <= s.t
                && r.r >= s.r
                && r.b >= s.b
            {
                if panel != 0 {
                    ShowWindow(panel, 0);
                }
                continue;
            }
            if panel == 0 {
                panel = CreateWindowExW(
                    0x08000088,
                    wide("STATIC").as_ptr(),
                    wide("").as_ptr(),
                    0x80800281,
                    0,
                    0,
                    275,
                    40,
                    0,
                    0,
                    0,
                    0,
                );
            }
            let line = if remaining > 0 {
                format!("RUSTYDAY    {:02}:{:02}", remaining / 60, remaining % 60)
            } else {
                format!(
                    "RUSTYDAY    {}",
                    mode.label.chars().take(20).collect::<String>()
                )
            };
            if line != shown {
                SetWindowTextW(panel, wide(&line).as_ptr());
                shown = line;
            }
            let x = if mode.corner {
                info.work.l + 16
            } else {
                info.work.r - 291
            };
            let test = crate::runtime::verifying();
            if SetWindowPos(
                panel,
                -1,
                x,
                info.work.t + 16,
                275,
                40,
                if test { 0x10 } else { 0x50 },
            ) != 0
                && test
            {
                READY.store(true, std::sync::atomic::Ordering::Relaxed);
            }
        }
    }
}

pub fn home_timer(app: AppHandle, end: u64, notify: bool) {
    companion(
        app,
        Mode {
            end,
            notify,
            ..Default::default()
        },
    )
}
