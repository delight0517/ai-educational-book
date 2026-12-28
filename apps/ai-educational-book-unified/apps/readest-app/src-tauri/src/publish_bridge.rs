use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OnlyChatEndpoint {
    pub url: String,
    pub pid: u32,
    pub port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Publish3FResult {
    pub success: bool,
    pub injected: bool,
    pub needs_login: bool,
    pub waiting_for_login: bool,
    pub auto_login_attempted: bool,
    pub tab_id: Option<String>,
    pub image_count: usize,
    pub url: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreeFConnectionProbe {
    pub installed: bool,
    pub credentials_configured: bool,
    pub connected: bool,
    pub state: String,
    pub active_url: Option<String>,
    pub title: Option<String>,
    pub tab_id: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecomPublishContractProbe {
    pub installed: bool,
    pub contract_approved: bool,
    pub state: String,
    pub endpoint_type: Option<String>,
    #[serde(default)]
    pub bridge_ready: bool,
    #[serde(default)]
    pub bridge_port: Option<u16>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecomPublishHandoffResult {
    pub ok: bool,
    pub handoff_id: String,
    pub status: String,
    pub destination: String,
    pub canonical_url: String,
    pub idempotency_key: String,
    pub idempotent_hit: bool,
    pub message: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThreeFEndpointFile {
    pipe_name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThreeFControlResponse {
    ok: bool,
    error: Option<String>,
    data: Option<serde_json::Value>,
}

fn local_app_data() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn tcp_port_open(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    TcpStream::connect_timeout(&addr, Duration::from_millis(150)).is_ok()
}

#[tauri::command]
pub async fn get_only_chat_endpoint() -> Result<OnlyChatEndpoint, String> {
    let runtime_path = local_app_data().join("OnlyChat").join("runtime.json");
    if let Ok(raw) = fs::read_to_string(&runtime_path) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            let port = val.get("port").and_then(|v| v.as_u64()).unwrap_or(0) as u16;
            let pid = val.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            let url = val
                .get("url")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| {
                    if port > 0 {
                        format!("http://127.0.0.1:{port}")
                    } else {
                        String::new()
                    }
                });
            if !url.is_empty() && (port == 0 || tcp_port_open(port)) {
                return Ok(OnlyChatEndpoint { url, pid, port });
            }
        }
    }

    for port in [50471u16, 18880u16, 54321u16] {
        if tcp_port_open(port) {
            return Ok(OnlyChatEndpoint {
                url: format!("http://127.0.0.1:{port}"),
                pid: 0,
                port,
            });
        }
    }

    Err("OnlyChat 로컬 서비스가 실행 중이지 않습니다.".to_string())
}

fn read_3f_bridge_credentials() -> Option<(String, String)> {
    let base = local_app_data().join("3F").join("Integrations");
    let ep_raw = fs::read_to_string(base.join("OnlyChat.endpoint.json")).ok()?;
    let ep: ThreeFEndpointFile = serde_json::from_str(&ep_raw).ok()?;
    let token = fs::read_to_string(base.join("OnlyChat.token")).ok()?;
    let trimmed_token = token.trim().to_string();
    if ep.pipe_name.trim().is_empty() || trimmed_token.is_empty() {
        return None;
    }
    Some((ep.pipe_name.trim().to_string(), trimmed_token))
}

fn ensure_3f_browser_running() -> Result<(String, String), String> {
    if let Some((pipe, tok)) = read_3f_bridge_credentials() {
        let pipe_path = format!(r"\\.\pipe\{pipe}");
        if OpenOptions::new().read(true).write(true).open(&pipe_path).is_ok() {
            return Ok((pipe, tok));
        }
    }

    let exe_path = local_app_data()
        .join("Programs")
        .join("3F Browser")
        .join("3F.Browser.exe");
    if !exe_path.exists() {
        return Err("3F 브라우저가 설치되어 있지 않습니다.".to_string());
    }

    Command::new(&exe_path)
        .spawn()
        .map_err(|e| format!("3F 브라우저 실행 실패: {e}"))?;

    let deadline = Instant::now() + Duration::from_secs(20);
    while Instant::now() < deadline {
        if let Some((pipe, tok)) = read_3f_bridge_credentials() {
            let pipe_path = format!(r"\\.\pipe\{pipe}");
            if OpenOptions::new().read(true).write(true).open(&pipe_path).is_ok() {
                return Ok((pipe, tok));
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }

    Err("3F 브라우저 OnlyChat 브리지 연결 시간이 초과되었습니다.".to_string())
}

fn call_3f_pipe(payload: serde_json::Value) -> Result<serde_json::Value, String> {
    let (pipe_name, token) = ensure_3f_browser_running()?;
    let pipe_path = format!(r"\\.\pipe\{pipe_name}");
    let mut pipe = OpenOptions::new()
        .read(true)
        .write(true)
        .open(&pipe_path)
        .map_err(|e| format!("3F 브라우저 파이프 연결 실패: {e}"))?;

    let mut req_obj = match payload {
        serde_json::Value::Object(m) => m,
        _ => return Err("유효하지 않은 3F 요청 형식입니다.".to_string()),
    };
    req_obj.insert("version".to_string(), serde_json::json!(1));
    req_obj.insert("token".to_string(), serde_json::json!(token));

    let line = serde_json::to_string(&serde_json::Value::Object(req_obj)).map_err(|e| e.to_string())?;
    pipe.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
    pipe.write_all(b"\n").map_err(|e| e.to_string())?;
    pipe.flush().map_err(|e| e.to_string())?;

    let mut reader = BufReader::new(pipe);
    let mut resp_line = String::new();
    reader
        .read_line(&mut resp_line)
        .map_err(|e| format!("3F 브라우저 응답 수신 실패: {e}"))?;

    let parsed: ThreeFControlResponse = serde_json::from_str(resp_line.trim())
        .map_err(|e| format!("3F 브라우저 응답 파싱 실패: {e}"))?;

    if !parsed.ok {
        return Err(parsed
            .error
            .unwrap_or_else(|| "3F 브라우저 작업에 실패했습니다.".to_string()));
    }

    Ok(parsed.data.unwrap_or(serde_json::Value::Null))
}

#[tauri::command]
pub async fn open_url_in_3f(url: String, tab_id: Option<String>) -> Result<String, String> {
    tokio::task::spawn_blocking(move || -> Result<String, String> {
        let mut req = serde_json::json!({
            "operation": "navigate",
            "url": url,
            "params": {
                "activate": true,
                "bringToFront": true,
            }
        });
        if let Some(tid) = tab_id.filter(|s| !s.trim().is_empty()) {
            if let Some(obj) = req.as_object_mut() {
                obj.insert("tabId".to_string(), serde_json::json!(tid));
            }
        }
        let data = call_3f_pipe(req)?;
        Ok(data
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or(&url)
            .to_string())
    })
    .await
    .map_err(|e| format!("3F URL 열기 오류: {e}"))?
}

#[tauri::command]
pub async fn get_3f_browser_status() -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(move || -> Result<serde_json::Value, String> {
        call_3f_pipe(serde_json::json!({
            "operation": "status",
        }))
    })
    .await
    .map_err(|e| format!("3F 상태 조회 오류: {e}"))?
}

fn call_3f_pipe_passive(pipe_name: &str, token: &str, payload: serde_json::Value) -> Result<serde_json::Value, String> {
    let pipe_path = format!(r"\\.\pipe\{pipe_name}");
    let mut pipe = OpenOptions::new()
        .read(true)
        .write(true)
        .open(&pipe_path)
        .map_err(|e| format!("3F 브라우저 파이프 미연결: {e}"))?;

    let mut req_obj = match payload {
        serde_json::Value::Object(m) => m,
        _ => return Err("유효하지 않은 3F 요청 형식입니다.".to_string()),
    };
    req_obj.insert("version".to_string(), serde_json::json!(1));
    req_obj.insert("token".to_string(), serde_json::json!(token));

    let line = serde_json::to_string(&serde_json::Value::Object(req_obj)).map_err(|e| e.to_string())?;
    pipe.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
    pipe.write_all(b"\n").map_err(|e| e.to_string())?;
    pipe.flush().map_err(|e| e.to_string())?;

    let mut reader = BufReader::new(pipe);
    let mut resp_line = String::new();
    reader
        .read_line(&mut resp_line)
        .map_err(|e| format!("3F 브라우저 응답 수신 실패: {e}"))?;

    let parsed: ThreeFControlResponse = serde_json::from_str(resp_line.trim())
        .map_err(|e| format!("3F 브라우저 응답 파싱 실패: {e}"))?;

    if !parsed.ok {
        return Err(parsed
            .error
            .unwrap_or_else(|| "3F 브라우저 상태 확인에 실패했습니다.".to_string()));
    }

    Ok(parsed.data.unwrap_or(serde_json::Value::Null))
}

pub fn build_3f_connection_probe(
    installed: bool,
    credentials_configured: bool,
    status_data: Option<serde_json::Value>,
    pipe_error: Option<String>,
) -> ThreeFConnectionProbe {
    if !installed {
        return ThreeFConnectionProbe {
            installed: false,
            credentials_configured,
            connected: false,
            state: "not_installed".to_string(),
            active_url: None,
            title: None,
            tab_id: None,
            message: "3F Browser가 설치되어 있지 않습니다.".to_string(),
        };
    }
    if !credentials_configured {
        return ThreeFConnectionProbe {
            installed: true,
            credentials_configured: false,
            connected: false,
            state: "credentials_missing".to_string(),
            active_url: None,
            title: None,
            tab_id: None,
            message: "3F Browser는 설치되어 있으나 OnlyChat 브리지 자격 증명(OnlyChat.endpoint.json/token)이 아직 구성되지 않았습니다.".to_string(),
        };
    }
    if let Some(data) = status_data {
        let tabs = data.get("tabs").and_then(|v| v.as_array());
        let active_tab = data.get("activeTab").and_then(|v| v.as_object()).or_else(|| {
            tabs.and_then(|arr| {
                arr.iter()
                    .find(|t| t.get("active").and_then(|a| a.as_bool()).unwrap_or(false))
                    .and_then(|v| v.as_object())
            })
        });
        let active_url = data
            .get("url")
            .or_else(|| data.get("activeUrl"))
            .and_then(|v| v.as_str())
            .or_else(|| active_tab.and_then(|t| t.get("url")).and_then(|v| v.as_str()))
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        let title = data
            .get("title")
            .and_then(|v| v.as_str())
            .or_else(|| active_tab.and_then(|t| t.get("title")).and_then(|v| v.as_str()))
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        let tab_id = data
            .get("tabId")
            .and_then(|v| v.as_str())
            .or_else(|| active_tab.and_then(|t| t.get("tabId")).and_then(|v| v.as_str()))
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        return ThreeFConnectionProbe {
            installed: true,
            credentials_configured: true,
            connected: true,
            state: "connected".to_string(),
            active_url,
            title,
            tab_id,
            message: "3F Browser와 로컬 Named Pipe 브리지로 연결되었습니다.".to_string(),
        };
    }

    ThreeFConnectionProbe {
        installed: true,
        credentials_configured: true,
        connected: false,
        state: "disconnected".to_string(),
        active_url: None,
        title: None,
        tab_id: None,
        message: pipe_error.unwrap_or_else(|| "3F Browser가 현재 실행 중이지 않거나 브리지 파이프가 닫혀 있습니다.".to_string()),
    }
}

#[tauri::command]
pub async fn probe_3f_browser_connection() -> Result<ThreeFConnectionProbe, String> {
    tokio::task::spawn_blocking(move || -> Result<ThreeFConnectionProbe, String> {
        let exe_path = local_app_data()
            .join("Programs")
            .join("3F Browser")
            .join("3F.Browser.exe");
        let installed = exe_path.exists();
        if !installed {
            return Ok(build_3f_connection_probe(false, false, None, None));
        }

        let creds = read_3f_bridge_credentials();
        let Some((pipe_name, token)) = creds else {
            return Ok(build_3f_connection_probe(true, false, None, None));
        };

        match call_3f_pipe_passive(&pipe_name, &token, serde_json::json!({ "operation": "status" })) {
            Ok(data) => Ok(build_3f_connection_probe(true, true, Some(data), None)),
            Err(err) => Ok(build_3f_connection_probe(true, true, None, Some(err))),
        }
    })
    .await
    .map_err(|e| format!("3F 연결 상태 확인 오류: {e}"))?
}

pub fn secom_user_data_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        let base = PathBuf::from(appdata);
        dirs.push(base.join("secom-career-desk-live"));
        dirs.push(base.join("secom-career-desk"));
        dirs.push(base.join("Secom Career Desk"));
    }
    dirs.push(local_app_data().join("secom-career-desk"));
    dirs
}

pub fn discover_secom_bridge_in_dirs(dirs: &[PathBuf]) -> Option<(u16, String)> {
    for dir in dirs {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        let mut candidates: Vec<(std::time::SystemTime, u16, String)> = Vec::new();
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if !file_name.starts_with("secom-agent-bridge-") || !file_name.ends_with(".json") {
                continue;
            }
            let Ok(raw) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
                continue;
            };
            let port = val.get("port").and_then(|v| v.as_u64()).unwrap_or(0) as u16;
            let token = val
                .get("token")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .unwrap_or_default();
            if port == 0 || token.is_empty() || !tcp_port_open(port) {
                continue;
            }
            let modified = entry
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or(std::time::UNIX_EPOCH);
            candidates.push((modified, port, token));
        }
        candidates.sort_by(|a, b| b.0.cmp(&a.0));
        if let Some((_, port, token)) = candidates.into_iter().next() {
            return Some((port, token));
        }
    }
    None
}

pub fn probe_secom_contract_from_paths(
    exe_exists: bool,
    manifest_paths: &[PathBuf],
) -> SecomPublishContractProbe {
    probe_secom_contract_from_paths_with_bridge(exe_exists, manifest_paths, None)
}

pub fn probe_secom_contract_from_paths_with_bridge(
    exe_exists: bool,
    manifest_paths: &[PathBuf],
    bridge_port: Option<u16>,
) -> SecomPublishContractProbe {
    let bridge_ready = bridge_port.is_some();
    for path in manifest_paths {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                let approved = val
                    .get("approved")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let endpoint_type = val
                    .get("endpointType")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                if approved {
                    return SecomPublishContractProbe {
                        installed: true,
                        contract_approved: true,
                        state: "ready".to_string(),
                        endpoint_type,
                        bridge_ready,
                        bridge_port,
                        message: if bridge_ready {
                            "Secom Career Desk 웹 포스팅 핸드오프 계약 및 로컬 브리지가 연결되었습니다.".to_string()
                        } else {
                            "Secom Career Desk 웹 포스팅 계약이 승인되었으나 앱 로컬 브리지가 현재 실행 중이지 않습니다.".to_string()
                        },
                    };
                }
            }
        }
    }

    if exe_exists {
        SecomPublishContractProbe {
            installed: true,
            contract_approved: false,
            state: "contract_pending".to_string(),
            endpoint_type: None,
            bridge_ready,
            bridge_port,
            message: "Secom Career Desk가 설치되어 있으나, 승인된 웹 포스팅 IPC/API 계약이 아직 구성되지 않았습니다. 테스트/초안 모드에서 페이로드만 안전하게 준비할 수 있습니다.".to_string(),
        }
    } else {
        SecomPublishContractProbe {
            installed: false,
            contract_approved: false,
            state: "not_installed".to_string(),
            endpoint_type: None,
            bridge_ready: false,
            bridge_port: None,
            message: "Secom Career Desk가 설치되어 있지 않으며 승인된 포스팅 계약이 없습니다.".to_string(),
        }
    }
}

#[tauri::command]
pub async fn probe_secom_publish_contract() -> Result<SecomPublishContractProbe, String> {
    tokio::task::spawn_blocking(move || -> Result<SecomPublishContractProbe, String> {
        let exe_exists = local_app_data()
            .join("Programs")
            .join("secom-career-desk")
            .join("Secom Career Desk.exe")
            .exists()
            || local_app_data()
                .join("Programs")
                .join("secom-career-desk-live")
                .join("Secom Career Desk.exe")
                .exists();
        let dirs = secom_user_data_dirs();
        let manifests: Vec<PathBuf> = dirs
            .iter()
            .map(|d| d.join("publish_contract.json"))
            .collect();
        let bridge_port = discover_secom_bridge_in_dirs(&dirs).map(|(p, _)| p);
        Ok(probe_secom_contract_from_paths_with_bridge(
            exe_exists,
            &manifests,
            bridge_port,
        ))
    })
    .await
    .map_err(|e| format!("Secom 포스팅 계약 확인 오류: {e}"))?
}

pub async fn handoff_post_to_secom_via_base(
    base_url: &str,
    token: &str,
    idempotency_key: String,
    doc_id: String,
    title: String,
    subtitle: String,
    body: String,
    platform: String,
    target_url: Option<String>,
) -> Result<SecomPublishHandoffResult, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Secom HTTP 클라이언트 생성 실패: {e}"))?;
    let endpoint = format!("{}/v1/publish-handoff", base_url.trim_end_matches('/'));
    let payload = serde_json::json!({
        "idempotencyKey": idempotency_key,
        "docId": doc_id,
        "title": title,
        "subtitle": subtitle,
        "body": body,
        "platform": platform,
        "targetUrl": target_url.unwrap_or_default(),
        "draftOnly": true,
        "sourceApp": "aieb",
    });

    let resp = client
        .post(&endpoint)
        .bearer_auth(token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Secom Career Desk 브리지 요청 실패: {e}"))?;

    let status_code = resp.status();
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Secom Career Desk 응답 파싱 실패: {e}"))?;

    if !status_code.is_success() {
        let err_msg = json
            .get("error")
            .and_then(|v| v.as_str())
            .unwrap_or("Secom Career Desk 핸드오프 거부");
        return Err(format!("Secom 핸드오프 실패 ({status_code}): {err_msg}"));
    }

    Ok(SecomPublishHandoffResult {
        ok: json.get("ok").and_then(|v| v.as_bool()).unwrap_or(true),
        handoff_id: json
            .get("handoffId")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        status: json
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("draft_staged")
            .to_string(),
        destination: json
            .get("destination")
            .and_then(|v| v.as_str())
            .unwrap_or("secom_desk")
            .to_string(),
        canonical_url: json
            .get("canonicalUrl")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        idempotency_key: json
            .get("idempotencyKey")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        idempotent_hit: json
            .get("idempotentHit")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
        message: json
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Secom Career Desk 핸드오프 완료")
            .to_string(),
    })
}

#[tauri::command]
pub async fn handoff_post_to_secom(
    idempotency_key: String,
    doc_id: String,
    title: String,
    subtitle: String,
    body: String,
    platform: Option<String>,
    target_url: Option<String>,
) -> Result<SecomPublishHandoffResult, String> {
    let (port, token) = tokio::task::spawn_blocking(move || {
        let dirs = secom_user_data_dirs();
        discover_secom_bridge_in_dirs(&dirs)
            .ok_or_else(|| "Secom Career Desk 로컬 브리지가 실행 중이지 않습니다. Secom Career Desk를 먼저 실행한 뒤 다시 시도하세요.".to_string())
    })
    .await
    .map_err(|e| format!("Secom 브리지 탐색 오류: {e}"))??;

    let base_url = format!("http://127.0.0.1:{port}");
    handoff_post_to_secom_via_base(
        &base_url,
        &token,
        idempotency_key,
        doc_id,
        title,
        subtitle,
        body,
        platform.unwrap_or_else(|| "secom_desk".to_string()),
        target_url,
    )
    .await
}

fn normalize_publish_platform(platform: &str) -> &'static str {
    match platform.trim().to_ascii_lowercase().as_str() {
        "naver" => "naver",
        "velog" => "velog",
        "tistory" => "tistory",
        "medium" => "medium",
        "custom" => "custom",
        _ => "brunch",
    }
}

fn default_publish_url(plat: &str) -> &'static str {
    match plat {
        "naver" => "https://blog.naver.com/GoBlogWrite.naver",
        "velog" => "https://velog.io/write",
        "medium" => "https://medium.com/new-story",
        "tistory" => "https://www.tistory.com/",
        _ => "https://brunch.co.kr/write",
    }
}

#[tauri::command]
pub async fn publish_to_brunch_via_3f(
    platform: String,
    title: String,
    subtitle: String,
    body: String,
    target_url: Option<String>,
    tab_id: Option<String>,
    note_id: Option<String>,
    overwrite: Option<bool>,
    auto_login: Option<bool>,
) -> Result<Publish3FResult, String> {
    let plat = normalize_publish_platform(&platform).to_string();
    let resolved_url = match target_url {
        Some(u) if !u.trim().is_empty() && (u.trim().starts_with("http://") || u.trim().starts_with("https://")) => {
            u.trim().to_string()
        }
        _ => default_publish_url(&plat).to_string(),
    };
    let overwrite_flag = overwrite.unwrap_or(true);
    let auto_login_flag = auto_login.unwrap_or(true);
    let clean_tab_id = tab_id.filter(|s| !s.trim().is_empty());
    let clean_note_id = note_id.filter(|s| !s.trim().is_empty());

    tokio::task::spawn_blocking(move || -> Result<Publish3FResult, String> {
        let mut req = serde_json::json!({
            "operation": "inject_draft",
            "platform": plat,
            "url": resolved_url,
            "title": title,
            "subtitle": subtitle,
            "body": body,
            "params": {
                "overwrite": overwrite_flag,
                "autoLogin": auto_login_flag,
            }
        });
        if let Some(obj) = req.as_object_mut() {
            if let Some(tid) = clean_tab_id {
                obj.insert("tabId".to_string(), serde_json::json!(tid));
            }
            if let Some(nid) = clean_note_id {
                if let Some(params) = obj.get_mut("params").and_then(|v| v.as_object_mut()) {
                    params.insert("noteId".to_string(), serde_json::json!(nid));
                }
            }
        }

        let data = call_3f_pipe(req)?;

        let injected = data.get("injected").and_then(|v| v.as_bool()).unwrap_or(false);
        let needs_login = data
            .get("needsLogin")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let waiting_for_login = data
            .get("waitingForLogin")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let auto_login_attempted = data
            .get("autoLoginAttempted")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let reused_tab = data
            .get("reusedTab")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let returned_tab_id = data
            .get("tabId")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        let image_count = data
            .get("imageCount")
            .and_then(|v| v.as_u64())
            .unwrap_or(0) as usize;
        let final_url = data
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or(&resolved_url)
            .to_string();

        let note = if needs_login {
            if waiting_for_login {
                "3F 브라우저에서 로그인을 완료하면 현재 노트를 형식·이미지와 함께 자동으로 채워드립니다.".to_string()
            } else {
                "3F 브라우저에서 로그인이 필요합니다. 로그인 후 다시 시도하거나 붙여넣기(Ctrl+V)를 사용하세요.".to_string()
            }
        } else if injected {
            let mode_text = if reused_tab { "기존 글 위에 최신 내용으로 덮어썼습니다" } else { "에디터에 제목과 본문을 형식에 맞춰 자동 입력했습니다" };
            let img_text = if image_count > 0 { format!(" (이미지 {image_count}장 포함)") } else { String::new() };
            format!("3F 브라우저 {mode_text}{img_text}. 확인 후 발행만 누르세요.")
        } else {
            "3F 브라우저 글쓰기 창을 열었습니다. (클립보드에도 원고가 백업되었습니다.)".to_string()
        };

        Ok(Publish3FResult {
            success: true,
            injected,
            needs_login,
            waiting_for_login,
            auto_login_attempted,
            tab_id: returned_tab_id,
            image_count,
            url: final_url,
            note,
        })
    })
    .await
    .map_err(|e| format!("발행 브리지 작업 오류: {e}"))?
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleImageCandidate {
    pub url: String,
    pub thumb_url: String,
    pub title: String,
    pub source: String,
}

fn percent_encode_query(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 3);
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn extract_google_image_urls(html: &str, query: &str, limit: usize) -> Vec<GoogleImageCandidate> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let bytes = html.as_bytes();
    let mut i = 0;
    while i + 10 < bytes.len() && out.len() < limit {
        if let Some(pos) = html[i..].find("\"https://") {
            let start = i + pos + 1;
            if let Some(end_rel) = html[start..].find('"') {
                let raw_url = &html[start..start + end_rel];
                let clean = raw_url
                    .replace("\\u003d", "=")
                    .replace("\\u0026", "&")
                    .replace("\\/", "/");
                let lower = clean.to_ascii_lowercase();
                let is_image_ext = lower.contains(".jpg")
                    || lower.contains(".jpeg")
                    || lower.contains(".png")
                    || lower.contains(".webp");
                let is_google_asset = lower.contains("gstatic.com")
                    || lower.contains("google.com")
                    || lower.contains("googleusercontent.com")
                    || lower.contains("googleapis.com");
                if is_image_ext && !is_google_asset && clean.len() < 420 && seen.insert(clean.clone()) {
                    out.push(GoogleImageCandidate {
                        url: clean.clone(),
                        thumb_url: clean,
                        title: query.to_string(),
                        source: "Google Images".to_string(),
                    });
                }
                i = start + end_rel + 1;
                continue;
            }
        }
        break;
    }
    out
}

#[tauri::command]
pub async fn search_google_images(
    query: String,
    limit: Option<usize>,
) -> Result<Vec<GoogleImageCandidate>, String> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let max_items = limit.unwrap_or(6).clamp(1, 12);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| format!("HTTP 클라이언트 생성 실패: {e}"))?;

    let encoded = percent_encode_query(&q);
    let google_url = format!("https://www.google.com/search?tbm=isch&udm=2&hl=ko&q={encoded}");
    if let Ok(resp) = client
        .get(&google_url)
        .header("Accept-Language", "ko-KR,ko;q=0.9,en;q=0.8")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(html) = resp.text().await {
                let found = extract_google_image_urls(&html, &q, max_items);
                if !found.is_empty() {
                    return Ok(found);
                }
            }
        }
    }

    let wiki_url = format!(
        "https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch={encoded}&gsrlimit={max_items}&prop=imageinfo&iiprop=url&iiurlwidth=960&format=json"
    );
    if let Ok(resp) = client.get(&wiki_url).send().await {
        if let Ok(json) = resp.json::<serde_json::Value>().await {
            let mut results = Vec::new();
            if let Some(pages) = json.pointer("/query/pages").and_then(|v| v.as_object()) {
                for (_k, page) in pages {
                    let title = page
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&q)
                        .trim_start_matches("File:")
                        .to_string();
                    if let Some(info) = page.get("imageinfo").and_then(|v| v.as_array()).and_then(|a| a.first()) {
                        let url = info.get("url").and_then(|v| v.as_str()).unwrap_or("");
                        let thumb = info.get("thumburl").and_then(|v| v.as_str()).unwrap_or(url);
                        if !url.is_empty() && !url.to_ascii_lowercase().ends_with(".svg") {
                            results.push(GoogleImageCandidate {
                                url: url.to_string(),
                                thumb_url: thumb.to_string(),
                                title,
                                source: "Wikimedia Commons".to_string(),
                            });
                        }
                    }
                    if results.len() >= max_items {
                        break;
                    }
                }
            }
            if !results.is_empty() {
                return Ok(results);
            }
        }
    }

    Ok(Vec::new())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSetupStatus {
    pub router_installed: bool,
    pub router_running: bool,
    pub router_url: String,
    pub router_version: Option<String>,
    pub ready_accounts_count: usize,
    pub only_chat_installed: bool,
    pub only_chat_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSetupResult {
    pub ok: bool,
    pub installed: bool,
    pub running: bool,
    pub source: String,
    pub download_page_url: Option<String>,
    pub message: String,
}

fn resolve_ai_router_base() -> String {
    let service_path = local_app_data().join("AIAccountRouter").join("service.json");
    if let Ok(raw) = fs::read_to_string(&service_path) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(ep) = val.get("endpoint").and_then(|v| v.as_str()) {
                let trimmed = ep.trim().trim_end_matches('/');
                let base = trimmed.strip_suffix("/v1").unwrap_or(trimmed);
                if base.starts_with("http://") || base.starts_with("https://") {
                    return base.to_string();
                }
            }
            if let Some(port) = val.get("port").and_then(|v| v.as_u64()) {
                if port > 0 && port <= 65535 {
                    return format!("http://127.0.0.1:{port}");
                }
            }
        }
    }
    "http://127.0.0.1:18880".to_string()
}

fn find_ai_router_launcher() -> Option<(PathBuf, Vec<String>)> {
    let programs_dir = local_app_data().join("Programs").join("AIAccountRouter");
    let runtime_node = programs_dir.join("runtime").join("node.exe");
    let server_js = programs_dir.join("bin").join("server.js");
    if runtime_node.exists() && server_js.exists() {
        return Some((runtime_node, vec![server_js.to_string_lossy().to_string()]));
    }
    let desktop_exe = programs_dir.join("desktop").join("AI Account Router.exe");
    if desktop_exe.exists() {
        return Some((desktop_exe, Vec::new()));
    }
    if server_js.exists() {
        return Some((PathBuf::from("node"), vec![server_js.to_string_lossy().to_string()]));
    }
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        let dev_server = profile.join("appDev").join("priority-chain-router").join("bin").join("server.js");
        if dev_server.exists() {
            return Some((PathBuf::from("node"), vec![dev_server.to_string_lossy().to_string()]));
        }
    }
    None
}

fn find_only_chat_exe() -> Option<PathBuf> {
    let programs = local_app_data().join("Programs");
    let direct = programs.join("OnlyChat").join("Only Chat.exe");
    if direct.exists() {
        return Some(direct);
    }
    if let Ok(entries) = fs::read_dir(&programs) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("OnlyChat") {
                let candidate = entry.path().join("Only Chat.exe");
                if candidate.exists() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

#[tauri::command]
pub async fn ai_router_proxy(
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let clean_path = path.trim();
    if !clean_path.starts_with('/') {
        return Err("유효하지 않은 AI Router 경로입니다.".to_string());
    }
    let base = resolve_ai_router_base();
    let url = format!("{base}{clean_path}");
    let timeout_secs = if clean_path.contains("chat/completions") { 60 } else { 8 };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| format!("HTTP 클라이언트 오류: {e}"))?;

    let req = match method.trim().to_ascii_uppercase().as_str() {
        "POST" => {
            let mut builder = client.post(&url);
            if let Some(b) = body {
                builder = builder.json(&b);
            } else {
                builder = builder.json(&serde_json::json!({}));
            }
            builder
        }
        "DELETE" => client.delete(&url),
        _ => client.get(&url),
    };

    let resp = req
        .send()
        .await
        .map_err(|e| format!("AI Router 연결 실패: {e}"))?;

    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("AI Router 응답 읽기 실패: {e}"))?;

    if !status.is_success() {
        return Err(format!("AI Router HTTP {}: {}", status.as_u16(), text));
    }

    if text.trim().is_empty() {
        return Ok(serde_json::json!({}));
    }

    serde_json::from_str::<serde_json::Value>(&text)
        .map_err(|e| format!("AI Router JSON 파싱 실패: {e}"))
}

#[tauri::command]
pub async fn get_ai_setup_status() -> Result<AiSetupStatus, String> {
    let router_url = resolve_ai_router_base();
    let router_installed = find_ai_router_launcher().is_some();
    let only_chat_installed = find_only_chat_exe().is_some();
    let only_chat_running = get_only_chat_endpoint().await.is_ok();

    let mut router_running = false;
    let mut router_version: Option<String> = None;
    let mut ready_accounts_count: usize = 0;

    if let Ok(disc) = ai_router_proxy("GET".to_string(), "/api/v1/discovery".to_string(), None).await {
        router_running = true;
        router_version = disc
            .get("packageVersion")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        if let Ok(prov) = ai_router_proxy("GET".to_string(), "/api/v1/providers/status".to_string(), None).await {
            if let Some(accounts) = prov.get("accounts").and_then(|v| v.as_array()) {
                ready_accounts_count = accounts
                    .iter()
                    .filter(|a| a.get("availability").and_then(|v| v.as_str()) == Some("ready"))
                    .count();
            }
        }
    }

    Ok(AiSetupStatus {
        router_installed,
        router_running,
        router_url,
        router_version,
        ready_accounts_count,
        only_chat_installed,
        only_chat_running,
    })
}

fn spawn_hidden_process(bin: &PathBuf, args: &[String]) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut cmd = Command::new(bin);
        if let Some(parent) = bin.parent() {
            cmd.current_dir(parent);
        }
        cmd.args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("프로세스 실행 실패: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        Command::new(bin)
            .args(args)
            .spawn()
            .map_err(|e| format!("프로세스 실행 실패: {e}"))?;
        Ok(())
    }
}

async fn wait_for_ai_router_ready(timeout_secs: u64) -> bool {
    let deadline = Instant::now() + Duration::from_secs(timeout_secs);
    while Instant::now() < deadline {
        if ai_router_proxy("GET".to_string(), "/api/v1/discovery".to_string(), None)
            .await
            .is_ok()
        {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(350)).await;
    }
    false
}

#[tauri::command]
pub async fn install_or_setup_ai_app() -> Result<AiSetupResult, String> {
    if ai_router_proxy("GET".to_string(), "/api/v1/discovery".to_string(), None)
        .await
        .is_ok()
    {
        return Ok(AiSetupResult {
            ok: true,
            installed: true,
            running: true,
            source: "running".to_string(),
            download_page_url: None,
            message: "AI Account Router가 이미 실행 중이며 바로 연결되었습니다!".to_string(),
        });
    }

    if let Some((bin, args)) = find_ai_router_launcher() {
        spawn_hidden_process(&bin, &args)?;
        let ready = wait_for_ai_router_ready(12).await;
        return Ok(AiSetupResult {
            ok: ready,
            installed: true,
            running: ready,
            source: "local".to_string(),
            download_page_url: None,
            message: if ready {
                "이미 설치된 AI Account Router를 자동으로 실행하고 연결했습니다!".to_string()
            } else {
                "AI Account Router를 실행했지만 응답이 지연되고 있습니다. 잠시 후 다시 확인해 주세요.".to_string()
            },
        });
    }

    // Try downloading an official router / OnlyChat package from GitHub Releases
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .user_agent("AI-Educational-Book-Setup/1.0")
        .build()
        .map_err(|e| format!("HTTP 클라이언트 오류: {e}"))?;

    let release_apis = [
        "https://api.github.com/repos/delight0517/ai-educational-book/releases",
        "https://api.github.com/repos/delight0517/only-chat/releases",
    ];

    let mut matched_asset: Option<(String, String)> = None;
    for api_url in release_apis {
        if let Ok(resp) = client
            .get(api_url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
        {
            if !resp.status().is_success() {
                continue;
            }
            if let Ok(releases) = resp.json::<Vec<serde_json::Value>>().await {
                'rel_loop: for rel in releases {
                    if let Some(assets) = rel.get("assets").and_then(|v| v.as_array()) {
                        for asset in assets {
                            let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
                            let lower = name.to_ascii_lowercase();
                            let dl = asset.get("browser_download_url").and_then(|v| v.as_str()).unwrap_or("");
                            let is_ai_pkg = (lower.contains("router") || lower.contains("onlychat") || lower.contains("only-chat"))
                                && (lower.ends_with(".zip") || lower.ends_with(".exe"));
                            if is_ai_pkg && !dl.is_empty() {
                                matched_asset = Some((name.to_string(), dl.to_string()));
                                break 'rel_loop;
                            }
                        }
                    }
                }
            }
        }
        if matched_asset.is_some() {
            break;
        }
    }

    let Some((asset_name, download_url)) = matched_asset else {
        return Ok(AiSetupResult {
            ok: false,
            installed: false,
            running: false,
            source: "missing_release".to_string(),
            download_page_url: Some("https://github.com/delight0517/only-chat/releases".to_string()),
            message: "AI 앱 자동 설치 패키지(AI Account Router)가 아직 GitHub 릴리스에 업로드되지 않았습니다. 패키지 업로드 후에는 버튼 한 번으로 자동 설치됩니다.".to_string(),
        });
    };

    let bytes = client
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("AI 앱 다운로드 실패: {e}"))?
        .bytes()
        .await
        .map_err(|e| format!("AI 앱 데이터 읽기 실패: {e}"))?;

    let stage_dir = std::env::temp_dir().join("aieb-ai-setup");
    if stage_dir.exists() {
        let _ = fs::remove_dir_all(&stage_dir);
    }
    fs::create_dir_all(&stage_dir).map_err(|e| format!("임시 폴더 생성 실패: {e}"))?;

    if asset_name.to_ascii_lowercase().ends_with(".zip") {
        let zip_path = stage_dir.join(&asset_name);
        fs::write(&zip_path, &bytes).map_err(|e| format!("패키지 저장 실패: {e}"))?;
        let install_dir = local_app_data().join("Programs").join("AIAccountRouter");
        fs::create_dir_all(&install_dir).map_err(|e| format!("설치 폴더 생성 실패: {e}"))?;

        let zip_clone = zip_path.clone();
        let out_clone = install_dir.clone();
        tokio::task::spawn_blocking(move || -> Result<(), String> {
            let file = fs::File::open(&zip_clone).map_err(|e| format!("ZIP 열기 실패: {e}"))?;
            let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("ZIP 파싱 실패: {e}"))?;
            for i in 0..archive.len() {
                let mut entry = archive.by_index(i).map_err(|e| format!("ZIP 항목 오류: {e}"))?;
                let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                    continue;
                };
                let target = out_clone.join(enclosed);
                if entry.is_dir() {
                    fs::create_dir_all(&target).map_err(|e| format!("폴더 생성 실패: {e}"))?;
                } else {
                    if let Some(parent) = target.parent() {
                        fs::create_dir_all(parent).map_err(|e| format!("폴더 생성 실패: {e}"))?;
                    }
                    let mut out = fs::File::create(&target).map_err(|e| format!("파일 추출 실패: {e}"))?;
                    std::io::copy(&mut entry, &mut out).map_err(|e| format!("파일 복사 실패: {e}"))?;
                }
            }
            Ok(())
        })
        .await
        .map_err(|e| format!("압축 해제 오류: {e}"))??;

        let _ = fs::remove_dir_all(&stage_dir);
        if let Some((bin, args)) = find_ai_router_launcher() {
            spawn_hidden_process(&bin, &args)?;
        }
        let ready = wait_for_ai_router_ready(12).await;
        return Ok(AiSetupResult {
            ok: ready,
            installed: true,
            running: ready,
            source: "github".to_string(),
            download_page_url: None,
            message: if ready {
                "AI Account Router를 자동으로 다운로드·설치하고 바로 연결했습니다!".to_string()
            } else {
                "AI Account Router 설치는 완료되었지만 시작 대기 중입니다. 잠시 후 상태 새로고침을 눌러 주세요.".to_string()
            },
        });
    }

    let exe_path = stage_dir.join(&asset_name);
    fs::write(&exe_path, &bytes).map_err(|e| format!("설치 파일 저장 실패: {e}"))?;
    Command::new(&exe_path)
        .spawn()
        .map_err(|e| format!("설치 프로그램 실행 실패: {e}"))?;

    Ok(AiSetupResult {
        ok: true,
        installed: true,
        running: wait_for_ai_router_ready(10).await,
        source: "github_exe".to_string(),
        download_page_url: None,
        message: "AI 앱 설치 프로그램을 실행했습니다. 설치가 끝나면 자동으로 연결됩니다.".to_string(),
    })
}

fn read_env_key_with_openclaw(key: &str) -> Option<String> {
    if let Ok(val) = std::env::var(key) {
        let t = val.trim();
        if !t.is_empty() && !t.starts_with("${") {
            return Some(t.to_string());
        }
    }
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        let env_path = profile.join(".openclaw").join(".env");
        if let Ok(raw) = fs::read_to_string(&env_path) {
            for line in raw.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with('#') {
                    continue;
                }
                if let Some((k, v)) = trimmed.split_once('=') {
                    if k.trim() == key {
                        let clean_v = v.trim().trim_matches('"').trim_matches('\'');
                        if !clean_v.is_empty() && !clean_v.starts_with("${") {
                            return Some(clean_v.to_string());
                        }
                    }
                }
            }
        }
    }
    None
}

#[tauri::command]
pub async fn ai_cli_fallback_chat(
    system_prompt: String,
    user_prompt: String,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("HTTP 클라이언트 오류: {e}"))?;

    if let Some(groq_key) = read_env_key_with_openclaw("GROQ_API_KEY") {
        let payload = serde_json::json!({
            "model": "llama-3.3-70b-versatile",
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ],
            "temperature": 0.4
        });
        if let Ok(resp) = client
            .post("https://api.groq.com/openai/v1/chat/completions")
            .bearer_auth(groq_key)
            .json(&payload)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    if let Some(content) = json
                        .get("choices")
                        .and_then(|v| v.get(0))
                        .and_then(|v| v.get("message"))
                        .and_then(|v| v.get("content"))
                        .and_then(|v| v.as_str())
                    {
                        if !content.trim().is_empty() {
                            return Ok(content.trim().to_string());
                        }
                    }
                }
            }
        }
    }

    if let Some(gemini_key) = read_env_key_with_openclaw("GEMINI_API_KEY") {
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
        );
        let payload = serde_json::json!({
            "systemInstruction": { "parts": [{ "text": system_prompt }] },
            "contents": [{ "role": "user", "parts": [{ "text": user_prompt }] }]
        });
        if let Ok(resp) = client.post(&url).json(&payload).send().await {
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    if let Some(content) = json
                        .get("candidates")
                        .and_then(|v| v.get(0))
                        .and_then(|v| v.get("content"))
                        .and_then(|v| v.get("parts"))
                        .and_then(|v| v.get(0))
                        .and_then(|v| v.get("text"))
                        .and_then(|v| v.as_str())
                    {
                        if !content.trim().is_empty() {
                            return Ok(content.trim().to_string());
                        }
                    }
                }
            }
        }
    }

    let combined = format!("{system_prompt}\n\n{user_prompt}");
    let out = tokio::task::spawn_blocking(move || {
        let mut cmd = Command::new("codex");
        cmd.args([
            "exec",
            "--skip-git-repo-check",
            "--sandbox",
            "read-only",
            &combined,
        ]);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }
        cmd.output()
    })
    .await
    .map_err(|e| format!("Codex fallback join error: {e}"))?
    .map_err(|e| format!("Codex fallback 실행 실패: {e}"))?;

    if out.status.success() {
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !text.is_empty() {
            return Ok(text);
        }
    }

    Err("OnlyChat, AI Account Router(18880) 및 로컬 폴백 AI(Groq/Gemini/Codex) 응답을 모두 받지 못했습니다.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn test_build_3f_connection_probe_states() {
        let not_installed = build_3f_connection_probe(false, false, None, None);
        assert_eq!(not_installed.state, "not_installed");
        assert!(!not_installed.connected);

        let creds_missing = build_3f_connection_probe(true, false, None, None);
        assert_eq!(creds_missing.state, "credentials_missing");
        assert!(!creds_missing.connected);

        let disconnected = build_3f_connection_probe(
            true,
            true,
            None,
            Some("pipe closed".to_string()),
        );
        assert_eq!(disconnected.state, "disconnected");
        assert!(!disconnected.connected);
        assert_eq!(disconnected.message, "pipe closed");

        let connected = build_3f_connection_probe(
            true,
            true,
            Some(serde_json::json!({
                "tabs": [{ "active": true, "url": "https://brunch.co.kr/write", "title": "Brunch", "tabId": "t-1" }]
            })),
            None,
        );
        assert_eq!(connected.state, "connected");
        assert!(connected.connected);
        assert_eq!(connected.active_url.as_deref(), Some("https://brunch.co.kr/write"));
        assert_eq!(connected.tab_id.as_deref(), Some("t-1"));
    }

    #[test]
    fn test_probe_secom_contract_from_paths() {
        let missing = probe_secom_contract_from_paths(false, &[]);
        assert_eq!(missing.state, "not_installed");
        assert!(!missing.contract_approved);

        let pending = probe_secom_contract_from_paths(true, &[]);
        assert_eq!(pending.state, "contract_pending");
        assert!(!pending.contract_approved);

        let uniq = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let temp_dir = std::env::temp_dir().join(format!("aieb_secom_probe_{uniq}"));
        fs::create_dir_all(&temp_dir).unwrap();
        let manifest_path = temp_dir.join("publish_contract.json");
        fs::write(
            &manifest_path,
            r#"{"approved":true,"endpointType":"local_ipc"}"#,
        )
        .unwrap();

        let ready = probe_secom_contract_from_paths(true, &[manifest_path]);
        assert_eq!(ready.state, "ready");
        assert!(ready.contract_approved);
        assert_eq!(ready.endpoint_type.as_deref(), Some("local_ipc"));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_handoff_post_to_secom_via_base_roundtrip() {
        use std::io::{Read, Write};
        use std::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buf = [0u8; 4096];
            let n = stream.read(&mut buf).unwrap();
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            assert!(req.contains("POST /v1/publish-handoff HTTP/1.1"));
            assert!(req.to_ascii_lowercase().contains("authorization: bearer secom-test-token"));
            assert!(req.contains("\"sourceApp\":\"aieb\""));

            let body = serde_json::json!({
                "ok": true,
                "handoffId": "sh_112233445566",
                "status": "draft_staged",
                "destination": "secom_desk",
                "canonicalUrl": "secom://draft-handoff/sh_112233445566",
                "idempotencyKey": "doc-1:secom_desk:abc",
                "idempotentHit": false,
                "message": "Secom Career Desk에 완성 도서 포스팅 초안 페이로드가 안전하게 전달되었습니다."
            })
            .to_string();
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            stream.write_all(resp.as_bytes()).unwrap();
        });

        let rt = tokio::runtime::Runtime::new().unwrap();
        let res = rt
            .block_on(handoff_post_to_secom_via_base(
                &format!("http://127.0.0.1:{port}"),
                "secom-test-token",
                "doc-1:secom_desk:abc".to_string(),
                "doc-1".to_string(),
                "도서 제목".to_string(),
                "부제".to_string(),
                "본문".to_string(),
                "secom_desk".to_string(),
                None,
            ))
            .unwrap();

        assert!(res.ok);
        assert_eq!(res.handoff_id, "sh_112233445566");
        assert_eq!(res.status, "draft_staged");
        assert_eq!(res.canonical_url, "secom://draft-handoff/sh_112233445566");
        handle.join().unwrap();
    }
}
