use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};

fn main() {
    println!("cargo:rerun-if-changed=../extensions/windows-thumbnail/src");
    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os == "windows"
        && env::var("PROFILE").as_deref() == Ok("release")
        && env::var_os("AIEB_TAURI_RELEASE_GUARD").is_none()
        && env::var_os("TAURI_CONFIG").is_none()
    {
        panic!(
            "RELEASE BUILD ABORTED: Bare 'cargo build --release' omits embedded frontend assets (../out). Run Build-And-Install-Windows.ps1 or 'node scripts/tauri.mjs build --no-bundle' instead."
        );
    }
    if target_os == "windows"
        && env::var("PROFILE").as_deref() == Ok("release")
        && !Path::new("../out/index.html").exists()
    {
        panic!("RELEASE BUILD ABORTED: ../out/index.html is missing. Run 'npm run build' first.");
    }
    if target_os == "windows" {
        build_windows_thumbnail();
    }
    if target_os == "android" {
        // The APK ships the library stripped (see gen/android/app/build.gradle.kts),
        // so Sentry symbolicates Rust panics from the debug files CI uploads. It
        // matches them to the crashing library by build id, and the NDK linker
        // emits none by default.
        println!("cargo:rustc-link-arg=-Wl,--build-id=sha1");
    }

    propagate_sentry_dsn();
    propagate_app_version();

    // Declare the app's own (non-plugin) commands in the ACL app manifest.
    // Since tauri 2.11, IPC from remote origins is always subject to ACL
    // resolution (upstream #15266); without a manifest the app commands have
    // no ACL entries at all and remote pages get "not allowed. Plugin not
    // found". The webdriver test harness serves the vitest tester page from
    // its own port, which is a remote origin, so it needs these permissions
    // granted via capabilities (see capabilities/webdriver-remote.json).
    // With a manifest defined, LOCAL windows also resolve app commands
    // through the ACL, so capabilities/default.json must grant them too.
    // Keep this list in sync with the generate_handler! list in lib.rs.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "start_server",
            "download_file",
            "upload_file",
            "get_environment_variable",
            "get_executable_dir",
            "reveal_item_in_dir",
            "set_webview_info",
            "get_webview_version",
            "is_updater_disabled",
            "allow_paths_in_scopes",
            "optimize_cover_thumbnails",
            "get_explorer_thumbnails_enabled",
            "set_explorer_thumbnails_enabled",
            "read_dir",
            "write_backup_zip",
            "extract_backup_zip",
            "parse_epub_metadata",
            "extract_epub_cover_full",
            "parse_epub_full",
            "get_comic_page_sizes",
            "parse_mobi_metadata",
            "extract_mobi_cover_full",
            "parse_pdf_metadata",
            "render_pdf_cover",
            "auth_with_safari",
            "start_apple_sign_in",
            "set_traffic_lights",
            "set_window_title",
            "show_lookup_popover",
            "update_book_presence",
            "clear_book_presence",
            "clip_url",
            "open_web_browser",
            "get_only_chat_endpoint",
            "publish_to_brunch_via_3f",
            "open_url_in_3f",
            "get_3f_browser_status",
            "fetch_web_browser_resource",
            "get_media_proxy_base",
            "get_media_file_url",
            "set_web_browser_status",
            "extract_web_browser_archive",
            "spawn_fresh_browser",
            "is_plover_running",
            "launch_plover",
            "get_plover_config_info",
            "lookup_steno_chords",
            "verify_update_signature",
            "install_nightly_update",
            "localsend_start",
            "localsend_stop",
            "localsend_get_status",
            "localsend_list_devices",
            "localsend_announce",
            "localsend_set_discoverable",
            "localsend_is_alive",
            "localsend_respond",
            "localsend_cancel_receive",
            "localsend_send_files",
            "localsend_cancel_send",
                    "ai_cli_fallback_chat",
            "ai_router_proxy",
            "aieb_append_developer_todo",
            "aieb_cancel_release_update",
            "aieb_install_release_update",
            "aieb_recognize_ink",
            "aieb_knowledge_add_link",
            "aieb_knowledge_capture",
            "aieb_knowledge_delete_card",
            "aieb_knowledge_distill",
            "aieb_knowledge_export_draft",
            "aieb_knowledge_get_workspace",
            "aieb_knowledge_local_suggestions",
            "aieb_knowledge_migrate_legacy_navigator",
            "aieb_knowledge_set_draft",
            "aieb_knowledge_set_profile",
            "aieb_knowledge_update_card",
            "aieb_report_update_check_failure",
            "aieb_rollback_release_update",
            "aieb_set_update_diagnostics_enabled",
            "aieb_sky_set_wallpaper",
            "aieb_update_diagnostics_enabled",
            "bluecloud_get_session",
            "bluecloud_login",
            "bluecloud_logout",
            "bluecloud_notes_sync",
            "bluecloud_push_github_release",
            "choose_via_preset_folder",
            "collab_add_feedback",
            "collab_create_shared_note_invite",
            "collab_delete_block",
            "collab_edit_block",
            "collab_export_markdown",
            "collab_init_from_markdown",
            "collab_insert_block",
            "collab_join_shared_note",
            "collab_paginate_book",
            "collab_sync_bluecloud",
            "collab_sync_shared_note",
            "collab_toggle_feedback_resolved",
            "collab_update_shared_permission",
            "get_ai_router_github_status",
            "get_ai_setup_status",
            "get_user_afk_status",
            "get_via_preset_folder",
            "get_windows_desktop_settings",
            "growth_complete_forest_quest",
            "growth_detect_and_log_activity",
            "growth_filter_recall_candidates_cmd",
            "growth_get_activity_time",
            "growth_get_state",
            "growth_get_village_state",
            "growth_ingest_selah_sermon",
            "growth_read_secom_profile",
            "growth_record_learning_feedback",
            "growth_toggle_checklist",
            "growth_upsert_skill",
            "handoff_post_to_secom",
            "import_via_preset",
            "init_user_library_storage",
            "install_or_setup_ai_app",
            "launch_millie_app",
            "launch_selah_app",
            "list_via_presets",
            "open_ai_router_dashboard",
            "probe_3f_browser_connection",
            "probe_secom_publish_contract",
            "publish_note_to_github_via_router",
            "recall_evaluate_coverage",
            "recall_generate_cues",
            "recall_get_due_summary",
            "recall_get_records",
            "recall_get_saved_quizzes",
            "recall_grade_quick_answer",
            "recall_plan_quiz_from_chat",
            "recall_save_ai_quizzes",
            "recall_submit_attempt",
            "recall_submit_quiz_quality",
            "search_google_images",
            "set_windows_desktop_settings",
            "studio_append_tutor_message",
            "studio_export_tutor_book",
            "studio_get_parity_report",
            "studio_index_wikilinks",
            "studio_list_tutor_profiles",
            "studio_prune_expired_tutor_notes",
            "studio_save_image_asset",
            "studio_save_tutor_profile",
            "studio_select_best_tutor_model",
]),
    ))
    .expect("failed to run tauri-build");
}

/// Bake the app version from `package.json` into the crate as `READEST_APP_VERSION`
/// (read back via `option_env!`). Sentry keys its release/environment off this
/// rather than `CARGO_PKG_VERSION`, because the crate version in `Cargo.toml` is
/// not kept in sync with the app version (and only `package.json` carries the
/// nightly `-YYYYMMDDHH` stamp). Absent/unparseable => unset, so the Rust code
/// falls back to the crate version.
fn propagate_app_version() {
    let package_json = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap())
        .join("..")
        .join("package.json");
    println!("cargo:rerun-if-changed={}", package_json.display());

    if let Some(version) = read_json_string_field(&package_json, "version") {
        println!("cargo:rustc-env=READEST_APP_VERSION={version}");
    }
}

/// Read a top-level `"key": "value"` string from a JSON file without pulling in a
/// JSON parser. Returns the first match; `None` if the file/key is absent or the
/// value is empty. `package.json`'s own `"version"` is the first `"version"` key.
fn read_json_string_field(path: &Path, key: &str) -> Option<String> {
    let contents = fs::read_to_string(path).ok()?;
    let needle = format!("\"{key}\"");
    for line in contents.lines() {
        let Some(rest) = line.trim_start().strip_prefix(&needle) else {
            continue;
        };
        let value = rest
            .trim_start()
            .strip_prefix(':')?
            .trim()
            .trim_end_matches(',')
            .trim()
            .trim_matches('"');
        if !value.is_empty() {
            return Some(value.to_string());
        }
    }
    None
}

/// Bake the Sentry DSN into the crate at build time via `cargo:rustc-env`, so
/// `option_env!("SENTRY_DSN")` (and, on iOS, the `readest_sentry_dsn` FFI) sees
/// it. Precedence: an existing `SENTRY_DSN` in the environment (CI secret / shell
/// export) wins; otherwise fall back to the gitignored `.env.local`, then `.env`,
/// at the app root. Absent everywhere => unset, so reporting stays disabled for
/// local and fork builds. `rerun-if-*` makes cargo recompile when the value or
/// the dotenv files change (avoiding a stale baked-in value).
///
/// Debug builds never bake a DSN, whatever the environment or the dotenv files
/// say. `tauri dev` and `tauri ios dev` serve the app from the dev server, which
/// puts the page on a different origin than Tauri's IPC custom protocol, so every
/// report the injected `@sentry/browser` sends over that bridge fails -- and each
/// failure logs an error that Sentry turns into another report, which spins until
/// the WebView is too busy to render. The DSN is cleared rather than merely left
/// unset because `option_env!` would otherwise still see a `SENTRY_DSN` exported
/// in the developer's shell.
fn propagate_sentry_dsn() {
    println!("cargo:rerun-if-env-changed=SENTRY_DSN");
    let app_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("..");
    let env_local = app_dir.join(".env.local");
    let env_file = app_dir.join(".env");
    println!("cargo:rerun-if-changed={}", env_local.display());
    println!("cargo:rerun-if-changed={}", env_file.display());

    if env::var("PROFILE").as_deref() != Ok("release") {
        println!("cargo:rustc-env=SENTRY_DSN=");
        return;
    }

    let dsn = env::var("SENTRY_DSN")
        .ok()
        .filter(|v| !v.is_empty())
        .or_else(|| read_env_value(&env_local, "SENTRY_DSN"))
        .or_else(|| read_env_value(&env_file, "SENTRY_DSN"));

    if let Some(dsn) = dsn {
        println!("cargo:rustc-env=SENTRY_DSN={dsn}");
    }
}

/// Read a single `KEY=value` from a dotenv-style file, skipping blank lines and
/// `#` comments and stripping surrounding quotes. `None` if the file/key is
/// absent or the value is empty.
fn read_env_value(path: &Path, key: &str) -> Option<String> {
    let contents = fs::read_to_string(path).ok()?;
    for line in contents.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(value) = line
            .strip_prefix(key)
            .and_then(|rest| rest.trim_start().strip_prefix('='))
        {
            let value = value.trim().trim_matches(|c| c == '"' || c == '\'');
            if !value.is_empty() {
                return Some(value.to_string());
            }
        }
    }
    None
}

fn build_windows_thumbnail() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let dll_crate_dir = manifest_dir
        .join("..")
        .join("extensions")
        .join("windows-thumbnail");
    let dll_crate_manifest = dll_crate_dir.join("Cargo.toml");
    let profile = env::var("PROFILE").unwrap_or_else(|_| "debug".into());
    // This build script runs inside Cargo's build lock. Reusing the parent
    // CARGO_TARGET_DIR for a nested Cargo invocation deadlocks on Windows, so
    // keep the thumbnail helper's incremental state in its own subdirectory.
    let target_dir = env::var_os("CARGO_TARGET_DIR")
        .map(PathBuf::from)
        .map(|path| path.join("windows-thumbnail"))
        .unwrap_or_else(|| dll_crate_dir.join("target"));

    let mut cmd = Command::new(env::var("CARGO").unwrap_or("cargo".into()));
    cmd.arg("build")
        .arg("--package")
        .arg("windows_thumbnail")
        .arg("--manifest-path")
        .arg(&dll_crate_manifest)
        .env("CARGO_TARGET_DIR", &target_dir);

    if profile == "release" {
        cmd.arg("--release");
    }

    let target_triple = env::var("TARGET").unwrap_or_default();
    let host_triple = env::var("HOST").unwrap_or_default();
    if !target_triple.is_empty() && target_triple != host_triple {
        cmd.arg("--target").arg(&target_triple);
    }

    let status = cmd
        .status()
        .expect("Failed to run cargo build for windows_thumbnail");
    if !status.success() {
        panic!("Failed to build windows_thumbnail DLL");
    }

    let dll_name = "windows_thumbnail.dll";
    let candidate_paths = [
        target_dir.join(&profile).join(dll_name),
        target_dir
            .join(&target_triple)
            .join(&profile)
            .join(dll_name),
    ];

    let dll_src = candidate_paths
        .iter()
        .find(|p| p.exists())
        .expect("Failed to find built windows_thumbnail DLL");

    let dll_dest = &dll_crate_dir.join("target").join(dll_name);

    fs::create_dir_all(dll_dest.parent().unwrap())
        .expect("Failed to create windows_thumbnail output directory");
    fs::copy(dll_src, dll_dest).expect("Failed to copy windows_thumbnail DLL");
    println!("cargo:rerun-if-changed={}", dll_dest.display());
}
