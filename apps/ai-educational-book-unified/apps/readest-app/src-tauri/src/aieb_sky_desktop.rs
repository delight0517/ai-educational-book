use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::json;
use std::ffi::c_void;
use std::fs;
use std::os::windows::ffi::OsStrExt;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

const SPI_SETDESKWALLPAPER: u32 = 0x0014;
const SPIF_UPDATEINIFILE: u32 = 0x0001;
const SPIF_SENDCHANGE: u32 = 0x0002;
const MOVEFILE_REPLACE_EXISTING: u32 = 0x0001;
const MOVEFILE_WRITE_THROUGH: u32 = 0x0008;

#[link(name = "user32")]
extern "system" {
    fn SystemParametersInfoW(
        action: u32,
        parameter: u32,
        value: *const c_void,
        flags: u32,
    ) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn MoveFileExW(existing: *const u16, replacement: *const u16, flags: u32) -> i32;
}

fn sky_directory() -> Result<PathBuf, String> {
    let local = std::env::var_os("LOCALAPPDATA")
        .ok_or_else(|| "LOCALAPPDATA is unavailable".to_string())?;
    Ok(PathBuf::from(local)
        .join("AI Educational Book")
        .join("SkyDesktop"))
}

fn atomic_write(path: &PathBuf, bytes: &[u8]) -> Result<(), String> {
    let temp = path.with_extension(format!(
        "{}.next",
        path.extension().and_then(|value| value.to_str()).unwrap_or("tmp")
    ));
    fs::write(&temp, bytes).map_err(|error| format!("Could not stage sky file: {error}"))?;
    let from: Vec<u16> = temp.as_os_str().encode_wide().chain(Some(0)).collect();
    let to: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let moved = unsafe {
        MoveFileExW(
            from.as_ptr(),
            to.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if moved == 0 {
        let _ = fs::remove_file(&temp);
        return Err("Could not atomically replace the sky file".to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn aieb_sky_set_wallpaper(
    png_base64: String,
    latitude: f64,
    longitude: f64,
    timezone: String,
    location_name: String,
) -> Result<String, String> {
    if !latitude.is_finite()
        || !longitude.is_finite()
        || !(-90.0..=90.0).contains(&latitude)
        || !(-180.0..=180.0).contains(&longitude)
    {
        return Err("Invalid sky location".to_string());
    }
    let png = STANDARD
        .decode(png_base64)
        .map_err(|_| "Sky image is not valid base64".to_string())?;
    if png.len() < 32 || png.len() > 20 * 1024 * 1024 || !png.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Sky image must be a PNG under 20 MB".to_string());
    }

    let directory = sky_directory()?;
    fs::create_dir_all(&directory).map_err(|error| format!("Could not create sky folder: {error}"))?;
    let wallpaper = directory.join("current-sky.png");
    atomic_write(&wallpaper, &png)?;

    let settings = json!({
        "enabled": true,
        "latitude": latitude,
        "longitude": longitude,
        "timezone": timezone,
        "locationName": location_name,
        "updatedAtEpochSeconds": SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|error| format!("System clock is before Unix epoch: {error}"))?
            .as_secs(),
        "wallpaper": wallpaper,
    });
    let settings_path = directory.join("sky-settings.json");
    atomic_write(
        &settings_path,
        serde_json::to_vec_pretty(&settings)
            .map_err(|error| format!("Could not encode sky settings: {error}"))?
            .as_slice(),
    )?;

    let wide: Vec<u16> = wallpaper.as_os_str().encode_wide().chain(Some(0)).collect();
    let applied = unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            wide.as_ptr().cast(),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
    };
    if applied == 0 {
        return Err("Windows refused the wallpaper change".to_string());
    }
    Ok(wallpaper.to_string_lossy().into_owned())
}


