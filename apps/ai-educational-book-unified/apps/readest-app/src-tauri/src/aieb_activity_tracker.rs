use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{command, AppHandle, Manager};

#[cfg(target_os = "windows")]
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};

static TRACKER_STARTED: AtomicBool = AtomicBool::new(false);

const SAMPLE_INTERVAL: Duration = Duration::from_secs(10);
const MAX_SAMPLE_SECONDS: u64 = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TrackedApp {
    Aieb,
    Millie,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StudyTimeTotals {
    #[serde(default)]
    pub aieb_seconds: u64,
    #[serde(default)]
    pub millie_seconds: u64,
}

impl StudyTimeTotals {
    fn add(&mut self, app: TrackedApp, seconds: u64) {
        let counter = match app {
            TrackedApp::Aieb => &mut self.aieb_seconds,
            TrackedApp::Millie => &mut self.millie_seconds,
        };
        *counter = counter.saturating_add(seconds);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StudyTimeLedger {
    #[serde(default)]
    pub totals: StudyTimeTotals,
    #[serde(default)]
    pub by_skill: BTreeMap<String, StudyTimeTotals>,
    #[serde(default)]
    pub last_updated_unix: u64,
    #[serde(default)]
    pub supported: bool,
}

impl StudyTimeLedger {
    fn add_activity(&mut self, app: TrackedApp, skill_id: Option<&str>, seconds: u64) {
        self.totals.add(app, seconds);
        if let Some(skill_id) = skill_id.filter(|id| !id.trim().is_empty()) {
            self.by_skill
                .entry(skill_id.to_owned())
                .or_default()
                .add(app, seconds);
        }
    }
}

fn classify_foreground(is_aieb_window: bool, title: &str) -> Option<TrackedApp> {
    if is_aieb_window {
        return Some(TrackedApp::Aieb);
    }

    let normalized: String = title
        .chars()
        .filter(|character| !character.is_whitespace())
        .flat_map(char::to_lowercase)
        .collect();
    if normalized.contains("밀리의서재") || normalized.contains("millie") {
        Some(TrackedApp::Millie)
    } else {
        None
    }
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| format!("Failed to resolve app data directory: {error}"))
}

fn ledger_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?
        .join("aieb_studio")
        .join("foreground_study_time.json"))
}

fn growth_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?
        .join("aieb_studio")
        .join("growth_skill_tree_db.json"))
}

fn load_ledger(path: &std::path::Path) -> Result<StudyTimeLedger, String> {
    if !path.exists() {
        return Ok(StudyTimeLedger::default());
    }
    let raw = fs::read_to_string(path)
        .map_err(|error| format!("Failed to read AIEB study-time ledger: {error}"))?;
    serde_json::from_str(&raw)
        .map_err(|error| format!("Failed to parse AIEB study-time ledger: {error}"))
}

fn save_ledger(path: &std::path::Path, ledger: &StudyTimeLedger) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "AIEB study-time path has no parent directory".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Failed to create AIEB study-time directory: {error}"))?;
    let json = serde_json::to_vec_pretty(ledger)
        .map_err(|error| format!("Failed to serialize AIEB study-time ledger: {error}"))?;
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, json)
        .map_err(|error| format!("Failed to write temporary AIEB study-time ledger: {error}"))?;
    fs::rename(&temporary, path)
        .map_err(|error| format!("Failed to replace AIEB study-time ledger: {error}"))
}

fn active_skill_id(app: &AppHandle) -> Option<String> {
    let path = growth_db_path(app).ok()?;
    let raw = fs::read_to_string(path).ok()?;
    let value: serde_json::Value = serde_json::from_str(&raw).ok()?;
    value
        .get("active_skill_id")?
        .as_str()
        .map(ToOwned::to_owned)
}

#[cfg(target_os = "windows")]
fn foreground_app(app: &AppHandle) -> Option<TrackedApp> {
    let foreground = unsafe { GetForegroundWindow() };
    if foreground.0.is_null() {
        return None;
    }

    let is_aieb_window = app
        .get_webview_window("main")
        .and_then(|window| window.hwnd().ok())
        .is_some_and(|window_handle| window_handle == foreground);
    if is_aieb_window {
        return Some(TrackedApp::Aieb);
    }

    let mut title = [0u16; 1024];
    let length = unsafe { GetWindowTextW(foreground, &mut title) };
    let title = String::from_utf16_lossy(&title[..length.max(0) as usize]);
    classify_foreground(false, &title)
}

#[cfg(not(target_os = "windows"))]
fn foreground_app(_app: &AppHandle) -> Option<TrackedApp> {
    None
}

fn record_sample(app: &AppHandle, category: TrackedApp, seconds: u64) {
    if seconds == 0 {
        return;
    }

    let Ok(path) = ledger_path(app) else {
        log::warn!("AIEB study-time tracker could not resolve its ledger path");
        return;
    };
    let Ok(mut ledger) = load_ledger(&path) else {
        log::warn!("AIEB study-time tracker could not read its ledger");
        return;
    };

    ledger.supported = cfg!(target_os = "windows");
    ledger.last_updated_unix = now_unix();
    ledger.add_activity(category, active_skill_id(app).as_deref(), seconds);
    if let Err(error) = save_ledger(&path, &ledger) {
        log::warn!("AIEB study-time tracker could not persist a sample: {error}");
    }
}

#[cfg(target_os = "windows")]
fn run_tracker(app: AppHandle) {
    let mut last_sample = Instant::now();
    loop {
        thread::sleep(SAMPLE_INTERVAL);
        let now = Instant::now();
        let elapsed = now
            .duration_since(last_sample)
            .as_secs()
            .min(MAX_SAMPLE_SECONDS);
        last_sample = now;

        if let Some(category) = foreground_app(&app) {
            record_sample(&app, category, elapsed);
        }
    }
}

pub fn start(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if TRACKER_STARTED.swap(true, Ordering::SeqCst) {
            return Ok(());
        }
        if let Err(error) = thread::Builder::new()
            .name("aieb-study-time".to_string())
            .spawn(move || run_tracker(app))
        {
            TRACKER_STARTED.store(false, Ordering::SeqCst);
            return Err(format!("Failed to start AIEB study-time tracker: {error}"));
        }
    }

    #[cfg(not(target_os = "windows"))]
    let _ = app;

    Ok(())
}

#[command]
pub fn growth_get_activity_time(app: AppHandle) -> Result<StudyTimeLedger, String> {
    let path = ledger_path(&app)?;
    let mut ledger = load_ledger(&path)?;
    ledger.supported = cfg!(target_os = "windows");
    Ok(ledger)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_only_aieb_and_millie_foreground_windows() {
        assert_eq!(
            classify_foreground(true, "Anything"),
            Some(TrackedApp::Aieb)
        );
        assert_eq!(
            classify_foreground(false, "대화/경청 - 밀리의 서재"),
            Some(TrackedApp::Millie)
        );
        assert_eq!(
            classify_foreground(false, "A Millie Library tab"),
            Some(TrackedApp::Millie)
        );
        assert_eq!(classify_foreground(false, "Chrome - other site"), None);
        assert_eq!(classify_foreground(false, ""), None);
    }

    #[test]
    fn stores_each_app_once_in_the_combined_skill_total() {
        let mut ledger = StudyTimeLedger::default();
        ledger.add_activity(TrackedApp::Aieb, Some("skill-reading"), 60);
        ledger.add_activity(TrackedApp::Millie, Some("skill-reading"), 30);
        ledger.add_activity(TrackedApp::Millie, None, 15);

        assert_eq!(ledger.totals.aieb_seconds, 60);
        assert_eq!(ledger.totals.millie_seconds, 45);
        let skill = &ledger.by_skill["skill-reading"];
        assert_eq!(skill.aieb_seconds, 60);
        assert_eq!(skill.millie_seconds, 30);
    }
}
