use std::{
    io::{Read, Write},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};

static STOP: AtomicBool = AtomicBool::new(false);
static BUSY: AtomicBool = AtomicBool::new(false);
static TRAY: AtomicBool = AtomicBool::new(true);
static KEEP: AtomicBool = AtomicBool::new(false);
static STARTS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
pub(crate) fn verifying() -> bool {
    std::env::args().any(|s| {
        s == "--self-test"
            || s == "--return-test"
            || s == "--dashboard-test"
            || s == "--busy-dashboard-test"
            || s == "--workload-test"
            || s == "--compact-test"
            || s == "--resource-test"
    })
}
fn tune(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.with_webview(|wv| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            };
            use windows::core::Interface;
            if let Ok(v) = wv
                .controller()
                .CoreWebView2()
                .and_then(|w| w.cast::<ICoreWebView2_19>())
            {
                let _ = v.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
            }
        });
    }
}
// A minimized local dashboard can suspend its renderer. Live work must continue.
fn idle_renderer(app: &tauri::AppHandle, minimized: bool) {
    if minimized && (KEEP.load(Ordering::SeqCst) || BUSY.load(Ordering::SeqCst)) {
        return;
    }
    let Some(w) = app.get_webview_window("main") else {
        return;
    };
    let _ = w.with_webview(move |wv| unsafe {
        use webview2_com::{
            Microsoft::Web::WebView2::Win32::ICoreWebView2_3, TrySuspendCompletedHandler,
        };
        use windows::core::Interface;
        if let Ok(v) = wv
            .controller()
            .CoreWebView2()
            .and_then(|w| w.cast::<ICoreWebView2_3>())
        {
            if minimized {
                let cb = TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(())));
                let _ = v.TrySuspend(&cb);
            } else {
                let _ = v.Resume();
            }
        }
    });
}
#[tauri::command]
fn return_today(app: tauri::AppHandle, policy: String) {
    let probe = std::env::args().any(|s| s == "--return-test");
    if (verifying() && !probe) || policy.is_empty() || BUSY.load(Ordering::SeqCst) {
        return;
    }
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if BUSY.load(Ordering::SeqCst)
            || crate::vault::get(&handle, "home").ok().as_ref() != Some(&policy)
        {
            return;
        }
        let Some(window) = handle.get_webview_window("main") else {
            return;
        };
        if !probe
            && (!window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(true))
        {
            return;
        }
        if window.destroy().is_err() {
            return;
        }
        thread::spawn(move || {
            for _ in 0..20 {
                thread::sleep(Duration::from_millis(40));
                if handle.get_webview_window("main").is_none() {
                    break;
                }
            }
            let next = handle.clone();
            let _ = handle.run_on_main_thread(move || {
                if probe {
                    if !crate::home::open(&next, true) {
                        next.exit(8);
                        return;
                    }
                    thread::spawn(move || {
                        thread::sleep(Duration::from_secs(7));
                        next.exit(0);
                    });
                } else if !crate::home::open(&next, false) {
                    reveal(&next, false)
                }
            });
        });
    });
}
#[tauri::command]
fn mounted(app: tauri::AppHandle) {
    // Apply the low memory target after the initial page has finished laying out.
    let mounted_app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(700));
        tune(&mounted_app);
    });
    if !verifying() {
        return;
    }
    if std::env::args().any(|s| s == "--return-test") {
        let policy = serde_json::json!({"platform":"windows"}).to_string();
        if crate::vault::vault_set(app.clone(), "home".into(), policy.clone()).is_err() {
            app.exit(7);
            return;
        }
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(6));
            return_today(app.clone(), policy);
            thread::sleep(Duration::from_secs(15));
            app.exit(9);
        });
        return;
    }
    let starts = STARTS.fetch_add(1, Ordering::SeqCst);
    thread::spawn(move || {
        if starts == 0 {
            thread::sleep(Duration::from_secs(5));
            crate::companion::probe(app.clone());
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.close();
            }
            thread::sleep(Duration::from_secs(6));
            if app.get_webview_window("main").is_some() {
                app.exit(3);
                return;
            }
            let a = app.clone();
            let _ = app.run_on_main_thread(move || reveal(&a, false));
        } else {
            app.exit(0);
        }
    });
}

#[tauri::command]
async fn hello(window: tauri::WebviewWindow) -> Result<bool, String> {
    use windows::{
        core::{factory, HSTRING},
        Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier},
        Win32::System::WinRT::IUserConsentVerifierInterop,
    };
    let request: windows_future::IAsyncOperation<UserConsentVerificationResult> = {
        let h = window.hwnd().map_err(|e| e.to_string())?;
        let service = factory::<UserConsentVerifier, IUserConsentVerifierInterop>()
            .map_err(|e| e.to_string())?;
        unsafe { service.RequestVerificationForWindowAsync(h, &HSTRING::from("Unlock RUSTYDAY")) }
            .map_err(|e| e.to_string())?
    };
    Ok(request.await.map_err(|e| e.to_string())? == UserConsentVerificationResult::Verified)
}
#[tauri::command]
fn keep_alive(active: bool) {
    KEEP.store(active, Ordering::SeqCst);
}

fn which(name: &str) -> Option<PathBuf> {
    let mut paths =
        std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()).collect::<Vec<_>>();
    if let Some(home) = std::env::var_os("USERPROFILE") {
        paths.push(PathBuf::from(home).join(".local\\bin"))
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        paths.push(PathBuf::from(local).join("agy\\bin"))
    }
    paths
        .into_iter()
        .filter(|d| d.is_absolute())
        .map(|d| d.join(name))
        .find(|p| p.is_file())
}
fn codex_js() -> PathBuf {
    PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default())
        .join("npm\\node_modules\\@openai\\codex\\bin\\codex.js")
}
fn adapter(name: &str) -> Option<Command> {
    let mut cmd = match name {
        "codex" => {
            let mut c = if codex_js().is_file() {
                let mut n = Command::new(which("node.exe")?);
                n.arg(codex_js());
                n
            } else {
                Command::new(which("codex.exe")?)
            };
            c.args([
                "exec",
                "--skip-git-repo-check",
                "--ephemeral",
                "--ignore-user-config",
                "--sandbox",
                "read-only",
                "-c",
                "features.shell_tool=false",
                "-",
            ]);
            c
        }
        "antigravity" => {
            let mut c = Command::new(which("agy.exe")?);
            c.args([
                "--sandbox",
                "--mode",
                "plan",
                "--disable-slash-commands",
                "--print-timeout",
                "90s",
                "--print",
            ]);
            c
        }
        "opencode" => {
            let mut c = Command::new(which("opencode.exe")?);
            c.args(["--standalone", "run", "--agent", "plan"])
                .env("OPENCODE_CONFIG_CONTENT", r#"{"permission":{"*":"deny"}}"#);
            c
        }
        _ => return None,
    };
    cmd.creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    Some(cmd)
}
#[tauri::command]
fn installed() -> Vec<&'static str> {
    ["codex", "opencode", "antigravity"]
        .into_iter()
        .filter(|v| adapter(v).is_some())
        .collect()
}
#[tauri::command]
fn cancel() {
    STOP.store(true, Ordering::SeqCst);
}
#[tauri::command]
fn tray_enabled(app: tauri::AppHandle, value: bool) {
    TRAY.store(value, Ordering::SeqCst);
    if let Some(icon) = app.tray_by_id("main") {
        let _ = icon.set_visible(value);
    }
}
#[tauri::command]
async fn consult(provider: String, prompt: String, language: String) -> Result<String, String> {
    if prompt.chars().count() > 7500 {
        return Err("Shorten your request".into());
    }
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("Another request is running".into());
    }
    STOP.store(false, Ordering::SeqCst);
    let result=tauri::async_runtime::spawn_blocking(move|| -> Result<String,String>{
 let mut cmd=adapter(&provider).ok_or("Provider unavailable")?;
 let dir=std::env::temp_dir().join(format!("RustydayAssistant-{}",uuid::Uuid::new_v4()));
 std::fs::create_dir_all(&dir).map_err(|_|"Could not create workspace")?;
 struct EmptyWorkspace(PathBuf);
 impl Drop for EmptyWorkspace {fn drop(&mut self){let _=std::fs::remove_dir(&self.0);}}
 let _workspace=EmptyWorkspace(dir.clone());
 cmd.current_dir(&dir).stderr(Stdio::piped());
 let lang=if language=="en"{"English"}else{"professional Egyptian Arabic"};
 let text=format!("You are RUSTYDAY, a planning assistant. Answer briefly in {lang} unless instructed otherwise. Text advice only. Do not call tools, access files, run commands or make changes. Never claim changes have been applied. User message:\n{}",prompt);
 if provider!="codex"{cmd.arg(&text);}
 let mut child=cmd.spawn().map_err(|_|"Could not launch provider")?;
 let mut errors=child.stderr.take().ok_or("Diagnostics unavailable")?;
 let diagnostics=thread::spawn(move||{
   let mut expired=false;
   let mut buf=[0u8;4096];
   while let Ok(n)=errors.read(&mut buf){
     if n==0{break}
     let s=String::from_utf8_lossy(&buf[..n]).to_ascii_lowercase();
     expired|=s.contains("expired")||s.contains("unauthorized")||s.contains("not authenticated");
   }
   expired
 });
 let input=child.stdin.take();
 if provider=="codex"{thread::spawn(move||{if let Some(mut stdin)=input{let _=stdin.write_all(text.as_bytes());}});}else{drop(input)}
 let mut out=child.stdout.take().ok_or("Output unavailable")?;
 let reader=thread::spawn(move||{let mut data=Vec::new();let mut buf=[0u8;4096];while let Ok(n)=out.read(&mut buf){if n==0{break}if data.len()<65536{data.extend_from_slice(&buf[..n]);}}String::from_utf8_lossy(&data).trim().to_string()});
 let t=Instant::now();
 loop{
 if STOP.load(Ordering::SeqCst)||t.elapsed().as_secs()>105{
 if matches!(child.try_wait(),Ok(None)){
    if let Some(root)=std::env::var_os("SystemRoot"){
       let _=Command::new(PathBuf::from(root).join("System32/taskkill.exe")).args(["/PID",&child.id().to_string(),"/T","/F"]).creation_flags(0x08000000).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    let _=child.kill();
 }
 let _=child.wait();return Err("Cancelled or timed out".into())}
 if let Some(status)=child.try_wait().map_err(|_|"Provider stopped")?{
 let output=reader.join().unwrap_or_default();
 let expired=diagnostics.join().unwrap_or(false);
 if !status.success(){
    if expired || output.to_ascii_lowercase().contains("expired"){return Err("Session expired. Sign in to this provider again.".into())}
    return Err("Check the CLI installation, sign-in and usage limits".into())
 }
 if output.is_empty(){return Err("Provider returned no text".into())}
 return Ok(output.chars().take(12000).collect())
 }
 thread::sleep(Duration::from_millis(150));
 }
 }).await;
    BUSY.store(false, Ordering::SeqCst);
    result.map_err(|_| "Assistant task interrupted".to_string())?
}
#[tauri::command]
fn foreground() -> String {
    #[link(name = "user32")]
    extern "system" {
        fn GetForegroundWindow() -> isize;
        fn GetWindowThreadProcessId(hwnd: isize, id: *mut u32) -> u32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, id: u32) -> isize;
        fn QueryFullProcessImageNameW(
            h: isize,
            flags: u32,
            buffer: *mut u16,
            size: *mut u32,
        ) -> i32;
        fn CloseHandle(h: isize) -> i32;
    }
    #[repr(C)]
    struct LastInput {
        size: u32,
        tick: u32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetLastInputInfo(info: *mut LastInput) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetTickCount() -> u32;
    }
    // Discard idle periods before identifying an application.
    let mut last = LastInput {
        size: std::mem::size_of::<LastInput>() as u32,
        tick: 0,
    };
    unsafe {
        if GetLastInputInfo(&mut last) == 0 || GetTickCount().wrapping_sub(last.tick) > 120000 {
            return String::new();
        }
    }
    // Return only the active application's file name. No document titles or content.
    unsafe {
        let mut id = 0;
        let w = GetForegroundWindow();
        if w == 0 || GetWindowThreadProcessId(w, &mut id) == 0 {
            return String::new();
        }
        let proc = OpenProcess(0x1000, 0, id);
        if proc == 0 {
            return String::new();
        }
        let mut buffer = [0u16; 1024];
        let mut n = 1024u32;
        let ok = QueryFullProcessImageNameW(proc, 0, buffer.as_mut_ptr(), &mut n);
        CloseHandle(proc);
        if ok == 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buffer[..n as usize])
            .rsplit('\\')
            .next()
            .unwrap_or("")
            .to_lowercase()
    }
}
pub(crate) fn reveal(app: &tauri::AppHandle, quick: bool) {
    reveal_route(app, quick, "")
}
pub(crate) fn reveal_route(app: &tauri::AppHandle, quick: bool, route: &str) {
    crate::home::dismiss();
    crate::today::dismiss();
    if let Some(w) = app.get_webview_window("main") {
        idle_renderer(app, false);
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        if quick {
            let _ = app.emit("quick", ());
        }
        return;
    }
    if let Ok(mut b) = tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0]) {
        if verifying() {
            b = b.data_directory(std::env::temp_dir().join("Rustyday-Dashboard-Probe"));
        }
        let paused = app
            .path()
            .app_local_data_dir()
            .ok()
            .map(|p| p.join("paused.flag"));
        if let Some(path) = paused.filter(|p| !verifying() && p.is_file()) {
            b = b.initialization_script("localStorage.setItem('rd:private','1');");
            let _ = std::fs::remove_file(path);
        }
        if verifying() {
            b = b.initialization_script("window.rustyProbe=true;");
        }
        if std::env::args().any(|s| s == "--workload-test") {
            b=b.initialization_script(r#"{
            const db={};const now=Date.now();
            for(let n=0;n<1500;n++){
             const id='task'+n;
             db[id]={id,title:'Practice topic '+(n+1),mod:'tasks',kind:'task',rev:now,at:now,minutes:25}
            }
            window.rustyFixture=JSON.stringify(db);
            }"#);
        }
        if quick {
            b = b.initialization_script("window.rustyQuick = true;");
        }
        if !route.is_empty() {
            b = b.initialization_script(format!(
                "window.rustyRoute={};",
                serde_json::to_string(route).unwrap()
            ));
        }
        let _ = b.visible(!verifying()).build();
    }
}

#[tauri::command]
fn browse(url: String) -> Result<(), String> {
    let u = tauri::Url::parse(&url).map_err(|_| "Invalid address")?;
    if u.scheme() != "https"
        || u.host().is_none()
        || !u.username().is_empty()
        || u.password().is_some()
        || url.len() > 2048
    {
        return Err("Use a public HTTPS address".into());
    }
    open_uri(u)
}
#[tauri::command]
fn draft_mail(address: String, body: String) -> Result<(), String> {
    if address.len() > 180
        || body.chars().count() > 400
        || address.matches('@').count() != 1
        || !address
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"+.-_@".contains(&c))
    {
        return Err("Invalid address".into());
    }
    let mut u = tauri::Url::parse(&format!("mailto:{address}")).map_err(|_| "Invalid address")?;
    u.query_pairs_mut().append_pair("body", &body);
    open_uri(u)
}
fn open_uri(u: tauri::Url) -> Result<(), String> {
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            w: isize,
            action: *const u16,
            path: *const u16,
            params: *const u16,
            dir: *const u16,
            show: i32,
        ) -> isize;
    }
    let path: Vec<u16> = u.as_str().encode_utf16().chain([0]).collect();
    let null = std::ptr::null();
    if unsafe { ShellExecuteW(0, null, path.as_ptr(), null, null, 1) } > 32 {
        Ok(())
    } else {
        Err("No default browser".into())
    }
}
#[tauri::command]
fn launch_tool(name: String) -> Result<(), String> {
    let root = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Missing system folder")?);
    let relative = match name.as_str() {
        "Calculator" => "System32\\calc.exe",
        "Notepad" => "System32\\notepad.exe",
        "Explorer" => "explorer.exe",
        _ => return Err("Unknown application".into()),
    };
    Command::new(root.join(relative))
        .spawn()
        .map(|child| {
            let mut jobs = APPS.lock().unwrap();
            jobs.retain(|_, p| matches!(p.try_wait(), Ok(None)));
            jobs.insert(name, child);
        })
        .map_err(|_| "Unavailable".into())
}

static APPS: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<String, std::process::Child>>,
> = std::sync::LazyLock::new(Default::default);
#[tauri::command]
fn request_close(name: String) -> Result<(), String> {
    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(f: extern "system" fn(isize, isize) -> i32, data: isize) -> i32;
        fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
        fn IsWindowVisible(hwnd: isize) -> i32;
        fn PostMessageW(hwnd: isize, msg: u32, w: usize, l: isize) -> i32;
    }
    extern "system" fn close(hwnd: isize, id: isize) -> i32 {
        unsafe {
            let mut pid = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid as isize == id
                && IsWindowVisible(hwnd) != 0
                && PostMessageW(hwnd, 0x10, 0, 0) != 0
            {
                return 0;
            }
        }
        1
    }
    if name == "Explorer" {
        return Err("Explorer cannot be closed".into());
    }
    let mut jobs = APPS.lock().unwrap();
    let child = jobs.get_mut(&name).ok_or("App was not opened here")?;
    if !matches!(child.try_wait(), Ok(None)) {
        return Err("App instance is no longer active".into());
    }
    if unsafe { EnumWindows(close, child.id() as isize) } == 0 {
        Ok(())
    } else {
        Err("No matching window".into())
    }
}
#[tauri::command]
fn desktop_action(app: tauri::AppHandle, action: String, label: String) -> Result<String, String> {
    match action.as_str() {
        "folder" => {
            if label.is_empty()
                || label.len() > 65
                || !label
                    .chars()
                    .all(|c| c.is_alphanumeric() || " _-".contains(c))
                || label.trim() != label
            {
                return Err("Use letters, spaces, hyphens and numbers".into());
            }
            let parent = app
                .path()
                .document_dir()
                .map_err(|_| "Documents unavailable")?
                .join("RUSTYDAY");
            std::fs::create_dir_all(&parent).map_err(|_| "Documents unavailable")?;
            let dir = parent.join(label);
            std::fs::create_dir(&dir).map_err(|_| "Folder exists or access denied")?;
            Ok(dir.display().to_string())
        }
        "display" | "sound" | "power" => {
            let root = std::env::var_os("SystemRoot").ok_or("Windows unavailable")?;
            let link = match action.as_str() {
                "display" => "ms-settings:display",
                "sound" => "ms-settings:sound",
                _ => "ms-settings:powersleep",
            };
            Command::new(PathBuf::from(root).join("explorer.exe"))
                .arg(link)
                .spawn()
                .map_err(|_| "Settings unavailable")?;
            Ok(format!("Opened {action} settings"))
        }
        _ => Err("Unsupported action".into()),
    }
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            crate::connectors::preview_metadata,
            crate::music::spotify_control,
            crate::speech::voice_ready,
            crate::speech::voice_install,
            crate::speech::voice_remove,
            crate::speech::voice_decode,
            crate::speech::voice_cancel,
            crate::vault::vault_get,
            crate::vault::vault_set,
            crate::companion::companion,
            draft_mail,
            browse,
            launch_tool,
            request_close,
            desktop_action,
            installed,
            cancel,
            consult,
            foreground,
            tray_enabled,
            hello,
            keep_alive,
            return_today,
            mounted
        ])
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Open RUSTYDAY", true, None::<&str>)?;
            let dashboard =
                MenuItem::with_id(app, "dashboard", "Today dashboard", true, None::<&str>)?;
            let mini = MenuItem::with_id(app, "mini", "Today mini", true, None::<&str>)?;
            let add = MenuItem::with_id(app, "add", "Quick capture", true, None::<&str>)?;
            let stop =
                MenuItem::with_id(app, "stop", "Pause monitoring and AI", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &dashboard, &mini, &add, &stop, &quit])?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("RUSTYDAY")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => reveal(app, false),
                    "dashboard" => {
                        if !crate::home::open(app, false) {
                            reveal(app, false)
                        }
                    }
                    "mini" => {
                        crate::home::dismiss();
                        if !crate::today::open(app, false) {
                            reveal(app, false)
                        }
                    }
                    "add" => reveal(app, true),
                    "stop" => {
                        crate::home::dismiss();
                        crate::today::dismiss();
                        crate::companion::stop();
                        cancel();
                        if app.get_webview_window("main").is_none() {
                            let _ = std::fs::write(
                                app.path()
                                    .app_local_data_dir()
                                    .unwrap_or_default()
                                    .join("paused.flag"),
                                "1",
                            );
                        }
                        let _ = app.emit("pause-all", ());
                    }
                    "quit" => {
                        cancel();
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|t, e| {
                    if matches!(
                        e,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    ) {
                        let a = t.app_handle();
                        if !(if crate::today::preference(a) {
                            crate::today::open(a, false)
                        } else {
                            crate::home::open(a, false)
                        }) {
                            reveal(a, false)
                        }
                    }
                })
                .build(app)?;
            if std::env::args().any(|v| v == "--resource-test") {
                let a = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(5));
                    crate::companion::probe(a.clone());
                    thread::sleep(Duration::from_secs(5));
                    crate::companion::widget_probe(a.clone());
                    thread::sleep(Duration::from_secs(6));
                    a.exit(if crate::companion::widget_ready() {
                        0
                    } else {
                        5
                    });
                });
            } else if std::env::args().any(|v| v == "--compact-test") {
                if !crate::today::open(app.handle(), true) {
                    app.handle().exit(4);
                }
                let a = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(8));
                    a.exit(0);
                });
            } else if std::env::args()
                .any(|s| s == "--dashboard-test" || s == "--busy-dashboard-test")
            {
                let n = if std::env::args().any(|s| s == "--busy-dashboard-test") {
                    1500
                } else {
                    16
                };
                if !crate::home::probe(app.handle(), n) {
                    std::process::exit(3)
                }
                let a = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(7));
                    a.exit(0);
                });
            } else if verifying() {
                reveal(app.handle(), false);
                let a = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(40));
                    a.exit(2);
                });
            } else if !std::env::args().any(|s| s == "--tray") {
                let compact = std::env::args().any(|s| s == "--compact")
                    || crate::today::preference(app.handle());
                if !(if compact {
                    crate::today::open(app.handle(), false)
                } else {
                    crate::home::open(app.handle(), false)
                }) {
                    reveal(app.handle(), false);
                }
            }
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::Resized(_) = e {
                if let Ok(minimized) = w.is_minimized() {
                    static MINIMIZED: AtomicBool = AtomicBool::new(false);
                    if MINIMIZED.swap(minimized, Ordering::SeqCst) != minimized {
                        idle_renderer(w.app_handle(), minimized)
                    }
                }
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                if TRAY.load(Ordering::SeqCst) {
                    if KEEP.load(Ordering::SeqCst) || BUSY.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = w.hide();
                        let _ = w.emit("lock", ());
                    }
                } else {
                    cancel();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("RUSTYDAY failed to launch")
        .run(|_, event| {
            if let tauri::RunEvent::ExitRequested {
                api, code: None, ..
            } = event
            {
                if TRAY.load(Ordering::SeqCst) {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(test)]
#[test]
#[ignore = "One synthetic request through an installed provider, only with explicit opt-in"]
fn provider_probe() {
    let provider = std::env::var("RD_APPROVED_PROBE").unwrap();
    assert!(["opencode", "codex"].contains(&provider.as_str()));
    let answer=tauri::async_runtime::block_on(consult(provider, "Give one Egyptian Arabic study reminder with 50 minutes of JavaScript and a 10 minute break.".into(),"ar".into()));
    match answer {
        Ok(text) => {
            assert!(text.chars().any(|c| ('\u{0621}'..='\u{064a}').contains(&c)));
            println!("RD_ARABIC_OK")
        }
        Err(reason) if reason.starts_with("Session expired") => println!("RD_EXPIRED"),
        Err(_) => println!("RD_UNAVAILABLE"),
    }
    assert!(!BUSY.load(Ordering::SeqCst))
}
