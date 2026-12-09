use ::windows::{
    core::{w, BOOL},
    Win32::{
        Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, LPARAM},
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            SystemInformation::GetTickCount,
            Threading::CreateMutexW,
        },
        UI::{
            Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
            Shell::{SHAppBarMessage, ABM_GETSTATE, ABM_SETSTATE, ABS_AUTOHIDE, APPBARDATA},
            WindowsAndMessaging::{
                EnumWindows, FindWindowExW, FindWindowW, GetForegroundWindow, GetShellWindow,
                GetWindowThreadProcessId, IsWindowVisible, ShowWindow, SW_HIDE, SW_SHOWNA,
            },
        },
    },
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{
    fs,
    mem::size_of,
    path::{Path, PathBuf},
    sync::{mpsc, Mutex},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

static SAVING: Mutex<()> = Mutex::new(());
static WORKER: Mutex<Option<(mpsc::Sender<()>, thread::JoinHandle<()>)>> = Mutex::new(None);

#[derive(Clone, Copy, Deserialize, Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TaskbarMode {
    StarDeskGuard,
    DockAutohide,
    AlwaysVisible,
}

impl TaskbarMode {
    fn auto_hide(self, remote: bool) -> bool {
        match self {
            Self::StarDeskGuard => !remote,
            Self::DockAutohide => true,
            Self::AlwaysVisible => false,
        }
    }
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettingsPatch {
    taskbar_mode: Option<TaskbarMode>,
    icons_enabled: Option<bool>,
    idle_seconds: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettings {
    taskbar_mode: Option<TaskbarMode>,
    icons_enabled: bool,
    idle_seconds: u32,
}

struct ConfigPaths {
    taskbar: PathBuf,
    icons: PathBuf,
    ff_state: PathBuf,
}

impl ConfigPaths {
    fn new(base: &Path) -> Self {
        let zen = base.join("SixVPNBlocker");
        Self {
            taskbar: base.join("StarDeskTaskbarGuard").join("policy.json"),
            icons: zen.join("desktop_zen_config.json"),
            ff_state: zen.join("desktop_zen_state.json"),
        }
    }

    fn local() -> Result<Self, String> {
        let base =
            std::env::var_os("LOCALAPPDATA").ok_or("Windows 사용자 폴더를 찾지 못했습니다.")?;
        Ok(Self::new(Path::new(&base)))
    }

    fn settings(&self) -> Result<DesktopSettings, String> {
        let taskbar = read_object(&self.taskbar)?;
        let icons = read_object(&self.icons)?;
        Ok(DesktopSettings {
            taskbar_mode: taskbar
                .get("mode")
                .and_then(|v| serde_json::from_value(v.clone()).ok()),
            icons_enabled: icons
                .get("enabled")
                .and_then(Value::as_bool)
                .unwrap_or(!icons.is_empty()),
            idle_seconds: icons
                .get("idle_fade_delay_sec")
                .and_then(Value::as_f64)
                .unwrap_or(15.0)
                .round()
                .clamp(1.0, 3600.0) as u32,
        })
    }

    fn update(&self, patch: DesktopSettingsPatch) -> Result<DesktopSettings, String> {
        let _lock = SAVING.lock().map_err(|_| "설정을 잠그지 못했습니다.")?;
        if let Some(mode) = patch.taskbar_mode {
            update_file(&self.taskbar, |data| {
                data.insert("mode".into(), json!(mode));
            })?;
        }
        if patch.icons_enabled.is_some() || patch.idle_seconds.is_some() {
            update_file(&self.icons, |data| {
                if let Some(enabled) = patch.icons_enabled {
                    data.entry("trigger_mode").or_insert(json!("auto_focus"));
                    data.insert("enabled".into(), json!(enabled));
                }
                if let Some(seconds) = patch.idle_seconds {
                    data.insert("idle_fade_delay_sec".into(), json!(seconds.clamp(1, 3600)));
                }
            })?;
        }
        self.settings()
    }
}

fn read_object(path: &Path) -> Result<Map<String, Value>, String> {
    match fs::read(path) {
        Ok(bytes) => {
            serde_json::from_slice(bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(&bytes))
                .map_err(|err| format!("공유 설정 형식이 올바르지 않습니다: {err}"))
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(Map::new()),
        Err(err) => Err(err.to_string()),
    }
}

fn update_file(path: &Path, change: impl FnOnce(&mut Map<String, Value>)) -> Result<(), String> {
    let mut data = read_object(path)?;
    change(&mut data);
    let parent = path.parent().ok_or("공유 설정 폴더를 찾지 못했습니다.")?;
    fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    let temp = path.with_extension(format!("aieb-{}.tmp", std::process::id()));
    let bytes = serde_json::to_vec_pretty(&data).map_err(|err| err.to_string())?;
    fs::write(&temp, bytes).map_err(|err| err.to_string())?;
    if let Err(err) = fs::rename(&temp, path) {
        let _ = fs::remove_file(temp);
        return Err(err.to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn get_windows_desktop_settings() -> Result<DesktopSettings, String> {
    ConfigPaths::local()?.settings()
}

#[tauri::command]
pub fn set_windows_desktop_settings(
    patch: DesktopSettingsPatch,
) -> Result<DesktopSettings, String> {
    ConfigPaths::local()?.update(patch)
}

struct Handle(HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

impl Handle {
    fn claim_taskbar() -> Option<Self> {
        // This is also the mutex used by the installed StarDesk Taskbar Guard.
        let handle =
            unsafe { CreateMutexW(None, false, w!("Global\\StarDeskTaskbarGuardDaemonMutex")) }
                .ok()?;
        let already_owned = unsafe { GetLastError() } == ERROR_ALREADY_EXISTS;
        let handle = Self(handle);
        (!already_owned).then_some(handle)
    }
}

fn taskbar_state() -> Option<(HWND, bool)> {
    let hwnd = unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }.ok()?;
    let mut data = APPBARDATA {
        cbSize: size_of::<APPBARDATA>() as u32,
        hWnd: hwnd,
        ..Default::default()
    };
    let state = unsafe { SHAppBarMessage(ABM_GETSTATE, &mut data) };
    Some((hwnd, state & ABS_AUTOHIDE as usize != 0))
}

fn set_taskbar(hwnd: HWND, hide: bool) {
    let mut data = APPBARDATA {
        cbSize: size_of::<APPBARDATA>() as u32,
        hWnd: hwnd,
        lParam: LPARAM(if hide { ABS_AUTOHIDE as isize } else { 0 }),
        ..Default::default()
    };
    unsafe {
        SHAppBarMessage(ABM_SETSTATE, &mut data);
    }
}

fn star_desk_active() -> bool {
    let mut foreground_pid = 0;
    unsafe {
        GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut foreground_pid));
    }
    let Ok(snapshot) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
        return false;
    };
    let snapshot = Handle(snapshot);
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut result = unsafe { Process32FirstW(snapshot.0, &mut entry) };
    while result.is_ok() {
        let len = entry
            .szExeFile
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(entry.szExeFile.len());
        let name = String::from_utf16_lossy(&entry.szExeFile[..len]).to_ascii_lowercase();
        if matches!(name.as_str(), "stardesk-mux.exe" | "stardesk-ptybridge.exe")
            || (name == "stardesk.exe" && entry.th32ProcessID == foreground_pid)
        {
            return true;
        }
        result = unsafe { Process32NextW(snapshot.0, &mut entry) };
    }
    false
}

fn desktop_items() -> Option<HWND> {
    unsafe extern "system" fn inspect(hwnd: HWND, context: LPARAM) -> BOOL {
        let (shell_pid, found) = unsafe { &mut *(context.0 as *mut (u32, Option<HWND>)) };
        let mut pid = 0;
        unsafe {
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
        }
        if pid == *shell_pid {
            if let Ok(view) =
                unsafe { FindWindowExW(Some(hwnd), None, w!("SHELLDLL_DefView"), None) }
            {
                if let Ok(items) = unsafe {
                    FindWindowExW(Some(view), None, w!("SysListView32"), w!("FolderView"))
                } {
                    *found = Some(items);
                    return BOOL(0);
                }
            }
        }
        BOOL(1)
    }

    let mut shell_pid = 0;
    unsafe {
        GetWindowThreadProcessId(GetShellWindow(), Some(&mut shell_pid));
    }
    if shell_pid == 0 {
        return None;
    }
    let mut result = (shell_pid, None);
    unsafe {
        let _ = EnumWindows(Some(inspect), LPARAM(&mut result as *mut _ as isize));
    }
    result.1
}

fn idle_for(seconds: u32) -> bool {
    let mut info = LASTINPUTINFO {
        cbSize: size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    let ok = unsafe { GetLastInputInfo(&mut info) }.as_bool();
    ok && unsafe { GetTickCount() }.wrapping_sub(info.dwTime) >= seconds * 1000
}

fn ff_desktop_active(path: &Path) -> bool {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs_f64();
    read_object(path)
        .ok()
        .and_then(|state| state.get("updatedAt").and_then(Value::as_f64))
        .is_some_and(|last| (0.0..=12.0).contains(&(now - last)))
}

#[derive(Default)]
struct ShellControls {
    lease: Option<Handle>,
    baseline: Option<bool>,
    last_applied: Option<bool>,
    hidden_items: Option<HWND>,
}

impl ShellControls {
    fn apply_taskbar(&mut self, mode: Option<TaskbarMode>) {
        let Some(mode) = mode else {
            self.restore_taskbar();
            return;
        };
        if self.lease.is_none() {
            self.lease = Handle::claim_taskbar();
        }
        if self.lease.is_none() {
            return;
        }
        let Some((tray, current)) = taskbar_state() else {
            return;
        };
        let desired = mode.auto_hide(mode == TaskbarMode::StarDeskGuard && star_desk_active());
        if current != desired {
            self.baseline.get_or_insert(current);
            set_taskbar(tray, desired);
            self.last_applied = Some(desired);
        }
    }

    fn restore_taskbar(&mut self) {
        if let Some(baseline) = self.baseline.take() {
            if let Some((tray, current)) = taskbar_state() {
                if self.last_applied == Some(current) && current != baseline {
                    set_taskbar(tray, baseline);
                }
            }
        }
        self.last_applied = None;
        self.lease = None;
    }

    fn apply_icons(&mut self, hide: bool) {
        if !hide && self.hidden_items.is_none() {
            return;
        }
        let current = desktop_items();
        if self.hidden_items.is_some() && self.hidden_items != current {
            self.hidden_items = None;
        }
        if hide {
            if let Some(items) = current.filter(|item| unsafe { IsWindowVisible(*item) }.as_bool())
            {
                unsafe {
                    let _ = ShowWindow(items, SW_HIDE);
                }
                self.hidden_items = Some(items);
            }
        } else if let Some(items) = self.hidden_items.take() {
            unsafe {
                let _ = ShowWindow(items, SW_SHOWNA);
            }
        }
    }
}

impl Drop for ShellControls {
    fn drop(&mut self) {
        self.restore_taskbar();
        self.apply_icons(false);
    }
}

pub fn start() {
    let Ok(paths) = ConfigPaths::local() else {
        return;
    };
    let Ok(mut worker) = WORKER.lock() else {
        return;
    };
    if worker.is_some() {
        return;
    }
    let (stop, stopped) = mpsc::channel();
    let handle = thread::spawn(move || {
        let mut control = ShellControls::default();
        loop {
            if let Ok(settings) = paths.settings() {
                control.apply_taskbar(settings.taskbar_mode);
                control.apply_icons(
                    settings.icons_enabled
                        && !ff_desktop_active(&paths.ff_state)
                        && idle_for(settings.idle_seconds),
                );
            } else {
                control.restore_taskbar();
                control.apply_icons(false);
            }
            if !matches!(
                stopped.recv_timeout(Duration::from_secs(1)),
                Err(mpsc::RecvTimeoutError::Timeout)
            ) {
                break;
            }
        }
    });
    *worker = Some((stop, handle));
}

pub fn stop() {
    if let Ok(mut worker) = WORKER.lock() {
        if let Some((stop, handle)) = worker.take() {
            let _ = stop.send(());
            let _ = handle.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_writes_preserve_existing_focusfense_settings() {
        let unique = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let base = std::env::temp_dir().join(format!("aieb-desktop-test-{}-{unique}", std::process::id()));
        let paths = ConfigPaths::new(&base);
        assert!(paths.settings().unwrap().taskbar_mode.is_none());
        assert!(!paths.settings().unwrap().icons_enabled);

        update_file(&paths.taskbar, |policy| {
            policy.insert("sideAutoHide".into(), json!(false));
            policy.insert("starDeskSkipAiLimit".into(), json!(true));
        }).unwrap();
        update_file(&paths.icons, |policy| {
            policy.insert("trigger_mode".into(), json!("ff_lockin"));
            policy.insert("enabled".into(), json!(true));
            policy.insert("fade_out_style".into(), json!("mosaic"));
        }).unwrap();
        let updated = paths.update(DesktopSettingsPatch {
            taskbar_mode: Some(TaskbarMode::StarDeskGuard),
            icons_enabled: Some(false),
            idle_seconds: Some(30),
        }).unwrap();

        assert_eq!(updated.taskbar_mode, Some(TaskbarMode::StarDeskGuard));
        assert!(!updated.icons_enabled);
        assert_eq!(updated.idle_seconds, 30);
        let taskbar = read_object(&paths.taskbar).unwrap();
        assert_eq!(taskbar["sideAutoHide"], false);
        assert_eq!(taskbar["starDeskSkipAiLimit"], true);
        let icons = read_object(&paths.icons).unwrap();
        assert_eq!(icons["trigger_mode"], "ff_lockin");
        assert_eq!(icons["fade_out_style"], "mosaic");
        fs::remove_file(&paths.taskbar).unwrap();
        fs::remove_file(&paths.icons).unwrap();
        fs::remove_dir(paths.taskbar.parent().unwrap()).unwrap();
        fs::remove_dir(paths.icons.parent().unwrap()).unwrap();
        fs::remove_dir(&base).unwrap();
    }

    #[test]
    fn remote_override_only_changes_the_stardesk_mode() {
        assert!(TaskbarMode::StarDeskGuard.auto_hide(false));
        assert!(!TaskbarMode::StarDeskGuard.auto_hide(true));
        assert!(TaskbarMode::DockAutohide.auto_hide(true));
        assert!(!TaskbarMode::AlwaysVisible.auto_hide(false));
    }
}
