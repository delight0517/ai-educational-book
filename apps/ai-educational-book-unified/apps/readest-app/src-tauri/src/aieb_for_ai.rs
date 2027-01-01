//! AIEB <-> For AI bridge.
//!
//! * `aieb_export_documents` publishes a read-only snapshot of the writer
//!   documents to `<app_data>/ai_export/documents.json` so AI tools can read
//!   them without touching the (locked) WebView2 IndexedDB.
//! * `for_ai_transfer_todo` appends a `- [ ]` checklist section to the For AI
//!   note titled "AIEB". When no For AI token is available it queues the
//!   request in `<app_data>/ai_export/outbox/` instead and reports `queued`, so
//!   the UI never claims a transfer that did not happen.
//! * Proposals written by AI tools (`ai_export/proposals/`) only take effect
//!   after the user approves them in the app.

use serde::Serialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const DEFAULT_FOR_AI_API_BASE: &str = "https://brainwire-f2gf.onrender.com";
const FOR_AI_NOTE_TITLE: &str = "AIEB";
const STAGE1_END: &str = "<!-- for_ai_stage1_end -->";

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// `YYYY-MM-DDTHH:MM:SS.mmmZ` from epoch milliseconds (no chrono dependency).
pub fn iso_from_ms(ms: u64) -> String {
    let secs = ms / 1000;
    let milli = ms % 1000;
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    // Howard Hinnant's civil-from-days.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        y,
        m,
        d,
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60,
        milli
    )
}

fn export_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("앱 데이터 폴더를 찾지 못했습니다: {e}"))?
        .join("ai_export");
    std::fs::create_dir_all(&dir).map_err(|e| format!("내보내기 폴더 생성 실패: {e}"))?;
    Ok(dir)
}

fn sub_dir(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = export_dir(app)?.join(name);
    std::fs::create_dir_all(&dir).map_err(|e| format!("{name} 폴더 생성 실패: {e}"))?;
    Ok(dir)
}

/// Write through a temp file so readers never see a half-written JSON.
fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, text).map_err(|e| format!("쓰기 실패: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| format!("교체 실패: {e}"))
}

fn safe_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

// ---------------------------------------------------------------- export

#[tauri::command]
pub async fn aieb_export_documents(app: AppHandle, documents: Vec<Value>) -> Result<usize, String> {
    let docs: Vec<Value> = documents
        .into_iter()
        .map(|d| {
            json!({
                "id": d.get("id").cloned().unwrap_or(Value::Null),
                "title": d.get("title").cloned().unwrap_or(json!("")),
                "body": d.get("body").cloned().unwrap_or(json!("")),
                "createdAt": d.get("createdAt").cloned().unwrap_or(Value::Null),
                "updatedAt": d.get("updatedAt").cloned().unwrap_or(Value::Null),
                "parentId": d.get("parentId").cloned().unwrap_or(Value::Null),
            })
        })
        .collect();
    let count = docs.len();
    let snapshot = json!({
        "schema": "aieb.documents.v1",
        "exportedAt": iso_from_ms(now_ms()),
        "documents": docs,
    });
    let text = serde_json::to_string_pretty(&snapshot).map_err(|e| e.to_string())?;
    write_atomic(&export_dir(&app)?.join("documents.json"), &text)?;
    Ok(count)
}

// ---------------------------------------------------------------- For AI

/// Pure: where to put a new checklist section in an existing note body.
/// Idempotent — the exact section is never appended twice.
pub fn append_section(body: &str, section: &str) -> String {
    if body.contains(section) {
        return body.to_string();
    }
    match body.find(STAGE1_END) {
        Some(pos) => {
            let (head, tail) = body.split_at(pos);
            format!("{}\n{}\n\n{}", head.trim_end(), section, tail)
        }
        None => format!("{}\n\n{}\n", body.trim_end(), section),
    }
}

pub fn render_section(doc_title: &str, items: &[String], date_label: &str) -> String {
    let mut out = format!(
        "## ✍️ 작성기에서 옮긴 TODO — {} ({})",
        date_label,
        if doc_title.trim().is_empty() { "무제" } else { doc_title.trim() }
    );
    for item in items {
        out.push_str(&format!("\n- [ ] {}", item.trim()));
    }
    out
}

fn discover_token() -> Option<String> {
    if let Ok(t) = std::env::var("FOR_AI_BLUECLOUD_TOKEN") {
        let t = t.trim().to_string();
        if !t.is_empty() {
            return Some(t);
        }
    }
    let appdata = std::env::var("APPDATA").ok()?;
    for rel in [
        "com.rogan/memo_squares/shared_preferences.json",
        "com.example/memo_squares/shared_preferences.json",
        "com.example/app_delete_assistant/shared_preferences.json",
    ] {
        let p = Path::new(&appdata).join(rel);
        if let Ok(text) = std::fs::read_to_string(&p) {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                let tok = v
                    .get("flutter.bluecloud_token")
                    .or_else(|| v.get("bluecloud_token"))
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if !tok.is_empty() {
                    return Some(tok);
                }
            }
        }
    }
    None
}

fn api_base() -> String {
    std::env::var("FOR_AI_API_BASE")
        .ok()
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_FOR_AI_API_BASE.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForAiAppendResult {
    /// "delivered" (written to For AI) or "queued" (waiting for an authorized tool).
    pub status: String,
    pub request_id: String,
    pub note_id: Option<String>,
    pub revision: Option<Value>,
    pub message: String,
}

async fn append_to_for_ai(token: &str, section: &str) -> Result<(String, Option<Value>), String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| format!("HTTP 클라이언트 오류: {e}"))?;
    let base = api_base();
    let url = format!("{base}/api/user/notes-sync");
    let auth = format!("Bearer {token}");

    let resp = client
        .get(&url)
        .header("Authorization", &auth)
        .header("X-Cloud-App", "for-ai")
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("For AI 연결 실패: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("For AI 노트 조회 오류 ({})", resp.status()));
    }
    let data: Value = resp.json().await.map_err(|e| format!("For AI 응답 해석 실패: {e}"))?;
    let existing = data
        .get("notes")
        .and_then(|n| n.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|n| n.get("title").and_then(|t| t.as_str()) == Some(FOR_AI_NOTE_TITLE))
        })
        .cloned();

    let now = iso_from_ms(now_ms());
    let note = match existing {
        Some(mut n) => {
            let body = n.get("body").and_then(|b| b.as_str()).unwrap_or("").to_string();
            n["body"] = json!(append_section(&body, section));
            n["updatedAt"] = json!(now);
            n["lastModifiedByPlatform"] = json!("windows");
            n["lastModifiedByDevice"] = json!("aieb");
            n
        }
        None => json!({
            "id": uuid::Uuid::new_v4().to_string(),
            "title": FOR_AI_NOTE_TITLE,
            "body": format!("# 📋 AIEB\n\n- [ ] **대상 앱**: `aieb`\n\n{section}\n"),
            "imagePaths": [],
            "attachments": [],
            "createdAt": now,
            "updatedAt": now,
            "lastModifiedByDevice": "aieb",
            "lastModifiedByPlatform": "windows",
        }),
    };
    let note_id = note.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();

    let save = client
        .post(&url)
        .header("Authorization", &auth)
        .header("X-Cloud-App", "for-ai")
        .json(&json!({
            "notes": [note],
            "deletedIds": [],
            "deviceId": "aieb",
            "platform": "windows",
        }))
        .send()
        .await
        .map_err(|e| format!("For AI 저장 실패: {e}"))?;
    if !save.status().is_success() {
        return Err(format!("For AI 노트 저장 오류 ({})", save.status()));
    }
    let resp: Value = save.json().await.unwrap_or(Value::Null);
    Ok((note_id, resp.get("revision").cloned()))
}

#[tauri::command]
pub async fn for_ai_transfer_todo(
    app: AppHandle,
    doc_id: String,
    doc_title: String,
    items: Vec<String>,
    date_label: String,
) -> Result<ForAiAppendResult, String> {
    let items: Vec<String> = items
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if items.is_empty() {
        return Err("옮길 항목이 없습니다.".to_string());
    }
    let section = render_section(&doc_title, &items, &date_label);
    let request_id = format!("req-{}", uuid::Uuid::new_v4().simple());

    if let Some(token) = discover_token() {
        match append_to_for_ai(&token, &section).await {
            Ok((note_id, revision)) => {
                return Ok(ForAiAppendResult {
                    status: "delivered".into(),
                    request_id,
                    note_id: Some(note_id),
                    revision,
                    message: "For AI 노트에 기록했습니다.".into(),
                });
            }
            Err(e) => return Err(e),
        }
    }

    // No credential here: queue it so an authorized tool can deliver it.
    let record = json!({
        "id": request_id,
        "status": "pending",
        "createdAt": iso_from_ms(now_ms()),
        "docId": doc_id,
        "docTitle": doc_title,
        "items": items,
        "section": section,
        "targetNoteTitle": FOR_AI_NOTE_TITLE,
    });
    let dir = sub_dir(&app, "outbox")?;
    write_atomic(
        &dir.join(format!("{request_id}.json")),
        &serde_json::to_string_pretty(&record).map_err(|e| e.to_string())?,
    )?;
    Ok(ForAiAppendResult {
        status: "queued".into(),
        request_id,
        note_id: None,
        revision: None,
        message: "For AI 토큰이 없어 대기열에 저장했습니다. 전달이 확인되면 표시됩니다.".into(),
    })
}

fn read_records(dir: &Path) -> Vec<Value> {
    let mut out = Vec::new();
    if let Ok(rd) = std::fs::read_dir(dir) {
        for entry in rd.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(text) = std::fs::read_to_string(&p) {
                if let Ok(v) = serde_json::from_str::<Value>(&text) {
                    out.push(v);
                }
            }
        }
    }
    out.sort_by(|a, b| {
        a.get("createdAt")
            .and_then(|x| x.as_str())
            .cmp(&b.get("createdAt").and_then(|x| x.as_str()))
    });
    out
}

#[tauri::command]
pub async fn aieb_outbox_list(app: AppHandle) -> Result<Vec<Value>, String> {
    Ok(read_records(&sub_dir(&app, "outbox")?))
}

/// The app applied the marker for a delivered request; drop the record.
#[tauri::command]
pub async fn aieb_outbox_ack(app: AppHandle, id: String) -> Result<bool, String> {
    if !safe_id(&id) {
        return Err("잘못된 요청 id".into());
    }
    let p = sub_dir(&app, "outbox")?.join(format!("{id}.json"));
    if p.exists() {
        std::fs::remove_file(&p).map_err(|e| e.to_string())?;
        return Ok(true);
    }
    Ok(false)
}

// ------------------------------------------------------------- proposals

#[tauri::command]
pub async fn aieb_proposals_list(app: AppHandle) -> Result<Vec<Value>, String> {
    Ok(read_records(&sub_dir(&app, "proposals")?)
        .into_iter()
        .filter(|p| p.get("status").and_then(|s| s.as_str()) == Some("proposed"))
        .collect())
}

/// Resolve a proposal. Approval never writes to For AI by itself: the caller
/// then runs the normal `for_ai_transfer_todo` with the returned items.
#[tauri::command]
pub async fn aieb_proposal_resolve(app: AppHandle, id: String, approve: bool) -> Result<Value, String> {
    if !safe_id(&id) {
        return Err("잘못된 제안 id".into());
    }
    let p = sub_dir(&app, "proposals")?.join(format!("{id}.json"));
    let text = std::fs::read_to_string(&p).map_err(|e| format!("제안을 찾지 못했습니다: {e}"))?;
    let mut v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    if v.get("status").and_then(|s| s.as_str()) != Some("proposed") {
        return Err("이미 처리된 제안입니다.".into());
    }
    v["status"] = json!(if approve { "approved" } else { "rejected" });
    v["resolvedAt"] = json!(iso_from_ms(now_ms()));
    write_atomic(&p, &serde_json::to_string_pretty(&v).map_err(|e| e.to_string())?)?;
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_from_ms_matches_known_instants() {
        assert_eq!(iso_from_ms(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_from_ms(1_782_000_000_123), "2026-06-21T00:00:00.123Z");
    }

    #[test]
    fn section_renders_unchecked_items() {
        let s = render_section("후원", &["a".into(), " b ".into()], "2026-12-18");
        assert_eq!(s, "## ✍️ 작성기에서 옮긴 TODO — 2026-12-18 (후원)\n- [ ] a\n- [ ] b");
    }

    #[test]
    fn append_goes_before_stage1_end_and_is_idempotent() {
        let body = "# AIEB\n- [ ] x\n\n<!-- for_ai_stage1_end -->";
        let once = append_section(body, "## S\n- [ ] a");
        assert!(once.contains("- [ ] x\n## S\n- [ ] a\n\n<!-- for_ai_stage1_end -->"));
        assert_eq!(append_section(&once, "## S\n- [ ] a"), once);
    }

    #[test]
    fn append_without_footer_adds_at_end() {
        assert_eq!(append_section("hello", "## S"), "hello\n\n## S\n");
    }

    #[test]
    fn safe_id_rejects_path_tricks() {
        assert!(safe_id("req-abc123"));
        assert!(!safe_id("../x"));
        assert!(!safe_id(""));
    }
}

/// Read only the recommendation records written by the AIEB MCP plugin.
fn read_creator_recommendations(dir: &Path) -> Result<Vec<Value>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let entries = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    let mut records = Vec::new();
    for entry in entries.flatten().take(1000) {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(hex) = name.strip_prefix("rec-").and_then(|s| s.strip_suffix(".json")) else { continue };
        if hex.len() != 24 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() || meta.len() > 32768 { continue; }
        let Ok(text) = std::fs::read_to_string(entry.path()) else { continue };
        let Ok(record) = serde_json::from_str::<Value>(&text) else { continue };
        if record.get("schema").and_then(|v| v.as_str()) == Some("aieb.creator-recommendation.v1")
            && record.get("id").and_then(|v| v.as_str()) == Some(format!("rec-{hex}").as_str())
            && record.get("title").and_then(|v| v.as_str()).is_some()
        {
            records.push(record);
        }
    }
    records.sort_by(|a, b| b.get("updatedAt").and_then(|v| v.as_str()).unwrap_or("")
        .cmp(a.get("updatedAt").and_then(|v| v.as_str()).unwrap_or("")));
    records.truncate(200);
    Ok(records)
}

#[tauri::command]
pub async fn aieb_creator_recommendations_list(app: AppHandle) -> Result<Vec<Value>, String> {
    read_creator_recommendations(&export_dir(&app)?.join("creator-recommendations"))
}

#[cfg(test)]
mod recommendation_tests {
    use super::*;
    #[test]
    fn ignores_invalid_recommendation_files() {
        let dir = std::env::temp_dir().join(format!("aieb-rec-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let id = "rec-0123456789abcdef01234567";
        std::fs::write(dir.join(format!("{id}.json")), json!({
            "schema":"aieb.creator-recommendation.v1","id":id,"title":"바쿠만","updatedAt":"2027"
        }).to_string()).unwrap();
        std::fs::write(dir.join("bad.json"), "{}").unwrap();
        assert_eq!(read_creator_recommendations(&dir).unwrap().len(), 1);
        std::fs::remove_dir_all(dir).unwrap();
    }
}

fn load_reader_profile(app: &AppHandle) -> Result<Value, String> {
    let file = export_dir(app)?.join("reader-profile.json");
    if !file.exists() {
        return Ok(json!({"schema":"aieb.reader-profile.v1","feedbacks":[]}));
    }
    let text = std::fs::read_to_string(file).map_err(|e| e.to_string())?;
    let profile: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    if profile.get("schema").and_then(|v| v.as_str()) != Some("aieb.reader-profile.v1")
        || !profile.get("feedbacks").map(|v| v.is_array()).unwrap_or(false) {
        return Err("지원하지 않는 독서 프로필입니다.".into());
    }
    Ok(profile)
}

#[tauri::command]
pub async fn aieb_reader_profile_get(app: AppHandle) -> Result<Value, String> {
    load_reader_profile(&app)
}

#[tauri::command]
pub async fn aieb_reader_feedback_save(app: AppHandle, feedback: Value) -> Result<Value, String> {
    let review: String = feedback.get("review").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(4000).collect();
    if review.is_empty() { return Err("후기를 입력하세요.".into()); }
    let titles: Vec<String> = feedback.get("titles").and_then(|v| v.as_array()).into_iter().flatten()
        .filter_map(|v| v.as_str()).map(|s| s.trim().chars().take(160).collect::<String>())
        .filter(|s| !s.is_empty()).take(30).collect();
    let mut weights = serde_json::Map::new();
    for key in ["goal","conflict","antagonist","mystery","stakes","learning"] {
        if let Some(n) = feedback.get("weights").and_then(|w| w.get(key)).and_then(|v| v.as_f64()) {
            if n.is_finite() { weights.insert(key.into(), json!(n.clamp(-2.0, 2.0))); }
        }
    }
    if weights.is_empty() { return Err("추천 기준을 하나 이상 선택하세요.".into()); }
    let id = feedback.get("id").and_then(|v| v.as_str()).filter(|s| safe_id(s))
        .map(str::to_string).unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let record = json!({"id":id,"titles":titles,"review":review,"weights":weights,
        "updatedAt":iso_from_ms(now_ms())});
    let mut profile = load_reader_profile(&app)?;
    let rows = profile["feedbacks"].as_array_mut().ok_or("잘못된 프로필입니다.")?;
    rows.retain(|v| v.get("id").and_then(|v| v.as_str()) != Some(id.as_str()));
    rows.push(record);
    if rows.len() > 200 { rows.drain(0..rows.len()-200); }
    write_atomic(&export_dir(&app)?.join("reader-profile.json"),
        &serde_json::to_string_pretty(&profile).map_err(|e| e.to_string())?)?;
    Ok(json!({"ok":true,"id":id}))
}

#[tauri::command]
pub async fn aieb_book_reading_update(app: AppHandle, id: String, status: String, review: Option<String>) -> Result<Value, String> {
    let hex = id.strip_prefix("rec-").unwrap_or("");
    if hex.len() != 24 || !hex.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        || !["want","reading","read"].contains(&status.as_str()) {
        return Err("추천 ID 또는 읽기 상태가 올바르지 않습니다.".into());
    }
    let file = sub_dir(&app, "creator-recommendations")?.join(format!("{id}.json"));
    let raw = std::fs::read_to_string(&file).map_err(|e| e.to_string())?;
    let mut book: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    if book.get("schema").and_then(|v| v.as_str()) != Some("aieb.creator-recommendation.v1")
        || book.get("id").and_then(|v| v.as_str()) != Some(id.as_str()) {
        return Err("추천 기록이 올바르지 않습니다.".into());
    }
    book["readingStatus"] = json!(status);
    let now = iso_from_ms(now_ms());
    if let Some(text) = review {
        book["review"] = json!(text.trim().chars().take(8000).collect::<String>());
        book["reviewUpdatedAt"] = json!(now);
    }
    book["updatedAt"] = json!(now);
    write_atomic(&file, &serde_json::to_string_pretty(&book).map_err(|e| e.to_string())?)?;
    Ok(book)
}
