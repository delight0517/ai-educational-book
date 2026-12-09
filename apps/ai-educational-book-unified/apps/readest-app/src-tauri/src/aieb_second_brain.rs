use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

pub const KNOWLEDGE_API_VERSION: u16 = 1;
const STATE_SCHEMA_VERSION: u16 = 1;
const PROFILE_CONTRACT_VERSION: u16 = 1;
const STATE_FILE: &str = "vault.json";
static STORAGE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Ord, PartialOrd, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CodeStage {
    Capture,
    Organize,
    Distill,
    Express,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Ord, PartialOrd, Serialize)]
#[serde(rename_all = "PascalCase")]
pub enum ParaBucket {
    Projects,
    Areas,
    Resources,
    Archives,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LinkOrigin {
    Manual,
    Local,
    Ai,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkflowMode {
    CodePara,
    Zettelkasten,
    Custom,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LinkProviderPreference {
    LocalOnly,
    ConnectedAssistant,
    ManualOnly,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeatureModuleConfig {
    pub id: String,
    pub contract_version: u16,
    pub enabled: bool,
    #[serde(default)]
    pub settings: Value,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowProfile {
    pub id: String,
    pub name: String,
    pub contract_version: u16,
    pub mode: WorkflowMode,
    pub code_order: Vec<CodeStage>,
    pub para_order: Vec<ParaBucket>,
    pub link_provider: LinkProviderPreference,
    pub modules: Vec<FeatureModuleConfig>,
    pub presentation_tokens: BTreeMap<String, String>,
}

impl Default for WorkflowProfile {
    fn default() -> Self {
        let module_ids = [
            "capture",
            "organize",
            "distill",
            "express",
            "knowledge-graph",
            "ai-link-suggestions",
        ];
        Self {
            id: "default".into(),
            name: "CODE + PARA".into(),
            contract_version: PROFILE_CONTRACT_VERSION,
            mode: WorkflowMode::CodePara,
            code_order: vec![
                CodeStage::Capture,
                CodeStage::Organize,
                CodeStage::Distill,
                CodeStage::Express,
            ],
            para_order: vec![
                ParaBucket::Projects,
                ParaBucket::Areas,
                ParaBucket::Resources,
                ParaBucket::Archives,
            ],
            link_provider: LinkProviderPreference::ConnectedAssistant,
            modules: module_ids
                .into_iter()
                .map(|id| FeatureModuleConfig {
                    id: id.into(),
                    contract_version: PROFILE_CONTRACT_VERSION,
                    enabled: true,
                    settings: Value::Object(Default::default()),
                })
                .collect(),
            presentation_tokens: BTreeMap::new(),
        }
    }
}

impl WorkflowProfile {
    pub fn validate(&self) -> Result<(), String> {
        if self.contract_version != PROFILE_CONTRACT_VERSION {
            return Err(format!(
                "Unsupported workflow profile contract version {}",
                self.contract_version
            ));
        }
        if self.id.trim().is_empty() || self.name.trim().is_empty() {
            return Err("Workflow profile id and name are required".into());
        }
        if self.code_order.len() != 4 || self.code_order.iter().collect::<BTreeSet<_>>().len() != 4
        {
            return Err(
                "CODE order must contain Capture, Organize, Distill and Express once each".into(),
            );
        }
        if self.para_order.len() != 4 || self.para_order.iter().collect::<BTreeSet<_>>().len() != 4
        {
            return Err(
                "PARA order must contain Projects, Areas, Resources and Archives once each".into(),
            );
        }

        let mut module_ids = BTreeSet::new();
        for module in &self.modules {
            if module.id.trim().is_empty()
                || !module
                    .id
                    .chars()
                    .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-')
            {
                return Err(format!("Invalid feature module id: {}", module.id));
            }
            if !module_ids.insert(&module.id) {
                return Err(format!("Duplicate feature module id: {}", module.id));
            }
            if module.contract_version != PROFILE_CONTRACT_VERSION {
                return Err(format!(
                    "Unsupported contract version for feature module {}",
                    module.id
                ));
            }
        }

        for (key, value) in &self.presentation_tokens {
            if key.trim().is_empty()
                || key.len() > 80
                || value.len() > 256
                || value
                    .chars()
                    .any(|character| matches!(character, ';' | '{' | '}' | '<' | '>'))
            {
                return Err(format!("Invalid presentation token: {key}"));
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceCitation {
    pub label: String,
    #[serde(default)]
    pub uri: Option<String>,
    #[serde(default)]
    pub locator: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeCard {
    pub id: String,
    pub title: String,
    pub bucket: ParaBucket,
    pub stage: CodeStage,
    pub source: SourceCitation,
    pub body: String,
    pub keywords: Vec<String>,
    pub distilled_summaries: Vec<String>,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEdge {
    pub id: String,
    pub from_id: String,
    pub to_id: String,
    pub reason: String,
    pub bridge: String,
    pub origin: LinkOrigin,
    pub created_at_ms: u64,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeDraft {
    pub card_ids: Vec<String>,
    pub text: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyNavigatorThought {
    pub id: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub created_at_ms: u64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyNavigatorConnection {
    pub from_id: String,
    pub to_id: String,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub bridge: String,
    #[serde(default)]
    pub kind: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyNavigatorSnapshot {
    #[serde(default)]
    pub thoughts: Vec<LegacyNavigatorThought>,
    #[serde(default)]
    pub connections: Vec<LegacyNavigatorConnection>,
    #[serde(default)]
    pub draft_ids: Vec<String>,
    #[serde(default)]
    pub draft_text: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeWorkspace {
    pub api_version: u16,
    pub schema_version: u16,
    pub generation: u64,
    pub profile: WorkflowProfile,
    pub cards: Vec<KnowledgeCard>,
    pub links: Vec<KnowledgeEdge>,
    #[serde(default)]
    pub draft: KnowledgeDraft,
    #[serde(default)]
    pub completed_migrations: Vec<String>,
}

impl Default for KnowledgeWorkspace {
    fn default() -> Self {
        Self {
            api_version: KNOWLEDGE_API_VERSION,
            schema_version: STATE_SCHEMA_VERSION,
            generation: 0,
            profile: WorkflowProfile::default(),
            cards: Vec::new(),
            links: Vec::new(),
            draft: KnowledgeDraft::default(),
            completed_migrations: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewKnowledgeCard {
    pub title: String,
    pub bucket: ParaBucket,
    pub source: SourceCitation,
    pub body: String,
    #[serde(default)]
    pub keywords: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeCardUpdate {
    pub card_id: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub bucket: Option<ParaBucket>,
    #[serde(default)]
    pub source: Option<SourceCitation>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub keywords: Option<Vec<String>>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewKnowledgeLink {
    pub from_id: String,
    pub to_id: String,
    pub reason: String,
    #[serde(default)]
    pub bridge: String,
    pub origin: LinkOrigin,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkSuggestion {
    pub target_id: String,
    pub target_title: String,
    pub reason: String,
    pub bridge: String,
    pub shared_terms: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportReceipt {
    pub path: String,
    pub card_count: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MarkdownCardMetadata<'a> {
    schema_version: u16,
    id: &'a str,
    title: &'a str,
    bucket: &'a ParaBucket,
    stage: &'a CodeStage,
    source: &'a SourceCitation,
    keywords: &'a [String],
    distilled_summaries: &'a [String],
    created_at_ms: u64,
    updated_at_ms: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn storage_lock() -> Result<std::sync::MutexGuard<'static, ()>, String> {
    STORAGE_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .map_err(|_| "Knowledge vault lock is unavailable".to_string())
}

fn vault_root(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("aieb-second-brain"))
        .map_err(|error| format!("Could not resolve AIEB app data folder: {error}"))
}

fn state_path(root: &Path) -> PathBuf {
    root.join(STATE_FILE)
}

fn note_path(root: &Path, id: &str) -> Result<PathBuf, String> {
    let parsed = Uuid::parse_str(id).map_err(|_| "Invalid knowledge card id".to_string())?;
    Ok(root.join("notes").join(format!("{parsed}.md")))
}

fn read_with_backup(path: &Path) -> Result<String, String> {
    match fs::read_to_string(path) {
        Ok(value) => Ok(value),
        Err(primary_error) => {
            let backup = path.with_file_name(format!(
                "{}.backup",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("vault")
            ));
            fs::read_to_string(&backup).map_err(|_| {
                format!(
                    "Could not read {}: {primary_error}",
                    path.file_name()
                        .and_then(|name| name.to_str())
                        .unwrap_or("file")
                )
            })
        }
    }
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Knowledge vault path has no parent".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create vault folder: {error}"))?;

    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("vault");
    let temporary = parent.join(format!(".{file_name}.{}.tmp", Uuid::new_v4()));
    let backup = path.with_file_name(format!("{file_name}.backup"));

    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(|error| format!("Could not stage knowledge data: {error}"))?;
    if let Err(error) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        let _ = fs::remove_file(&temporary);
        return Err(format!("Could not write staged knowledge data: {error}"));
    }
    drop(file);

    match fs::rename(&temporary, path) {
        Ok(()) => Ok(()),
        Err(_first_error) if path.exists() => {
            if backup.exists() {
                fs::remove_file(&backup).map_err(|error| {
                    format!("Could not clear prior vault recovery file: {error}")
                })?;
            }
            fs::rename(path, &backup)
                .map_err(|error| format!("Could not preserve previous vault data: {error}"))?;
            match fs::rename(&temporary, path) {
                Ok(()) => {
                    let _ = fs::remove_file(backup);
                    Ok(())
                }
                Err(error) => {
                    let restored = fs::rename(&backup, path);
                    let _ = fs::remove_file(&temporary);
                    match restored {
                        Ok(()) => Err(format!("Could not replace vault data; prior data restored: {error}")),
                        Err(restore_error) => Err(format!(
                            "Could not replace vault data ({error}) or restore the prior copy ({restore_error})"
                        )),
                    }
                }
            }
        }
        Err(error) => {
            let _ = fs::remove_file(&temporary);
            Err(format!("Could not commit knowledge data: {error}"))
        }
    }
}

fn render_card_markdown(card: &KnowledgeCard) -> Result<String, String> {
    let metadata = MarkdownCardMetadata {
        schema_version: STATE_SCHEMA_VERSION,
        id: &card.id,
        title: &card.title,
        bucket: &card.bucket,
        stage: &card.stage,
        source: &card.source,
        keywords: &card.keywords,
        distilled_summaries: &card.distilled_summaries,
        created_at_ms: card.created_at_ms,
        updated_at_ms: card.updated_at_ms,
    };
    let frontmatter = serde_json::to_string_pretty(&metadata)
        .map_err(|error| format!("Could not serialize note metadata: {error}"))?;
    let start = format!("<!-- AIEB_BODY_START:{} -->", card.id);
    let end = format!("<!-- AIEB_BODY_END:{} -->", card.id);
    let source_label = serde_json::to_string(&card.source.label)
        .map_err(|error| format!("Could not encode source citation: {error}"))?;

    let mut markdown = format!(
        "---\n{frontmatter}\n---\n\n# {}\n\n> **Source:** {source_label}\n",
        card.title
    );
    if let Some(uri) = &card.source.uri {
        markdown.push_str(&format!("> **Reference:** {uri}\n"));
    }
    if let Some(locator) = &card.source.locator {
        markdown.push_str(&format!("> **Location:** {locator}\n"));
    }
    markdown.push_str(&format!(
        "\n## Raw Content\n\n{start}\n{}\n{end}\n\n## Distilled Core\n",
        card.body
    ));
    if card.distilled_summaries.is_empty() {
        markdown.push_str("- 아직 요약되지 않음.\n");
    } else {
        for (index, summary) in card.distilled_summaries.iter().enumerate() {
            markdown.push_str(&format!("- **[Key Essence {}]** {summary}\n", index + 1));
        }
    }
    Ok(markdown)
}

fn extract_markdown_body(markdown: &str, card_id: &str) -> Option<String> {
    let start = format!("<!-- AIEB_BODY_START:{card_id} -->");
    let end = format!("<!-- AIEB_BODY_END:{card_id} -->");
    let start_at = markdown.find(&start)? + start.len();
    let body_start = if markdown[start_at..].starts_with("\r\n") {
        start_at + 2
    } else if markdown[start_at..].starts_with('\n') {
        start_at + 1
    } else {
        start_at
    };
    let end_at = markdown[body_start..].find(&end)? + body_start;
    let body_end = if markdown[..end_at].ends_with("\r\n") {
        end_at - 2
    } else if markdown[..end_at].ends_with('\n') {
        end_at - 1
    } else {
        end_at
    };
    Some(markdown[body_start..body_end].to_string())
}

fn validate_workspace(workspace: &KnowledgeWorkspace) -> Result<(), String> {
    if workspace.schema_version != STATE_SCHEMA_VERSION {
        return Err(format!(
            "Unsupported knowledge vault schema version {}",
            workspace.schema_version
        ));
    }
    workspace.profile.validate()?;
    let mut card_ids = BTreeSet::new();
    for card in &workspace.cards {
        Uuid::parse_str(&card.id)
            .map_err(|_| "Knowledge vault contains an invalid card id".to_string())?;
        if !card_ids.insert(&card.id) {
            return Err(format!("Duplicate knowledge card id: {}", card.id));
        }
        if card.title.trim().is_empty() || card.source.label.trim().is_empty() {
            return Err(format!(
                "Knowledge card {} is missing its title or source",
                card.id
            ));
        }
    }
    let mut edge_ids = BTreeSet::new();
    for edge in &workspace.links {
        if !edge_ids.insert(&edge.id) {
            return Err(format!("Duplicate knowledge link id: {}", edge.id));
        }
        if edge.from_id == edge.to_id
            || !card_ids.contains(&edge.from_id)
            || !card_ids.contains(&edge.to_id)
        {
            return Err(format!(
                "Knowledge link {} has an invalid endpoint",
                edge.id
            ));
        }
    }
    Ok(())
}

fn load_workspace(root: &Path) -> Result<KnowledgeWorkspace, String> {
    let path = state_path(root);
    if !path.exists() && !path.with_file_name(format!("{STATE_FILE}.backup")).exists() {
        return Ok(KnowledgeWorkspace::default());
    }
    let json = read_with_backup(&path)?;
    let mut workspace: KnowledgeWorkspace = serde_json::from_str(&json)
        .map_err(|error| format!("Knowledge vault data is invalid: {error}"))?;
    validate_workspace(&workspace)?;

    for card in &mut workspace.cards {
        let path = note_path(root, &card.id)?;
        if let Ok(markdown) = read_with_backup(&path) {
            if let Some(body) = extract_markdown_body(&markdown, &card.id) {
                card.body = body;
            }
        }
    }
    Ok(workspace)
}

fn persist_workspace(root: &Path, workspace: &KnowledgeWorkspace) -> Result<(), String> {
    validate_workspace(workspace)?;
    for card in &workspace.cards {
        let markdown = render_card_markdown(card)?;
        let path = note_path(root, &card.id)?;
        atomic_write(&path, markdown.as_bytes())?;
    }

    let json = serde_json::to_vec_pretty(workspace)
        .map_err(|error| format!("Could not encode knowledge vault state: {error}"))?;
    atomic_write(&state_path(root), &json)
        .map_err(|error| format!("Could not save knowledge vault state: {error}"))
}

fn with_workspace<R>(
    app: &AppHandle,
    action: impl FnOnce(&mut KnowledgeWorkspace) -> Result<R, String>,
) -> Result<(R, KnowledgeWorkspace), String> {
    let _guard = storage_lock()?;
    let root = vault_root(app)?;
    let mut workspace = load_workspace(&root)?;
    let result = action(&mut workspace)?;
    workspace.generation = workspace.generation.saturating_add(1);
    persist_workspace(&root, &workspace)?;
    Ok((result, workspace))
}

fn validate_draft(workspace: &KnowledgeWorkspace, draft: &KnowledgeDraft) -> Result<(), String> {
    if draft.card_ids.len() > 100 || draft.text.len() > 100_000 {
        return Err("Writing tray exceeds the supported size".into());
    }
    let mut unique = BTreeSet::new();
    for id in &draft.card_ids {
        if !unique.insert(id) {
            return Err("Writing tray contains the same card more than once".into());
        }
        if !workspace.cards.iter().any(|card| &card.id == id) {
            return Err("Writing tray contains an unknown card".into());
        }
    }
    Ok(())
}

fn check_generation(workspace: &KnowledgeWorkspace, expected: u64) -> Result<(), String> {
    if workspace.generation != expected {
        return Err(format!(
            "STALE_GENERATION: expected {expected}, current {}",
            workspace.generation
        ));
    }
    Ok(())
}

fn validate_text(value: &str, label: &str, max_bytes: usize) -> Result<(), String> {
    if value.trim().is_empty() {
        return Err(format!("{label} is required"));
    }
    if value.len() > max_bytes {
        return Err(format!("{label} is too long"));
    }
    Ok(())
}

fn normalize_keywords(values: Vec<String>) -> Vec<String> {
    let mut seen = BTreeSet::new();
    values
        .into_iter()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty() && seen.insert(value.to_lowercase()))
        .take(40)
        .collect()
}

fn is_stopword(term: &str) -> bool {
    matches!(
        term,
        "그리고"
            | "하지만"
            | "그래서"
            | "때문에"
            | "있는"
            | "있다"
            | "없다"
            | "것이"
            | "것을"
            | "것은"
            | "것에"
            | "으로"
            | "에서"
            | "이다"
            | "하는"
            | "했다"
            | "한다"
            | "수도"
            | "대한"
            | "통해"
            | "위해"
            | "관련"
            | "경우"
            | "정도"
            | "지금"
            | "오늘"
            | "the"
            | "this"
            | "that"
            | "with"
            | "from"
            | "into"
            | "will"
            | "have"
            | "has"
            | "had"
            | "are"
            | "was"
            | "were"
            | "been"
            | "you"
            | "your"
            | "and"
            | "for"
            | "not"
            | "but"
            | "can"
            | "use"
            | "using"
            | "how"
            | "why"
            | "what"
            | "when"
            | "where"
    )
}

fn strip_korean_particle(term: &str) -> &str {
    const SUFFIXES: &[&str] = &[
        "에서", "으로", "까지", "부터", "에게", "한테", "처럼", "보다", "이라", "로서", "로써",
        "은", "는", "이", "가", "을", "를", "의", "에", "로", "과", "와", "도", "만",
    ];
    for suffix in SUFFIXES {
        if let Some(stem) = term.strip_suffix(suffix) {
            if stem.chars().count() >= 2 && stem.chars().any(|c| ('가'..='힣').contains(&c)) {
                return stem;
            }
        }
    }
    term
}

/// Pure-Rust bilingual tokenizer (Korean particle stripping + English normalization).
pub fn extract_content_terms(text: &str) -> Vec<String> {
    let mut terms = Vec::new();
    let mut current = String::new();
    let flush = |buf: &mut String, out: &mut Vec<String>| {
        let raw = std::mem::take(buf);
        if raw.is_empty() {
            return;
        }
        let stem = strip_korean_particle(&raw);
        let len = stem.chars().count();
        if (2..=32).contains(&len)
            && !stem.chars().all(|c| c.is_ascii_digit())
            && !is_stopword(stem)
        {
            out.push(stem.to_string());
        }
    };

    for ch in text.chars().flat_map(char::to_lowercase) {
        if ch.is_alphanumeric() {
            current.push(ch);
        } else {
            flush(&mut current, &mut terms);
        }
    }
    flush(&mut current, &mut terms);
    terms
}

/// Pure-Rust YAKE/TF-IDF inspired keyword extractor: boosts title/position weight and IDF
/// across the vault so notes automatically receive high-signal topical tags with zero manual effort.
pub fn auto_extract_tags(
    title: &str,
    body: &str,
    corpus: &[KnowledgeCard],
    max_tags: usize,
) -> Vec<String> {
    if max_tags == 0 {
        return Vec::new();
    }
    let mut doc_freq: BTreeMap<String, usize> = BTreeMap::new();
    for card in corpus {
        let mut seen = BTreeSet::new();
        for term in extract_content_terms(&card.title)
            .into_iter()
            .chain(extract_content_terms(&card.body))
            .chain(card.keywords.iter().flat_map(|k| extract_content_terms(k)))
        {
            if seen.insert(term.clone()) {
                *doc_freq.entry(term).or_insert(0) += 1;
            }
        }
    }

    let mut scores: BTreeMap<String, f64> = BTreeMap::new();
    let total_docs = corpus.len() as f64 + 1.5;

    let title_terms = extract_content_terms(title);
    let body_preview: String = body.chars().take(4000).collect();
    let body_terms = extract_content_terms(&body_preview);

    for term in &title_terms {
        let df = *doc_freq.get(term).unwrap_or(&0) as f64;
        let idf = (total_docs / (df + 0.5)).ln().max(0.2) + 1.0;
        *scores.entry(term.clone()).or_insert(0.0) += 2.5 * idf;
    }

    let total_body = body_terms.len().max(1) as f64;
    for (idx, term) in body_terms.iter().enumerate() {
        let df = *doc_freq.get(term).unwrap_or(&0) as f64;
        let idf = (total_docs / (df + 0.5)).ln().max(0.2) + 1.0;
        let pos_boost = 1.0 + 0.25 * (1.0 - (idx as f64 / total_body));
        *scores.entry(term.clone()).or_insert(0.0) += pos_boost * idf;
    }

    for pair in title_terms.windows(2) {
        if pair[0] != pair[1] {
            let phrase = format!("{} {}", pair[0], pair[1]);
            *scores.entry(phrase).or_insert(0.0) += 1.9;
        }
    }

    let mut ranked: Vec<(String, f64)> = scores.into_iter().collect();
    ranked.sort_by(|a, b| {
        b.1.partial_cmp(&a.1)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.0.cmp(&b.0))
    });
    ranked
        .into_iter()
        .take(max_tags)
        .map(|(term, _)| term)
        .collect()
}

fn enrich_keywords(
    existing: Vec<String>,
    title: &str,
    body: &str,
    corpus: &[KnowledgeCard],
) -> Vec<String> {
    let mut combined = existing;
    combined.extend(auto_extract_tags(title, body, corpus, 6));
    normalize_keywords(combined)
}

/// Automatically creates Local Zettelkasten edges between `card_id` and existing cards
/// sharing sufficient tags/content terms so notes self-organize without manual linking.
fn auto_link_card(workspace: &mut KnowledgeWorkspace, card_id: &str, max_links: usize) {
    if max_links == 0 {
        return;
    }
    let Some(source) = workspace.cards.iter().find(|c| c.id == card_id).cloned() else {
        return;
    };
    let source_tags: BTreeSet<String> = source
        .keywords
        .iter()
        .map(|k| k.trim().to_lowercase())
        .filter(|k| !k.is_empty())
        .collect();
    let source_terms = suggestion_tokens(&source);

    let already_linked: BTreeSet<String> = workspace
        .links
        .iter()
        .filter(|e| e.from_id == card_id || e.to_id == card_id)
        .flat_map(|e| [e.from_id.clone(), e.to_id.clone()])
        .filter(|id| id != card_id)
        .collect();

    let mut candidates: Vec<(String, String, f64, Vec<String>)> = Vec::new();
    for other in &workspace.cards {
        if other.id == card_id || already_linked.contains(&other.id) {
            continue;
        }
        let other_tags: BTreeSet<String> = other
            .keywords
            .iter()
            .map(|k| k.trim().to_lowercase())
            .filter(|k| !k.is_empty())
            .collect();
        let shared_tags: Vec<String> = source_tags.intersection(&other_tags).cloned().collect();
        let other_terms = suggestion_tokens(other);
        let shared_terms: Vec<String> = source_terms.intersection(&other_terms).cloned().collect();

        let score = (shared_tags.len() as f64) * 2.0 + (shared_terms.len() as f64);
        if shared_tags.len() >= 1 || shared_terms.len() >= 2 || score >= 2.5 {
            let mut evidence = shared_tags;
            for term in shared_terms {
                if !evidence.contains(&term) {
                    evidence.push(term);
                }
            }
            candidates.push((other.id.clone(), other.title.clone(), score, evidence));
        }
    }

    candidates.sort_by(|a, b| {
        b.2.partial_cmp(&a.2)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.1.cmp(&b.1))
    });

    for (target_id, target_title, _, evidence) in candidates.into_iter().take(max_links) {
        let preview = evidence
            .iter()
            .take(4)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ");
        let _ = add_link_to_workspace(
            workspace,
            NewKnowledgeLink {
                from_id: card_id.to_string(),
                to_id: target_id,
                reason: format!("자동 태그 연결: {preview}"),
                bridge: format!(
                    "\"{}\"와 \"{}\"가 공통 주제({preview})로 자동 연결되었습니다.",
                    source.title, target_title
                ),
                origin: LinkOrigin::Local,
            },
        );
    }
}

fn add_link_to_workspace(
    workspace: &mut KnowledgeWorkspace,
    input: NewKnowledgeLink,
) -> Result<KnowledgeEdge, String> {
    if input.from_id == input.to_id {
        return Err("A thought cannot link to itself".into());
    }
    let ids = workspace
        .cards
        .iter()
        .map(|card| card.id.as_str())
        .collect::<BTreeSet<_>>();
    if !ids.contains(input.from_id.as_str()) || !ids.contains(input.to_id.as_str()) {
        return Err("Both linked cards must exist in this vault".into());
    }
    if let Some(existing) = workspace
        .links
        .iter()
        .find(|edge| edge.from_id == input.from_id && edge.to_id == input.to_id)
    {
        return Ok(existing.clone());
    }

    let edge = KnowledgeEdge {
        id: Uuid::new_v4().to_string(),
        from_id: input.from_id,
        to_id: input.to_id,
        reason: input.reason.trim().to_string(),
        bridge: input.bridge.trim().to_string(),
        origin: input.origin,
        created_at_ms: now_ms(),
    };
    workspace.links.push(edge.clone());
    Ok(edge)
}

fn import_legacy_navigator(
    workspace: &mut KnowledgeWorkspace,
    migration_key: &str,
    snapshot: LegacyNavigatorSnapshot,
) -> Result<(), String> {
    validate_text(migration_key, "Migration key", 120)?;
    if workspace
        .completed_migrations
        .iter()
        .any(|key| key == migration_key)
    {
        return Ok(());
    }
    if snapshot.draft_text.len() > 100_000 {
        return Err("Legacy writing tray exceeds the supported size".into());
    }

    let mut id_map = BTreeMap::new();
    for thought in snapshot.thoughts {
        if thought.id.starts_with("sample-") {
            continue;
        }
        if thought.id.trim().is_empty() {
            continue;
        }
        validate_text(&thought.title, "Legacy thought title", 240)?;
        if thought.body.len() > 200_000 {
            return Err("Legacy thought content is too large".into());
        }
        if id_map.contains_key(&thought.id) {
            continue;
        }
        let id = Uuid::new_v4().to_string();
        let timestamp = if thought.created_at_ms == 0 {
            now_ms()
        } else {
            thought.created_at_ms
        };
        let source_label = if thought.source.trim().is_empty() || thought.source == "sample" {
            "직접 기록".to_string()
        } else {
            thought.source.trim().to_string()
        };
        workspace.cards.push(KnowledgeCard {
            id: id.clone(),
            title: thought.title.trim().to_string(),
            bucket: ParaBucket::Resources,
            stage: CodeStage::Capture,
            source: SourceCitation {
                label: source_label,
                uri: None,
                locator: None,
            },
            body: thought.body,
            keywords: normalize_keywords(thought.tags),
            distilled_summaries: Vec::new(),
            created_at_ms: timestamp,
            updated_at_ms: timestamp,
        });
        id_map.insert(thought.id, id);
    }

    for connection in snapshot.connections {
        if connection.kind == "sample" {
            continue;
        }
        let Some(from_id) = id_map.get(&connection.from_id) else {
            continue;
        };
        let Some(to_id) = id_map.get(&connection.to_id) else {
            continue;
        };
        let origin = match connection.kind.as_str() {
            "ai" => LinkOrigin::Ai,
            "manual" => LinkOrigin::Manual,
            _ => LinkOrigin::Local,
        };
        add_link_to_workspace(
            workspace,
            NewKnowledgeLink {
                from_id: from_id.clone(),
                to_id: to_id.clone(),
                reason: connection.reason,
                bridge: connection.bridge,
                origin,
            },
        )?;
    }

    let mut draft_ids = Vec::new();
    for legacy_id in snapshot.draft_ids {
        if let Some(id) = id_map.get(&legacy_id) {
            if !draft_ids.contains(id) {
                draft_ids.push(id.clone());
            }
        }
    }
    if !draft_ids.is_empty() || !snapshot.draft_text.is_empty() {
        workspace.draft = KnowledgeDraft {
            card_ids: draft_ids,
            text: snapshot.draft_text,
        };
    }
    workspace
        .completed_migrations
        .push(migration_key.to_string());
    Ok(())
}

fn suggestion_tokens(card: &KnowledgeCard) -> BTreeSet<String> {
    let mut tokens = BTreeSet::new();
    for term in extract_content_terms(&card.title)
        .into_iter()
        .chain(extract_content_terms(&card.body))
        .chain(card.keywords.iter().flat_map(|k| extract_content_terms(k)))
    {
        tokens.insert(term);
    }
    tokens
}

fn local_suggestions(
    workspace: &KnowledgeWorkspace,
    card_id: &str,
    limit: usize,
) -> Result<Vec<LinkSuggestion>, String> {
    let source = workspace
        .cards
        .iter()
        .find(|card| card.id == card_id)
        .ok_or_else(|| "Knowledge card was not found".to_string())?;
    let source_tokens = suggestion_tokens(source);
    let linked = workspace
        .links
        .iter()
        .filter(|edge| edge.from_id == card_id || edge.to_id == card_id)
        .flat_map(|edge| [edge.from_id.as_str(), edge.to_id.as_str()])
        .filter(|id| *id != card_id)
        .collect::<BTreeSet<_>>();

    let mut suggestions = workspace
        .cards
        .iter()
        .filter(|card| card.id != card_id && !linked.contains(card.id.as_str()))
        .filter_map(|card| {
            let shared_terms = source_tokens
                .intersection(&suggestion_tokens(card))
                .cloned()
                .collect::<Vec<_>>();
            if shared_terms.is_empty() {
                return None;
            }
            let reason = format!(
                "공통 키워드 {}개가 있습니다: {}",
                shared_terms.len(),
                shared_terms
                    .iter()
                    .take(4)
                    .cloned()
                    .collect::<Vec<_>>()
                    .join(", ")
            );
            let bridge = format!(
                "\"{}\"의 '{}' 관점이 \"{}\"의 생각과 이어질 수 있습니다.",
                source.title,
                shared_terms
                    .first()
                    .map(String::as_str)
                    .unwrap_or("공통 주제"),
                card.title
            );
            Some((
                shared_terms.len(),
                LinkSuggestion {
                    target_id: card.id.clone(),
                    target_title: card.title.clone(),
                    reason,
                    bridge,
                    shared_terms,
                },
            ))
        })
        .collect::<Vec<_>>();
    suggestions.sort_by(|left, right| {
        right
            .0
            .cmp(&left.0)
            .then_with(|| left.1.target_title.cmp(&right.1.target_title))
    });
    Ok(suggestions
        .into_iter()
        .take(limit.clamp(1, 20))
        .map(|(_, suggestion)| suggestion)
        .collect())
}

fn export_markdown(
    workspace: &KnowledgeWorkspace,
    title: &str,
    card_ids: &[String],
) -> Result<String, String> {
    validate_text(title, "Draft title", 240)?;
    if card_ids.is_empty() {
        return Err("Select at least one card to express a draft".into());
    }
    let mode_label = match &workspace.profile.mode {
        WorkflowMode::CodePara => "CODE + PARA",
        WorkflowMode::Zettelkasten => "Zettelkasten",
        WorkflowMode::Custom => "Custom workflow",
    };
    let mut markdown = format!(
        "# {title}\n\n> Workflow: **{}** · {mode_label}\n\n## Assembled ideas\n\n",
        workspace.profile.name
    );
    let mut references = Vec::new();
    for id in card_ids {
        let card = workspace
            .cards
            .iter()
            .find(|card| &card.id == id)
            .ok_or_else(|| format!("Knowledge card {id} was not found"))?;
        markdown.push_str(&format!("### {}\n\n", card.title));
        if let Some(summary) = card.distilled_summaries.last() {
            markdown.push_str(&format!("{}\n\n", summary));
        } else {
            markdown.push_str(&format!("{}\n\n", card.body));
        }
        let mut reference = format!("- {} — {}", card.title, card.source.label);
        if let Some(uri) = &card.source.uri {
            reference.push_str(&format!(" ({uri})"));
        }
        if let Some(locator) = &card.source.locator {
            reference.push_str(&format!(" [{locator}]"));
        }
        references.push(reference);
        for edge in workspace
            .links
            .iter()
            .filter(|edge| edge.from_id == card.id && card_ids.contains(&edge.to_id))
        {
            if !edge.bridge.is_empty() {
                markdown.push_str(&format!("> **Bridge:** {}\n\n", edge.bridge));
            }
        }
    }
    markdown.push_str("## References & sources\n\n");
    markdown.push_str(&references.join("\n"));
    markdown.push_str("\n\n## Method and implementation references\n\n");
    markdown.push_str(
        "These sources informed the workflow design. The AIEB Rust implementation is separate.\n\n",
    );
    markdown.push_str("- Tiago Forte, [Building a Second Brain: The Definitive Introductory Guide](https://fortelabs.com/blog/basboverview/) — CODE workflow.\n");
    markdown.push_str("- Tiago Forte, [The PARA Method](https://fortelabs.com/blog/para/).\n");
    markdown.push_str("- Tiago Forte, [Progressive Summarization](https://fortelabs.com/blog/progressive-summarization/).\n");
    markdown.push_str(
        "- [AgriciDaniel/claude-obsidian](https://github.com/AgriciDaniel/claude-obsidian).\n",
    );
    markdown.push_str("- [supre/memspren](https://github.com/supre/memspren).\n");
    markdown.push_str("- [faith-ogun/second-brain](https://github.com/faith-ogun/second-brain).\n");
    markdown.push('\n');
    Ok(markdown)
}

#[tauri::command]
pub fn aieb_knowledge_get_workspace(app: AppHandle) -> Result<KnowledgeWorkspace, String> {
    let _guard = storage_lock()?;
    load_workspace(&vault_root(&app)?)
}

#[tauri::command]
pub fn aieb_knowledge_capture(
    app: AppHandle,
    expected_generation: u64,
    input: NewKnowledgeCard,
) -> Result<KnowledgeWorkspace, String> {
    validate_text(&input.title, "Card title", 240)?;
    validate_text(&input.source.label, "Source citation", 1000)?;
    if input.body.len() > 200_000 {
        return Err("Card content is too large".into());
    }
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        let timestamp = now_ms();
        let new_id = Uuid::new_v4().to_string();
        let clean_title = input.title.trim().to_string();
        let enriched_keywords = enrich_keywords(
            input.keywords,
            &clean_title,
            &input.body,
            &workspace.cards,
        );
        workspace.cards.push(KnowledgeCard {
            id: new_id.clone(),
            title: clean_title,
            bucket: input.bucket,
            stage: CodeStage::Capture,
            source: input.source,
            body: input.body,
            keywords: enriched_keywords,
            distilled_summaries: Vec::new(),
            created_at_ms: timestamp,
            updated_at_ms: timestamp,
        });
        auto_link_card(workspace, &new_id, 3);
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_delete_card(
    app: AppHandle,
    expected_generation: u64,
    card_id: String,
) -> Result<KnowledgeWorkspace, String> {
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        let previous_count = workspace.cards.len();
        workspace.cards.retain(|card| card.id != card_id);
        if workspace.cards.len() == previous_count {
            return Err("Knowledge card was not found".into());
        }
        workspace
            .links
            .retain(|link| link.from_id != card_id && link.to_id != card_id);
        workspace.draft.card_ids.retain(|id| id != &card_id);
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_update_card(
    app: AppHandle,
    expected_generation: u64,
    update: KnowledgeCardUpdate,
) -> Result<KnowledgeWorkspace, String> {
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        let target_id = update.card_id.clone();
        let mut content_changed = false;
        let corpus: Vec<KnowledgeCard> = workspace
            .cards
            .iter()
            .filter(|c| c.id != target_id)
            .cloned()
            .collect();
        let card = workspace
            .cards
            .iter_mut()
            .find(|card| card.id == update.card_id)
            .ok_or_else(|| "Knowledge card was not found".to_string())?;
        if let Some(title) = update.title {
            validate_text(&title, "Card title", 240)?;
            card.title = title.trim().to_string();
            content_changed = true;
        }
        if let Some(bucket) = update.bucket {
            card.bucket = bucket;
            card.stage = CodeStage::Organize;
        }
        if let Some(source) = update.source {
            validate_text(&source.label, "Source citation", 1000)?;
            card.source = source;
        }
        if let Some(body) = update.body {
            if body.len() > 200_000 {
                return Err("Card content is too large".into());
            }
            card.body = body;
            content_changed = true;
        }
        if let Some(keywords) = update.keywords {
            card.keywords = enrich_keywords(keywords, &card.title, &card.body, &corpus);
        } else if content_changed {
            card.keywords = enrich_keywords(
                std::mem::take(&mut card.keywords),
                &card.title,
                &card.body,
                &corpus,
            );
        }
        card.updated_at_ms = now_ms();
        if content_changed {
            auto_link_card(workspace, &target_id, 3);
        }
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_distill(
    app: AppHandle,
    expected_generation: u64,
    card_id: String,
    summary: String,
) -> Result<KnowledgeWorkspace, String> {
    validate_text(&summary, "Distilled summary", 4000)?;
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        let card = workspace
            .cards
            .iter_mut()
            .find(|card| card.id == card_id)
            .ok_or_else(|| "Knowledge card was not found".to_string())?;
        card.distilled_summaries.push(summary.trim().to_string());
        card.stage = CodeStage::Distill;
        card.updated_at_ms = now_ms();
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_add_link(
    app: AppHandle,
    expected_generation: u64,
    input: NewKnowledgeLink,
) -> Result<KnowledgeWorkspace, String> {
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        add_link_to_workspace(workspace, input)?;
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_set_draft(
    app: AppHandle,
    expected_generation: u64,
    draft: KnowledgeDraft,
) -> Result<KnowledgeWorkspace, String> {
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        validate_draft(workspace, &draft)?;
        workspace.draft = draft;
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_local_suggestions(
    app: AppHandle,
    card_id: String,
    limit: Option<usize>,
) -> Result<Vec<LinkSuggestion>, String> {
    let _guard = storage_lock()?;
    let workspace = load_workspace(&vault_root(&app)?)?;
    local_suggestions(&workspace, &card_id, limit.unwrap_or(6))
}

#[tauri::command]
pub fn aieb_knowledge_migrate_legacy_navigator(
    app: AppHandle,
    expected_generation: u64,
    migration_key: String,
    snapshot: LegacyNavigatorSnapshot,
) -> Result<KnowledgeWorkspace, String> {
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        import_legacy_navigator(workspace, &migration_key, snapshot)
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_set_profile(
    app: AppHandle,
    expected_generation: u64,
    profile: WorkflowProfile,
) -> Result<KnowledgeWorkspace, String> {
    profile.validate()?;
    let (_, workspace) = with_workspace(&app, |workspace| {
        check_generation(workspace, expected_generation)?;
        workspace.profile = profile;
        Ok(())
    })?;
    Ok(workspace)
}

#[tauri::command]
pub fn aieb_knowledge_export_draft(
    app: AppHandle,
    title: String,
    card_ids: Vec<String>,
    draft_text: Option<String>,
) -> Result<ExportReceipt, String> {
    let _guard = storage_lock()?;
    let root = vault_root(&app)?;
    let workspace = load_workspace(&root)?;
    let mut markdown = export_markdown(&workspace, &title, &card_ids)?;
    if let Some(draft_text) = draft_text {
        if draft_text.len() > 100_000 {
            return Err("Writing draft exceeds the supported size".into());
        }
        if !draft_text.trim().is_empty() {
            markdown.push_str("\n## Working draft\n\n");
            markdown.push_str(draft_text.trim());
            markdown.push('\n');
        }
    }
    let drafts = root.join("drafts");
    fs::create_dir_all(&drafts)
        .map_err(|error| format!("Could not create drafts folder: {error}"))?;
    let path = drafts.join(format!("draft-{}.md", Uuid::new_v4()));
    atomic_write(&path, markdown.as_bytes())?;
    Ok(ExportReceipt {
        path: path.to_string_lossy().into_owned(),
        card_count: card_ids.len(),
    })
}

fn persist_to(root: &Path, workspace: &KnowledgeWorkspace) -> Result<(), String> {
    persist_workspace(root, workspace)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_root(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("aieb-second-brain-{label}-{}", Uuid::new_v4()))
    }

    fn card(title: &str, body: &str, keywords: &[&str]) -> KnowledgeCard {
        let timestamp = now_ms();
        KnowledgeCard {
            id: Uuid::new_v4().to_string(),
            title: title.into(),
            bucket: ParaBucket::Resources,
            stage: CodeStage::Capture,
            source: SourceCitation {
                label: "Building a Second Brain".into(),
                uri: Some("https://fortelabs.com/blog/para/".into()),
                locator: Some("chapter 2".into()),
            },
            body: body.into(),
            keywords: keywords.iter().map(|value| (*value).into()).collect(),
            distilled_summaries: Vec::new(),
            created_at_ms: timestamp,
            updated_at_ms: timestamp,
        }
    }

    #[test]
    fn default_profile_exposes_all_code_and_para_steps() {
        let profile = WorkflowProfile::default();
        profile.validate().unwrap();
        assert_eq!(profile.code_order.len(), 4);
        assert_eq!(profile.para_order.len(), 4);
        assert!(profile
            .modules
            .iter()
            .any(|module| module.id == "knowledge-graph"));
    }

    #[test]
    fn writing_tray_is_validated_and_persisted() {
        let root = test_root("draft");
        let saved = card("Saved card", "Body", &[]);
        let id = saved.id.clone();
        let mut workspace = KnowledgeWorkspace::default();
        workspace.cards.push(saved);
        workspace.draft = KnowledgeDraft {
            card_ids: vec![id.clone()],
            text: "A working paragraph".into(),
        };
        validate_draft(&workspace, &workspace.draft).unwrap();
        persist_to(&root, &workspace).unwrap();

        let loaded = load_workspace(&root).unwrap();
        assert_eq!(loaded.draft, workspace.draft);

        let duplicate = KnowledgeDraft {
            card_ids: vec![id.clone(), id],
            text: String::new(),
        };
        assert!(validate_draft(&workspace, &duplicate).is_err());
        let unknown = KnowledgeDraft {
            card_ids: vec![Uuid::new_v4().to_string()],
            text: String::new(),
        };
        assert!(validate_draft(&workspace, &unknown).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn legacy_navigator_migration_preserves_cards_links_and_draft_once() {
        let mut workspace = KnowledgeWorkspace::default();
        let snapshot = LegacyNavigatorSnapshot {
            thoughts: vec![
                LegacyNavigatorThought {
                    id: "sample-question".into(),
                    title: "Sample".into(),
                    body: "Seed content".into(),
                    tags: vec![],
                    source: "sample".into(),
                    created_at_ms: 1,
                },
                LegacyNavigatorThought {
                    id: "old-one".into(),
                    title: "One".into(),
                    body: "First thought".into(),
                    tags: vec!["idea".into()],
                    source: "Book A".into(),
                    created_at_ms: 42,
                },
                LegacyNavigatorThought {
                    id: "old-two".into(),
                    title: "Two".into(),
                    body: "Second thought".into(),
                    tags: vec!["idea".into()],
                    source: "Book B".into(),
                    created_at_ms: 43,
                },
            ],
            connections: vec![
                LegacyNavigatorConnection {
                    from_id: "sample-question".into(),
                    to_id: "old-one".into(),
                    reason: "sample".into(),
                    bridge: String::new(),
                    kind: "sample".into(),
                },
                LegacyNavigatorConnection {
                    from_id: "old-one".into(),
                    to_id: "old-two".into(),
                    reason: "shared theme".into(),
                    bridge: "Bridge".into(),
                    kind: "ai".into(),
                },
            ],
            draft_ids: vec!["old-one".into(), "sample-question".into()],
            draft_text: "Saved draft".into(),
        };

        import_legacy_navigator(&mut workspace, "navigator-v1", snapshot).unwrap();
        assert_eq!(workspace.cards.len(), 2);
        assert_eq!(workspace.cards[0].created_at_ms, 42);
        assert_eq!(workspace.cards[0].source.label, "Book A");
        assert_eq!(workspace.links.len(), 1);
        assert_eq!(workspace.links[0].origin, LinkOrigin::Ai);
        assert_eq!(workspace.draft.card_ids.len(), 1);
        assert_eq!(workspace.draft.text, "Saved draft");

        import_legacy_navigator(
            &mut workspace,
            "navigator-v1",
            LegacyNavigatorSnapshot {
                thoughts: vec![],
                connections: vec![],
                draft_ids: vec![],
                draft_text: String::new(),
            },
        )
        .unwrap();
        assert_eq!(workspace.cards.len(), 2);
        assert_eq!(workspace.links.len(), 1);
    }

    #[test]
    fn invalid_profile_order_is_rejected() {
        let mut profile = WorkflowProfile::default();
        profile.code_order[3] = CodeStage::Capture;
        assert!(profile.validate().is_err());

        let mut profile = WorkflowProfile::default();
        profile
            .presentation_tokens
            .insert("surface".into(), "red;display:none".into());
        assert!(profile.validate().is_err());
    }

    #[test]
    fn local_suggestions_are_sorted_and_skip_existing_links() {
        let first = card(
            "관찰 기록",
            "작은 변화에서 질문을 찾는다",
            &["관찰", "질문"],
        );
        let second = card(
            "질문 카드",
            "관찰을 통해 배움의 실마리를 찾는다",
            &["관찰", "배움"],
        );
        let third = card(
            "연결 카드",
            "질문과 관찰을 함께 살핀다",
            &["관찰", "질문", "생각"],
        );
        let mut workspace = KnowledgeWorkspace::default();
        workspace.cards = vec![first.clone(), second.clone(), third.clone()];
        let suggestions = local_suggestions(&workspace, &first.id, 6).unwrap();
        assert_eq!(suggestions.len(), 2);
        assert_eq!(suggestions[0].target_id, second.id);
        assert!(!suggestions[0].shared_terms.is_empty());

        add_link_to_workspace(
            &mut workspace,
            NewKnowledgeLink {
                from_id: first.id.clone(),
                to_id: second.id.clone(),
                reason: "accepted".into(),
                bridge: String::new(),
                origin: LinkOrigin::Manual,
            },
        )
        .unwrap();
        let suggestions = local_suggestions(&workspace, &first.id, 6).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(suggestions[0].target_id, third.id);
    }

    #[test]
    fn markdown_notes_round_trip_and_keep_external_body_edits() {
        let root = test_root("roundtrip");
        let original = card("Capture source", "첫 문장\n\n둘째 문장", &["capture"]);
        let mut workspace = KnowledgeWorkspace::default();
        workspace.cards.push(original.clone());
        persist_to(&root, &workspace).unwrap();

        let loaded = load_workspace(&root).unwrap();
        assert_eq!(loaded.cards[0], original);

        let note = note_path(&root, &original.id).unwrap();
        let markdown = fs::read_to_string(&note).unwrap();
        let edited = markdown.replace("첫 문장\n\n둘째 문장", "외부 편집기에서 바꾼 원문");
        fs::write(note, edited).unwrap();
        let loaded = load_workspace(&root).unwrap();
        assert_eq!(loaded.cards[0].body, "외부 편집기에서 바꾼 원문");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn stale_generation_rejects_mutations_without_losing_cards() {
        let root = test_root("generation");
        let mut workspace = KnowledgeWorkspace::default();
        workspace.generation = 3;
        workspace.cards.push(card("Keep", "original", &[]));
        persist_to(&root, &workspace).unwrap();

        let loaded = load_workspace(&root).unwrap();
        assert!(check_generation(&loaded, 2)
            .unwrap_err()
            .starts_with("STALE_GENERATION"));
        assert_eq!(load_workspace(&root).unwrap().cards.len(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn profile_changes_preserve_cards_and_advance_generation() {
        let root = test_root("profile");
        let mut workspace = KnowledgeWorkspace::default();
        workspace.cards.push(card("Preserved", "unchanged", &[]));
        workspace.profile.mode = WorkflowMode::Zettelkasten;
        workspace.profile.name = "Research mode".into();
        workspace.generation += 1;
        persist_to(&root, &workspace).unwrap();

        let loaded = load_workspace(&root).unwrap();
        assert_eq!(loaded.profile.mode, WorkflowMode::Zettelkasten);
        assert_eq!(loaded.cards[0].title, "Preserved");
        assert_eq!(loaded.generation, 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn express_draft_keeps_source_references() {
        let source_card = card("Knowledge fragment", "An idea worth combining.", &["idea"]);
        let id = source_card.id.clone();
        let mut workspace = KnowledgeWorkspace::default();
        workspace.cards.push(source_card);

        let output = export_markdown(&workspace, "A connected draft", &[id]).unwrap();
        assert!(output.contains("# A connected draft"));
        assert!(output.contains("> Workflow: **CODE + PARA** · CODE + PARA"));
        assert!(output.contains("Building a Second Brain"));
        assert!(output.contains("https://fortelabs.com/blog/para/"));
        assert!(output.contains("https://github.com/AgriciDaniel/claude-obsidian"));
        assert!(output.contains("https://github.com/supre/memspren"));
        assert!(output.contains("https://github.com/faith-ogun/second-brain"));
        assert!(output.contains("An idea worth combining."));
    }

    #[test]
    fn auto_tagging_extracts_korean_and_english_tags_without_manual_input() {
        let corpus = vec![card(
            "Local Storage Benchmark",
            "IndexedDB latency matters on mobile browsers.",
            &[],
        )];
        let tags = auto_extract_tags(
            "제텔카스텐 동기화 구조",
            "델타 동기화와 PostgreSQL 블록은 오프라인 메모리의 일관성을 보장한다. Rust tokenization handles Korean particles cleanly.",
            &corpus,
            6,
        );
        assert!(!tags.is_empty());
        assert!(tags.iter().any(|t| t == "동기화" || t == "제텔카스텐"));
        assert!(tags.iter().any(|t| t == "postgresql" || t == "rust"));
    }

    #[test]
    fn auto_linking_connects_topically_related_cards_automatically() {
        let mut workspace = KnowledgeWorkspace::default();
        let mut first = card(
            "블록 기반 노트 동기화",
            "오프라인 큐에서 델타 블록을 백그라운드 워커가 전송한다.",
            &[],
        );
        first.keywords = auto_extract_tags(&first.title, &first.body, &workspace.cards, 6);
        let mut second = card(
            "오프라인 델타 워커 설계",
            "네트워크가 끊겨도 델타 블록 큐를 로컬에 기록한다.",
            &[],
        );
        second.keywords = auto_extract_tags(&second.title, &second.body, &[first.clone()], 6);
        let second_id = second.id.clone();
        workspace.cards = vec![first, second];

        auto_link_card(&mut workspace, &second_id, 3);
        assert_eq!(workspace.links.len(), 1);
        assert_eq!(workspace.links[0].origin, LinkOrigin::Local);
        assert!(workspace.links[0].reason.contains("자동 태그 연결"));
    }
}
