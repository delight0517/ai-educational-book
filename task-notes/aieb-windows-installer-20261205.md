# AIEB Windows single-file installer — 2026-12-05

- Task: bb-2d175f44-785c-4f63-928f-42ff632cd8cf
- Canonical root: C:\Users\delig\Desktop\app dev\ai-educational-book
- Objective: Windows download button yields one runnable installer .exe; installation launches the native AIEB desktop app.
- Local source: PASS — distribution page now targets AI-Educational-Book-Setup.exe, no longer auto-selects ZIPs, and the release workflow builds an embedded single-file installer.
- Candidate package: PASS — AI-Educational-Book-Setup.exe, 178,977,006 bytes, SHA-256 6DA817FFB0F2320AC037FC7E3C032DE61714F5CBA62D3F6C71A516A7D2A4D0C1. The build script's --verify-package check passed, including embedded payload hash and required-file checks.
- Signature: OPEN — Authenticode status NotSigned; Windows may show an unknown-publisher prompt.
- Installed-app smoke: OPEN — not run. AIEB was already running in a visible window (PID 116004); no user app was closed or modified.
- Public download: FAIL / OPEN — live Pages still links to AI-Educational-Book-Windows-x64.zip; latest GitHub release unified-0.2.6 contains only that ZIP. Local page/workflow changes are not published.
- Release gate: OPEN — the repository SBOM at artifacts/release-windows-x64/SBOM.spdx.json is only a 127-byte empty-package placeholder; the candidate is for local packaging verification only and must not be published. Produce a real SBOM and build from a clean, committed source state before public release.
- Publish blocker: current canonical checkout is 60 commits ahead of origin/main and has unrelated dirty paths. Do not push the whole checkout to publish this fix. Make a scoped clean release path before changing public GitHub assets/pages.
- Acceptance: only a single .exe should be linked by the Windows download button; the installer must invoke Install-Windows.ps1, validate its embedded payload, and install/launch the native Tauri app. Verify the live download resolves to the .exe, then check the downloaded file's hash and install behavior in a safe app state.

## In-app Windows updater continuation — 2026-12-06

- Request: pressing AIEB update must not expose a ZIP download; the app should stage and apply its update itself, preserve user data, update one canonical install, and safely retire old app binaries while keeping rollback recovery.
- Canonical project: AI Educational Book, Windows Tauri v2; root C:\Users\delig\Desktop\app dev\ai-educational-book; app source apps/ai-educational-book-unified/apps/readest-app; installed target %LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe.
- Source baseline commit: 39b69dcaefc09a26ee0e560db7f5ba75f7252342; branch/worktree: existing canonical checkout. The initial porcelain command output was truncated after 186 entries, so the exact complete baseline count was not captured. No files outside the specifically reserved updater paths were edited; unknown ownership paths stay untouched.
- Live evidence: GitHub latest is unified-0.2.6 with only AI-Educational-Book-Windows-x64.zip; hosted distribution page returns HTTP 200. Installed executable exists at the canonical per-user path (96,362,496 bytes); version metadata was not exposed by file properties. The running process probe found no AiEducationalBook process.
- Existing source partial: frontend opens downloadUrl in a browser when not Tauri and chooses any .zip asset; Windows command stages ZIP under temp and copies app EXE/DLL via an unverified PowerShell script without a verified rollback. The current public app is older than these dirty-source changes, so code edits alone cannot change the installed app.
- Owned updater paths: apps/ai-educational-book-unified/apps/readest-app/src/components/update/UpdateFloatingBadge.tsx, apps/ai-educational-book-unified/apps/readest-app/src-tauri/src/lib.rs, scripts/windows-installer/Program.cs, Install-Windows.ps1, and this task note; pre-existing files outside these reserved paths remain frozen.
- Intended slice: require the official single-file Setup.exe and SHA256SUMS.txt release assets; never fall back to a public ZIP download. Browser builds refresh the web app rather than downloading a ZIP. Tauri Windows stages and SHA-256 verifies Setup.exe in a unique temp folder, then runs the self-contained installer in unattended update mode, which validates its embedded payload and calls the canonical Install-Windows.ps1 path. Preserve UserData/settings/books and unknown files; replace only the canonical app executable, retain current plus two verified rollback copies, and launch the updated app after success. Do not delete arbitrary folders or user data to guess which copies are duplicates.
- Acceptance: no user-visible ZIP download from the Update action; browser mode never downloads the desktop archive; Tauri mode verifies the official installer/checksum, refuses a noncanonical/unsafe target, preserves user data, and fails/rolls back safely. Public release and installed/runtime behavior are separate gates.
- QA permission: source-only checks may be run; do not launch, close, install, or publish the app in this task. Tests/build are not run unless explicitly requested.
- Next action: implement only the owned paths, preserve every frozen dirty path, document source behavior and public-release/runtime blockers; no GitHub release upload.

### Partial initial porcelain output (truncated; not a complete baseline)

```text
Warning: truncated output (original token count: 1312154)
... 4200037 bytes omitted ...

 M .github/workflows/pages.yml
 M Install-Windows.ps1
 M MainWindow.xaml
 M MainWindow.xaml.cs
 M README.md
 M TODO.md
 M apps/ai-educational-book-unified/apps/readest-app/distribution/apps/readest-app/tsconfig.tsbuildinfo
 M apps/ai-educational-book-unified/apps/readest-app/next.config.mjs
 M apps/ai-educational-book-unified/apps/readest-app/package.json
 M apps/ai-educational-book-unified/apps/readest-app/public/locales/ko/translation.json
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/Cargo.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/build.rs
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/capabilities/default.json
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/gen/schemas/acl-manifests.json
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/gen/schemas/capabilities.json
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/gen/schemas/desktop-schema.json
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/gen/schemas/windows-schema.json
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/allow_paths_in_scopes.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/auth_with_safari.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/clear_book_presence.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/clip_url.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/download_file.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/extract_backup_zip.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/extract_epub_cover_full.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/extract_mobi_cover_full.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/extract_web_browser_archive.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/fetch_web_browser_resource.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_comic_page_sizes.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_environment_variable.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_executable_dir.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_explorer_thumbnails_enabled.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_media_file_url.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_media_proxy_base.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/get_webview_version.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/install_nightly_update.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/is_updater_disabled.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_announce.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_cancel_receive.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_cancel_send.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_get_status.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_is_alive.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_list_devices.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_respond.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_send_files.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_set_discoverable.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_start.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/localsend_stop.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/open_web_browser.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/optimize_cover_thumbnails.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/parse_epub_full.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/parse_epub_metadata.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/parse_mobi_metadata.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/parse_pdf_metadata.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/read_dir.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/render_pdf_cover.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/reveal_item_in_dir.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/set_explorer_thumbnails_enabled.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/set_traffic_lights.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/set_web_browser_status.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/set_webview_info.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/set_window_title.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/show_lookup_popover.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/spawn_fresh_browser.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/start_apple_sign_in.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/start_server.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/update_book_presence.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/upload_file.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/verify_update_signature.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/permissions/autogenerated/write_backup_zip.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/anki_add_notes.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/anki_list_decks.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/anki_read_deck.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/anki_request_permission.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/anki_status.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/anki_update_tags.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/auth_with_custom_tab.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/auth_with_safari.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/capture_webview_region.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/checkPermissions.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/check_permissions.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/clear_secure_item.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/clear_sync_passphrase.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/clip_url.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/copy_uri_to_path.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/cover_webview_region.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/get_bookshelf_widget_instances.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/get_external_sdcard_path.toml
 M apps/ai-educational-book-unified/apps/readest-app/src-tauri/plugins/tauri-plugin-native-bridge/permissions/autogenerated/commands/get_lookup_apps.toml
 M apps/ai-educational-book-un…257152 tokens truncated…ndows-thumbnail/release/deps/libwindows_future-496ec5426ea4b048.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_link-eaff5063322d4180.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_link-eaff5063322d4180.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_numerics-608346d94bb4647c.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_numerics-608346d94bb4647c.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_result-505770c61b1f6cce.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_result-505770c61b1f6cce.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_strings-1fa50412ff108c0a.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_strings-1fa50412ff108c0a.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_threading-7822f8ec47bca7cb.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libwindows_threading-7822f8ec47bca7cb.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libz_rs_sys-099861eee8065c05.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzip-3e0e6604f64a1ea7.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzip-3e0e6604f64a1ea7.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzlib_rs-d2425544440afda9.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzlib_rs-d2425544440afda9.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzopfli-a8fdf65b58a57218.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzopfli-a8fdf65b58a57218.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzune_core-a948dc69b8ae2cdf.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzune_core-a948dc69b8ae2cdf.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzune_jpeg-fa06827ca189d032.rlib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/libzune_jpeg-fa06827ca189d032.rmeta
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/log-8d28e220232d2362.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/md5-8c22c4f9a3f10c64.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/memchr-305c67e5b6e1b758.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/miniz_oxide-7928c5c9f027f01f.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/moxcms-f6d34a12fa53fd68.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/num_traits-27c97e3878e746db.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/once_cell-395366537f42efcd.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/png-dd487ebc643dc3a9.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/proc_macro2-3340aca9c283a8c9.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/pxfm-f0966bf70d001307.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/quick_error-14df3aab7e3215e0.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/quote-6c87d11be6555605.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/simd_adler32-464e0f46da00137b.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/syn-03c1d6463baf81d0.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/typed_path-89438e35a5abf3b8.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/unicode_ident-7d6b7d0ddcb79daf.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/weezl-7b33010f04105053.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/winapi-c05d80ffc265b09d.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows-1a87e2df1bd9fc9a.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_collections-dd5c46de0d45fb53.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_core-774605995f4bce47.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_future-496ec5426ea4b048.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_implement-9b3a503c75a313fb.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_implement-9b3a503c75a313fb.dll
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_implement-9b3a503c75a313fb.dll.exp
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_implement-9b3a503c75a313fb.dll.lib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_implement-9b3a503c75a313fb.pdb
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_interface-5996ecfc0497771a.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_interface-5996ecfc0497771a.dll
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_interface-5996ecfc0497771a.dll.exp
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_interface-5996ecfc0497771a.dll.lib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_interface-5996ecfc0497771a.pdb
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_link-eaff5063322d4180.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_numerics-608346d94bb4647c.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_result-505770c61b1f6cce.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_strings-1fa50412ff108c0a.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_threading-7822f8ec47bca7cb.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_thumbnail.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_thumbnail.dll
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_thumbnail.dll.exp
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_thumbnail.dll.lib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/windows_thumbnail.pdb
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/zip-3e0e6604f64a1ea7.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/zlib_rs-d2425544440afda9.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/zopfli-a8fdf65b58a57218.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/zune_core-a948dc69b8ae2cdf.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/deps/zune_jpeg-fa06827ca189d032.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/windows_thumbnail.d
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/windows_thumbnail.dll
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/windows_thumbnail.dll.exp
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/windows_thumbnail.dll.lib
?? task-artifacts/aieb-millie-time-build/rust-target/windows-thumbnail/release/windows_thumbnail.pdb
?? task-artifacts/aieb-release-audit/AI-Educational-Book-Windows-x64.zip
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/00b6acb0
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/6ae92e60
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/74cbacdf
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/a3c32321
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/d2b1710b
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/ebfb71c8
?? task-artifacts/aieb-release-audit/ui-test-temp/node-compile-cache/v24.22.3-x64-964aae3f/f71eeb9a
?? task-artifacts/aieb-release-audit/ui-test-temp/vite-cache/vitest/da39a3ee5e6b4b0d3255bfef95601890afd80709/results.json
?? task-notes/aieb-library-services-20261206.md
?? task-notes/aieb-millie-time-20261205.md
?? task-notes/aieb-recall-octopus-boss-20261130.md
?? task-notes/aieb-release-candidate-20261203.md
?? task-notes/aieb-second-brain-rust-20261202.md
?? task-notes/aieb-thought-navigator-20261202.md
?? task-notes/aieb-windows-installer-20261205.md
?? task-notes/forai-plover-steno-triage-20261123.md
?? task-notes/recovery-20261118.md
?? task-notes/work-aieb-native-file-roundtrip-20261121.md
?? task-notes/work-aieb-native-save-20261119.md
?? task-notes/work-aieb-runtime-acceptance-20261120.md
```

## In-app updater implementation checkpoint — 2026-12-06

- Source changed under this task's allowlist:
  - `UpdateFloatingBadge.tsx`: Windows native updates now require the exact `AI-Educational-Book-Setup.exe` plus `SHA256SUMS.txt`; the UI never selects or opens a ZIP. Web builds offer page refresh instead of downloading a desktop archive. Non-Windows Tauri builds do not invoke the Windows-only updater.
  - `src-tauri/src/lib.rs`: accepts only the exact official GitHub setup asset for its matching tag, reads the release checksum manifest, enforces size limits, SHA-256 verifies the installer, stages under a unique temp directory, and launches the installer helper. It refuses a noncanonical app path.
  - `scripts/windows-installer/Program.cs`: validates the installer's embedded payload, waits for the exact canonical AIEB process to exit, runs the existing `Install-Windows.ps1` staged promotion with the library side effect disabled, restarts the installed app, and checks that its window opens. If the new app does not open, it verifies and restores the newest eligible rollback binary and restarts that copy. Failed attempts show an error; temporary installer staging is scheduled for cleanup.
- User-data boundary: the existing installer changes the canonical app executable/receipt and keeps two SHA-256-verified rollback executables; it does not delete UserData, books, settings, or unknown files. Older verified rollback binaries are pruned by the existing two-backup rule. Arbitrary copies outside the canonical install and rollback folder are not removed because their ownership/data cannot be proven.
- Live-release evidence remains unchanged: latest public release `unified-0.2.6` has only `AI-Educational-Book-Windows-x64.zip`; there is no Setup EXE/checksum asset for the updater to consume. Hosted distribution page still serves the previous deployed version. The installed executable predates this source patch; current source changes cannot alter it until a new candidate is built and delivered.
- Current limitation: source edits only. No typecheck, tests, Windows build, installation, UI click, runtime upgrade, duplicate-folder scan, or public release was performed. A full porcelain enumeration after the source edits reports 47,938 entries, including 28,522 under recovery and 18,691 under task-artifacts; these artifact trees already existed in project task context and this task did not write to them. The initial path output was truncated, so exact baseline comparison cannot be claimed. The prior release gate still reports an incomplete SBOM and a dirty/ahead checkout, so no public release or local promotion was attempted.
- Acceptance status: source path is implemented; live updater is **not yet active**. Next required step is a clean, provenance-pinned installer candidate with valid SBOM, then publish the official Setup EXE + checksum and install/verify the candidate. At that point test the web refresh path, internal staging/checksum validation, active-instance behavior, data preservation, promotion failure rollback, and installed version.


## 사용자 추가 요청 — 앱 내부 자기 업데이트 후 구버전·중복본 안전 정리 — 2026-12-06

- **요구:** 업데이트 버튼이 ZIP을 브라우저로 열지 않고 앱 내부에서 업데이트하며, 이 PC와 가능한 연결 기기의 낡은/중복 AIEB 설치본을 정리하되 사용자 데이터는 보존.
- **현재 상태:** 기존 소스 변경은 정본 설치 경로에서 Setup.exe + SHA-256 검증, 스테이징 설치, 앱 재실행 및 실패 롤백까지 구현한 상태로 기록되어 있음. 다만 공식 공개 릴리스가 ZIP만 제공하므로 설치된 앱에는 반영되지 않았고, 실제 실행/보존 검증도 하지 않음.
- **미완료:** 정본 외 오래된/중복 설치본 탐지·정리 기능은 없음. 데이터가 섞인 임의 폴더 삭제는 안전하지 않으므로, 앱 소유가 입증되는 설치 파일만 정리하고 UserData/책/설정을 제외하는 기준을 설계해야 함. 다른 기기는 별도 원격 연결/업데이트 에이전트 없이는 직접 변경 불가.
- **진행 제한:** 현재 porcelain 변경 경로 283개이며 기존 작업 노트는 더 큰 artifact/recovery 인벤토리를 언급하지만 전체 기준 경로표는 없음. 이 작업의 BBS 예약 4개 경로는 계속 소유됨; 이번 턴은 코드·설치본을 변경하지 않음. 완전한 기준표와 파일 소유 분류 전에는 설치본 삭제나 배포를 하지 않음.
- **For AI 기록 실패:** 기존 AIEB 노트에 append 시도와 별도 상태 노트 생성 시도가 모두 도구 오류로 실패함. 상태는 이 작업 노트와 BBS 체크포인트에 기록.
- **다음 게이트:** 전체 changed-path 기준 인벤토리 확보 및 소유 분류 → 앱 관리 설치본/사용자 데이터 경계 확인 → 예약 경로로만 안전 정리 구현 → 새 Setup EXE + 체크섬 공개 후 설치 앱에서 내부 업데이트·롤백·데이터 보존 검증.


## Evidence and safe duplicate cleanup source update — 2026-12-06

- **Installed PC observation:** one HKCU uninstall registration was found, at the canonical LOCALAPPDATA\AI Educational Book location. Its registry version is 0.2.5, while the installed executable ProductVersion/FileVersion is 0.2.7 (96,362,496 bytes). The canonical folder contains a UserData directory. Receipt SHA-256: D6FB0A89201F7CA09737E5D7E4240C7FEC2B05A616E4893C0AB7690F28D1F01B.
- **Live public release:** GitHub latest stable is unified-0.2.6; its only asset is AI-Educational-Book-Windows-x64.zip. Since this installed executable reports 0.2.7 and the updater selects only a newer version, there is no safe Setup.exe update candidate available now. No download, install, or cleanup was performed.
- **Source change:** scripts/windows-installer/Program.cs now validates the requested semantic version, updates the canonical current-user uninstall registry version only after the new app window opens, and scans other exact-name HKCU AIEB registrations. It removes only known AIEB program files from another install that is under this user's profile, has no symlink/reparse path, is not running, and whose install receipt's app name, executable size and SHA-256 match. Files are staged individually; the old registration is removed after staging. UserData, recovery, and all unknown files are not traversed or deleted. An audit line is appended to canonical update-maintenance.log.
- **Cleanup scope:** unregistered ZIP/portable copies, HKLM/system installs, another Windows user's installs, and other devices are not removed by this per-user updater. Each device can perform the same local cleanup when that device runs a qualifying update. Only one registered current-user installation was observed on this PC, so no duplicate cleanup was needed here.
- **Verification state:** these additions are source-only. No setup build, tests, install, update, or file deletion occurred. The feature is not live until a clean installer with version greater than 0.2.7 and official Setup.exe + SHA256SUMS is published and installed.
- **For AI write errors:** both attempts (append to the existing AIEB note and create a dedicated status note) returned tool errors; the durable record is this task note and BBS checkpoint.
- **Inventory baseline for this continuation:** base commit 39b69dcaefc09a26ee0e560db7f5ba75f7252342; complete git status porcelain snapshot was captured to %TEMP%\aieb-updater-porcelain-f8a6b1268ef3475d8b4842d128afb1b9.txt, 47,938 entries, SHA-256 2D7DB72BACA81CF3DFA4C5CB2BDD5FCE0FC02FBD6CF294CEB365F4C0D91194F5. The four BBS-reserved paths belong to this task; every other path remains preserved and unclassified.
- **Next gate:** obtain a clean, provenance-pinned source snapshot; build and verify the updater; release a version above 0.2.7 with Setup.exe + checksum; install it; verify the update action, registry version, cleanup audit, rollback, and that canonical/duplicate UserData remains intact. Keep Windows/macOS completion false until those runtime checks pass.


## Update failure retry follow-up — 2026-12-06

- `UpdateFloatingBadge.tsx` now clears the per-version auto-attempt marker after a silent update failure, restores the update card, shows the failure, and permits retry at the next scheduled hourly check.
- BBS-authorized write verified: source SHA-256 `6309B87ABB3B6DE2FDB2508391D9658814257186FD2F9EB325C96ED61E857A6D`.
- Read-only live GitHub check: latest stable is `unified-0.2.7` with `AI-Educational-Book-Setup.exe` and `SHA256SUMS.txt`; the installed app is already 0.2.7, so there is no newer release to trigger a live update right now.
- This follow-up remained source-only: no test, build, install, cleanup, UI interaction, or publication. The installed app still needs a newer qualifying release to exercise the internal update path.
