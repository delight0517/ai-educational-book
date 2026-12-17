use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const BLUECLOUD_WORKER_BASE: &str = "https://cloud-account-storage.imdisablebutgodisable.workers.dev";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueCloudSession {
    pub username: String,
    pub pin: String,
    pub display_name: String,
    pub logged_in_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabBlock {
    pub id: String,
    pub order_key: f64,
    pub content: String,
    pub author: String,
    pub author_color: String,
    pub lamport_clock: u64,
    pub updated_at: u64,
    #[serde(default)]
    pub deleted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabFeedback {
    pub id: String,
    pub block_id: String,
    pub page_number: usize,
    pub tag: String,
    pub text: String,
    pub author: String,
    pub created_at: u64,
    #[serde(default)]
    pub resolved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabBookState {
    pub book_room_id: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    pub lamport_clock: u64,
    pub blocks: Vec<CollabBlock>,
    #[serde(default)]
    pub feedbacks: Vec<CollabFeedback>,
    #[serde(default)]
    pub contributors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookPage {
    pub page_number: usize,
    pub chapter_title: String,
    pub blocks: Vec<CollabBlock>,
    pub char_count: usize,
    pub word_count: usize,
    pub is_cover: bool,
    pub feedback_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaginatedBook {
    pub total_pages: usize,
    pub pages: Vec<BookPage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabSyncResult {
    pub state: CollabBookState,
    pub paginated: PaginatedBook,
    pub synced_at: u64,
    pub merged_remote_blocks: usize,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn next_id(prefix: &str) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{}-{:x}", prefix, nanos)
}

const AUTHOR_PALETTE: &[&str] = &[
    "#d4884e", // Dune Spice Ochre
    "#3b82f6", // BlueCloud Azure
    "#10b981", // Emerald Sage
    "#a855f7", // Amethyst
    "#ec4899", // Rose
    "#06b6d4", // Cyan
    "#f59e0b", // Amber
];

pub fn color_for_author(author: &str) -> String {
    let mut hash: usize = 5381;
    for b in author.as_bytes() {
        hash = hash.wrapping_mul(33).wrapping_add(*b as usize);
    }
    AUTHOR_PALETTE[hash % AUTHOR_PALETTE.len()].to_string()
}

fn session_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
    Ok(dir.join("bluecloud_session.json"))
}

#[tauri::command]
pub async fn bluecloud_login(
    app: AppHandle,
    username: String,
    pin: String,
    display_name: Option<String>,
) -> Result<BlueCloudSession, String> {
    let clean_user = username.trim().to_string();
    let clean_pin = pin.trim().to_string();
    if clean_user.is_empty() || clean_pin.is_empty() {
        return Err("블루클라우드 아이디(username)와 PIN을 모두 입력하세요.".to_string());
    }
    let clean_display = display_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| clean_user.clone());

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    // Verify or initialize profile on BlueCloud Worker
    let get_url = format!("{}/api/get", BLUECLOUD_WORKER_BASE);
    let resp = client
        .get(&get_url)
        .query(&[
            ("username", clean_user.as_str()),
            ("pin", clean_pin.as_str()),
            ("appId", "aieb_profile"),
        ])
        .send()
        .await
        .map_err(|e| format!("블루클라우드 서버 연결 실패: {}", e))?;

    let status = resp.status();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err("블루클라우드 PIN이 올바르지 않습니다.".to_string());
    }

    // Save/update profile marker on BlueCloud
    let save_url = format!("{}/api/save", BLUECLOUD_WORKER_BASE);
    let profile_payload = serde_json::json!({
        "username": clean_user,
        "pin": clean_pin,
        "appId": "aieb_profile",
        "payload": {
            "displayName": clean_display,
            "updatedAt": now_ms(),
        }
    });
    let save_resp = client
        .post(&save_url)
        .json(&profile_payload)
        .send()
        .await
        .map_err(|e| format!("블루클라우드 프로필 저장 실패: {}", e))?;

    if !save_resp.status().is_success() {
        let code = save_resp.status();
        return Err(format!("블루클라우드 로그인 확인 실패 ({})", code));
    }

    let session = BlueCloudSession {
        username: clean_user,
        pin: clean_pin,
        display_name: clean_display,
        logged_in_at: now_ms(),
    };

    let path = session_file_path(&app)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(&session).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| format!("세션 저장 실패: {}", e))?;

    Ok(session)
}

#[tauri::command]
pub async fn bluecloud_get_session(app: AppHandle) -> Result<Option<BlueCloudSession>, String> {
    let path = session_file_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let session: BlueCloudSession = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(Some(session))
}

#[tauri::command]
pub async fn bluecloud_logout(app: AppHandle) -> Result<bool, String> {
    let path = session_file_path(&app)?;
    if path.exists() {
        std::fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(true)
}

fn ensure_contributor(contributors: &mut Vec<String>, author: &str) {
    let trimmed = author.trim();
    if !trimmed.is_empty() && !contributors.iter().any(|c| c == trimmed) {
        contributors.push(trimmed.to_string());
    }
}

/// Deterministic block-level CRDT merge (commutative, associative, idempotent).
/// Concurrent edits on different blocks preserve both authors' work; concurrent edits
/// on the same block resolve deterministically by (lamport_clock, updated_at, author).
pub fn merge_collab_states(local: &CollabBookState, remote: &CollabBookState) -> (CollabBookState, usize) {
    let mut block_map: BTreeMap<String, CollabBlock> = BTreeMap::new();
    for b in &local.blocks {
        block_map.insert(b.id.clone(), b.clone());
    }

    let mut merged_remote_blocks = 0usize;
    for rb in &remote.blocks {
        match block_map.get(&rb.id) {
            None => {
                block_map.insert(rb.id.clone(), rb.clone());
                merged_remote_blocks += 1;
            }
            Some(lb) => {
                let remote_wins = (rb.lamport_clock, rb.updated_at, &rb.author)
                    > (lb.lamport_clock, lb.updated_at, &lb.author);
                if remote_wins {
                    block_map.insert(rb.id.clone(), rb.clone());
                    merged_remote_blocks += 1;
                }
            }
        }
    }

    let mut blocks: Vec<CollabBlock> = block_map.into_values().collect();
    blocks.sort_by(|a, b| {
        a.order_key
            .partial_cmp(&b.order_key)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.id.cmp(&b.id))
    });

    // Union feedbacks by id; resolved flag uses OR / LWW
    let mut fb_map: BTreeMap<String, CollabFeedback> = BTreeMap::new();
    for f in &local.feedbacks {
        fb_map.insert(f.id.clone(), f.clone());
    }
    for rf in &remote.feedbacks {
        match fb_map.get(&rf.id) {
            None => {
                fb_map.insert(rf.id.clone(), rf.clone());
            }
            Some(lf) => {
                if rf.resolved && !lf.resolved {
                    fb_map.insert(rf.id.clone(), rf.clone());
                }
            }
        }
    }
    let mut feedbacks: Vec<CollabFeedback> = fb_map.into_values().collect();
    feedbacks.sort_by_key(|f| f.created_at);

    let mut contributors_set: HashSet<String> = HashSet::new();
    let mut contributors = Vec::new();
    for c in local.contributors.iter().chain(remote.contributors.iter()) {
        if contributors_set.insert(c.clone()) {
            contributors.push(c.clone());
        }
    }
    for b in &blocks {
        if contributors_set.insert(b.author.clone()) {
            contributors.push(b.author.clone());
        }
    }

    let title = if remote.lamport_clock > local.lamport_clock && !remote.title.trim().is_empty() {
        remote.title.clone()
    } else {
        local.title.clone()
    };

    let merged = CollabBookState {
        book_room_id: local.book_room_id.clone(),
        title,
        subtitle: if !local.subtitle.is_empty() {
            local.subtitle.clone()
        } else {
            remote.subtitle.clone()
        },
        lamport_clock: local.lamport_clock.max(remote.lamport_clock) + 1,
        blocks,
        feedbacks,
        contributors,
    };

    (merged, merged_remote_blocks)
}

/// Paginates a CollabBookState into realistic published book pages.
pub fn paginate_collab_book(state: &CollabBookState, chars_per_page: usize) -> PaginatedBook {
    let limit = chars_per_page.max(250);
    let mut pages: Vec<BookPage> = Vec::new();

    // Page 1: Book Title / Cover Page
    pages.push(BookPage {
        page_number: 1,
        chapter_title: state.title.clone(),
        blocks: vec![],
        char_count: state.title.chars().count(),
        word_count: state.title.split_whitespace().count(),
        is_cover: true,
        feedback_count: state
            .feedbacks
            .iter()
            .filter(|f| f.page_number == 1 && !f.resolved)
            .count(),
    });

    let active_blocks: Vec<&CollabBlock> = state
        .blocks
        .iter()
        .filter(|b| !b.deleted)
        .collect();

    let mut current_blocks: Vec<CollabBlock> = Vec::new();
    let mut current_chars = 0usize;
    let mut current_words = 0usize;
    let mut current_chapter = String::from("본문");

    for block in active_blocks {
        let trimmed = block.content.trim();
        let is_chapter_heading = trimmed.starts_with("# ") || trimmed.starts_with("## ");
        let block_chars = trimmed.chars().count().max(20);
        let block_words = trimmed.split_whitespace().count();

        if is_chapter_heading && !current_blocks.is_empty() {
            let page_num = pages.len() + 1;
            let fb_count = count_page_feedbacks(state, &current_blocks, page_num);
            pages.push(BookPage {
                page_number: page_num,
                chapter_title: current_chapter.clone(),
                blocks: std::mem::take(&mut current_blocks),
                char_count: current_chars,
                word_count: current_words,
                is_cover: false,
                feedback_count: fb_count,
            });
            current_chars = 0;
            current_words = 0;
        }

        if is_chapter_heading {
            current_chapter = trimmed.trim_start_matches('#').trim().to_string();
        }

        if !current_blocks.is_empty() && current_chars + block_chars > limit {
            let page_num = pages.len() + 1;
            let fb_count = count_page_feedbacks(state, &current_blocks, page_num);
            pages.push(BookPage {
                page_number: page_num,
                chapter_title: current_chapter.clone(),
                blocks: std::mem::take(&mut current_blocks),
                char_count: current_chars,
                word_count: current_words,
                is_cover: false,
                feedback_count: fb_count,
            });
            current_chars = 0;
            current_words = 0;
        }

        current_blocks.push((*block).clone());
        current_chars += block_chars;
        current_words += block_words;
    }

    if !current_blocks.is_empty() || pages.len() == 1 {
        let page_num = pages.len() + 1;
        let fb_count = count_page_feedbacks(state, &current_blocks, page_num);
        pages.push(BookPage {
            page_number: page_num,
            chapter_title: current_chapter,
            blocks: current_blocks,
            char_count: current_chars,
            word_count: current_words,
            is_cover: false,
            feedback_count: fb_count,
        });
    }

    PaginatedBook {
        total_pages: pages.len(),
        pages,
    }
}

fn count_page_feedbacks(
    state: &CollabBookState,
    blocks: &[CollabBlock],
    page_num: usize,
) -> usize {
    let block_ids: HashSet<&str> = blocks.iter().map(|b| b.id.as_str()).collect();
    state
        .feedbacks
        .iter()
        .filter(|f| !f.resolved && (block_ids.contains(f.block_id.as_str()) || f.page_number == page_num))
        .count()
}

#[tauri::command]
pub fn collab_init_from_markdown(
    room_id: String,
    title: String,
    markdown: String,
    author: String,
) -> Result<CollabBookState, String> {
    let clean_author = if author.trim().is_empty() {
        "작가".to_string()
    } else {
        author.trim().to_string()
    };
    let color = color_for_author(&clean_author);
    let ts = now_ms();

    let paragraphs: Vec<&str> = markdown
        .split("\n\n")
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();

    let mut blocks = Vec::new();
    if paragraphs.is_empty() {
        blocks.push(CollabBlock {
            id: format!("blk-1-{}", ts),
            order_key: 1000.0,
            content: "# 제1장\n\n이곳을 클릭해 책의 첫 문장을 작성해보세요.".to_string(),
            author: clean_author.clone(),
            author_color: color.clone(),
            lamport_clock: 1,
            updated_at: ts,
            deleted: false,
        });
    } else {
        for (idx, p) in paragraphs.iter().enumerate() {
            blocks.push(CollabBlock {
                id: format!("blk-{}-{}", idx + 1, ts),
                order_key: ((idx + 1) as f64) * 1000.0,
                content: (*p).to_string(),
                author: clean_author.clone(),
                author_color: color.clone(),
                lamport_clock: 1,
                updated_at: ts,
                deleted: false,
            });
        }
    }

    Ok(CollabBookState {
        book_room_id: room_id,
        title: if title.trim().is_empty() {
            "제목 없는 책".to_string()
        } else {
            title
        },
        subtitle: "공동 집필 원고".to_string(),
        lamport_clock: 1,
        blocks,
        feedbacks: vec![],
        contributors: vec![clean_author],
    })
}

#[tauri::command]
pub fn collab_edit_block(
    mut state: CollabBookState,
    block_id: String,
    new_content: String,
    author: String,
) -> Result<CollabBookState, String> {
    let ts = now_ms();
    state.lamport_clock += 1;
    let clock = state.lamport_clock;
    let clean_author = if author.trim().is_empty() {
        "작가".to_string()
    } else {
        author.trim().to_string()
    };
    ensure_contributor(&mut state.contributors, &clean_author);

    if let Some(block) = state.blocks.iter_mut().find(|b| b.id == block_id) {
        block.content = new_content;
        block.author = clean_author.clone();
        block.author_color = color_for_author(&clean_author);
        block.lamport_clock = clock;
        block.updated_at = ts;
        block.deleted = false;
    } else {
        return Err("수정할 블록을 찾을 수 없습니다.".to_string());
    }

    Ok(state)
}

#[tauri::command]
pub fn collab_insert_block(
    mut state: CollabBookState,
    after_block_id: Option<String>,
    content: String,
    author: String,
) -> Result<CollabBookState, String> {
    let ts = now_ms();
    state.lamport_clock += 1;
    let clock = state.lamport_clock;
    let clean_author = if author.trim().is_empty() {
        "작가".to_string()
    } else {
        author.trim().to_string()
    };
    ensure_contributor(&mut state.contributors, &clean_author);

    state.blocks.sort_by(|a, b| {
        a.order_key
            .partial_cmp(&b.order_key)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let order_key = if let Some(ref target_id) = after_block_id {
        if let Some(pos) = state.blocks.iter().position(|b| &b.id == target_id) {
            let cur = state.blocks[pos].order_key;
            if pos + 1 < state.blocks.len() {
                (cur + state.blocks[pos + 1].order_key) / 2.0
            } else {
                cur + 1000.0
            }
        } else {
            state.blocks.last().map(|b| b.order_key + 1000.0).unwrap_or(1000.0)
        }
    } else {
        state.blocks.last().map(|b| b.order_key + 1000.0).unwrap_or(1000.0)
    };

    state.blocks.push(CollabBlock {
        id: next_id("blk"),
        order_key,
        content,
        author: clean_author.clone(),
        author_color: color_for_author(&clean_author),
        lamport_clock: clock,
        updated_at: ts,
        deleted: false,
    });

    state.blocks.sort_by(|a, b| {
        a.order_key
            .partial_cmp(&b.order_key)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    Ok(state)
}

#[tauri::command]
pub fn collab_delete_block(
    mut state: CollabBookState,
    block_id: String,
    author: String,
) -> Result<CollabBookState, String> {
    let ts = now_ms();
    state.lamport_clock += 1;
    let clock = state.lamport_clock;
    if let Some(block) = state.blocks.iter_mut().find(|b| b.id == block_id) {
        block.deleted = true;
        block.author = author;
        block.lamport_clock = clock;
        block.updated_at = ts;
    }
    Ok(state)
}

#[tauri::command]
pub fn collab_add_feedback(
    mut state: CollabBookState,
    block_id: String,
    page_number: usize,
    tag: String,
    text: String,
    author: String,
) -> Result<CollabBookState, String> {
    let clean_text = text.trim().to_string();
    if clean_text.is_empty() {
        return Err("피드백 내용을 입력하세요.".to_string());
    }
    let clean_tag = if tag.trim().is_empty() {
        "#피드백".to_string()
    } else if tag.trim().starts_with('#') {
        tag.trim().to_string()
    } else {
        format!("#{}", tag.trim())
    };
    let clean_author = if author.trim().is_empty() {
        "작가".to_string()
    } else {
        author.trim().to_string()
    };
    ensure_contributor(&mut state.contributors, &clean_author);
    state.lamport_clock += 1;

    state.feedbacks.push(CollabFeedback {
        id: next_id("fb"),
        block_id,
        page_number,
        tag: clean_tag,
        text: clean_text,
        author: clean_author,
        created_at: now_ms(),
        resolved: false,
    });

    Ok(state)
}

#[tauri::command]
pub fn collab_toggle_feedback_resolved(
    mut state: CollabBookState,
    feedback_id: String,
) -> Result<CollabBookState, String> {
    if let Some(fb) = state.feedbacks.iter_mut().find(|f| f.id == feedback_id) {
        fb.resolved = !fb.resolved;
        state.lamport_clock += 1;
    }
    Ok(state)
}

#[tauri::command]
pub fn collab_paginate_book(
    state: CollabBookState,
    chars_per_page: Option<usize>,
) -> Result<PaginatedBook, String> {
    Ok(paginate_collab_book(&state, chars_per_page.unwrap_or(650)))
}

#[tauri::command]
pub fn collab_export_markdown(state: CollabBookState) -> Result<String, String> {
    let mut blocks: Vec<&CollabBlock> = state.blocks.iter().filter(|b| !b.deleted).collect();
    blocks.sort_by(|a, b| {
        a.order_key
            .partial_cmp(&b.order_key)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let joined = blocks
        .into_iter()
        .map(|b| b.content.trim())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n");
    Ok(joined)
}

/// Syncs the CollabBookState with BlueCloud Worker using Rust CRDT merge so
/// simultaneous edits by multiple authors on the same book never lose data.
#[tauri::command]
pub async fn collab_sync_bluecloud(
    app: AppHandle,
    state: CollabBookState,
    room_id: String,
    room_username: Option<String>,
    room_pin: Option<String>,
    chars_per_page: Option<usize>,
) -> Result<CollabSyncResult, String> {
    let session = bluecloud_get_session(app).await?;
    let (username, pin) = match (room_username, room_pin, session) {
        (Some(u), Some(p), _) if !u.trim().is_empty() && !p.trim().is_empty() => {
            (u.trim().to_string(), p.trim().to_string())
        }
        (_, _, Some(s)) => (s.username, s.pin),
        _ => {
            return Err(
                "블루클라우드 계정에 먼저 로그인하세요.".to_string(),
            )
        }
    };

    let clean_room = room_id.trim();
    if clean_room.is_empty() {
        return Err("공동 집필 방 코드(Room ID)를 입력하세요.".to_string());
    }
    let app_id = format!("aieb_collab_{}", clean_room);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    // 1. Pull remote state
    let get_url = format!("{}/api/get", BLUECLOUD_WORKER_BASE);
    let remote_resp = client
        .get(&get_url)
        .query(&[
            ("username", username.as_str()),
            ("pin", pin.as_str()),
            ("appId", app_id.as_str()),
        ])
        .send()
        .await
        .map_err(|e| format!("블루클라우드 동기화 조회 실패: {}", e))?;

    let mut local_state = state;
    local_state.book_room_id = clean_room.to_string();

    let (merged_state, merged_remote_blocks) = if remote_resp.status().is_success() {
        let json: serde_json::Value = remote_resp.json().await.unwrap_or_default();
        if let Some(payload) = json.get("payload") {
            if let Ok(remote_state) = serde_json::from_value::<CollabBookState>(payload.clone()) {
                merge_collab_states(&local_state, &remote_state)
            } else {
                (local_state, 0)
            }
        } else {
            (local_state, 0)
        }
    } else {
        (local_state, 0)
    };

    // 2. Push merged CRDT state back to BlueCloud
    let save_url = format!("{}/api/save", BLUECLOUD_WORKER_BASE);
    let save_body = serde_json::json!({
        "username": username,
        "pin": pin,
        "appId": app_id,
        "payload": merged_state,
    });
    let save_resp = client
        .post(&save_url)
        .json(&save_body)
        .send()
        .await
        .map_err(|e| format!("블루클라우드 저장 실패: {}", e))?;

    if !save_resp.status().is_success() {
        return Err(format!("블루클라우드 동기화 저장 오류 ({})", save_resp.status()));
    }

    let paginated = paginate_collab_book(&merged_state, chars_per_page.unwrap_or(650));

    Ok(CollabSyncResult {
        state: merged_state,
        paginated,
        synced_at: now_ms(),
        merged_remote_blocks,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedNoteEnvelope {
    pub share_code: String,
    pub room_id: String,
    pub room_pin: String,
    pub permission: String, // "read" | "write"
    pub owner: String,
    pub title: String,
    pub markdown: String,
    pub collab_state: CollabBookState,
    pub updated_at: u64,
}

pub fn parse_share_code(code: &str) -> Result<(String, String), String> {
    let trimmed = code.trim();
    if let Some(rest) = trimmed.strip_prefix("AIEB-SHARE:") {
        let mut parts = rest.splitn(2, ':');
        let room = parts.next().unwrap_or("").trim();
        let pin = parts.next().unwrap_or("").trim();
        if !room.is_empty() && !pin.is_empty() {
            return Ok((room.to_string(), pin.to_string()));
        }
    }
    if let Some(query) = trimmed.split("?").nth(1) {
        let mut room = String::new();
        let mut pin = String::new();
        for pair in query.split('&') {
            if let Some((k, v)) = pair.split_once('=') {
                if k == "room" {
                    room = v.trim().to_string();
                } else if k == "pin" {
                    pin = v.trim().to_string();
                }
            }
        }
        if !room.is_empty() && !pin.is_empty() {
            return Ok((room, pin));
        }
    }
    Err("유효한 공유 코드 형식이 아닙니다. (예: AIEB-SHARE:room_id:pin)".to_string())
}

pub fn enforce_shared_write_permission(permission: &str, wants_write: bool) -> Result<(), String> {
    if wants_write && permission != "write" {
        return Err("읽기 전용 권한으로 공유된 노트입니다. 작성자가 쓰기 권한을 부여해야 함께 수정할 수 있습니다.".to_string());
    }
    Ok(())
}

fn collab_state_to_markdown(state: &CollabBookState) -> String {
    let mut blocks: Vec<&CollabBlock> = state.blocks.iter().filter(|b| !b.deleted).collect();
    blocks.sort_by(|a, b| {
        a.order_key
            .partial_cmp(&b.order_key)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    blocks
        .into_iter()
        .map(|b| b.content.as_str())
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[tauri::command]
pub async fn collab_create_shared_note_invite(
    title: String,
    markdown: String,
    permission: String,
    owner_name: Option<String>,
) -> Result<SharedNoteEnvelope, String> {
    let clean_perm = if permission.trim().eq_ignore_ascii_case("write") {
        "write".to_string()
    } else {
        "read".to_string()
    };
    let owner = owner_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Owner".to_string());
    let ts = now_ms();
    let room_id = format!("n{:x}", ts);
    let room_pin = format!("{:04}", (ts % 9000) + 1000);
    let share_code = format!("AIEB-SHARE:{}:{}", room_id, room_pin);

    let collab_state = collab_init_from_markdown(
        room_id.clone(),
        title.clone(),
        markdown.clone(),
        owner.clone(),
    )?;

    let envelope = SharedNoteEnvelope {
        share_code,
        room_id: room_id.clone(),
        room_pin: room_pin.clone(),
        permission: clean_perm,
        owner,
        title,
        markdown,
        collab_state,
        updated_at: ts,
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let room_user = format!("aieb_room_{}", room_id);
    let save_url = format!("{}/api/save", BLUECLOUD_WORKER_BASE);
    let resp = client
        .post(&save_url)
        .json(&serde_json::json!({
            "username": room_user,
            "pin": room_pin,
            "appId": "aieb_shared_note_v1",
            "payload": envelope,
        }))
        .send()
        .await
        .map_err(|e| format!("공유 노트 업로드 실패: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("공유 노트 저장 오류 ({})", resp.status()));
    }

    Ok(envelope)
}

#[tauri::command]
pub async fn collab_join_shared_note(
    share_code: String,
    display_name: Option<String>,
) -> Result<SharedNoteEnvelope, String> {
    let (room_id, room_pin) = parse_share_code(&share_code)?;
    let room_user = format!("aieb_room_{}", room_id);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let get_url = format!("{}/api/get", BLUECLOUD_WORKER_BASE);
    let resp = client
        .get(&get_url)
        .query(&[
            ("username", room_user.as_str()),
            ("pin", room_pin.as_str()),
            ("appId", "aieb_shared_note_v1"),
        ])
        .send()
        .await
        .map_err(|e| format!("공유 노트 조회 실패: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("공유 노트를 찾을 수 없거나 코드가 올바르지 않습니다 ({})", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| format!("JSON 파싱 오류: {e}"))?;
    let payload = json
        .get("payload")
        .ok_or_else(|| "공유 노트 데이터가 비어 있습니다.".to_string())?;
    let mut envelope: SharedNoteEnvelope =
        serde_json::from_value(payload.clone()).map_err(|e| format!("공유 노트 형식 오류: {e}"))?;

    if let Some(name) = display_name.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        if envelope.permission == "write" && !envelope.collab_state.contributors.contains(&name) {
            envelope.collab_state.contributors.push(name);
        }
    }
    Ok(envelope)
}

#[tauri::command]
pub async fn collab_sync_shared_note(
    share_code: String,
    local_title: String,
    local_markdown: String,
    display_name: Option<String>,
    push_edits: bool,
) -> Result<SharedNoteEnvelope, String> {
    let (room_id, room_pin) = parse_share_code(&share_code)?;
    let room_user = format!("aieb_room_{}", room_id);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let get_url = format!("{}/api/get", BLUECLOUD_WORKER_BASE);
    let resp = client
        .get(&get_url)
        .query(&[
            ("username", room_user.as_str()),
            ("pin", room_pin.as_str()),
            ("appId", "aieb_shared_note_v1"),
        ])
        .send()
        .await
        .map_err(|e| format!("공유 노트 조회 실패: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("공유 노트 동기화 조회 오류 ({})", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| format!("JSON 파싱 오류: {e}"))?;
    let payload = json
        .get("payload")
        .ok_or_else(|| "공유 노트 데이터가 비어 있습니다.".to_string())?;
    let mut remote: SharedNoteEnvelope =
        serde_json::from_value(payload.clone()).map_err(|e| format!("공유 노트 형식 오류: {e}"))?;

    enforce_shared_write_permission(&remote.permission, push_edits)?;

    if !push_edits {
        return Ok(remote);
    }

    let author = display_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Co-Author".to_string());

    let local_state = collab_init_from_markdown(
        room_id.clone(),
        local_title.clone(),
        local_markdown.clone(),
        author.clone(),
    )?;

    let (mut merged_state, _) = merge_collab_states(&local_state, &remote.collab_state);
    if !merged_state.contributors.contains(&author) {
        merged_state.contributors.push(author);
    }

    // If local_markdown was edited directly by this writer, preserve latest markdown when blocks match
    let merged_md = if local_markdown.trim() != remote.markdown.trim() {
        local_markdown
    } else {
        collab_state_to_markdown(&merged_state)
    };

    remote.title = if local_title.trim().is_empty() { remote.title } else { local_title };
    remote.markdown = merged_md;
    remote.collab_state = merged_state;
    remote.updated_at = now_ms();

    let save_url = format!("{}/api/save", BLUECLOUD_WORKER_BASE);
    let save_resp = client
        .post(&save_url)
        .json(&serde_json::json!({
            "username": room_user,
            "pin": room_pin,
            "appId": "aieb_shared_note_v1",
            "payload": remote,
        }))
        .send()
        .await
        .map_err(|e| format!("공유 노트 저장 실패: {e}"))?;

    if !save_resp.status().is_success() {
        return Err(format!("공유 노트 저장 오류 ({})", save_resp.status()));
    }

    Ok(remote)
}

#[tauri::command]
pub async fn collab_update_shared_permission(
    share_code: String,
    new_permission: String,
) -> Result<SharedNoteEnvelope, String> {
    let clean_perm = if new_permission.trim().eq_ignore_ascii_case("write") {
        "write".to_string()
    } else {
        "read".to_string()
    };
    let mut env = collab_join_shared_note(share_code, None).await?;
    env.permission = clean_perm;
    env.updated_at = now_ms();

    let room_user = format!("aieb_room_{}", env.room_id);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;
    let save_url = format!("{}/api/save", BLUECLOUD_WORKER_BASE);
    let save_resp = client
        .post(&save_url)
        .json(&serde_json::json!({
            "username": room_user,
            "pin": env.room_pin,
            "appId": "aieb_shared_note_v1",
            "payload": env,
        }))
        .send()
        .await
        .map_err(|e| format!("권한 변경 저장 실패: {e}"))?;

    if !save_resp.status().is_success() {
        return Err(format!("권한 변경 저장 오류 ({})", save_resp.status()));
    }
    Ok(env)
}

pub fn is_developer_bluecloud_username(username: &str) -> bool {
    matches!(
        username.trim().to_ascii_lowercase().as_str(),
        "rogan2534" | "delight0517"
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueCloudPushReleaseResult {
    pub ok: bool,
    pub version: String,
    pub tag: String,
    pub release_url: String,
    pub output: String,
}

fn find_aieb_repo_root() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        let mut cur = exe.parent().map(|p| p.to_path_buf());
        for _ in 0..8 {
            if let Some(dir) = cur {
                candidates.push(dir.clone());
                cur = dir.parent().map(|p| p.to_path_buf());
            } else {
                break;
            }
        }
    }
    if let Some(home) = std::env::var_os("USERPROFILE") {
        candidates.push(PathBuf::from(home).join("Desktop").join("app dev").join("ai-educational-book"));
    }
    candidates.into_iter().find(|dir| {
        dir.join("Release-Windows.ps1").is_file()
            && dir.join("Install-Windows.ps1").is_file()
            && dir.join("Uninstall-Windows.ps1").is_file()
    })
}

#[tauri::command]
pub async fn bluecloud_push_github_release(
    app: AppHandle,
    bump_patch: Option<bool>,
) -> Result<BlueCloudPushReleaseResult, String> {
    let session = bluecloud_get_session(app)
        .await?
        .ok_or_else(|| "블루클라우드 계정에 먼저 로그인하세요.".to_string())?;
    if !is_developer_bluecloud_username(&session.username) {
        return Err(format!(
            "개발자 블루클라우드 계정(@rogan2534 / @delight0517)만 GitHub 출시(Push Now)를 실행할 수 있습니다. (현재: @{})",
            session.username
        ));
    }

    let repo_root = find_aieb_repo_root().ok_or_else(|| {
        "Release-Windows.ps1 및 Install-Windows.ps1 / Uninstall-Windows.ps1이 있는 AIEB 저장소 루트를 찾지 못했습니다.".to_string()
    })?;
    let script_path = repo_root.join("Release-Windows.ps1");
    let pkg_path = repo_root
        .join("apps")
        .join("ai-educational-book-unified")
        .join("apps")
        .join("readest-app")
        .join("package.json");
    let do_bump = bump_patch.unwrap_or(true);

    let output = tauri::async_runtime::spawn_blocking(move || -> Result<(String, String), String> {
        let mut args = vec![
            "-NoProfile".to_string(),
            "-ExecutionPolicy".to_string(),
            "Bypass".to_string(),
            "-File".to_string(),
            script_path.to_string_lossy().to_string(),
            "-SkipBuild".to_string(),
            "-PublishGitHub".to_string(),
            "-AllowDirty".to_string(),
        ];
        if do_bump {
            args.push("-BumpPatch".to_string());
        }
        let out = std::process::Command::new("pwsh")
            .args(&args)
            .current_dir(&repo_root)
            .output()
            .or_else(|_| {
                std::process::Command::new("powershell")
                    .args(&args)
                    .current_dir(&repo_root)
                    .output()
            })
            .map_err(|e| format!("Release-Windows.ps1 실행 실패: {}", e))?;

        let stdout = String::from_utf8_lossy(&out.stdout).to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).to_string();
        if !out.status.success() {
            return Err(format!(
                "GitHub 출시 스크립트 실패 (exit {:?}):\n{}\n{}",
                out.status.code(),
                stdout.trim(),
                stderr.trim()
            ));
        }

        let version = std::fs::read_to_string(&pkg_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|v| v.get("version").and_then(|s| s.as_str()).map(|s| s.to_string()))
            .unwrap_or_else(|| "latest".to_string());

        Ok((version, stdout.trim().to_string()))
    })
    .await
    .map_err(|e| format!("Release task join error: {}", e))??;

    let (version, stdout) = output;
    let tag = format!("unified-{}", version);
    let release_url = format!(
        "https://github.com/delight0517/ai-educational-book/releases/tag/{}",
        tag
    );

    Ok(BlueCloudPushReleaseResult {
        ok: true,
        version,
        tag,
        release_url,
        output: stdout,
    })
}

// ---------------------------------------------------------------------------
// BlueCloud note sync (reading notes / highlights / bookmarks)
// ---------------------------------------------------------------------------

const NOTES_SYNC_APP_ID: &str = "aieb_notes_v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueCloudNotesSyncResult {
    pub notes: Vec<serde_json::Value>,
    pub pulled_from_remote: usize,
    pub pushed_to_remote: usize,
    pub total: usize,
    pub synced_at: u64,
}

fn note_key(note: &serde_json::Value) -> Option<String> {
    let id = note.get("id")?.as_str()?;
    let book = note
        .get("bookHash")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    if id.is_empty() || book.is_empty() {
        return None;
    }
    Some(format!("{}|{}", book, id))
}

/// Latest change of a note: the later of its last edit and its deletion.
fn note_latest_change(note: &serde_json::Value) -> u64 {
    let updated = note.get("updatedAt").and_then(|v| v.as_u64()).unwrap_or(0);
    let deleted = note.get("deletedAt").and_then(|v| v.as_u64()).unwrap_or(0);
    updated.max(deleted)
}

fn note_is_deleted(note: &serde_json::Value) -> bool {
    note.get("deletedAt").and_then(|v| v.as_u64()).unwrap_or(0) > 0
}

/// Merge two note sets. The latest change wins per `bookHash|id`; on a tie a
/// tombstone beats a live note (same rule as the app's `incomingNoteWins`).
/// Returns (merged notes sorted by key, count taken from remote, count where
/// local won or was new to the remote).
pub fn merge_note_sets(
    local: &[serde_json::Value],
    remote: &[serde_json::Value],
) -> (Vec<serde_json::Value>, usize, usize) {
    let mut merged: BTreeMap<String, serde_json::Value> = BTreeMap::new();
    let mut from_remote: HashSet<String> = HashSet::new();
    for n in local {
        if let Some(k) = note_key(n) {
            merged.insert(k, n.clone());
        }
    }
    let mut remote_keys: HashSet<String> = HashSet::new();
    for r in remote {
        let Some(k) = note_key(r) else { continue };
        remote_keys.insert(k.clone());
        match merged.get(&k) {
            None => {
                merged.insert(k.clone(), r.clone());
                from_remote.insert(k);
            }
            Some(existing) => {
                let (le, lr) = (note_latest_change(existing), note_latest_change(r));
                let remote_wins =
                    lr > le || (lr == le && note_is_deleted(r) && !note_is_deleted(existing));
                if remote_wins {
                    merged.insert(k.clone(), r.clone());
                    from_remote.insert(k);
                }
            }
        }
    }
    let pushed = merged
        .keys()
        .filter(|k| !from_remote.contains(*k))
        .filter(|k| {
            // Counts only what the remote does not already hold identically.
            !remote_keys.contains(*k)
                || remote
                    .iter()
                    .find(|r| note_key(r).as_deref() == Some(k.as_str()))
                    .map(|r| note_latest_change(r) != note_latest_change(&merged[*k]))
                    .unwrap_or(true)
        })
        .count();
    (merged.into_values().collect(), from_remote.len(), pushed)
}

/// Two-way sync of all reading notes with the user's BlueCloud account.
/// Needs a BlueCloud login (settings → BlueCloud account). Notes must carry
/// `bookHash`; the notes of every book live in one document keyed by
/// `bookHash|noteId`.
#[tauri::command]
pub async fn bluecloud_notes_sync(
    app: AppHandle,
    notes: Vec<serde_json::Value>,
) -> Result<BlueCloudNotesSyncResult, String> {
    let session = bluecloud_get_session(app)
        .await?
        .ok_or_else(|| "블루클라우드에 먼저 로그인하세요.".to_string())?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    let get_url = format!("{}/api/get", BLUECLOUD_WORKER_BASE);
    let resp = client
        .get(&get_url)
        .query(&[
            ("username", session.username.as_str()),
            ("pin", session.pin.as_str()),
            ("appId", NOTES_SYNC_APP_ID),
        ])
        .send()
        .await
        .map_err(|e| format!("블루클라우드 노트 조회 실패: {}", e))?;
    let status = resp.status();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err("블루클라우드 PIN이 올바르지 않습니다. 다시 로그인하세요.".to_string());
    }
    let remote_notes: Vec<serde_json::Value> = if status.is_success() {
        let json: serde_json::Value = resp.json().await.unwrap_or_default();
        json.get("payload")
            .and_then(|p| p.get("notes"))
            .and_then(|n| n.as_array())
            .cloned()
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    let (merged, pulled, pushed) = merge_note_sets(&notes, &remote_notes);

    let save_url = format!("{}/api/save", BLUECLOUD_WORKER_BASE);
    let body = serde_json::json!({
        "username": session.username,
        "pin": session.pin,
        "appId": NOTES_SYNC_APP_ID,
        "payload": { "notes": merged, "updatedAt": now_ms() },
    });
    let save = client
        .post(&save_url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("블루클라우드 노트 저장 실패: {}", e))?;
    if !save.status().is_success() {
        return Err(format!("블루클라우드 노트 저장 오류 ({})", save.status()));
    }

    let total = merged.len();
    Ok(BlueCloudNotesSyncResult {
        notes: merged,
        pulled_from_remote: pulled,
        pushed_to_remote: pushed,
        total,
        synced_at: now_ms(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(book: &str, id: &str, updated: u64, deleted: Option<u64>, text: &str) -> serde_json::Value {
        let mut v = serde_json::json!({
            "bookHash": book, "id": id, "type": "annotation",
            "cfi": "c", "note": text, "createdAt": 1, "updatedAt": updated
        });
        if let Some(d) = deleted {
            v["deletedAt"] = serde_json::json!(d);
        }
        v
    }

    #[test]
    fn notes_merge_unions_and_latest_change_wins() {
        let local = vec![note("b1", "n1", 100, None, "local-new"), note("b1", "n2", 50, None, "only-local")];
        let remote = vec![note("b1", "n1", 90, None, "remote-old"), note("b2", "n9", 10, None, "only-remote")];
        let (m, pulled, _pushed) = merge_note_sets(&local, &remote);
        assert_eq!(m.len(), 3);
        let n1 = m.iter().find(|n| n["id"] == "n1").unwrap();
        assert_eq!(n1["note"], "local-new");
        assert_eq!(pulled, 1); // only-remote
    }

    #[test]
    fn notes_merge_remote_edit_beats_older_local() {
        let (m, pulled, _) = merge_note_sets(
            &[note("b1", "n1", 10, None, "old")],
            &[note("b1", "n1", 20, None, "newer-remote")],
        );
        assert_eq!(m[0]["note"], "newer-remote");
        assert_eq!(pulled, 1);
    }

    #[test]
    fn notes_merge_tombstone_wins_on_tie_and_newer_delete_sticks() {
        let (m, _, _) = merge_note_sets(
            &[note("b1", "n1", 10, None, "live")],
            &[note("b1", "n1", 5, Some(10), "gone")],
        );
        assert!(m[0]["deletedAt"].as_u64().unwrap() > 0);
        // an edit after the deletion revives it
        let (m2, _, _) = merge_note_sets(
            &[note("b1", "n1", 30, None, "revived")],
            &[note("b1", "n1", 5, Some(10), "gone")],
        );
        assert!(m2[0].get("deletedAt").is_none());
    }

    #[test]
    fn notes_without_book_hash_or_id_are_ignored() {
        let bad = serde_json::json!({"id": "x", "updatedAt": 1});
        let (m, _, _) = merge_note_sets(&[bad], &[]);
        assert!(m.is_empty());
    }

    #[test]
    fn crdt_merge_preserves_concurrent_edits_on_different_blocks() {
        let s1 = CollabBookState {
            book_room_id: "room-1".into(),
            title: "테스트 책".into(),
            subtitle: "".into(),
            lamport_clock: 2,
            blocks: vec![
                CollabBlock {
                    id: "b1".into(),
                    order_key: 1000.0,
                    content: "작가 A가 수정한 1문단".into(),
                    author: "authorA".into(),
                    author_color: "#d4884e".into(),
                    lamport_clock: 2,
                    updated_at: 200,
                    deleted: false,
                },
                CollabBlock {
                    id: "b2".into(),
                    order_key: 2000.0,
                    content: "초기 2문단".into(),
                    author: "authorA".into(),
                    author_color: "#d4884e".into(),
                    lamport_clock: 1,
                    updated_at: 100,
                    deleted: false,
                },
            ],
            feedbacks: vec![],
            contributors: vec!["authorA".into()],
        };

        let s2 = CollabBookState {
            book_room_id: "room-1".into(),
            title: "테스트 책".into(),
            subtitle: "".into(),
            lamport_clock: 2,
            blocks: vec![
                CollabBlock {
                    id: "b1".into(),
                    order_key: 1000.0,
                    content: "초기 1문단".into(),
                    author: "authorA".into(),
                    author_color: "#d4884e".into(),
                    lamport_clock: 1,
                    updated_at: 100,
                    deleted: false,
                },
                CollabBlock {
                    id: "b2".into(),
                    order_key: 2000.0,
                    content: "작가 B가 동시에 수정한 2문단".into(),
                    author: "authorB".into(),
                    author_color: "#3b82f6".into(),
                    lamport_clock: 2,
                    updated_at: 210,
                    deleted: false,
                },
            ],
            feedbacks: vec![],
            contributors: vec!["authorB".into()],
        };

        let (merged, _) = merge_collab_states(&s1, &s2);
        assert_eq!(merged.blocks[0].content, "작가 A가 수정한 1문단");
        assert_eq!(merged.blocks[1].content, "작가 B가 동시에 수정한 2문단");
        assert_eq!(merged.contributors.len(), 2);
    }

    #[test]
    fn paginate_creates_cover_and_content_pages() {
        let state = collab_init_from_markdown(
            "r1".into(),
            "우리의 책".into(),
            "# 제1장\n\n첫 번째 문단입니다.\n\n두 번째 문단입니다.".into(),
            "작가A".into(),
        )
        .unwrap();
        let paginated = paginate_collab_book(&state, 50);
        assert!(paginated.total_pages >= 2);
        assert!(paginated.pages[0].is_cover);
    }

    #[test]
    fn shared_note_code_and_permission_enforcement() {
        let (room, pin) = parse_share_code("AIEB-SHARE:n123abc:4829").unwrap();
        assert_eq!(room, "n123abc");
        assert_eq!(pin, "4829");

        assert!(enforce_shared_write_permission("read", false).is_ok());
        assert!(enforce_shared_write_permission("read", true).is_err());
        assert!(enforce_shared_write_permission("write", true).is_ok());
        assert!(is_developer_bluecloud_username("rogan2534"));
        assert!(is_developer_bluecloud_username("delight0517"));
        assert!(!is_developer_bluecloud_username("guest_writer"));
    }
}

#[tauri::command]
pub async fn aieb_append_developer_todo(
    username: String,
    error_summary: String,
    context: Option<String>,
) -> Result<String, String> {
    if !is_developer_bluecloud_username(&username) {
        return Err("개발자 BlueCloud 계정만 TODO.md에 직접 등록할 수 있습니다.".to_string());
    }
    let clean_summary = error_summary.replace('\r', " ").replace('\n', " ").trim().to_string();
    if clean_summary.is_empty() {
        return Err("등록할 피드백 내용이 비어 있습니다.".to_string());
    }
    let repo_todo = PathBuf::from(r"C:\Users\delig\Desktop\app dev\ai-educational-book\TODO.md");
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let ctx = context.unwrap_or_default().replace('\r', " ").replace('\n', " ").trim().to_string();
    let entry = if ctx.is_empty() {
        format!("\n- [ ] [AIEB Feedback unix:{ts} · @{username}] {clean_summary}\n")
    } else {
        format!("\n- [ ] [AIEB Feedback unix:{ts} · @{username}] {clean_summary} (context: {ctx})\n")
    };
    let mut existing = std::fs::read_to_string(&repo_todo).unwrap_or_else(|_| "# AIEB TODO\n".to_string());
    existing.push_str(&entry);
    std::fs::write(&repo_todo, existing).map_err(|e| format!("TODO.md 기록 실패: {e}"))?;
    Ok(repo_todo.to_string_lossy().to_string())
}
