use std::{
    ffi::c_void,
    fs,
    path::{Path, PathBuf},
    ptr,
    sync::Mutex,
};
use tauri::Manager;
#[repr(C)]
struct Blob {
    len: u32,
    ptr: *mut u8,
}
#[link(name = "crypt32")]
extern "system" {
    fn CryptProtectData(
        input: *mut Blob,
        descr: *const u16,
        extra: *mut Blob,
        reserved: *mut c_void,
        prompt: *mut c_void,
        flags: u32,
        output: *mut Blob,
    ) -> i32;
    fn CryptUnprotectData(
        input: *mut Blob,
        descr: *mut *mut u16,
        extra: *mut Blob,
        reserved: *mut c_void,
        prompt: *mut c_void,
        flags: u32,
        output: *mut Blob,
    ) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn LocalFree(p: *mut c_void) -> *mut c_void;
    fn MoveFileExW(from: *const u16, to: *const u16, flags: u32) -> i32;
}
static MUTEX: Mutex<()> = Mutex::new(());
fn protect(mut bytes: Vec<u8>, seal: bool) -> Result<Vec<u8>, String> {
    if bytes.is_empty() || bytes.len() > 64 * 1024 * 1024 {
        return Err("Invalid vault size".into());
    }
    let mut input = Blob {
        len: bytes.len() as u32,
        ptr: bytes.as_mut_ptr(),
    };
    let mut out = Blob {
        len: 0,
        ptr: ptr::null_mut(),
    };
    // The output is allocated by Windows. Scope is the current Windows user.
    unsafe {
        let ok = if seal {
            CryptProtectData(
                &mut input,
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                1,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &mut input,
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                1,
                &mut out,
            )
        };
        if ok == 0 || out.ptr.is_null() {
            return Err("Windows could not unlock or store this profile".into());
        }
        let data = std::slice::from_raw_parts(out.ptr, out.len as usize).to_vec();
        LocalFree(out.ptr.cast());
        Ok(data)
    }
}
fn file(app: &tauri::AppHandle, slot: &str) -> Result<PathBuf, String> {
    if !matches!(slot, "planner" | "account" | "quick" | "home") {
        return Err("Unknown profile slot".into());
    }
    let mut root = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "Missing data directory")?
        .join("protected-v1");
    if crate::runtime::verifying() {
        root = std::env::temp_dir().join(format!("rd-smoke-{}", std::process::id()))
    }
    Ok(root.join(format!("{slot}.bin")))
}
fn replace(path: &Path, value: &str) -> Result<(), String> {
    use std::{io::Write, os::windows::ffi::OsStrExt};
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    if value.is_empty() {
        if path.try_exists().map_err(|_| "Storage unavailable")? {
            fs::remove_file(path).map_err(|_| "Could not remove profile")?
        }
        return Ok(());
    }
    let data = protect(value.as_bytes().to_vec(), true)?;
    let tmp = path.with_extension("pending");
    fs::create_dir_all(path.parent().unwrap()).map_err(|_| "Cannot create storage")?;
    let mut f = fs::File::create(&tmp).map_err(|_| "Cannot start save")?;
    f.write_all(&data)
        .and_then(|_| f.sync_all())
        .map_err(|_| "Save failed")?;
    drop(f);
    if unsafe { MoveFileExW(wide(&tmp).as_ptr(), wide(path).as_ptr(), 1 | 8) } == 0 {
        return Err("Cannot commit changes".into());
    }
    Ok(())
}
pub fn get(app: &tauri::AppHandle, slot: &str) -> Result<String, String> {
    let _lock = MUTEX.lock().map_err(|_| "Storage is busy")?;
    read_slot(app, slot)
}
fn read_slot(app: &tauri::AppHandle, slot: &str) -> Result<String, String> {
    let path = file(app, slot)?;
    if !path.try_exists().map_err(|_| "Storage unavailable")? {
        return Ok(String::new());
    }
    let data = fs::read(path).map_err(|_| "Cannot read local profile")?;
    String::from_utf8(protect(data, false)?).map_err(|_| "Invalid local profile".into())
}
#[tauri::command]
pub fn vault_get(app: tauri::AppHandle, slot: String) -> Result<String, String> {
    get(&app, &slot)
}
#[tauri::command]
pub fn vault_set(app: tauri::AppHandle, slot: String, value: String) -> Result<(), String> {
    let _lock = MUTEX.lock().map_err(|_| "Storage is busy")?;
    replace(&file(&app, &slot)?, &value)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn current_user_round_trip() {
        let data = "مذاكرة 50".as_bytes().to_vec();
        let blob = protect(data.clone(), true).unwrap();
        assert_ne!(blob, data);
        assert_eq!(protect(blob, false).unwrap(), data);
    }
    #[test]
    fn file_replace() {
        let path = std::env::temp_dir().join(format!("rd-unit-{}.bin", std::process::id()));
        replace(&path, "one").unwrap();
        replace(&path, "two").unwrap();
        assert_eq!(protect(fs::read(&path).unwrap(), false).unwrap(), b"two");
        replace(&path, "").unwrap();
    }
}

pub fn commit_home(
    app: &tauri::AppHandle,
    policy: &str,
    base: &str,
    data: &str,
) -> Result<(), String> {
    let _lock = MUTEX.lock().map_err(|_| "Storage is busy")?;
    if read_slot(app, "home")? != policy
        || !crate::cloud::matches(policy, &read_slot(app, "account")?)
        || read_slot(app, "planner")? != base
    {
        return Err("Profile changed".into());
    }
    replace(&file(app, "quick")?, "")?;
    replace(&file(app, "planner")?, data)
}

pub fn rotate(app: &tauri::AppHandle, old: &str, new: &str) -> Result<(), String> {
    let _lock = MUTEX.lock().map_err(|_| "Storage busy")?;
    if read_slot(app, "account")? != old {
        return Err("Session changed".into());
    }
    replace(&file(app, "account")?, new)
}
