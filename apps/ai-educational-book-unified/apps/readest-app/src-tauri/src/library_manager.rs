use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryStorageInitResult {
    pub status_message: String,
    pub library_path: String,
    pub library_exists: bool,
    pub millie_found: bool,
    pub millie_shortcut_created: bool,
    pub shortcut_path: Option<String>,
}

/// Resolves the user's standard Documents directory dynamically for any user.
pub fn get_user_documents_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(path) = app.path().document_dir() {
        return Ok(path);
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(userprofile) = std::env::var("USERPROFILE") {
            let doc = PathBuf::from(userprofile).join("Documents");
            if doc.exists() {
                return Ok(doc);
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let doc = PathBuf::from(home).join("Documents");
            if doc.exists() {
                return Ok(doc);
            }
        }
    }

    Err("Could not resolve user Documents directory".to_string())
}

/// Finds an installed Windows app through its registered Start Apps identity.
#[cfg(target_os = "windows")]
fn find_registered_windows_app(kind: &str) -> Option<String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let ps_cmd = match kind {
        "millie" => "Get-StartApps | Where-Object { $_.Name -like '*밀리*' -or $_.Name -like '*Millie*' -or $_.AppID -like '*millie*' } | Select-Object -First 1 -ExpandProperty AppID",
        "selah" => "Get-StartApps | Where-Object { $_.Name -like 'Selah*' -or $_.AppID -like '*Selah*' } | Sort-Object @{Expression={if ($_.Name -eq 'Selah') {0} else {1}}} | Select-Object -First 1 -ExpandProperty AppID",
        _ => return None,
    };

    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let app_id = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (!app_id.is_empty()).then_some(app_id)
}

#[cfg(not(target_os = "windows"))]
fn find_registered_windows_app(_kind: &str) -> Option<String> {
    None
}

#[cfg(target_os = "windows")]
fn launch_registered_windows_app(app_id: &str) -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    Command::new("explorer.exe")
        .arg(format!("shell:AppsFolder\\{app_id}"))
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .is_ok()
}

#[cfg(not(target_os = "windows"))]
fn launch_registered_windows_app(_app_id: &str) -> bool {
    false
}

/// Initializes the user's local "서재" folder and reports whether Millie's app is registered.
#[tauri::command]
pub async fn init_user_library_storage(app: AppHandle) -> Result<LibraryStorageInitResult, String> {
    const SEARCH_MSG: &str = "서재 저장소 위치를 검색하고 있습니다. 잠시만 기다려주십시오.";
    log::info!("{}", SEARCH_MSG);
    let _ = app.emit("library_storage_status", SEARCH_MSG);

    let doc_dir = get_user_documents_dir(&app)?;
    let library_dir = doc_dir.join("서재");
    if !library_dir.exists() {
        std::fs::create_dir_all(&library_dir).map_err(|e| {
            format!(
                "Failed to create library folder '{}': {}",
                library_dir.display(),
                e
            )
        })?;
        log::info!("Created user library folder at: {}", library_dir.display());
    } else {
        log::info!(
            "Found existing user library folder at: {}",
            library_dir.display()
        );
    }

    let millie_found = find_registered_windows_app("millie").is_some();
    Ok(LibraryStorageInitResult {
        status_message: SEARCH_MSG.to_string(),
        library_path: library_dir.to_string_lossy().to_string(),
        library_exists: library_dir.exists(),
        millie_found,
        millie_shortcut_created: false,
        shortcut_path: None,
    })
}

/// Launches the registered Selah app. A missing app returns false so the caller
/// can open Selah in the user's default browser instead of launching a stale shortcut.
#[tauri::command]
pub async fn launch_selah_app() -> Result<bool, String> {
    let Some(app_id) = find_registered_windows_app("selah") else {
        return Ok(false);
    };
    Ok(launch_registered_windows_app(&app_id))
}

/// Launches the registered Millie app instead of a generated Library-folder shortcut.
#[tauri::command]
pub async fn launch_millie_app(_app: AppHandle) -> Result<bool, String> {
    let Some(app_id) = find_registered_windows_app("millie") else {
        return Ok(false);
    };
    Ok(launch_registered_windows_app(&app_id))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserAfkStatus {
    pub idle_seconds: f64,
    pub is_afk: bool,
    pub threshold_seconds: f64,
}

/// Win32 zero-overhead user idle & AFK detector for interactive reading/writing activities.
#[tauri::command]
pub fn get_user_afk_status(threshold_secs: Option<f64>) -> Result<UserAfkStatus, String> {
    let threshold = threshold_secs.unwrap_or(60.0);

    #[cfg(target_os = "windows")]
    {
        #[repr(C)]
        struct LASTINPUTINFO {
            cb_size: u32,
            dw_time: u32,
        }
        extern "system" {
            fn GetLastInputInfo(plii: *mut LASTINPUTINFO) -> i32;
            fn GetTickCount() -> u32;
        }
        unsafe {
            let mut lii = LASTINPUTINFO {
                cb_size: std::mem::size_of::<LASTINPUTINFO>() as u32,
                dw_time: 0,
            };
            if GetLastInputInfo(&mut lii) != 0 {
                let tick = GetTickCount();
                let elapsed_ms = tick.wrapping_sub(lii.dw_time);
                let idle_secs = (elapsed_ms as f64) / 1000.0;
                return Ok(UserAfkStatus {
                    idle_seconds: idle_secs,
                    is_afk: idle_secs >= threshold,
                    threshold_seconds: threshold,
                });
            }
        }
    }

    Ok(UserAfkStatus {
        idle_seconds: 0.0,
        is_afk: false,
        threshold_seconds: threshold,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRouterGitHubAccount {
    pub id: String,
    pub login: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub avatar_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRouterGitHubStatus {
    pub router_running: bool,
    pub router_url: Option<String>,
    pub connected: bool,
    pub accounts: Vec<AiRouterGitHubAccount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubPublishResult {
    pub gist_id: String,
    pub html_url: String,
    #[serde(default)]
    pub raw_url: String,
    #[serde(default)]
    pub owner_login: String,
    #[serde(default)]
    pub updated: bool,
}

fn read_ai_router_endpoint() -> Option<String> {
    #[cfg(target_os = "windows")]
    let service_path = std::env::var("LOCALAPPDATA")
        .ok()
        .map(|p| PathBuf::from(p).join("AIAccountRouter").join("service.json"));
    #[cfg(target_os = "macos")]
    let service_path = std::env::var("HOME").ok().map(|p| {
        PathBuf::from(p)
            .join("Library")
            .join("Application Support")
            .join("AIAccountRouter")
            .join("service.json")
    });
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let service_path = std::env::var("HOME").ok().map(|p| {
        PathBuf::from(p)
            .join(".local")
            .join("share")
            .join("AIAccountRouter")
            .join("service.json")
    });

    let path = service_path?;
    let raw = std::fs::read_to_string(path).ok()?;
    let json: serde_json::Value = serde_json::from_str(&raw).ok()?;
    json.get("endpoint")
        .and_then(|v| v.as_str())
        .map(|s| s.trim_end_matches('/').to_string())
}

/// Checks AI Account Router's live status and connected GitHub accounts.
#[tauri::command]
pub async fn get_ai_router_github_status() -> Result<AiRouterGitHubStatus, String> {
    let Some(endpoint) = read_ai_router_endpoint() else {
        return Ok(AiRouterGitHubStatus {
            router_running: false,
            router_url: None,
            connected: false,
            accounts: vec![],
        });
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(4))
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    let url = format!("{}/api/v1/github/app-status", endpoint);
    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => {
            let body: serde_json::Value = resp
                .json()
                .await
                .map_err(|e| format!("Invalid AI Router response: {}", e))?;
            let connected = body
                .get("connected")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let accounts: Vec<AiRouterGitHubAccount> = body
                .get("accounts")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            Ok(AiRouterGitHubStatus {
                router_running: true,
                router_url: Some(endpoint),
                connected,
                accounts,
            })
        }
        _ => Ok(AiRouterGitHubStatus {
            router_running: false,
            router_url: Some(endpoint),
            connected: false,
            accounts: vec![],
        }),
    }
}

/// Publishes or updates a public GitHub Gist via AI Account Router's GitHub integration.
#[tauri::command]
pub async fn publish_note_to_github_via_router(
    title: String,
    content: String,
    gist_id: Option<String>,
    account_id: Option<String>,
) -> Result<GitHubPublishResult, String> {
    let endpoint = read_ai_router_endpoint()
        .ok_or_else(|| "AI Account Router가 실행 중이 아닙니다. 먼저 AI Router를 실행하세요.".to_string())?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    let payload = serde_json::json!({
        "title": title,
        "content": content,
        "gistId": gist_id,
        "accountId": account_id,
        "isPublic": true,
    });

    let url = format!("{}/api/v1/github/publish-gist", endpoint);
    let resp = client
        .post(&url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("AI Account Router 연결 실패: {}", e))?;

    let status = resp.status();
    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("AI Router 응답 파싱 실패: {}", e))?;

    if !status.is_success() {
        let msg = body
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
            .unwrap_or("GitHub 공개 링크 생성에 실패했습니다.");
        return Err(msg.to_string());
    }

    serde_json::from_value::<GitHubPublishResult>(body)
        .map_err(|e| format!("GitHub 발행 결과 형식 오류: {}", e))
}

/// Opens the AI Account Router dashboard (or launches AI Account Router if not running).
#[tauri::command]
pub async fn open_ai_router_dashboard() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        if let Some(endpoint) = read_ai_router_endpoint() {
            let client = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(2))
                .build()
                .ok();
            let alive = if let Some(c) = client {
                c.get(format!("{}/api/v1/github/app-status", endpoint))
                    .send()
                    .await
                    .map(|r| r.status().is_success())
                    .unwrap_or(false)
            } else {
                false
            };
            if alive {
                let target = format!("{}/#githubAccounts", endpoint);
                let _ = Command::new("cmd.exe")
                    .args(["/C", "start", "", &target])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
                return Ok(true);
            }
        }

        if let Ok(localappdata) = std::env::var("LOCALAPPDATA") {
            let exe = PathBuf::from(localappdata)
                .join("Programs")
                .join("AIAccountRouter")
                .join("desktop")
                .join("AI Account Router.exe");
            if exe.exists() {
                let _ = Command::new(&exe).spawn();
                return Ok(true);
            }
        }
    }

    Ok(false)
}
