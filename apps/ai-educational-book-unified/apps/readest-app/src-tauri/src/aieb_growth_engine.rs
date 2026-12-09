use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{command, AppHandle, Manager};

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn growth_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
    let dir = base.join("aieb_studio");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create aieb_studio dir: {e}"))?;
    Ok(dir.join("growth_skill_tree_db.json"))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GrowthChecklistItem {
    pub id: String,
    pub label: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkillNode {
    pub id: String,
    pub name: String,
    pub category: String,
    pub folder_tag: String,
    pub keywords: Vec<String>,
    pub target_hours: f64,
    pub logged_hours: f64,
    pub reading_sessions: u32,
    pub writing_sessions: u32,
    pub quiz_correct: u32,
    pub quiz_total: u32,
    pub tree_stage: u8,
    pub problem_goal: String,
    pub checklist: Vec<GrowthChecklistItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelahSermonEntry {
    pub id: String,
    pub title: String,
    pub source_path: String,
    pub transcript: String,
    pub recorded_unix: u64,
    pub last_quizzed_unix: u64,
    pub key_takeaways: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResearcherProfile {
    pub id: String,
    pub name: String,
    pub modality: String,
    pub modality_label: String,
    pub passion_score: f64,
    pub speakable_accuracy: f64,
    pub trials: u32,
    pub negative_hits: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CouncilResearcherVote {
    pub researcher_id: String,
    pub researcher_name: String,
    pub modality: String,
    pub score: f64,
    pub rationale: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CouncilMeetingRecord {
    pub timestamp_unix: u64,
    pub trigger_reason: String,
    pub previous_modality: String,
    pub chosen_modality: String,
    pub summary: String,
    #[serde(default)]
    pub votes: Vec<CouncilResearcherVote>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GrowthDatabase {
    pub skills: Vec<SkillNode>,
    pub active_skill_id: Option<String>,
    pub sermons: Vec<SelahSermonEntry>,
    pub researchers: Vec<ResearcherProfile>,
    pub active_modality: String,
    pub council_logs: Vec<CouncilMeetingRecord>,
    pub recall_exclude_older_than_days: u64,
    pub forest_quests_completed: u32,
}

impl Default for GrowthDatabase {
    fn default() -> Self {
        let starter_skill = SkillNode {
            id: "skill_relationship_speech".to_string(),
            name: "관계와 말의 온도 (1만 시간)".to_string(),
            category: "대인관계 · 대화법".to_string(),
            folder_tag: "서재/관계_말의중요성".to_string(),
            keywords: vec![
                "관계".to_string(),
                "여자친구".to_string(),
                "대화".to_string(),
                "말".to_string(),
                "경청".to_string(),
                "감정".to_string(),
                "싸움".to_string(),
                "공감".to_string(),
            ],
            target_hours: 10000.0,
            logged_hours: 1.5,
            reading_sessions: 1,
            writing_sessions: 1,
            quiz_correct: 2,
            quiz_total: 3,
            tree_stage: 1,
            problem_goal: "다툼을 줄이고 상대의 감정을 먼저 읽으며 따뜻하게 말하는 습관 완성".to_string(),
            checklist: vec![
                GrowthChecklistItem {
                    id: "chk_1".to_string(),
                    label: "밀리의 서재에서 대화/경청 관련 챕터 15분 읽기".to_string(),
                    done: false,
                },
                GrowthChecklistItem {
                    id: "chk_2".to_string(),
                    label: "오늘 감정이 올라온 순간과 내가 쓸 수 있었던 부드러운 말 1문장 기록".to_string(),
                    done: false,
                },
                GrowthChecklistItem {
                    id: "chk_3".to_string(),
                    label: "AI 성장 가이드와 실전 말하기 퀴즈 1회 통과".to_string(),
                    done: false,
                },
            ],
        };

        let selah_skill = SkillNode {
            id: "skill_selah_sermon".to_string(),
            name: "Selah 설교 묵상 & 주중 실천".to_string(),
            category: "영성 · 삶 적용".to_string(),
            folder_tag: "Selah/설교노트".to_string(),
            keywords: vec![
                "설교".to_string(),
                "셀라".to_string(),
                "selah".to_string(),
                "은혜".to_string(),
                "묵상".to_string(),
                "사랑".to_string(),
                "용서".to_string(),
            ],
            target_hours: 10000.0,
            logged_hours: 0.5,
            reading_sessions: 1,
            writing_sessions: 0,
            quiz_correct: 1,
            quiz_total: 1,
            tree_stage: 1,
            problem_goal: "주일 설교를 주중(수/목)까지 기억하고 말과 행동으로 살아내기".to_string(),
            checklist: vec![
                GrowthChecklistItem {
                    id: "selah_chk_1".to_string(),
                    label: "Selah 설교 녹음/노트 텍스트 변환 확인".to_string(),
                    done: false,
                },
                GrowthChecklistItem {
                    id: "selah_chk_2".to_string(),
                    label: "주중 리마인더 퀴즈로 핵심 메시지 입 밖으로 말해보기".to_string(),
                    done: false,
                },
            ],
        };

        let researchers = vec![
            ResearcherProfile {
                id: "res_visual".to_string(),
                name: "닥터 비주얼 (이미지·도식 연구원)".to_string(),
                modality: "visual_diagram".to_string(),
                modality_label: "이미지로 보여주기 · 상황 도식화".to_string(),
                passion_score: 0.82,
                speakable_accuracy: 0.80,
                trials: 3,
                negative_hits: 0,
            },
            ResearcherProfile {
                id: "res_roleplay".to_string(),
                name: "코치 롤플레이 (실전 대화 연구원)".to_string(),
                modality: "real_life_roleplay".to_string(),
                modality_label: "실전 말하기 롤플레이 · 입으로 꺼내기".to_string(),
                passion_score: 0.86,
                speakable_accuracy: 0.85,
                trials: 4,
                negative_hits: 0,
            },
            ResearcherProfile {
                id: "res_socratic".to_string(),
                name: "교수 소크라테스 (질문·성찰 연구원)".to_string(),
                modality: "socratic_dialogue".to_string(),
                modality_label: "핵심 질문 · 1:1 문답".to_string(),
                passion_score: 0.78,
                speakable_accuracy: 0.76,
                trials: 3,
                negative_hits: 0,
            },
            ResearcherProfile {
                id: "res_story".to_string(),
                name: "작가 메타포 (비유·스토리 연구원)".to_string(),
                modality: "story_metaphor".to_string(),
                modality_label: "짧은 비유 · 감성 스토리텔링".to_string(),
                passion_score: 0.75,
                speakable_accuracy: 0.74,
                trials: 2,
                negative_hits: 0,
            },
        ];

        Self {
            skills: vec![starter_skill, selah_skill],
            active_skill_id: Some("skill_relationship_speech".to_string()),
            sermons: Vec::new(),
            researchers,
            active_modality: "real_life_roleplay".to_string(),
            council_logs: Vec::new(),
            recall_exclude_older_than_days: 45,
            forest_quests_completed: 0,
        }
    }
}

fn load_growth_db_from_path(path: &Path) -> Result<GrowthDatabase, String> {
    if !path.exists() {
        let db = GrowthDatabase::default();
        save_growth_db_to_path(path, &db)?;
        return Ok(db);
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("Failed to read growth DB: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse growth DB: {e}"))
}

fn save_growth_db_to_path(path: &Path, db: &GrowthDatabase) -> Result<(), String> {
    let json =
        serde_json::to_string_pretty(db).map_err(|e| format!("Failed to serialize growth DB: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write growth DB: {e}"))
}

pub fn compute_tree_stage(logged_hours: f64) -> u8 {
    if logged_hours >= 100.0 {
        5
    } else if logged_hours >= 25.0 {
        4
    } else if logged_hours >= 8.0 {
        3
    } else if logged_hours >= 2.0 {
        2
    } else {
        1
    }
}

pub fn detect_matching_skill<'a>(
    skills: &'a mut [SkillNode],
    text: &str,
    folder_hint: Option<&str>,
) -> Option<&'a mut SkillNode> {
    let lower_text = text.to_lowercase();
    let lower_folder = folder_hint.unwrap_or("").to_lowercase();
    let mut best_idx: Option<usize> = None;
    let mut best_score = 0usize;

    for (idx, skill) in skills.iter().enumerate() {
        let mut score = 0usize;
        if !lower_folder.is_empty() && skill.folder_tag.to_lowercase().contains(&lower_folder) {
            score += 3;
        }
        for kw in &skill.keywords {
            if !kw.trim().is_empty() && lower_text.contains(&kw.to_lowercase()) {
                score += 2;
            }
        }
        if score > best_score {
            best_score = score;
            best_idx = Some(idx);
        }
    }
    best_idx.map(|i| &mut skills[i])
}

fn researcher_feedback_signal(modality: &str, feedback: &str) -> (f64, String) {
    let lower = feedback.to_lowercase();
    let (label, keywords): (&str, &[&str]) = match modality {
        "visual_diagram" => ("시각 자료", &["이미지", "그림", "도식", "시각", "보여", "그래프"]),
        "real_life_roleplay" => ("실전 연습", &["말하기", "입으로", "실전", "연습", "역할", "대화"]),
        "socratic_dialogue" => ("질문·성찰", &["질문", "이해", "개념", "설명", "왜"]),
        "story_metaphor" => ("사례·비유", &["지루", "흥미", "비유", "사례", "이야기", "몰입"]),
        _ => ("일반 학습", &[]),
    };
    let matched: Vec<&str> = keywords.iter().copied().filter(|word| lower.contains(word)).collect();
    let bonus = ((matched.len() as f64) * 0.12).min(0.36);
    let rationale = if matched.is_empty() {
        format!("{label}: 직접 일치하는 피드백 표현이 없어 기존 학습 반응 지표로 평가했습니다.")
    } else {
        format!("{label}: 피드백 표현 {}개({})를 반영했습니다.", matched.len(), matched.join(", "))
    };
    (bonus, rationale)
}

pub fn run_researcher_council(
    db: &mut GrowthDatabase,
    trigger_reason: &str,
    is_negative: bool,
    passion_rating: f64,
    speakable_ok: bool,
) -> Option<CouncilMeetingRecord> {
    let prev = db.active_modality.clone();
    if let Some(current) = db
        .researchers
        .iter_mut()
        .find(|r| r.modality == db.active_modality)
    {
        current.trials += 1;
        let p = passion_rating.clamp(0.0, 1.0);
        current.passion_score = (current.passion_score * 0.7) + (p * 0.3);
        let acc = if speakable_ok { 1.0 } else { 0.2 };
        current.speakable_accuracy = (current.speakable_accuracy * 0.7) + (acc * 0.3);
        if is_negative {
            current.negative_hits += 1;
            current.passion_score = (current.passion_score - 0.15).max(0.1);
        }
    }

    if !is_negative && passion_rating >= 0.6 {
        return None;
    }

    // Each modality specialist casts a deterministic vote from the feedback language
    // and the persisted learner-response scores; the previous failed route cannot win.
    let mut votes: Vec<CouncilResearcherVote> = db
        .researchers
        .iter()
        .map(|researcher| {
            let (feedback_bonus, signal_reason) =
                researcher_feedback_signal(&researcher.modality, trigger_reason);
            let score = (researcher.passion_score * 0.55)
                + (researcher.speakable_accuracy * 0.45)
                - (researcher.negative_hits as f64 * 0.08)
                + feedback_bonus;
            CouncilResearcherVote {
                researcher_id: researcher.id.clone(),
                researcher_name: researcher.name.clone(),
                modality: researcher.modality.clone(),
                score,
                rationale: format!(
                    "{signal_reason} 현재 열정 {:.0}%, 말하기 정교도 {:.0}%를 함께 평가했습니다.",
                    researcher.passion_score * 100.0,
                    researcher.speakable_accuracy * 100.0,
                ),
            }
        })
        .collect();
    votes.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let best_modality = votes
        .iter()
        .find(|vote| vote.modality != prev)
        .map(|vote| vote.modality.clone())
        .unwrap_or_else(|| prev.clone());

    db.active_modality = best_modality.clone();
    let chosen_label = db
        .researchers
        .iter()
        .find(|r| r.modality == best_modality)
        .map(|r| r.modality_label.clone())
        .unwrap_or_else(|| best_modality.clone());

    let record = CouncilMeetingRecord {
        timestamp_unix: now_unix(),
        trigger_reason: trigger_reason.to_string(),
        previous_modality: prev.clone(),
        chosen_modality: best_modality.clone(),
        summary: format!(
            "변곡점 감지({trigger_reason}) → 개인 연구원 모의 투표 결과 '{prev}'에서 '{chosen_label}' 방식으로 교육 전략을 진화시켰습니다."
        ),
        votes,
    };
    db.council_logs.insert(0, record.clone());
    if db.council_logs.len() > 20 {
        db.council_logs.truncate(20);
    }
    Some(record)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecallCandidate {
    pub doc_id: String,
    pub title: String,
    pub excerpt: String,
    pub updated_unix: u64,
    pub source: String,
}

pub fn filter_recent_recall_candidates(
    candidates: Vec<RecallCandidate>,
    exclude_older_than_days: u64,
    now: u64,
) -> Vec<RecallCandidate> {
    let max_age_secs = exclude_older_than_days.saturating_mul(24 * 60 * 60);
    candidates
        .into_iter()
        .filter(|c| now.saturating_sub(c.updated_unix) <= max_age_secs)
        .collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VillageState {
    pub local_hour: u32,
    pub is_night: bool,
    pub teacher_name: String,
    pub teacher_activity: String,
    pub teacher_dialogue: String,
    pub students_in_classroom: u32,
}

pub fn build_village_state(local_hour: u32, active_skill_name: &str) -> VillageState {
    let is_night = local_hour >= 21 || local_hour < 6;
    if is_night {
        VillageState {
            local_hour,
            is_night: true,
            teacher_name: "마을 스승 아라키스".to_string(),
            teacher_activity: "밤이 깊어 교실의 등불을 끄고 휴식 중".to_string(),
            teacher_dialogue: "밤이 깊었구나. 오늘도 충분히 잘 자랐다. 푹 쉬고 다음에 또 찾아와라.".to_string(),
            students_in_classroom: 0,
        }
    } else {
        VillageState {
            local_hour,
            is_night: false,
            teacher_name: "마을 스승 아라키스".to_string(),
            teacher_activity: format!("교실에서 다른 학생들에게 '{active_skill_name}'을(를) 가르치는 중"),
            teacher_dialogue: format!(
                "어서 오너라! 방금 학생들과 '{active_skill_name}'을(를) 실제 말과 행동으로 꺼내는 연습을 하고 있었단다. 오늘 배운 문장을 하나 말해볼래?"
            ),
            students_in_classroom: 4,
        }
    }
}

#[command]
pub fn growth_get_state(app: AppHandle) -> Result<GrowthDatabase, String> {
    let path = growth_db_path(&app)?;
    load_growth_db_from_path(&path)
}

#[command]
pub fn growth_upsert_skill(app: AppHandle, mut skill: SkillNode) -> Result<GrowthDatabase, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    skill.tree_stage = compute_tree_stage(skill.logged_hours);
    if let Some(existing) = db.skills.iter_mut().find(|s| s.id == skill.id) {
        *existing = skill.clone();
    } else {
        db.skills.push(skill.clone());
    }
    db.active_skill_id = Some(skill.id);
    save_growth_db_to_path(&path, &db)?;
    Ok(db)
}

#[command]
pub fn growth_toggle_checklist(
    app: AppHandle,
    skill_id: String,
    checklist_id: String,
) -> Result<GrowthDatabase, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    if let Some(skill) = db.skills.iter_mut().find(|s| s.id == skill_id) {
        for item in &mut skill.checklist {
            if item.id == checklist_id {
                item.done = !item.done;
                if item.done {
                    skill.logged_hours += 0.25;
                    skill.tree_stage = compute_tree_stage(skill.logged_hours);
                }
            }
        }
    }
    save_growth_db_to_path(&path, &db)?;
    Ok(db)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedSkillResponse {
    pub matched_skill_id: Option<String>,
    pub matched_skill_name: Option<String>,
    pub message: String,
    pub db: GrowthDatabase,
}

#[command]
pub fn growth_detect_and_log_activity(
    app: AppHandle,
    text: String,
    folder_hint: Option<String>,
    is_reading_millie: bool,
    hours_delta: f64,
) -> Result<DetectedSkillResponse, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    let matched = detect_matching_skill(&mut db.skills, &text, folder_hint.as_deref());
    let (matched_id, matched_name, msg) = if let Some(skill) = matched {
        skill.logged_hours += hours_delta.max(0.05);
        if is_reading_millie {
            skill.reading_sessions += 1;
        } else {
            skill.writing_sessions += 1;
        }
        skill.tree_stage = compute_tree_stage(skill.logged_hours);
        let id = skill.id.clone();
        let name = skill.name.clone();
        let m = format!("'{name}' 스킬 영역 활동이 감지되어 1만 시간 트리에 +{hours_delta:.2}h 반영되었습니다.");
        db.active_skill_id = Some(id.clone());
        (Some(id), Some(name), m)
    } else {
        (
            None,
            None,
            "매칭되는 스킬 키워드가 없어 일반 집필로 기록되었습니다.".to_string(),
        )
    };
    save_growth_db_to_path(&path, &db)?;
    Ok(DetectedSkillResponse {
        matched_skill_id: matched_id,
        matched_skill_name: matched_name,
        message: msg,
        db,
    })
}

fn resolve_recorded_unix(recorded_unix: Option<u64>, imported_at: u64) -> u64 {
    recorded_unix
        .filter(|timestamp| *timestamp > 0)
        .map(|timestamp| timestamp.min(imported_at))
        .unwrap_or(imported_at)
}

#[command]
pub fn growth_ingest_selah_sermon(
    app: AppHandle,
    title: String,
    source_path: String,
    transcript: String,
    recorded_unix: Option<u64>,
) -> Result<GrowthDatabase, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    let now = now_unix();
    let recorded_at = resolve_recorded_unix(recorded_unix, now);
    let takeaways: Vec<String> = transcript
        .split(['.', '!', '?', '\n'])
        .map(|s| s.trim())
        .filter(|s| s.chars().count() >= 10)
        .take(3)
        .map(|s| s.to_string())
        .collect();

    db.sermons.insert(
        0,
        SelahSermonEntry {
            id: format!("sermon_{now}"),
            title,
            source_path,
            transcript,
            recorded_unix: recorded_at,
            last_quizzed_unix: 0,
            key_takeaways: takeaways,
        },
    );
    save_growth_db_to_path(&path, &db)?;
    Ok(db)
}

#[command]
fn apply_router_council_recommendation(
    db: &mut GrowthDatabase,
    meeting: &mut CouncilMeetingRecord,
    preferred_modality: &str,
    router_rationale: Option<&str>,
) -> bool {
    if preferred_modality == meeting.previous_modality {
        return false;
    }
    let Some(profile) = db
        .researchers
        .iter()
        .find(|r| r.modality == preferred_modality)
    else {
        return false;
    };
    let modality_label = profile.modality_label.clone();
    db.active_modality = preferred_modality.to_string();
    meeting.chosen_modality = preferred_modality.to_string();
    if let Some(rationale) = router_rationale.filter(|text| !text.trim().is_empty()) {
        if let Some(vote) = meeting
            .votes
            .iter_mut()
            .find(|v| v.modality == preferred_modality)
        {
            vote.rationale = format!("AI Router 연구원 판단: {}. {}", rationale, vote.rationale);
        }
    }
    meeting.summary =
        format!("AI Router 연구원 회의가 '{modality_label}' 학습 방식을 추천하고 저장했습니다.");
    if let Some(saved) = db.council_logs.first_mut() {
        *saved = meeting.clone();
    }
    true
}

#[command]
pub fn growth_record_learning_feedback(
    app: AppHandle,
    trigger_reason: String,
    is_negative: bool,
    passion_rating: f64,
    speakable_ok: bool,
    preferred_modality: Option<String>,
    router_rationale: Option<String>,
) -> Result<GrowthDatabase, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    if let Some(mut meeting) = run_researcher_council(
        &mut db,
        &trigger_reason,
        is_negative,
        passion_rating,
        speakable_ok,
    ) {
        if let Some(preferred) = preferred_modality {
            if is_negative {
                apply_router_council_recommendation(
                    &mut db,
                    &mut meeting,
                    &preferred,
                    router_rationale.as_deref(),
                );
            }
        }
    }
    save_growth_db_to_path(&path, &db)?;
    Ok(db)
}

#[command]
pub fn growth_filter_recall_candidates_cmd(
    app: AppHandle,
    candidates: Vec<RecallCandidate>,
    exclude_older_than_days: Option<u64>,
) -> Result<Vec<RecallCandidate>, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    if let Some(days) = exclude_older_than_days {
        db.recall_exclude_older_than_days = days;
        save_growth_db_to_path(&path, &db)?;
    }
    Ok(filter_recent_recall_candidates(
        candidates,
        db.recall_exclude_older_than_days,
        now_unix(),
    ))
}

#[command]
pub fn growth_complete_forest_quest(
    app: AppHandle,
    skill_id: String,
    hours_reward: f64,
) -> Result<GrowthDatabase, String> {
    let path = growth_db_path(&app)?;
    let mut db = load_growth_db_from_path(&path)?;
    db.forest_quests_completed += 1;
    if let Some(skill) = db.skills.iter_mut().find(|s| s.id == skill_id) {
        skill.logged_hours += hours_reward.max(0.25);
        skill.tree_stage = compute_tree_stage(skill.logged_hours);
    }
    save_growth_db_to_path(&path, &db)?;
    Ok(db)
}

#[command]
pub fn growth_get_village_state(
    app: AppHandle,
    local_hour: u32,
) -> Result<VillageState, String> {
    let path = growth_db_path(&app)?;
    let db = load_growth_db_from_path(&path)?;
    let skill_name = db
        .active_skill_id
        .as_ref()
        .and_then(|id| db.skills.iter().find(|s| &s.id == id))
        .map(|s| s.name.as_str())
        .unwrap_or("관계와 말의 온도");
    Ok(build_village_state(local_hour, skill_name))
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SecomStudentProfile {
    #[serde(default)]
    pub available: bool,
    #[serde(default)]
    pub university: String,
    #[serde(default)]
    pub department: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub completed_semesters: u32,
    #[serde(default)]
    pub vision_summary: String,
    #[serde(default)]
    pub career_goals: String,
    #[serde(default)]
    pub school_portal_url: String,
    #[serde(default)]
    pub updated_at: String,
}

pub fn read_secom_profile_from_candidates(paths: &[PathBuf]) -> SecomStudentProfile {
    for path in paths {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(mut parsed) = serde_json::from_str::<SecomStudentProfile>(&raw) {
                parsed.available = true;
                return parsed;
            }
        }
    }
    SecomStudentProfile::default()
}

#[command]
pub fn growth_read_secom_profile() -> Result<SecomStudentProfile, String> {
    let mut candidates = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        let base = PathBuf::from(appdata);
        candidates.push(base.join("secom-career-desk").join("secom-core").join("student_vision_profile.json"));
        candidates.push(base.join("Secom Career Desk").join("secom-core").join("student_vision_profile.json"));
    }
    if let Ok(home) = std::env::var("HOME") {
        let base = PathBuf::from(home).join("Library").join("Application Support");
        candidates.push(base.join("secom-career-desk").join("secom-core").join("student_vision_profile.json"));
        candidates.push(base.join("Secom Career Desk").join("secom-core").join("student_vision_profile.json"));
    }
    Ok(read_secom_profile_from_candidates(&candidates))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_selah_recorded_timestamp_preserves_source_age_and_clamps_future_values() {
        let imported_at = 1_800_000_000;
        assert_eq!(resolve_recorded_unix(Some(1_700_000_000), imported_at), 1_700_000_000);
        assert_eq!(resolve_recorded_unix(Some(imported_at + 500), imported_at), imported_at);
        assert_eq!(resolve_recorded_unix(Some(0), imported_at), imported_at);
        assert_eq!(resolve_recorded_unix(None, imported_at), imported_at);
    }

    #[test]
    fn test_skill_detection_from_millie_and_writing() {
        let mut db = GrowthDatabase::default();
        let matched = detect_matching_skill(
            &mut db.skills,
            "오늘 여자친구와 대화할 때 내 말의 온도가 너무 차가웠던 것 같다.",
            Some("관계"),
        )
        .unwrap();
        assert_eq!(matched.id, "skill_relationship_speech");
    }

    #[test]
    fn test_researcher_council_evolves_on_negative_feedback() {
        let mut db = GrowthDatabase::default();
        assert_eq!(db.active_modality, "real_life_roleplay");
        let meeting = run_researcher_council(
            &mut db,
            "텍스트 설명이 지루해. 이미지 도식으로 보여줘",
            true,
            0.2,
            false,
        );
        assert!(meeting.is_some());
        assert_ne!(db.active_modality, "real_life_roleplay");
        assert_eq!(db.council_logs.len(), 1);
        assert_eq!(meeting.as_ref().unwrap().votes.len(), db.researchers.len());
        assert_eq!(meeting.as_ref().unwrap().votes[0].modality, "visual_diagram");
        assert!(meeting.as_ref().unwrap().votes[0].rationale.contains("도식"));
    }

    #[test]
    fn test_router_recommendation_overrides_local_vote_and_persists_rationale() {
        let mut db = GrowthDatabase::default();
        let mut meeting =
            run_researcher_council(&mut db, "지루해서 다른 방식이 필요해", true, 0.2, false)
                .unwrap();
        assert!(apply_router_council_recommendation(
            &mut db,
            &mut meeting,
            "socratic_dialogue",
            Some("짧은 질문으로 이해를 점검하는 것이 적합합니다"),
        ));
        assert_eq!(db.active_modality, "socratic_dialogue");
        assert_eq!(db.council_logs[0].chosen_modality, "socratic_dialogue");
        assert!(db.council_logs[0].votes.iter().any(|vote| {
            vote.modality == "socratic_dialogue" && vote.rationale.contains("AI Router 연구원 판단")
        }));
    }

    #[test]
    fn test_recall_excludes_stale_notion_notes() {
        let now = 1_800_000_000u64;
        let recent = RecallCandidate {
            doc_id: "n1".to_string(),
            title: "최근 경청 노트".to_string(),
            excerpt: "상대의 말을 끊지 말자".to_string(),
            updated_unix: now - 5 * 86400,
            source: "notion".to_string(),
        };
        let old = RecallCandidate {
            doc_id: "n2".to_string(),
            title: "2년 전 메모".to_string(),
            excerpt: "오래된 내용".to_string(),
            updated_unix: now - 400 * 86400,
            source: "notion".to_string(),
        };
        let filtered = filter_recent_recall_candidates(vec![recent, old], 45, now);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].doc_id, "n1");
    }

    #[test]
    fn test_village_day_and_night_dialogue() {
        let day = build_village_state(14, "관계와 말의 온도");
        assert!(!day.is_night);
        assert!(day.students_in_classroom > 0);

        let night = build_village_state(23, "관계와 말의 온도");
        assert!(night.is_night);
        assert!(night.teacher_dialogue.contains("다음에 또 찾아와라"));
    }
}
