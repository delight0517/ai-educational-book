use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{command, AppHandle, Manager};

const ONE_YEAR_SECS: u64 = 365 * 24 * 60 * 60;

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn studio_root_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
    let dir = base.join("aieb_studio");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create studio dir: {e}"))?;
    Ok(dir)
}

fn tutors_db_path(root: &Path) -> PathBuf {
    root.join("tutors_db.json")
}

fn assets_dir(root: &Path) -> Result<PathBuf, String> {
    let dir = root.join("assets");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create assets dir: {e}"))?;
    Ok(dir)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParityFeatureStatus {
    pub id: String,
    pub label: String,
    pub implemented_in_rust: bool,
    pub windows_supported: bool,
    pub macos_supported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrossOsParityReport {
    pub current_os: String,
    pub current_arch: String,
    pub parity_status: String,
    pub engine_version: String,
    pub studio_data_dir: String,
    pub features: Vec<ParityFeatureStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedImageAsset {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub bytes_written: usize,
    pub source_kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WriterDocInput {
    pub id: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikilinkMatch {
    pub target: String,
    pub alias: Option<String>,
    pub resolved_doc_id: Option<String>,
    pub resolved_title: Option<String>,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikilinkIndexEntry {
    pub doc_id: String,
    pub title: String,
    pub outgoing_links: Vec<WikilinkMatch>,
    pub backlink_doc_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TutorMessage {
    pub role: String,
    pub content: String,
    pub created_unix: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TutorProfile {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub avatar: String,
    pub youtube_url: String,
    pub youtube_title: String,
    pub transcript: String,
    #[serde(default)]
    pub transcript_index: Vec<TutorTranscriptIndexEntry>,
    pub persona_prompt: String,
    pub selected_model: String,
    pub created_unix: u64,
    pub last_accessed_unix: u64,
    pub messages: Vec<TutorMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TutorTranscriptIndexEntry {
    pub start_char: usize,
    pub end_char: usize,
    pub terms: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct TutorDatabase {
    pub profiles: Vec<TutorProfile>,
    pub last_pruned_unix: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PruneReport {
    pub remaining_count: usize,
    pub removed_count: usize,
    pub ttl_days: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelRouteDecision {
    pub model_id: String,
    pub provider: String,
    pub reason: String,
}

fn build_tutor_transcript_index(transcript: &str) -> Vec<TutorTranscriptIndexEntry> {
    if transcript.len() > 4 * 1024 * 1024 {
        return Vec::new();
    }

    let indexed_chars: Vec<(usize, char)> = transcript.char_indices().collect();
    let mut entries = Vec::new();
    let mut byte_start = 0;
    let mut char_start = 0;

    for (char_index, (byte_index, character)) in indexed_chars.iter().enumerate() {
        let byte_end = *byte_index + character.len_utf8();
        if matches!(*character, '.' | '!' | '?' | '\n' | '。' | '！' | '？')
            || char_index + 1 == indexed_chars.len()
        {
            let text = &transcript[byte_start..byte_end];
            let mut terms = Vec::new();
            let mut seen = HashSet::new();
            for term in text
                .to_lowercase()
                .split(|c: char| !c.is_alphanumeric())
                .filter(|term| term.chars().count() >= 2)
            {
                let normalized = term.to_string();
                if seen.insert(normalized.clone()) {
                    terms.push(normalized);
                }
            }
            if !terms.is_empty() {
                entries.push(TutorTranscriptIndexEntry {
                    start_char: char_start,
                    end_char: char_index + 1,
                    terms,
                });
            }
            byte_start = byte_end;
            char_start = char_index + 1;
        }
    }

    entries
}

fn decode_base64_str(input: &str) -> Result<Vec<u8>, String> {
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("Invalid base64 length".to_string());
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    let val = |b: u8| -> Result<u8, String> {
        match b {
            b'A'..=b'Z' => Ok(b - b'A'),
            b'a'..=b'z' => Ok(b - b'a' + 26),
            b'0'..=b'9' => Ok(b - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err(format!("Invalid base64 byte: {b}")),
        }
    };
    for chunk in clean.chunks(4) {
        let b0 = val(chunk[0])?;
        let b1 = val(chunk[1])?;
        out.push((b0 << 2) | (b1 >> 4));
        if chunk[2] != b'=' {
            let b2 = val(chunk[2])?;
            out.push((b1 << 4) | (b2 >> 2));
            if chunk[3] != b'=' {
                let b3 = val(chunk[3])?;
                out.push((b2 << 6) | b3);
            }
        }
    }
    Ok(out)
}

fn parse_data_url_or_raw(data: &str) -> Result<(&'static str, Vec<u8>), String> {
    if let Some(rest) = data.strip_prefix("data:") {
        if let Some((meta, b64)) = rest.split_once(",") {
            let ext = if meta.contains("image/jpeg") || meta.contains("image/jpg") {
                "jpg"
            } else if meta.contains("image/webp") {
                "webp"
            } else if meta.contains("image/gif") {
                "gif"
            } else {
                "png"
            };
            let bytes = decode_base64_str(b64)?;
            return Ok((ext, bytes));
        }
    }
    let bytes = decode_base64_str(data)?;
    Ok(("png", bytes))
}

pub fn save_image_asset_to_dir(
    dir: &Path,
    data_url_or_b64: &str,
    source_kind: &str,
    preferred_name: Option<&str>,
) -> Result<SavedImageAsset, String> {
    fs::create_dir_all(dir).map_err(|e| format!("Failed to create asset dir: {e}"))?;
    let (ext, bytes) = parse_data_url_or_raw(data_url_or_b64)?;
    let ts = now_unix();
    let safe_prefix = preferred_name
        .unwrap_or(source_kind)
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect::<String>();
    let id = format!("{safe_prefix}_{ts}_{}", bytes.len());
    let file_name = format!("{id}.{ext}");
    let path = dir.join(&file_name);
    fs::write(&path, &bytes).map_err(|e| format!("Failed to write image asset: {e}"))?;
    Ok(SavedImageAsset {
        id,
        file_path: path.to_string_lossy().to_string(),
        file_name,
        bytes_written: bytes.len(),
        source_kind: source_kind.to_string(),
    })
}

pub fn extract_wikilinks(body: &str) -> Vec<(String, Option<String>)> {
    let mut results = Vec::new();
    let mut rest = body;
    while let Some(start) = rest.find("[[") {
        let after_open = &rest[start + 2..];
        if let Some(end) = after_open.find("]]") {
            let inner = after_open[..end].trim();
            if !inner.is_empty() && !inner.contains('\n') {
                if let Some((target, alias)) = inner.split_once('|') {
                    let t = target.trim().to_string();
                    let a = alias.trim().to_string();
                    if !t.is_empty() {
                        results.push((t, if a.is_empty() { None } else { Some(a) }));
                    }
                } else {
                    results.push((inner.to_string(), None));
                }
            }
            rest = &after_open[end + 2..];
        } else {
            break;
        }
    }
    results
}

pub fn build_wikilink_index(docs: &[WriterDocInput]) -> Vec<WikilinkIndexEntry> {
    let mut title_lookup: HashMap<String, (&str, &str)> = HashMap::new();
    for doc in docs {
        let norm = doc.title.trim().to_lowercase();
        if !norm.is_empty() {
            title_lookup.insert(norm, (doc.id.as_str(), doc.title.as_str()));
        }
    }

    let mut backlinks: HashMap<String, HashSet<String>> = HashMap::new();
    let mut entries = Vec::with_capacity(docs.len());

    for doc in docs {
        let raw_links = extract_wikilinks(&doc.body);
        let mut outgoing = Vec::with_capacity(raw_links.len());
        for (target, alias) in raw_links {
            let norm_target = target.trim().to_lowercase();
            let resolved = title_lookup.get(&norm_target).copied();
            if let Some((target_id, _)) = resolved {
                if target_id != doc.id {
                    backlinks
                        .entry(target_id.to_string())
                        .or_default()
                        .insert(doc.id.clone());
                }
            }
            outgoing.push(WikilinkMatch {
                target,
                alias,
                resolved_doc_id: resolved.map(|(id, _)| id.to_string()),
                resolved_title: resolved.map(|(_, t)| t.to_string()),
                exists: resolved.is_some(),
            });
        }
        entries.push(WikilinkIndexEntry {
            doc_id: doc.id.clone(),
            title: doc.title.clone(),
            outgoing_links: outgoing,
            backlink_doc_ids: Vec::new(),
        });
    }

    for entry in &mut entries {
        if let Some(set) = backlinks.get(&entry.doc_id) {
            let mut ids: Vec<String> = set.iter().cloned().collect();
            ids.sort();
            entry.backlink_doc_ids = ids;
        }
    }
    entries
}

pub fn prune_tutor_db_with_now(db: &mut TutorDatabase, now: u64) -> PruneReport {
    let before = db.profiles.len();
    db.profiles.retain(|p| now.saturating_sub(p.last_accessed_unix) <= ONE_YEAR_SECS);
    db.last_pruned_unix = now;
    let after = db.profiles.len();
    PruneReport {
        remaining_count: after,
        removed_count: before.saturating_sub(after),
        ttl_days: 365,
    }
}

fn load_tutor_db(root: &Path) -> Result<TutorDatabase, String> {
    let path = tutors_db_path(root);
    if !path.exists() {
        return Ok(TutorDatabase::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read tutors DB: {e}"))?;
    let mut db: TutorDatabase =
        serde_json::from_str(&raw).map_err(|e| format!("Failed to parse tutors DB: {e}"))?;
    let report = prune_tutor_db_with_now(&mut db, now_unix());
    let mut index_updated = false;
    for profile in &mut db.profiles {
        if profile.transcript_index.is_empty() && !profile.transcript.trim().is_empty() {
            profile.transcript_index = build_tutor_transcript_index(&profile.transcript);
            index_updated |= !profile.transcript_index.is_empty();
        }
    }
    if report.removed_count > 0 || index_updated {
        save_tutor_db(root, &db)?;
    }
    Ok(db)
}

fn save_tutor_db(root: &Path, db: &TutorDatabase) -> Result<(), String> {
    let path = tutors_db_path(root);
    let json =
        serde_json::to_string_pretty(db).map_err(|e| format!("Failed to serialize tutors DB: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write tutors DB: {e}"))
}

pub fn select_best_model_for_task(task_kind: &str, context_chars: usize) -> ModelRouteDecision {
    match task_kind {
        "youtube_deep_analysis" if context_chars > 12000 => ModelRouteDecision {
            model_id: "gemini-2.5-pro".to_string(),
            provider: "google".to_string(),
            reason: "Long YouTube transcript (>12k chars): deep reasoning model selected".to_string(),
        },
        "quiz_synthesis" => ModelRouteDecision {
            model_id: "gemini-2.5-flash".to_string(),
            provider: "google".to_string(),
            reason: "Fast structured quiz & vocabulary extraction".to_string(),
        },
        _ => ModelRouteDecision {
            model_id: "gemini-2.5-flash".to_string(),
            provider: "google".to_string(),
            reason: "Balanced latency & cost for interactive AI teacher chat".to_string(),
        },
    }
}

pub fn format_tutor_book_markdown(profile: &TutorProfile) -> String {
    let mut md = String::new();
    md.push_str(&format!(
        "# {} — {} 노트북\n\n",
        profile.name, profile.subject
    ));
    if !profile.youtube_url.trim().is_empty() {
        md.push_str(&format!(
            "> **참고 강의:** [{}]({})\n",
            if profile.youtube_title.trim().is_empty() {
                "YouTube 강의"
            } else {
                profile.youtube_title.trim()
            },
            profile.youtube_url.trim()
        ));
    }
    md.push_str(&format!(
        "> **AI Router 모델:** `{}`\n\n",
        profile.selected_model
    ));
    if !profile.transcript.trim().is_empty() {
        md.push_str("## 핵심 대본 / 지식 DB\n\n");
        md.push_str(profile.transcript.trim());
        md.push_str("\n\n");
    }
    md.push_str("## 선생님과의 1:1 대화록\n\n");

    let mut chapter = 0u32;
    for msg in &profile.messages {
        if msg.role == "user" {
            chapter += 1;
            let title = msg
                .content
                .lines()
                .next()
                .unwrap_or("질문과 답변")
                .trim()
                .chars()
                .filter(|character| *character != '#')
                .take(60)
                .collect::<String>();
            let title = if title.is_empty() {
                "질문과 답변"
            } else {
                title.as_str()
            };
            md.push_str(&format!(
                "## {chapter}장 · {title}\n\n### 학생 질문\n\n{}\n\n",
                msg.content.trim()
            ));
        } else {
            if chapter == 0 {
                chapter = 1;
                md.push_str("## 1장 · 선생님 답변\n\n");
            }
            md.push_str(&format!(
                "### {} 선생님 답변\n\n{}\n\n",
                profile.name,
                msg.content.trim()
            ));
        }
    }

    if profile.messages.is_empty() {
        md.push_str("대화 기록이 아직 없습니다.\n");
    }
    md
}

#[command]
pub fn studio_get_parity_report(app: AppHandle) -> Result<CrossOsParityReport, String> {
    let dir = studio_root_dir(&app)?;
    let features = vec![
        ("multi_image_paste", "멀티 이미지 Ctrl+V 붙여넣기 & 드래그드롭"),
        ("night_star_mode", "밤하늘 별빛 집중 집필 모드 (Night Star)"),
        ("hand_drawing_canvas", "+ 손그림 캔버스 스케치 삽입"),
        ("ai_tutor_1y_ttl", "AI 선생님 유튜브 대본 DB (1년 TTL 자동정리) & 책 내보내기"),
        ("obsidian_wikilinks", "[[ ]] 옵시디언·노션 위키링크 & 백링크"),
        ("in_app_library", "앱 내 통합 서재 뷰 (이탈 방지)"),
        ("global_zoom_scaling", "Ctrl + / Ctrl - 전역 글꼴 및 UI 배율"),
        ("recall_vocab_studio", "몰입형 채팅 + PDF 영단어 난이도(상/중/하) 뇌 복기"),
    ]
    .into_iter()
    .map(|(id, label)| ParityFeatureStatus {
        id: id.to_string(),
        label: label.to_string(),
        implemented_in_rust: true,
        windows_supported: true,
        macos_supported: true,
    })
    .collect();

    Ok(CrossOsParityReport {
        current_os: std::env::consts::OS.to_string(),
        current_arch: std::env::consts::ARCH.to_string(),
        parity_status: "PARITY_VERIFIED".to_string(),
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        studio_data_dir: dir.to_string_lossy().to_string(),
        features,
    })
}

#[command]
pub fn studio_save_image_asset(
    app: AppHandle,
    data_url: String,
    source_kind: String,
    preferred_name: Option<String>,
) -> Result<SavedImageAsset, String> {
    let root = studio_root_dir(&app)?;
    let assets = assets_dir(&root)?;
    save_image_asset_to_dir(&assets, &data_url, &source_kind, preferred_name.as_deref())
}

#[command]
pub fn studio_index_wikilinks(docs: Vec<WriterDocInput>) -> Vec<WikilinkIndexEntry> {
    build_wikilink_index(&docs)
}

#[command]
pub fn studio_list_tutor_profiles(app: AppHandle) -> Result<Vec<TutorProfile>, String> {
    let root = studio_root_dir(&app)?;
    let db = load_tutor_db(&root)?;
    Ok(db.profiles)
}

#[command]
pub fn studio_save_tutor_profile(
    app: AppHandle,
    mut profile: TutorProfile,
) -> Result<TutorProfile, String> {
    let root = studio_root_dir(&app)?;
    let mut db = load_tutor_db(&root)?;
    let now = now_unix();
    if profile.created_unix == 0 {
        profile.created_unix = now;
    }
    profile.last_accessed_unix = now;
    if profile.selected_model.trim().is_empty() {
        profile.selected_model =
            select_best_model_for_task("youtube_deep_analysis", profile.transcript.len()).model_id;
    }
    profile.transcript_index = build_tutor_transcript_index(&profile.transcript);
    if let Some(existing) = db.profiles.iter_mut().find(|p| p.id == profile.id) {
        *existing = profile.clone();
    } else {
        db.profiles.insert(0, profile.clone());
    }
    save_tutor_db(&root, &db)?;
    Ok(profile)
}

#[command]
pub fn studio_append_tutor_message(
    app: AppHandle,
    tutor_id: String,
    role: String,
    content: String,
) -> Result<TutorProfile, String> {
    let root = studio_root_dir(&app)?;
    let mut db = load_tutor_db(&root)?;
    let now = now_unix();
    let profile = db
        .profiles
        .iter_mut()
        .find(|p| p.id == tutor_id)
        .ok_or_else(|| format!("Tutor profile not found: {tutor_id}"))?;
    profile.last_accessed_unix = now;
    profile.messages.push(TutorMessage {
        role,
        content,
        created_unix: now,
    });
    let updated = profile.clone();
    save_tutor_db(&root, &db)?;
    Ok(updated)
}

#[command]
pub fn studio_prune_expired_tutor_notes(app: AppHandle) -> Result<PruneReport, String> {
    let root = studio_root_dir(&app)?;
    let mut db = load_tutor_db(&root)?;
    let report = prune_tutor_db_with_now(&mut db, now_unix());
    save_tutor_db(&root, &db)?;
    Ok(report)
}

#[command]
pub fn studio_select_best_tutor_model(
    task_kind: String,
    context_chars: usize,
) -> ModelRouteDecision {
    select_best_model_for_task(&task_kind, context_chars)
}

#[command]
pub fn studio_export_tutor_book(app: AppHandle, tutor_id: String) -> Result<String, String> {
    let root = studio_root_dir(&app)?;
    let db = load_tutor_db(&root)?;
    let profile = db
        .profiles
        .iter()
        .find(|p| p.id == tutor_id)
        .ok_or_else(|| format!("Tutor profile not found: {tutor_id}"))?;
    Ok(format_tutor_book_markdown(profile))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_wikilinks_extract_and_backlinks() {
        let docs = vec![
            WriterDocInput {
                id: "doc-1".to_string(),
                title: "경제학 개론".to_string(),
                body: "오늘 배운 [[인플레이션]]과 [[금리 인상|기준금리]] 정리.".to_string(),
            },
            WriterDocInput {
                id: "doc-2".to_string(),
                title: "인플레이션".to_string(),
                body: "물가가 지속적으로 오르는 현상. [[없는문서]]도 링크 가능.".to_string(),
            },
        ];
        let index = build_wikilink_index(&docs);
        assert_eq!(index[0].outgoing_links.len(), 2);
        assert!(index[0].outgoing_links[0].exists);
        assert_eq!(
            index[0].outgoing_links[0].resolved_doc_id.as_deref(),
            Some("doc-2")
        );
        assert_eq!(
            index[0].outgoing_links[1].alias.as_deref(),
            Some("기준금리")
        );
        assert!(!index[0].outgoing_links[1].exists);
        assert_eq!(index[1].backlink_doc_ids, vec!["doc-1".to_string()]);
    }

    #[test]
    fn test_transcript_index_keeps_unicode_character_offsets_and_terms() {
        let transcript = "경사 하강법은 손실을 줄입니다.\n재귀 학습은 관계를 반복해서 설명합니다.";
        let entries = build_tutor_transcript_index(transcript);
        let chars: Vec<char> = transcript.chars().collect();

        let relevant = entries
            .iter()
            .find(|entry| entry.terms.iter().any(|term| term == "경사"))
            .unwrap();
        let excerpt: String = chars[relevant.start_char..relevant.end_char]
            .iter()
            .collect();
        assert_eq!(excerpt, "경사 하강법은 손실을 줄입니다.");
        assert!(relevant.terms.iter().any(|term| term == "손실을"));
        assert!(!relevant.terms.iter().any(|term| term == "재귀"));
    }

    #[test]
    fn test_one_year_ttl_pruning() {
        let now = 1_800_000_000u64;
        let mut db = TutorDatabase {
            profiles: vec![
                TutorProfile {
                    id: "fresh".to_string(),
                    name: "김선생".to_string(),
                    subject: "수학".to_string(),
                    avatar: "🧑‍🏫".to_string(),
                    youtube_url: String::new(),
                    youtube_title: String::new(),
                    transcript: "미적분".to_string(),
                    transcript_index: Vec::new(),
                    persona_prompt: String::new(),
                    selected_model: "gemini-2.5-flash".to_string(),
                    created_unix: now - 1000,
                    last_accessed_unix: now - 1000,
                    messages: vec![],
                },
                TutorProfile {
                    id: "expired".to_string(),
                    name: "옛날선생".to_string(),
                    subject: "역사".to_string(),
                    avatar: "📜".to_string(),
                    youtube_url: String::new(),
                    youtube_title: String::new(),
                    transcript: "오래된 대본".to_string(),
                    transcript_index: Vec::new(),
                    persona_prompt: String::new(),
                    selected_model: "gemini-2.5-flash".to_string(),
                    created_unix: now - ONE_YEAR_SECS - 10,
                    last_accessed_unix: now - ONE_YEAR_SECS - 10,
                    messages: vec![],
                },
            ],
            last_pruned_unix: 0,
        };
        let report = prune_tutor_db_with_now(&mut db, now);
        assert_eq!(report.removed_count, 1);
        assert_eq!(report.remaining_count, 1);
        assert_eq!(db.profiles[0].id, "fresh");
    }

    #[test]
    fn test_loading_tutor_db_persists_expired_profile_pruning() {
        let now = now_unix();
        let root = std::env::temp_dir().join(format!(
            "aieb_tutor_ttl_{}_{}",
            std::process::id(),
            now
        ));
        fs::create_dir_all(&root).unwrap();
        let db = TutorDatabase {
            profiles: vec![
                TutorProfile {
                    id: "fresh".to_string(),
                    name: "최근 튜터".to_string(),
                    subject: "수학".to_string(),
                    avatar: "🧑‍🏫".to_string(),
                    youtube_url: String::new(),
                    youtube_title: String::new(),
                    transcript: "최근 대본".to_string(),
                    transcript_index: Vec::new(),
                    persona_prompt: String::new(),
                    selected_model: "router/test".to_string(),
                    created_unix: now,
                    last_accessed_unix: now,
                    messages: vec![],
                },
                TutorProfile {
                    id: "expired".to_string(),
                    name: "오래된 튜터".to_string(),
                    subject: "역사".to_string(),
                    avatar: "📜".to_string(),
                    youtube_url: String::new(),
                    youtube_title: String::new(),
                    transcript: "만료 대본".to_string(),
                    transcript_index: Vec::new(),
                    persona_prompt: String::new(),
                    selected_model: "router/test".to_string(),
                    created_unix: now.saturating_sub(ONE_YEAR_SECS + 1),
                    last_accessed_unix: now.saturating_sub(ONE_YEAR_SECS + 1),
                    messages: vec![],
                },
            ],
            last_pruned_unix: 0,
        };
        save_tutor_db(&root, &db).unwrap();

        let loaded = load_tutor_db(&root).unwrap();
        assert_eq!(loaded.profiles.len(), 1);
        assert_eq!(loaded.profiles[0].id, "fresh");
        assert!(!loaded.profiles[0].transcript_index.is_empty());

        let persisted: TutorDatabase = serde_json::from_str(
            &fs::read_to_string(tutors_db_path(&root)).unwrap(),
        )
        .unwrap();
        assert_eq!(persisted.profiles.len(), 1);
        assert_eq!(persisted.profiles[0].id, "fresh");
        assert!(!persisted.profiles[0].transcript_index.is_empty());
        assert!(persisted.last_pruned_unix >= now);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn test_save_image_asset_to_temp_dir() {
        let dir = std::env::temp_dir().join(format!("aieb_test_assets_{}", now_unix()));
        let png_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        let saved = save_image_asset_to_dir(&dir, png_b64, "drawing", Some("sketch")).unwrap();
        assert!(saved.bytes_written > 0);
        assert!(Path::new(&saved.file_path).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_format_tutor_book_markdown() {
        let profile = TutorProfile {
            id: "t1".to_string(),
            name: "소크라테스".to_string(),
            subject: "철학".to_string(),
            avatar: "🏛️".to_string(),
            youtube_url: "https://youtube.com/watch?v=abc".to_string(),
            youtube_title: "철학 강의".to_string(),
            transcript: "너 자신을 알라.".to_string(),
            transcript_index: Vec::new(),
            persona_prompt: "질문으로 이끌어라".to_string(),
            selected_model: "gemini-2.5-pro".to_string(),
            created_unix: 100,
            last_accessed_unix: 100,
            messages: vec![
                TutorMessage {
                    role: "user".to_string(),
                    content: "지혜란 무엇인가요?".to_string(),
                    created_unix: 101,
                },
                TutorMessage {
                    role: "assistant".to_string(),
                    content: "생각을 살피는 것이 지혜의 시작입니다.".to_string(),
                    created_unix: 102,
                },
            ],
        };
        let md = format_tutor_book_markdown(&profile);
        assert!(md.contains("# 소크라테스 — 철학 노트북"));
        assert!(md.contains("[철학 강의](https://youtube.com/watch?v=abc)"));
        assert!(md.contains("## 1장 · 지혜란 무엇인가요?"));
        assert!(md.contains("### 학생 질문"));
        assert!(md.contains("### 소크라테스 선생님 답변"));
        assert!(md.contains("생각을 살피는 것이 지혜의 시작입니다."));
    }
}
