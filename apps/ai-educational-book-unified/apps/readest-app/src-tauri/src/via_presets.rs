use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const SETTINGS_FILE: &str = "via-presets.json";
const MAX_BACKUP_BYTES: usize = 5 * 1024 * 1024;
const MAX_PRESETS: usize = 500;

#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ViaPresetSettings {
    folder_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViaPresetSummary {
    display_name: String,
    file_name: String,
    keyboard_name: String,
    vendor_product_id: String,
    file_path: String,
    modified_at: Option<u64>,
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|path| path.join(SETTINGS_FILE))
        .map_err(|error| format!("앱 설정 폴더를 찾을 수 없습니다.: {error}"))
}

fn read_settings(app: &AppHandle) -> Result<Option<ViaPresetSettings>, String> {
    let path = settings_path(app)?;
    if !path.exists() {
        return Ok(None);
    }

    let contents = fs::read_to_string(path).map_err(|error| error.to_string())?;
    let settings =
        serde_json::from_str::<ViaPresetSettings>(&contents).map_err(|error| error.to_string())?;
    Ok(Some(settings))
}

fn save_settings(app: &AppHandle, folder: &Path) -> Result<(), String> {
    let path = settings_path(app)?;
    let parent = path
        .parent()
        .ok_or_else(|| "앱 설정 폴더를 찾을 수 없습니다.".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;

    let settings = ViaPresetSettings {
        folder_path: folder.to_string_lossy().into_owned(),
    };
    let contents = serde_json::to_vec_pretty(&settings).map_err(|error| error.to_string())?;
    fs::write(path, contents).map_err(|error| error.to_string())
}

fn selected_folder(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    let Some(settings) = read_settings(app)? else {
        return Ok(None);
    };
    let path = PathBuf::from(settings.folder_path);
    if !path.is_dir() {
        return Err(format!(
            "연결한 VIA 프리셋 폴더에 접근할 수 없습니다: {}",
            path.display()
        ));
    }
    Ok(Some(path))
}

fn keymap_metadata(contents: &str) -> Result<(String, String), String> {
    if contents.len() > MAX_BACKUP_BYTES {
        return Err("VIA 백업 파일은 5 MB 이하여야 합니다.".to_string());
    }

    let value: Value = serde_json::from_str(contents)
        .map_err(|error| format!("올바른 JSON 파일이 아닙니다: {error}"))?;
    let vendor_product_id = value
        .get("vendorProductId")
        .filter(|value| value.is_number() || value.as_str().is_some_and(|s| !s.trim().is_empty()))
        .map(|value| {
            value
                .as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| value.to_string())
        })
        .ok_or_else(|| {
            "이 파일은 VIA 키맵 백업이 아닙니다. VIA의 Save + Load에서 저장한 키맵 JSON을 선택하세요.".to_string()
        })?;

    let layers = value
        .get("layers")
        .and_then(Value::as_array)
        .filter(|layers| !layers.is_empty())
        .ok_or_else(|| {
            "이 파일은 VIA 기기 정의입니다. 키맵 백업 JSON을 선택하세요.".to_string()
        })?;

    if !layers.iter().all(Value::is_array) {
        return Err("VIA 백업의 키맵 레이어 형식이 올바르지 않습니다.".to_string());
    }

    let keyboard_name = value
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("VIA keyboard")
        .trim()
        .to_string();

    Ok((keyboard_name, vendor_product_id))
}

fn safe_file_label(label: &str) -> Result<String, String> {
    let mut value = label
        .trim()
        .chars()
        .map(|character| {
            if character.is_control() || matches!(character, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                '_'
            } else {
                character
            }
        })
        .collect::<String>();

    while value.ends_with(' ') || value.ends_with('.') {
        value.pop();
    }

    if value.is_empty() {
        return Err("프리셋 이름을 입력하세요.".to_string());
    }
    if value.chars().count() > 80 {
        return Err("프리셋 이름은 80자 이내로 입력하세요.".to_string());
    }

    let device_name = value
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    if matches!(
        device_name.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "COM1" | "COM2" | "COM3" | "COM4" | "COM5"
            | "COM6" | "COM7" | "COM8" | "COM9" | "LPT1" | "LPT2" | "LPT3" | "LPT4"
            | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    ) {
        return Err("다른 프리셋 이름을 입력하세요.".to_string());
    }

    Ok(value)
}

fn unique_destination(folder: &Path, label: &str) -> Result<(PathBuf, String), String> {
    for suffix in 1..10_000 {
        let display_name = if suffix == 1 {
            label.to_string()
        } else {
            format!("{label} ({suffix})")
        };
        let path = folder.join(format!("{display_name}.json"));
        if !path.exists() {
            return Ok((path, display_name));
        }
    }
    Err("사용하지 않은 파일 이름을 찾을 수 없습니다.".to_string())
}

fn save_backup(folder: &Path, label: &str, contents: &str) -> Result<ViaPresetSummary, String> {
    if !folder.is_dir() {
        return Err("먼저 사용할 수 있는 VIA 프리셋 폴더를 연결하세요.".to_string());
    }
    let (keyboard_name, vendor_product_id) = keymap_metadata(contents)?;
    let label = safe_file_label(label)?;
    let (path, display_name) = unique_destination(folder, &label)?;

    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| error.to_string())?;
    if let Err(error) = file.write_all(contents.as_bytes()).and_then(|_| file.sync_all()) {
        let _ = fs::remove_file(&path);
        return Err(error.to_string());
    }

    let modified_at = fs::metadata(&path)
        .ok()
        .and_then(|metadata| metadata.modified().ok())
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs());

    Ok(ViaPresetSummary {
        display_name,
        file_name: path
            .strip_prefix(folder)
            .unwrap_or(&path)
            .to_string_lossy()
            .into_owned(),
        keyboard_name,
        vendor_product_id,
        file_path: path.to_string_lossy().into_owned(),
        modified_at,
    })
}

fn collect_json_files(folder: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files = Vec::new();
    for entry in fs::read_dir(folder).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let metadata = entry.metadata().map_err(|error| error.to_string())?;
        if metadata.is_file() {
            if entry
                .path()
                .extension()
                        .is_some_and(|extension| extension.to_string_lossy().eq_ignore_ascii_case("json"))
            {
                files.push(entry.path());
            }
        } else if metadata.is_dir()
            && !entry.file_name().to_string_lossy().eq_ignore_ascii_case("downloads")
            && !entry.file_name().to_string_lossy().starts_with('.')
        {
            for child in fs::read_dir(entry.path()).map_err(|error| error.to_string())? {
                let child = child.map_err(|error| error.to_string())?;
                if child.metadata().map_err(|error| error.to_string())?.is_file()
                    && child
                        .path()
                        .extension()
                        .is_some_and(|extension| extension.to_string_lossy().eq_ignore_ascii_case("json"))
                {
                    files.push(child.path());
                }
                if files.len() >= MAX_PRESETS {
                    return Ok(files);
                }
            }
        }

        if files.len() >= MAX_PRESETS {
            return Ok(files);
        }
    }
    Ok(files)
}

#[tauri::command]
pub fn get_via_preset_folder(app: AppHandle) -> Result<Option<String>, String> {
    Ok(read_settings(&app)?.map(|settings| settings.folder_path))
}

#[tauri::command]
pub async fn choose_via_preset_folder(app: AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("VIA 프리셋 폴더 선택")
            .blocking_pick_folder();
        let Some(selected) = selected else {
            return Ok(None);
        };
        let selected = selected
            .into_path()
            .map_err(|error| format!("선택한 폴더를 읽을 수 없습니다: {error}"))?;
        let folder = fs::canonicalize(&selected).map_err(|error| error.to_string())?;
        if !folder.is_dir() {
            return Err("기존 폴더를 선택하세요.".to_string());
        }
        save_settings(&app, &folder)?;
        Ok(Some(folder.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn list_via_presets(app: AppHandle) -> Result<Vec<ViaPresetSummary>, String> {
    let Some(folder) = selected_folder(&app)? else {
        return Ok(Vec::new());
    };

    let mut presets = Vec::new();
    for path in collect_json_files(&folder)? {
        if fs::metadata(&path).map(|metadata| metadata.len() as usize > MAX_BACKUP_BYTES).unwrap_or(true) {
            continue;
        }
        let Ok(contents) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok((keyboard_name, vendor_product_id)) = keymap_metadata(&contents) else {
            continue;
        };
        let modified_at = fs::metadata(&path)
            .ok()
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs());
        let display_name = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("VIA preset")
            .to_string();
        let file_name = path
            .strip_prefix(&folder)
            .unwrap_or(&path)
            .to_string_lossy()
            .into_owned();
        presets.push(ViaPresetSummary {
            display_name,
            file_name,
            keyboard_name,
            vendor_product_id,
            file_path: path.to_string_lossy().into_owned(),
            modified_at,
        });
    }

    presets.sort_by(|left, right| right.modified_at.cmp(&left.modified_at));
    Ok(presets)
}

#[tauri::command]
pub async fn import_via_preset(
    app: AppHandle,
    display_name: String,
) -> Result<Option<ViaPresetSummary>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = selected_folder(&app)? else {
            return Err("백업을 가져오기 전에 VIA 프리셋 폴더를 연결하세요.".to_string());
        };

        let selected = app
            .dialog()
            .file()
            .add_filter("VIA 키맵 백업", &["json"])
            .set_title("Choose a VIA 키맵 백업")
            .blocking_pick_file();
        let Some(selected) = selected else {
            return Ok(None);
        };
        let source = selected
            .into_path()
            .map_err(|error| format!("선택한 파일을 읽을 수 없습니다: {error}"))?;
        let contents = fs::read_to_string(source).map_err(|error| error.to_string())?;
        save_backup(&folder, &display_name, &contents).map(Some)
    })
    .await
    .map_err(|error| error.to_string())?
}
