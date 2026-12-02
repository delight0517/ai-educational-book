use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const RETENTION_30_DAYS_MS: u64 = 30 * 86_400_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallNoteInput {
    pub id: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub updated_at_unix_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallCue {
    pub cue_id: String,
    pub note_id: String,
    pub note_title: String,
    pub section_title: String,
    /// "cloze" | "short_answer" | "context" | "feynman" | "apply"
    pub mode: String,
    pub question: String,
    #[serde(default)]
    pub cloze_sentence: String,
    #[serde(default)]
    pub expected_answer: String,
    pub hint: String,
    pub source_excerpt: String,
    pub key_concepts: Vec<String>,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub quality_rating: Option<String>,
    #[serde(default)]
    pub quality_feedback: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickAnswerGrade {
    pub is_correct: bool,
    pub match_percent: u8,
    pub expected_answer: String,
    pub feedback: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallCoverageReport {
    pub coverage_percent: u8,
    pub matched_concepts: Vec<String>,
    pub missed_concepts: Vec<String>,
    pub feedback_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallRecord {
    pub id: String,
    pub note_id: String,
    pub note_title: String,
    pub section_title: String,
    pub prompt: String,
    pub user_prose: String,
    #[serde(default)]
    pub sketch_svg: String,
    #[serde(default)]
    pub ai_feedback: String,
    pub confidence: u8, // 1=Again, 2=Hard, 3=Good, 4=Easy
    pub ease_factor: f64,
    pub interval_days: u32,
    pub streak: u32,
    pub next_review_at: u64,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallDueSummary {
    pub total_records: usize,
    pub due_count: usize,
    pub average_mastery: u8,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn records_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
    Ok(dir.join("recall_records.json"))
}

fn quizzes_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
    Ok(dir.join("recall_quizzes.json"))
}

fn load_records_from_disk(app: &AppHandle) -> Vec<RecallRecord> {
    let Ok(path) = records_file_path(app) else {
        return vec![];
    };
    if !path.exists() {
        return vec![];
    }
    let Ok(raw) = std::fs::read_to_string(path) else {
        return vec![];
    };
    serde_json::from_str::<Vec<RecallRecord>>(&raw).unwrap_or_default()
}

fn save_records_to_disk(app: &AppHandle, records: &[RecallRecord]) -> Result<(), String> {
    let path = records_file_path(app)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(records).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| format!("Failed to save recall records: {}", e))
}

pub fn prune_expired_quizzes(quizzes: &mut Vec<RecallCue>, now: u64) {
    let cutoff = now.saturating_sub(RETENTION_30_DAYS_MS);
    quizzes.retain(|q| q.created_at == 0 || q.created_at >= cutoff);
}

fn load_quizzes_from_disk(app: &AppHandle) -> Vec<RecallCue> {
    let Ok(path) = quizzes_file_path(app) else {
        return vec![];
    };
    if !path.exists() {
        return vec![];
    }
    let Ok(raw) = std::fs::read_to_string(path) else {
        return vec![];
    };
    let mut list = serde_json::from_str::<Vec<RecallCue>>(&raw).unwrap_or_default();
    prune_expired_quizzes(&mut list, now_ms());
    list
}

fn save_quizzes_to_disk(app: &AppHandle, quizzes: &mut Vec<RecallCue>) -> Result<(), String> {
    prune_expired_quizzes(quizzes, now_ms());
    let path = quizzes_file_path(app)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(quizzes).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| format!("Failed to save recall quizzes: {}", e))
}

fn extract_key_concepts(text: &str) -> Vec<String> {
    let mut concepts: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    // 1. Extract bolded phrases **...**
    let mut rest = text;
    while let Some(start) = rest.find("**") {
        let after = &rest[start + 2..];
        if let Some(end) = after.find("**") {
            let term = after[..end].trim();
            if !term.is_empty() && term.chars().count() <= 30 && seen.insert(term.to_lowercase()) {
                concepts.push(term.to_string());
            }
            rest = &after[end + 2..];
        } else {
            break;
        }
    }

    // 2. Extract significant words (>= 2 chars)
    let stopwords: HashSet<&str> = [
        "그리고", "하지만", "그러나", "따라서", "때문에", "이것은", "그것은", "있다", "없다",
        "하는", "있는", "되는", "대한", "통해", "위한", "에서", "으로", "이다", "입니다",
        "the", "and", "that", "this", "with", "from", "have", "will", "for", "are",
    ]
    .into_iter()
    .collect();

    for raw_word in text.split(|c: char| !c.is_alphanumeric() && c != '_' && c != '-') {
        let w = raw_word.trim();
        let len = w.chars().count();
        if len >= 2 && len <= 20 && !stopwords.contains(w.to_lowercase().as_str()) {
            if seen.insert(w.to_lowercase()) {
                concepts.push(w.to_string());
            }
        }
        if concepts.len() >= 8 {
            break;
        }
    }

    concepts
}

fn make_quiz_id(note_id: &str, idx: usize, mode: &str, ts: u64) -> String {
    let mut hash: u64 = 14695981039346656037;
    for b in format!("{}-{}-{}-{}", note_id, idx, mode, ts).as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(1099511628211);
    }
    format!("qz-{:08x}", (hash & 0xffff_ffff) as u32)
}

fn build_cues_for_notes(notes: &[RecallNoteInput], ts: u64) -> Vec<RecallCue> {
    let mut cues: Vec<RecallCue> = Vec::new();

    for note in notes {
        let body = note.body.trim();
        if body.is_empty() {
            continue;
        }

        let mut current_section = note.title.clone();
        let mut section_buf = String::new();
        let mut sections: Vec<(String, String)> = Vec::new();

        for line in body.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('#') {
                if !section_buf.trim().is_empty() {
                    sections.push((current_section.clone(), section_buf.trim().to_string()));
                    section_buf.clear();
                }
                current_section = trimmed.trim_start_matches('#').trim().to_string();
                if current_section.is_empty() {
                    current_section = note.title.clone();
                }
            } else {
                section_buf.push_str(line);
                section_buf.push('\n');
            }
        }
        if !section_buf.trim().is_empty() {
            sections.push((current_section, section_buf.trim().to_string()));
        }

        if sections.is_empty() {
            sections.push((note.title.clone(), body.to_string()));
        }

        for (idx, (sec_title, sec_body)) in sections.into_iter().take(6).enumerate() {
            let concepts = extract_key_concepts(&sec_body);
            let hint_terms = if concepts.is_empty() {
                "핵심 원인과 결과".to_string()
            } else {
                concepts.iter().take(3).cloned().collect::<Vec<_>>().join(", ")
            };

            // 1. Cloze deletion quiz (important concept fill-in-the-blank)
            if let Some(target_concept) = concepts.first() {
                let target_sentence = sec_body
                    .split(['.', '\n', '!', '?'])
                    .map(|s| s.trim())
                    .find(|s| s.contains(target_concept.as_str()) && s.chars().count() >= 8)
                    .unwrap_or(sec_body.lines().next().unwrap_or(&sec_body));

                let clean_sentence = target_sentence.replace("**", "");
                let masked = clean_sentence.replacen(target_concept, "[ ______ ]", 1);

                cues.push(RecallCue {
                    cue_id: make_quiz_id(&note.id, idx * 10 + 1, "cloze", ts),
                    note_id: note.id.clone(),
                    note_title: note.title.clone(),
                    section_title: sec_title.clone(),
                    mode: "cloze".to_string(),
                    question: format!("「{}」의 핵심 개념 빈칸을 채워보세요.", sec_title),
                    cloze_sentence: masked,
                    expected_answer: target_concept.clone(),
                    hint: format!(
                        "글자 수: {}자 · 첫 글자: '{}'",
                        target_concept.chars().count(),
                        target_concept.chars().next().unwrap_or('?')
                    ),
                    source_excerpt: sec_body.clone(),
                    key_concepts: concepts.clone(),
                    created_at: ts,
                    quality_rating: None,
                    quality_feedback: None,
                });
            }

            // 2. Short-answer quiz (quick factual/causal concept recall)
            if let Some(short_target) = concepts.get(1).or_else(|| concepts.first()) {
                cues.push(RecallCue {
                    cue_id: make_quiz_id(&note.id, idx * 10 + 2, "short_answer", ts),
                    note_id: note.id.clone(),
                    note_title: note.title.clone(),
                    section_title: sec_title.clone(),
                    mode: "short_answer".to_string(),
                    question: format!(
                        "[단답식] 「{}」 파트에서 핵심 역할을 하는 개념/키워드는 무엇인가요? (연관: {})",
                        sec_title,
                        concepts.iter().take(3).filter(|c| *c != short_target).cloned().collect::<Vec<_>>().join(", ")
                    ),
                    cloze_sentence: String::new(),
                    expected_answer: short_target.clone(),
                    hint: format!("연상 키워드: {}", hint_terms),
                    source_excerpt: sec_body.clone(),
                    key_concepts: concepts.clone(),
                    created_at: ts,
                    quality_rating: None,
                    quality_feedback: None,
                });
            }

            // 3. Contextual / Feynman / Apply deep-recall cue
            let (mode, question) = match idx % 3 {
                0 => (
                    "context",
                    format!(
                        "「{}」 파트에서 핵심 주장이 어떤 맥락에서 나왔는지, 인과관계를 포함해 내 언어로 설명해보세요.",
                        sec_title
                    ),
                ),
                1 => (
                    "feynman",
                    format!(
                        "「{}」 내용을 처음 배우는 사람에게 설명하듯 쉬운 비유와 도식(그림)으로 다시 써보세요.",
                        sec_title
                    ),
                ),
                _ => (
                    "apply",
                    format!(
                        "「{}」의 핵심 원리를 실제 상황이나 다른 지식과 연결하면 어떻게 활용할 수 있을까요?",
                        sec_title
                    ),
                ),
            };

            cues.push(RecallCue {
                cue_id: make_quiz_id(&note.id, idx * 10 + 3, mode, ts),
                note_id: note.id.clone(),
                note_title: note.title.clone(),
                section_title: sec_title,
                mode: mode.to_string(),
                question,
                cloze_sentence: String::new(),
                expected_answer: String::new(),
                hint: format!("연상 키워드: {}", hint_terms),
                source_excerpt: sec_body,
                key_concepts: concepts,
                created_at: ts,
                quality_rating: None,
                quality_feedback: None,
            });
        }
    }

    cues
}

/// Generates multi-format quizzes & contextual recall cues and stores them for 30 days.
#[tauri::command]
pub fn recall_generate_cues(
    app: AppHandle,
    notes: Vec<RecallNoteInput>,
) -> Result<Vec<RecallCue>, String> {
    let ts = now_ms();
    let cues = build_cues_for_notes(&notes, ts);

    if !cues.is_empty() {
        let mut stored = load_quizzes_from_disk(&app);
        for cue in &cues {
            if !stored.iter().any(|q| q.cue_id == cue.cue_id) {
                stored.push(cue.clone());
            }
        }
        // Keep most recent 500 quizzes within the 30-day window
        if stored.len() > 500 {
            let drain_count = stored.len() - 500;
            stored.drain(0..drain_count);
        }
        let _ = save_quizzes_to_disk(&app, &mut stored);
    }

    Ok(cues)
}

/// Instant Rust grading for Cloze and Short-Answer quizzes.
#[tauri::command]
pub fn recall_grade_quick_answer(
    expected_answer: String,
    user_answer: String,
) -> Result<QuickAnswerGrade, String> {
    let norm_expected: String = expected_answer
        .trim()
        .to_lowercase()
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    let norm_user: String = user_answer
        .trim()
        .to_lowercase()
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();

    if norm_user.is_empty() {
        return Ok(QuickAnswerGrade {
            is_correct: false,
            match_percent: 0,
            expected_answer,
            feedback: "답안을 입력한 뒤 채점해보세요.".to_string(),
        });
    }

    let is_exact = norm_user == norm_expected;
    let is_contained = !norm_expected.is_empty()
        && (norm_user.contains(&norm_expected) || norm_expected.contains(&norm_user));

    let match_percent = if is_exact {
        100
    } else if is_contained {
        85
    } else {
        let exp_chars: HashSet<char> = norm_expected.chars().collect();
        let usr_chars: HashSet<char> = norm_user.chars().collect();
        let inter = exp_chars.intersection(&usr_chars).count();
        let union = exp_chars.union(&usr_chars).count().max(1);
        ((inter * 100) / union) as u8
    };

    let is_correct = is_exact || match_percent >= 75;
    let feedback = if is_exact {
        format!("정확합니다! 핵심 개념 「{}」을(를) 바로 인출했습니다.", expected_answer)
    } else if is_correct {
        format!("거의 정확합니다! 정답은 「{}」입니다.", expected_answer)
    } else {
        format!("아쉽습니다. 정답은 「{}」입니다. 아래 원본 맥락과 함께 다시 확인해보세요.", expected_answer)
    };

    Ok(QuickAnswerGrade {
        is_correct,
        match_percent,
        expected_answer,
        feedback,
    })
}

/// Saves debugging quality feedback ("poor" / "good" + comment) on a stored quiz ID.
#[tauri::command]
pub fn recall_submit_quiz_quality(
    app: AppHandle,
    quiz_id: String,
    rating: String,
    feedback: Option<String>,
) -> Result<RecallCue, String> {
    let mut stored = load_quizzes_from_disk(&app);
    let idx = stored
        .iter()
        .position(|q| q.cue_id == quiz_id)
        .ok_or_else(|| format!("저장된 퀴즈 ID({})를 찾을 수 없습니다.", quiz_id))?;

    stored[idx].quality_rating = Some(rating);
    stored[idx].quality_feedback = feedback.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let updated = stored[idx].clone();
    save_quizzes_to_disk(&app, &mut stored)?;
    Ok(updated)
}

/// Lists all saved quizzes from the last 30 days (newest first) for debugging & review.
#[tauri::command]
pub fn recall_get_saved_quizzes(app: AppHandle) -> Result<Vec<RecallCue>, String> {
    let mut stored = load_quizzes_from_disk(&app);
    stored.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(stored)
}

/// Persists AI-generated brain-stimulation quizzes to the 30-day quiz store.
#[tauri::command]
pub fn recall_save_ai_quizzes(
    app: AppHandle,
    quizzes: Vec<RecallCue>,
) -> Result<Vec<RecallCue>, String> {
    let ts = now_ms();
    let mut stored = load_quizzes_from_disk(&app);
    let mut saved = Vec::new();

    for (idx, mut q) in quizzes.into_iter().enumerate() {
        if q.cue_id.trim().is_empty() {
            q.cue_id = make_quiz_id(&q.note_id, idx + 500, &q.mode, ts);
        }
        if q.created_at == 0 {
            q.created_at = ts;
        }
        if !stored.iter().any(|existing| existing.cue_id == q.cue_id) {
            stored.push(q.clone());
        }
        saved.push(q);
    }

    if stored.len() > 500 {
        let drain_count = stored.len() - 500;
        stored.drain(0..drain_count);
    }
    save_quizzes_to_disk(&app, &mut stored)?;
    Ok(saved)
}

/// Evaluates how many key concepts from the original note were actively recalled.
#[tauri::command]
pub fn recall_evaluate_coverage(
    key_concepts: Vec<String>,
    user_prose: String,
    has_sketch: bool,
) -> Result<RecallCoverageReport, String> {
    let lower_prose = user_prose.to_lowercase();
    let mut matched = Vec::new();
    let mut missed = Vec::new();

    for concept in &key_concepts {
        if lower_prose.contains(&concept.to_lowercase()) {
            matched.push(concept.clone());
        } else {
            missed.push(concept.clone());
        }
    }

    let total = key_concepts.len().max(1);
    let base_pct = ((matched.len() * 100) / total).min(100) as u8;
    let coverage_percent = if has_sketch {
        base_pct.saturating_add(10).min(100)
    } else {
        base_pct
    };

    let feedback_summary = if matched.is_empty() && user_prose.trim().is_empty() && !has_sketch {
        "아직 답안이 비어 있습니다. 기억나는 단어나 그림부터 먼저 꺼내보세요.".to_string()
    } else if missed.is_empty() {
        "핵심 개념들을 빠짐없이 훌륭하게 인출했습니다! 이제 응용 질문으로 연결해보세요.".to_string()
    } else {
        format!(
            "핵심 개념 {}개 중 {}개를 인출했습니다. 놓친 개념({})을 원본 노트와 비교해 다시 연결해보세요.",
            key_concepts.len(),
            matched.len(),
            missed.iter().take(3).cloned().collect::<Vec<_>>().join(", ")
        )
    };

    Ok(RecallCoverageReport {
        coverage_percent,
        matched_concepts: matched,
        missed_concepts: missed,
        feedback_summary,
    })
}

/// SM-2 Spaced Repetition interval calculation.
pub fn compute_sm2(
    prev_ease: f64,
    prev_interval_days: u32,
    prev_streak: u32,
    confidence: u8,
) -> (f64, u32, u32) {
    let confidence = confidence.clamp(1, 4);
    let q = confidence as f64;
    let sm2_q = match confidence {
        1 => 1.0,
        2 => 3.0,
        3 => 4.0,
        _ => 5.0,
    };

    let mut ease = prev_ease + (0.1 - (5.0 - sm2_q) * (0.08 + (5.0 - sm2_q) * 0.02));
    if ease < 1.3 {
        ease = 1.3;
    }

    if q < 2.0 {
        (ease, 1, 0)
    } else {
        let next_streak = prev_streak + 1;
        let next_interval = match next_streak {
            1 => 1,
            2 => 3,
            _ => ((prev_interval_days as f64) * ease).round().max(4.0) as u32,
        };
        (ease, next_interval, next_streak)
    }
}

#[tauri::command]
pub fn recall_submit_attempt(
    app: AppHandle,
    note_id: String,
    note_title: String,
    section_title: String,
    prompt: String,
    user_prose: String,
    sketch_svg: String,
    ai_feedback: String,
    confidence: u8,
) -> Result<RecallRecord, String> {
    let mut records = load_records_from_disk(&app);
    let prev = records
        .iter()
        .rev()
        .find(|r| r.note_id == note_id && r.section_title == section_title);

    let (prev_ease, prev_interval, prev_streak) = match prev {
        Some(p) => (p.ease_factor, p.interval_days, p.streak),
        None => (2.5, 1, 0),
    };

    let (ease_factor, interval_days, streak) =
        compute_sm2(prev_ease, prev_interval, prev_streak, confidence);
    let ts = now_ms();
    let day_ms: u64 = 86_400_000;
    let next_review_at = ts + (interval_days as u64) * day_ms;

    let record = RecallRecord {
        id: format!("rec-{:x}", ts),
        note_id,
        note_title,
        section_title,
        prompt,
        user_prose,
        sketch_svg,
        ai_feedback,
        confidence: confidence.clamp(1, 4),
        ease_factor,
        interval_days,
        streak,
        next_review_at,
        created_at: ts,
    };

    records.push(record.clone());
    if records.len() > 300 {
        let drain_count = records.len() - 300;
        records.drain(0..drain_count);
    }
    save_records_to_disk(&app, &records)?;

    Ok(record)
}

#[tauri::command]
pub fn recall_get_records(app: AppHandle, note_id: Option<String>) -> Result<Vec<RecallRecord>, String> {
    let mut records = load_records_from_disk(&app);
    if let Some(nid) = note_id {
        records.retain(|r| r.note_id == nid);
    }
    records.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(records)
}

#[tauri::command]
pub fn recall_get_due_summary(app: AppHandle) -> Result<RecallDueSummary, String> {
    let records = load_records_from_disk(&app);
    let ts = now_ms();
    let due_count = records.iter().filter(|r| r.next_review_at <= ts).count();
    let avg_conf = if records.is_empty() {
        0
    } else {
        let sum: u32 = records.iter().map(|r| (r.confidence as u32) * 25).sum();
        (sum / (records.len() as u32)).min(100) as u8
    };
    Ok(RecallDueSummary {
        total_records: records.len(),
        due_count,
        average_mastery: avg_conf,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallChatIntentPlan {
    pub intent: String,
    pub coach_reply: String,
    pub cues: Vec<RecallCue>,
    pub is_quiz_request: bool,
}

pub fn note_age_weight(updated_at_unix_ms: Option<u64>, now_ms: u64) -> f64 {
    let Some(updated_at) = updated_at_unix_ms else {
        return 0.5;
    };
    let age_days = now_ms.saturating_sub(updated_at) as f64 / 86_400_000.0;
    0.5_f64.powf(age_days / 30.0)
}

fn rank_cues_by_note_age(cues: &mut [RecallCue], notes: &[RecallNoteInput], now_ms: u64) {
    let weights: HashMap<&str, f64> = notes
        .iter()
        .map(|note| {
            (
                note.id.as_str(),
                note_age_weight(note.updated_at_unix_ms, now_ms),
            )
        })
        .collect();
    cues.sort_by(|left, right| {
        let left_weight = weights.get(left.note_id.as_str()).copied().unwrap_or(0.5);
        let right_weight = weights.get(right.note_id.as_str()).copied().unwrap_or(0.5);
        right_weight.total_cmp(&left_weight)
    });
}

fn plan_quiz_from_natural_chat(
    user_message: &str,
    notes: &[RecallNoteInput],
    ts: u64,
) -> RecallChatIntentPlan {
    let lower = user_message.trim().to_lowercase();
    let wants_quiz = lower.contains("복습")
        || lower.contains("퀴즈")
        || lower.contains("테스트")
        || lower.contains("문제")
        || lower.contains("시험")
        || lower.contains("시작")
        || lower.contains("내줘")
        || lower.contains("해보자")
        || lower.contains("빈칸")
        || lower.contains("단답");

    if !wants_quiz {
        return RecallChatIntentPlan {
            intent: "chat_only".to_string(),
            coach_reply: String::new(),
            cues: Vec::new(),
            is_quiz_request: false,
        };
    }

    let is_today = lower.contains("오늘")
        || lower.contains("방금")
        || lower.contains("최근")
        || lower.contains("배운")
        || lower.contains("공부");
    let is_random = lower.contains("아무")
        || lower.contains("랜덤")
        || lower.contains("무작위");

    let mut all_cues = build_cues_for_notes(notes, ts);
    rank_cues_by_note_age(&mut all_cues, notes, ts);

    if is_today {
        let mut selected = all_cues;
        selected.truncate(6);
        return RecallChatIntentPlan {
            intent: "today_review".to_string(),
            coach_reply: format!(
                "오늘 학습하신 내용을 중심으로 핵심 복습 퀴즈 {}문제를 구성했습니다! 첫 문제부터 바로 풀어보세요.",
                selected.len()
            ),
            cues: selected,
            is_quiz_request: true,
        };
    }

    if is_random {
        let mut pool = all_cues;
        if pool.len() > 1 {
            let shift = (ts as usize) % pool.len();
            pool.rotate_left(shift);
        }
        pool.truncate(6);
        return RecallChatIntentPlan {
            intent: "random_test".to_string(),
            coach_reply: format!(
                "전체 노트에서 랜덤 실전 퀴즈 {}문제를 뽑았습니다! 지금 바로 테스트를 시작할게요.",
                pool.len()
            ),
            cues: pool,
            is_quiz_request: true,
        };
    }

    // Topic-based natural language quiz
    let stop_words = [
        "복습", "퀴즈", "테스트", "문제", "시험", "시작", "내줘", "해줘", "하게", "아무",
        "내용", "관련", "대해", "대한", "으로", "에서", "오늘", "배운", "빈칸", "단답",
    ];
    let keywords: Vec<String> = lower
        .split(|c: char| !c.is_alphanumeric() && !(c >= '\u{AC00}' && c <= '\u{D7A3}'))
        .map(|w| w.trim().to_string())
        .filter(|w| w.chars().count() >= 2 && !stop_words.iter().any(|sw| w == sw))
        .collect();

    let mut matched: Vec<RecallCue> = if keywords.is_empty() {
        Vec::new()
    } else {
        all_cues
            .iter()
            .filter(|c| {
                let hay = format!(
                    "{} {} {} {}",
                    c.note_title, c.section_title, c.question, c.source_excerpt
                )
                .to_lowercase();
                keywords.iter().any(|kw| hay.contains(kw))
            })
            .cloned()
            .take(6)
            .collect()
    };

    if matched.is_empty() {
        matched = all_cues.into_iter().take(6).collect();
    }

    let intent = if keywords.is_empty() {
        "random_test".to_string()
    } else {
        "topic_quiz".to_string()
    };

    RecallChatIntentPlan {
        intent,
        coach_reply: format!(
            "요청하신 내용에 맞춰 맞춤형 퀴즈 {}문제를 생성했습니다! 아래 문제에 답해보세요.",
            matched.len()
        ),
        cues: matched,
        is_quiz_request: true,
    }
}

#[tauri::command]
pub fn recall_plan_quiz_from_chat(
    app: AppHandle,
    user_message: String,
    notes: Vec<RecallNoteInput>,
) -> Result<RecallChatIntentPlan, String> {
    let ts = now_ms();
    let plan = plan_quiz_from_natural_chat(&user_message, &notes, ts);
    if !plan.cues.is_empty() {
        let mut stored = load_quizzes_from_disk(&app);
        for cue in &plan.cues {
            if !stored.iter().any(|q| q.cue_id == cue.cue_id) {
                stored.push(cue.clone());
            }
        }
        let _ = save_quizzes_to_disk(&app, &mut stored);
    }
    Ok(plan)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recall_age_weight_decays_by_thirty_day_half_life_and_ranks_recent_notes_first() {
        let now = 120 * 86_400_000;
        let notes = vec![
            RecallNoteInput {
                id: "stale".into(),
                title: "오래된 노트".into(),
                body: "# 오래된 주제\\n\\n오래된 기록을 충분히 설명합니다. 추가 문장으로 복습 문제를 만듭니다.".into(),
                updated_at_unix_ms: Some(now - 90 * 86_400_000),
            },
            RecallNoteInput {
                id: "recent".into(),
                title: "최근 노트".into(),
                body: "# 최근 주제\\n\\n최근 기록을 충분히 설명합니다. 추가 문장으로 복습 문제를 만듭니다.".into(),
                updated_at_unix_ms: Some(now - 2 * 86_400_000),
            },
        ];
        assert!(note_age_weight(notes[1].updated_at_unix_ms, now) > note_age_weight(notes[0].updated_at_unix_ms, now));
        let plan = plan_quiz_from_natural_chat("아무 테스트나 시작해줘", &notes, now);
        assert_eq!(plan.cues.first().map(|cue| cue.note_id.as_str()), Some("recent"));
    }

    #[test]
    fn generates_cloze_short_answer_and_contextual_cues() {
        let notes = vec![RecallNoteInput {
            id: "n1".into(),
            title: "기억의 뇌과학".into(),
            body: "# 해마와 인출 연습\n\n**인출 연습**은 **시냅스** 연결을 강하게 만듭니다.".into(),
            updated_at_unix_ms: Some(1_700_000_000_000),
        }];
        let cues = build_cues_for_notes(&notes, 1_700_000_000_000);
        assert!(cues.iter().any(|c| c.mode == "cloze" && c.cloze_sentence.contains("[ ______ ]")));
        assert!(cues.iter().any(|c| c.mode == "short_answer"));
        assert!(cues.iter().any(|c| c.mode == "context"));
    }

    #[test]
    fn prunes_quizzes_older_than_30_days() {
        let now = 100 * 86_400_000;
        let mut quizzes = vec![
            RecallCue {
                cue_id: "qz-old".into(),
                note_id: "n1".into(),
                note_title: "old".into(),
                section_title: "s".into(),
                mode: "cloze".into(),
                question: "q".into(),
                cloze_sentence: "".into(),
                expected_answer: "a".into(),
                hint: "".into(),
                source_excerpt: "".into(),
                key_concepts: vec![],
                created_at: now - RETENTION_30_DAYS_MS - 1000,
                quality_rating: None,
                quality_feedback: None,
            },
            RecallCue {
                cue_id: "qz-fresh".into(),
                note_id: "n1".into(),
                note_title: "fresh".into(),
                section_title: "s".into(),
                mode: "cloze".into(),
                question: "q".into(),
                cloze_sentence: "".into(),
                expected_answer: "a".into(),
                hint: "".into(),
                source_excerpt: "".into(),
                key_concepts: vec![],
                created_at: now - 1000,
                quality_rating: None,
                quality_feedback: None,
            },
        ];
        prune_expired_quizzes(&mut quizzes, now);
        assert_eq!(quizzes.len(), 1);
        assert_eq!(quizzes[0].cue_id, "qz-fresh");
    }

    #[test]
    fn grades_quick_answer_accurately() {
        let grade = recall_grade_quick_answer("인출 연습".into(), "인출연습".into()).unwrap();
        assert!(grade.is_correct);
        assert_eq!(grade.match_percent, 100);
    }

    #[test]
    fn plans_quiz_from_natural_korean_chat() {
        let notes = vec![
            RecallNoteInput {
                id: "n-today".into(),
                title: "관계와 말의 온도".into(),
                body: "# 경청\n\n[[공감적 경청]]은 상대의 감정을 먼저 읽는 핵심 기술이다. ==감정 인정==이 다툼을 줄인다.".into(),
                updated_at_unix_ms: Some(1000),
            },
            RecallNoteInput {
                id: "n-other".into(),
                title: "메타인지".into(),
                body: "# 인출\n\n[[능동적 인출]]은 장기 기억을 강화한다.".into(),
                updated_at_unix_ms: Some(1000),
            },
        ];

        let today_plan = plan_quiz_from_natural_chat("오늘 배운 내용 복습하게 해줘", &notes, 1000);
        assert!(today_plan.is_quiz_request);
        assert_eq!(today_plan.intent, "today_review");
        assert!(!today_plan.cues.is_empty());

        let random_plan = plan_quiz_from_natural_chat("아무 테스트나 시작해줘", &notes, 1001);
        assert!(random_plan.is_quiz_request);
        assert_eq!(random_plan.intent, "random_test");
        assert!(!random_plan.cues.is_empty());

        let chat_plan = plan_quiz_from_natural_chat("안녕 반가워", &notes, 1002);
        assert!(!chat_plan.is_quiz_request);
        assert_eq!(chat_plan.intent, "chat_only");
    }
    #[test]
    fn computes_sm2_retry_and_progression_intervals() {
        assert_eq!(compute_sm2(2.5, 1, 0, 1), (1.96, 1, 0));
        assert_eq!(compute_sm2(2.5, 1, 0, 2), (2.36, 1, 1));
        assert_eq!(compute_sm2(2.5, 1, 1, 3), (2.5, 3, 2));
        assert_eq!(compute_sm2(2.5, 3, 2, 4), (2.6, 8, 3));
    }

    #[test]
    fn clamps_invalid_sm2_confidence_before_adjusting_ease() {
        assert_eq!(compute_sm2(2.5, 1, 0, 0), compute_sm2(2.5, 1, 0, 1));
        assert_eq!(compute_sm2(2.5, 1, 0, 5), compute_sm2(2.5, 1, 0, 4));
    }

}


