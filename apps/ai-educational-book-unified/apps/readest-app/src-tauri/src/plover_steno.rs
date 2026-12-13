use std::path::PathBuf;
use std::process::Command;

fn resolve_plover_data_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_default();
        return PathBuf::from(&local_app_data).join("plover").join("plover");
    }
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").unwrap_or_default();
        return PathBuf::from(&home)
            .join("Library")
            .join("Application Support")
            .join("plover");
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let home = std::env::var("HOME").unwrap_or_default();
        PathBuf::from(&home).join(".config").join("plover")
    }
}

#[tauri::command]
pub async fn is_plover_running() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            // Check tasklist for plover.exe
            if let Ok(output) = Command::new("cmd")
                .args(["/C", "tasklist /FI \"IMAGENAME eq plover.exe\" /NH"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                let s = String::from_utf8_lossy(&output.stdout);
                if s.contains("plover.exe") {
                    return true;
                }
            }
            // Check powershell for pythonw running plover
            if let Ok(output) = Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-Command",
                    "Get-Process -Name plover,pythonw -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*Plover*' } | Select-Object -First 1 -ExpandProperty Id",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !s.is_empty() {
                    return true;
                }
            }
        }
        #[cfg(target_os = "macos")]
        {
            if let Ok(output) = Command::new("pgrep").args(["-if", "Plover"]).output() {
                if output.status.success() {
                    return true;
                }
            }
        }
        false
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn launch_plover() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let exe_path = r"C:\Users\delig\AppData\Local\Programs\Plover-Steno\plover.exe";
            let dir_path = r"C:\Users\delig\AppData\Local\Programs\Plover-Steno";
            if std::path::Path::new(exe_path).exists() {
                let res = Command::new(exe_path).current_dir(dir_path).spawn();
                if res.is_ok() {
                    return Ok(true);
                }
            }
            // Fallback: Desktop shortcut
            let shortcut_path = r"C:\Users\delig\Desktop\Plover Steno.lnk";
            if std::path::Path::new(shortcut_path).exists() {
                let _ = Command::new("explorer.exe").arg(shortcut_path).spawn();
                return Ok(true);
            }
        }
        #[cfg(target_os = "macos")]
        {
            if std::path::Path::new("/Applications/Plover.app").exists() {
                if Command::new("open").args(["-a", "Plover"]).spawn().is_ok() {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_plover_config_info() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = resolve_plover_data_dir();
        let cfg_path = base_dir.join("plover.cfg");
        let dict_path = base_dir.join("main.json");
        let user_dict_path = base_dir.join("user.json");

        let has_cfg = cfg_path.exists();
        let has_dict = dict_path.exists();
        let has_user_dict = user_dict_path.exists();

        Ok(serde_json::json!({
            "has_config": has_cfg,
            "has_dictionary": has_dict,
            "has_user_dictionary": has_user_dict,
            "config_path": cfg_path.to_string_lossy(),
            "dictionary_path": dict_path.to_string_lossy(),
            "user_dictionary_path": user_dict_path.to_string_lossy(),
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lookup_steno_chords(query: String) -> Result<Vec<serde_json::Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Ok(Vec::new());
        }

        let dict_path = resolve_plover_data_dir().join("main.json");

        if !dict_path.exists() {
            return Ok(Vec::new());
        }

        let file = std::fs::File::open(&dict_path).map_err(|e| e.to_string())?;
        let reader = std::io::BufReader::new(file);
        let dict: serde_json::Map<String, serde_json::Value> =
            serde_json::from_reader(reader).map_err(|e| e.to_string())?;

        let mut matches = Vec::new();
        // Exact matches first
        for (chord, word_val) in &dict {
            if let Some(word_str) = word_val.as_str() {
                if word_str.to_lowercase() == q {
                    matches.push(serde_json::json!({
                        "chord": chord,
                        "translation": word_str,
                        "exact": true,
                    }));
                }
            }
            if matches.len() >= 15 {
                break;
            }
        }

        // Prefix/contains matches if fewer than 10
        if matches.len() < 10 {
            for (chord, word_val) in &dict {
                if let Some(word_str) = word_val.as_str() {
                    let w_lower = word_str.to_lowercase();
                    if w_lower.starts_with(&q) && w_lower != q {
                        matches.push(serde_json::json!({
                            "chord": chord,
                            "translation": word_str,
                            "exact": false,
                        }));
                    }
                }
                if matches.len() >= 25 {
                    break;
                }
            }
        }

        Ok(matches)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::resolve_plover_data_dir;

    #[test]
    fn resolves_non_empty_plover_data_dir() {
        let dir = resolve_plover_data_dir();
        assert!(dir.to_string_lossy().contains("plover"));
    }
}
