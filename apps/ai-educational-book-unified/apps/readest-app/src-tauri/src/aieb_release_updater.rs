#[cfg(target_os = "windows")]
use std::io::Write;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::path::{Path, PathBuf};
#[cfg(target_os = "windows")]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(target_os = "windows")]
use std::time::{SystemTime, UNIX_EPOCH};
#[cfg(target_os = "windows")]
use tauri::Emitter;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const MAX_INSTALLER_BYTES: u64 = 300 * 1024 * 1024;
#[cfg(target_os = "windows")]
const MIN_INSTALLER_BYTES: u64 = 80 * 1024 * 1024;
#[cfg(target_os = "windows")]
const MIN_ROLLBACK_BYTES: u64 = 75 * 1024 * 1024;
#[cfg(target_os = "windows")]
const RELEASE_BASE: &str = "https://github.com/delight0517/ai-educational-book/releases/download";

#[cfg(target_os = "windows")]
static AIEB_UPDATE_CANCELLED: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "windows")]
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressPayload {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: u8,
    pub stage: String,
}

#[cfg(target_os = "windows")]
pub fn validate_release_update_target(
    download_url: &str,
    version: &str,
    tag_name: &str,
) -> Result<(), String> {
    let tag_version = tag_name
        .strip_prefix("unified-")
        .or_else(|| tag_name.strip_prefix('v'))
        .ok_or_else(|| "공식 릴리스 태그 형식이 올바르지 않습니다.".to_string())?;
    if tag_version != version
        || tag_name.is_empty()
        || !tag_name
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '.' | '+'))
    {
        return Err("업데이트 버전이 공식 릴리스와 일치하지 않습니다.".to_string());
    }

    let expected_url = format!("{RELEASE_BASE}/{tag_name}/AI-Educational-Book-Setup.exe");
    if download_url != expected_url {
        return Err("공식 AIEB 설치 파일 주소가 아닙니다.".to_string());
    }
    Ok(())
}

#[cfg(target_os = "windows")]
pub fn parse_sha256sums_for_setup_exe(checksum_text: &str) -> Option<String> {
    checksum_text.lines().find_map(|line| {
        let mut columns = line.split_whitespace();
        let hash = columns.next()?;
        let name = columns.next()?.trim_start_matches('*');
        (name.eq_ignore_ascii_case("AI-Educational-Book-Setup.exe")
            && hash.len() == 64
            && hash.chars().all(|ch| ch.is_ascii_hexdigit()))
        .then(|| hash.to_ascii_lowercase())
    })
}

#[cfg(target_os = "windows")]
fn compute_file_sha256(path: &Path) -> Result<String, String> {
    let mut cmd = std::process::Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "(Get-FileHash -LiteralPath $env:AIEB_HASH_PATH -Algorithm SHA256).Hash",
    ])
    .env("AIEB_HASH_PATH", path)
    .creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("체크섬 계산기를 시작하지 못했습니다: {e}"))?;
    if !output.status.success() {
        return Err("파일 SHA-256 체크섬을 계산하지 못했습니다.".to_string());
    }
    let hash = String::from_utf8_lossy(&output.stdout)
        .trim()
        .to_ascii_lowercase();
    if hash.len() != 64 || !hash.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return Err("계산된 SHA-256 체크섬 형식이 올바르지 않습니다.".to_string());
    }
    Ok(hash)
}

#[cfg(target_os = "windows")]
fn is_valid_rollback_filename(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("aieducationalbook-") && lower.ends_with(".exe")
}

#[cfg(target_os = "windows")]
pub fn restore_latest_verified_rollback_with_min_bytes(
    install_root: &Path,
    min_bytes: u64,
) -> Result<String, String> {
    let rollback_root = install_root.join("recovery").join("install-rollback");
    if !rollback_root.is_dir() {
        return Err("복구 백업 폴더(recovery/install-rollback)를 찾을 수 없습니다.".to_string());
    }

    let mut candidates: Vec<PathBuf> = std::fs::read_dir(&rollback_root)
        .map_err(|e| format!("복구 백업 목록을 읽지 못했습니다: {e}"))?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(is_valid_rollback_filename)
        })
        .collect();

    candidates.sort_by(|a, b| b.file_name().cmp(&a.file_name()));

    let installed_exe = install_root.join("AiEducationalBook.exe");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();

    for backup in candidates {
        let Ok(meta) = std::fs::metadata(&backup) else {
            continue;
        };
        if meta.len() < min_bytes {
            continue;
        }
        let sidecar = PathBuf::from(format!("{}.sha256", backup.display()));
        let Ok(expected_raw) = std::fs::read_to_string(&sidecar) else {
            continue;
        };
        let expected_hash = expected_raw.trim().to_ascii_lowercase();
        if expected_hash.len() != 64 || !expected_hash.chars().all(|ch| ch.is_ascii_hexdigit()) {
            continue;
        }
        let Ok(backup_hash) = compute_file_sha256(&backup) else {
            continue;
        };
        if backup_hash != expected_hash {
            continue;
        }

        let staged_restore = install_root.join(format!("AiEducationalBook.exe.restore-{nonce}"));
        let prev_backup = install_root.join(format!("AiEducationalBook.exe.prev-{nonce}"));

        if std::fs::copy(&backup, &staged_restore).is_err() {
            let _ = std::fs::remove_file(&staged_restore);
            continue;
        }
        if compute_file_sha256(&staged_restore).ok().as_deref() != Some(backup_hash.as_str()) {
            let _ = std::fs::remove_file(&staged_restore);
            continue;
        }

        let had_existing = installed_exe.exists();
        if had_existing {
            if let Err(e) = std::fs::rename(&installed_exe, &prev_backup) {
                let _ = std::fs::remove_file(&staged_restore);
                return Err(format!("현재 실행 파일을 백업 위치로 이동하지 못했습니다: {e}"));
            }
        }

        if let Err(e) = std::fs::rename(&staged_restore, &installed_exe) {
            if had_existing {
                let _ = std::fs::rename(&prev_backup, &installed_exe);
            }
            let _ = std::fs::remove_file(&staged_restore);
            return Err(format!("복구된 실행 파일을 배치하지 못했습니다: {e}"));
        }

        if compute_file_sha256(&installed_exe).ok().as_deref() != Some(backup_hash.as_str()) {
            if had_existing {
                let _ = std::fs::remove_file(&installed_exe);
                let _ = std::fs::rename(&prev_backup, &installed_exe);
            }
            return Err("복구된 실행 파일의 무결성 검증에 실패했습니다.".to_string());
        }

        if had_existing {
            let _ = std::fs::remove_file(&prev_backup);
        }

        let backup_name = backup
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("이전 버전");
        return Ok(format!(
            "이전 안정 버전({backup_name})으로 복구되었습니다. 앱을 재시작하면 복구된 버전으로 실행됩니다."
        ));
    }

    Err("무결성이 검증된 이전 버전 백업을 찾지 못했습니다.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn aieb_cancel_release_update() -> Result<String, String> {
    AIEB_UPDATE_CANCELLED.store(true, Ordering::SeqCst);
    Ok("업데이트가 취소되었습니다.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub async fn aieb_rollback_release_update() -> Result<String, String> {
    let local_app_data = std::env::var_os("LOCALAPPDATA")
        .ok_or_else(|| "현재 Windows 사용자 설치 위치를 확인할 수 없습니다.".to_string())?;
    let install_root = PathBuf::from(local_app_data).join("AI Educational Book");
    restore_latest_verified_rollback_with_min_bytes(&install_root, MIN_ROLLBACK_BYTES)
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub async fn aieb_install_release_update(
    app: tauri::AppHandle,
    download_url: String,
    version: String,
    tag_name: String,
) -> Result<String, String> {
    AIEB_UPDATE_CANCELLED.store(false, Ordering::SeqCst);
    validate_release_update_target(&download_url, &version, &tag_name)?;
    let target = semver::Version::parse(&version).map_err(|_| "업데이트 버전 형식이 올바르지 않습니다.".to_string())?;
    let installed = app.package_info().version.clone();
    if target <= installed {
        return Err("현재 버전과 같거나 이전 버전으로 자동 업데이트할 수 없습니다.".to_string());
    }

    let local_app_data = std::env::var_os("LOCALAPPDATA")
        .ok_or_else(|| "현재 Windows 사용자 설치 위치를 확인할 수 없습니다.".to_string())?;
    let install_root = PathBuf::from(local_app_data).join("AI Educational Book");
    let installed_exe = install_root.join("AiEducationalBook.exe");
    let current_exe = std::env::current_exe()
        .map_err(|e| format!("실행 경로 확인 실패: {e}"))?
        .canonicalize()
        .map_err(|e| format!("현재 설치본 확인 실패: {e}"))?;
    let canonical_exe = installed_exe
        .canonicalize()
        .map_err(|e| format!("정본 설치본을 찾지 못했습니다: {e}"))?;
    if !current_exe
        .to_string_lossy()
        .eq_ignore_ascii_case(&canonical_exe.to_string_lossy())
    {
        return Err(
            "이 AIEB 사본은 정본 설치 위치에 있지 않습니다. 공식 설치 파일로 정본 설치를 먼저 복구해 주세요."
                .to_string(),
        );
    }

    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let stage_root =
        std::env::temp_dir().join(format!("AiebInAppUpdate-{}-{nonce}", std::process::id()));
    std::fs::create_dir(&stage_root)
        .map_err(|e| format!("업데이트 임시 공간을 만들지 못했습니다: {e}"))?;

    let emit_progress = |downloaded_bytes: u64, total_bytes: Option<u64>, percent: u8, stage: &str| {
        let _ = app.emit(
            "aieb-update-progress",
            UpdateProgressPayload {
                downloaded_bytes,
                total_bytes,
                percent,
                stage: stage.to_string(),
            },
        );
    };

    let result = async {
        emit_progress(0, None, 0, "checksum");

        let client = reqwest::Client::builder()
            .user_agent("AI-Educational-Book-Updater/1.0")
            .timeout(std::time::Duration::from_secs(10 * 60))
            .build()
            .map_err(|e| format!("HTTP 클라이언트 오류: {e}"))?;

        let checksum_url = format!("{RELEASE_BASE}/{tag_name}/SHA256SUMS.txt");
        let checksum_response = client
            .get(&checksum_url)
            .send()
            .await
            .map_err(|e| format!("공식 체크섬을 가져오지 못했습니다: {e}"))?;
        if !checksum_response.status().is_success() {
            return Err(format!(
                "공식 체크섬 요청이 실패했습니다: HTTP {}",
                checksum_response.status()
            ));
        }
        if checksum_response
            .content_length()
            .is_some_and(|size| size > 64 * 1024)
        {
            return Err("체크섬 파일 크기가 허용 범위를 초과했습니다.".to_string());
        }
        let checksum_bytes = checksum_response
            .bytes()
            .await
            .map_err(|e| format!("공식 체크섬을 읽지 못했습니다: {e}"))?;
        if checksum_bytes.len() > 64 * 1024 {
            return Err("체크섬 파일 크기가 허용 범위를 초과했습니다.".to_string());
        }
        let checksum_text = String::from_utf8_lossy(&checksum_bytes);
        let expected_hash = parse_sha256sums_for_setup_exe(&checksum_text)
            .ok_or_else(|| "공식 체크섬에 설치 파일 항목이 없습니다.".to_string())?;

        if AIEB_UPDATE_CANCELLED.load(Ordering::SeqCst) {
            return Err("사용자가 업데이트를 취소했습니다.".to_string());
        }

        let mut response = client
            .get(&download_url)
            .send()
            .await
            .map_err(|e| format!("설치 파일 다운로드 실패: {e}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "설치 파일 서버 응답 오류: HTTP {}",
                response.status()
            ));
        }
        let total_bytes = response.content_length();
        if total_bytes.is_some_and(|size| size > MAX_INSTALLER_BYTES) {
            return Err("설치 파일이 허용된 최대 크기를 초과했습니다.".to_string());
        }

        let installer_path = stage_root.join("AI-Educational-Book-Setup.exe");
        let mut installer = std::fs::File::create(&installer_path)
            .map_err(|e| format!("임시 설치 파일 생성 실패: {e}"))?;

        let mut downloaded_bytes: u64 = 0;
        let mut last_emitted_percent: u8 = 0;
        let mut last_emitted_bytes: u64 = 0;

        emit_progress(0, total_bytes, 0, "downloading");

        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|e| format!("설치 파일을 읽지 못했습니다: {e}"))?
        {
            if AIEB_UPDATE_CANCELLED.load(Ordering::SeqCst) {
                return Err("사용자가 업데이트를 취소했습니다.".to_string());
            }
            downloaded_bytes += chunk.len() as u64;
            if downloaded_bytes > MAX_INSTALLER_BYTES {
                return Err("설치 파일이 허용된 최대 크기를 초과했습니다.".to_string());
            }
            installer
                .write_all(&chunk)
                .map_err(|e| format!("임시 설치 파일 저장 실패: {e}"))?;

            let percent = match total_bytes {
                Some(total) if total > 0 => ((downloaded_bytes.saturating_mul(100)) / total).min(99) as u8,
                _ => 0,
            };
            if percent > last_emitted_percent || downloaded_bytes.saturating_sub(last_emitted_bytes) >= 256 * 1024 {
                last_emitted_percent = percent;
                last_emitted_bytes = downloaded_bytes;
                emit_progress(downloaded_bytes, total_bytes, percent, "downloading");
            }
        }

        if downloaded_bytes < MIN_INSTALLER_BYTES || downloaded_bytes > MAX_INSTALLER_BYTES {
            return Err("다운로드한 설치 파일의 크기가 올바르지 않습니다.".to_string());
        }

        installer
            .sync_all()
            .map_err(|e| format!("임시 설치 파일 기록 확인 실패: {e}"))?;

        if AIEB_UPDATE_CANCELLED.load(Ordering::SeqCst) {
            return Err("사용자가 업데이트를 취소했습니다.".to_string());
        }

        emit_progress(downloaded_bytes, total_bytes, 100, "verifying");

        let actual_hash = compute_file_sha256(&installer_path)?;
        if actual_hash != expected_hash {
            return Err("설치 파일 체크섬이 공식 릴리스와 일치하지 않습니다.".to_string());
        }

        if AIEB_UPDATE_CANCELLED.load(Ordering::SeqCst) {
            return Err("사용자가 업데이트를 취소했습니다.".to_string());
        }

        let parent_pid = std::process::id().to_string();
        let mut helper = std::process::Command::new(&installer_path);
        helper
            .args([
                "--app-update",
                "--parent-pid",
                &parent_pid,
                "--version",
                &version,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("내부 설치 작업을 시작하지 못했습니다: {e}"))?;

        Ok::<(), String>(())
    }
    .await;

    if let Err(error) = result {
        let _ = std::fs::remove_dir_all(&stage_root);
        return Err(error);
    }

    let app_to_exit = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(350));
        app_to_exit.exit(0);
    });

    Ok(format!(
        "공식 v{version} 설치 파일을 검증했습니다. AIEB가 안전하게 종료된 뒤 내부 업데이트를 적용하고 다시 엽니다."
    ))
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    fn test_parse_sha256sums_for_setup_exe() {
        let valid_hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let manifest = format!(
            "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef  other.zip\n{valid_hash} *AI-Educational-Book-Setup.exe\n"
        );
        assert_eq!(
            parse_sha256sums_for_setup_exe(&manifest).as_deref(),
            Some(valid_hash)
        );
        assert_eq!(parse_sha256sums_for_setup_exe("badhash  AI-Educational-Book-Setup.exe"), None);
        assert_eq!(parse_sha256sums_for_setup_exe(""), None);
    }

    #[test]
    fn test_validate_release_update_target() {
        let url = "https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe";
        assert!(validate_release_update_target(url, "0.2.6", "unified-0.2.6").is_ok());
        assert!(validate_release_update_target(url, "0.2.7", "unified-0.2.6").is_err());
        assert!(validate_release_update_target(
            "https://evil.example.com/AI-Educational-Book-Setup.exe",
            "0.2.6",
            "unified-0.2.6"
        )
        .is_err());
    }

    #[test]
    fn test_restore_latest_verified_rollback_skips_corrupt_and_restores_valid() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let temp_root = std::env::temp_dir().join(format!("aieb-rollback-test-{nonce}"));
        let rollback_dir = temp_root.join("recovery").join("install-rollback");
        std::fs::create_dir_all(&rollback_dir).unwrap();

        let live_exe = temp_root.join("AiEducationalBook.exe");
        std::fs::write(&live_exe, b"broken-new-binary").unwrap();

        let valid_backup = rollback_dir.join("AiEducationalBook-20261212-100000.exe");
        std::fs::write(&valid_backup, b"good-previous-binary-payload").unwrap();
        let valid_hash = compute_file_sha256(&valid_backup).unwrap();
        std::fs::write(
            rollback_dir.join("AiEducationalBook-20261212-100000.exe.sha256"),
            &valid_hash,
        )
        .unwrap();

        let corrupt_backup = rollback_dir.join("AiEducationalBook-20261213-120000.exe");
        std::fs::write(&corrupt_backup, b"corrupt-newer-backup-payload").unwrap();
        std::fs::write(
            rollback_dir.join("AiEducationalBook-20261213-120000.exe.sha256"),
            "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
        )
        .unwrap();

        let result = restore_latest_verified_rollback_with_min_bytes(&temp_root, 10);
        assert!(result.is_ok(), "expected ok, got {result:?}");
        assert_eq!(
            std::fs::read(&live_exe).unwrap(),
            b"good-previous-binary-payload"
        );

        let _ = std::fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_restore_latest_verified_rollback_errors_when_missing() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let temp_root = std::env::temp_dir().join(format!("aieb-rollback-missing-{nonce}"));
        std::fs::create_dir_all(&temp_root).unwrap();

        let result = restore_latest_verified_rollback_with_min_bytes(&temp_root, 10);
        assert!(result.is_err());

        let _ = std::fs::remove_dir_all(&temp_root);
    }
}
