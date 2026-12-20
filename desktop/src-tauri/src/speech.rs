//! Transient CPU decoder. Audio crosses only the local IPC and an anonymous pipe.
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager};
const URL:&str="https://huggingface.co/AbdelrhmanX2/drone-transcripter-4/resolve/90ead10455b226e6c852eabeaebafa51ce592216/ggml-drone-transcripter-v4-q5_0.bin";
const HASH: &str = "81bf7d4a5b58748516f7b432a512b78529d41d246185b71d7c421cc4871a3912";
const LEN: u64 = 574041195;
const NAME: &str = "egy-q5.bin";
static LOCK: Mutex<()> = Mutex::new(());
static CANCEL: AtomicU64 = AtomicU64::new(0);
type Response<T> = Result<T, &'static str>;

fn folder(app: &tauri::AppHandle) -> Response<PathBuf> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|_| "model")?
        .join("voice-egy-4"))
}
fn valid(path: &Path) -> bool {
    let Ok(mut f) = fs::File::open(path) else {
        return false;
    };
    if f.metadata().map(|m| m.len()).ok() != Some(LEN) {
        return false;
    }
    let mut sha = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        match f.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => sha.update(&buf[..n]),
            Err(_) => return false,
        }
    }
    sha.finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>()
        == HASH
}
#[tauri::command]
pub fn voice_ready(app: tauri::AppHandle) -> bool {
    folder(&app)
        .ok()
        .and_then(|p| fs::metadata(p.join(NAME)).ok())
        .map(|m| m.len())
        == Some(LEN)
}
#[tauri::command]
pub fn voice_remove(app: tauri::AppHandle) -> Response<()> {
    let _guard = LOCK.try_lock().map_err(|_| "busy")?;
    let path = folder(&app)?.join(NAME);
    if path.exists() {
        fs::remove_file(path).map_err(|_| "model")?;
    }
    Ok(())
}
#[tauri::command]
pub async fn voice_install(app: tauri::AppHandle) -> Response<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = LOCK.try_lock().map_err(|_| "busy")?;
        let dir = folder(&app)?;
        fs::create_dir_all(&dir).map_err(|_| "install")?;
        let path = dir.join(NAME);
        if valid(&path) {
            return Ok(());
        }
        let tmp = dir.join("egy-q5.part");
        let result = (|| {
            let mut input = reqwest::blocking::Client::builder()
                .https_only(true)
                .timeout(Duration::from_secs(3600))
                .build()
                .map_err(|_| "install")?
                .get(URL)
                .send()
                .and_then(|r| r.error_for_status())
                .map_err(|_| "install")?;
            let mut out = fs::File::create(&tmp).map_err(|_| "install")?;
            let mut buf = [0u8; 65536];
            let mut size = 0u64;
            let mut percent = 0;
            loop {
                let n = input.read(&mut buf).map_err(|_| "install")?;
                if n == 0 {
                    break;
                }
                size += n as u64;
                if size > LEN {
                    return Err("install");
                }
                out.write_all(&buf[..n]).map_err(|_| "install")?;
                if size * 100 / LEN > percent {
                    percent = size * 100 / LEN;
                    let _ = app.emit("rdpack", percent);
                }
            }
            drop(out);
            if !valid(&tmp) {
                return Err("install");
            }
            fs::rename(&tmp, path).map_err(|_| "install")
        })();
        if result.is_err() {
            let _ = fs::remove_file(tmp);
        }
        result
    })
    .await
    .map_err(|_| "install")?
}
#[tauri::command]
pub fn voice_cancel() {
    CANCEL.fetch_add(1, Ordering::SeqCst);
}
fn run(
    helper: &Path,
    dir: &Path,
    pcm: &[u8],
    english: bool,
    wide: bool,
    epoch: u64,
) -> Response<String> {
    if !(3200..=480000).contains(&pcm.len()) || pcm.len() % 2 != 0 {
        return Err("too_short");
    }
    if pcm
        .chunks_exact(2)
        .all(|sample| i16::from_le_bytes([sample[0], sample[1]]).unsigned_abs() <= 100)
    {
        return Err("empty");
    }
    let _guard = LOCK.try_lock().map_err(|_| "busy")?;
    if !valid(&dir.join(NAME)) {
        return Err("model");
    }
    let cancelled = || CANCEL.load(Ordering::SeqCst) != epoch;
    if cancelled() {
        return Err("inactive");
    }
    let mut child = Command::new(helper)
        .current_dir(dir)
        .arg(if english { "en" } else { "ar" })
        .arg(if wide { "wide" } else { "fast" })
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "decoder")?;
    let start = Instant::now();
    let result = (|| {
        child
            .stdin
            .take()
            .ok_or("decoder")?
            .write_all(pcm)
            .map_err(|_| "decoder")?;
        let mut out = child.stdout.take().ok_or("decoder")?;
        let reader = std::thread::spawn(move || {
            let mut bytes = Vec::new();
            out.by_ref()
                .take(6401)
                .read_to_end(&mut bytes)
                .map(|_| bytes)
        });
        loop {
            if cancelled() {
                return Err("inactive");
            }
            if start.elapsed() > Duration::from_secs(90) {
                return Err("timeout");
            }
            if let Some(status) = child.try_wait().map_err(|_| "decoder")? {
                if !status.success() {
                    return Err("decoder");
                }
                let bytes = reader
                    .join()
                    .map_err(|_| "decoder")?
                    .map_err(|_| "decoder")?;
                let text = String::from_utf8(bytes).map_err(|_| "decoder")?;
                if text.trim().is_empty() {
                    return Err("empty");
                }
                return Ok(text.trim().chars().take(1600).collect());
            }
            std::thread::sleep(Duration::from_millis(60));
        }
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}
#[tauri::command]
pub async fn voice_decode(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Response<String> {
    let epoch = CANCEL.load(Ordering::SeqCst);
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("audio");
    };
    if data.len() > 480001 || data.len() < 3201 {
        return Err("too_short");
    }
    if data[0] > 2 {
        return Err("audio");
    }
    let english = data[0] == 1;
    let wide = data[0] == 2;
    let mut pcm = data[1..].to_vec();
    let dir = folder(&app)?;
    let helper = app
        .path()
        .resource_dir()
        .map_err(|_| "decoder")?
        .join("rdvoice.exe");
    tauri::async_runtime::spawn_blocking(move || {
        let result = run(&helper, &dir, &pcm, english, wide, epoch);
        pcm.fill(0);
        result
    })
    .await
    .map_err(|_| "decoder")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn quiet_input_needs_no_model_or_decoder() {
        for n in [3200, 480000] {
            assert_eq!(
                run(Path::new(""), Path::new(""), &vec![0; n], false, false, 0),
                Err("empty")
            );
        }
    }
    #[test]
    fn invalid_audio_rejected_before_model_load() {
        for n in [0, 3198, 3201, 480002] {
            assert_eq!(
                run(Path::new(""), Path::new(""), &vec![0; n], false, false, 0),
                Err("too_short")
            );
        }
    }
    #[test]
    #[ignore = "requires the pinned Egyptian model and synthetic 16 kHz PCM"]
    fn synthetic_egyptian() {
        let dir = PathBuf::from(std::env::var_os("RD_SPEECH_FIXTURE").unwrap());
        let pcm = fs::read(dir.join("voice8.pcm")).unwrap();
        assert_eq!(pcm.len(), 224800);
        let text = run(
            &std::env::current_dir().unwrap().join("rdvoice.exe"),
            &dir,
            &pcm,
            false,
            true,
            0,
        )
        .unwrap();
        assert!(text.contains("محاضر") && text.contains("ساع"));
    }
}
