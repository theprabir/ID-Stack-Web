use tauri::Manager;
use std::sync::{Mutex, OnceLock};

/// Windows sleep-state flags. `ES_CONTINUOUS` keeps the requested state until
/// it is cleared again, `ES_SYSTEM_REQUIRED` stops the machine from sleeping.
#[cfg(windows)]
const ES_CONTINUOUS: u32 = 0x8000_0000;
#[cfg(windows)]
const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
  fn SetThreadExecutionState(flags: u32) -> u32;
}

/// How much of each log file a diagnostics bundle carries (the newest bytes).
const MAX_LOG_READ_BYTES: usize = 1_500_000;

/// One log file shipped inside a diagnostics bundle.
#[derive(serde::Serialize)]
struct LogFileEntry {
  name: String,
  contents: String,
}

/// One installed font face reported by DirectWrite.
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct InstalledFontRecord {
  path: String,
  face_index: u32,
  family: String,
  style: String,
  full_name: String,
  postscript_name: String,
  weight: u32,
  stretch: u32,
  italic: bool,
}

/// Read the first string (prefer English) from a DirectWrite localized list.
#[cfg(windows)]
fn dwrite_first_string(
  strings: &windows::Win32::Graphics::DirectWrite::IDWriteLocalizedStrings,
) -> String {
  use windows::core::BOOL;
  unsafe {
    if strings.GetCount() == 0 {
      return String::new();
    }
    let mut index = 0u32;
    let mut exists = BOOL(0);
    let locale: Vec<u16> = "en-us\0".encode_utf16().collect();
    let _ = strings.FindLocaleName(
      windows::core::PCWSTR(locale.as_ptr()),
      &mut index,
      &mut exists,
    );
    if !exists.as_bool() {
      index = 0;
    }
    let length = strings.GetStringLength(index).unwrap_or(0) as usize;
    if length == 0 {
      return String::new();
    }
    let mut buffer = vec![0u16; length + 1];
    if strings.GetString(index, &mut buffer).is_err() {
      return String::new();
    }
    String::from_utf16_lossy(&buffer[..length])
  }
}

/// Read one informational string from a DirectWrite font face.
#[cfg(windows)]
fn dwrite_info_string(
  font: &windows::Win32::Graphics::DirectWrite::IDWriteFont,
  id: windows::Win32::Graphics::DirectWrite::DWRITE_INFORMATIONAL_STRING_ID,
) -> String {
  use windows::Win32::Graphics::DirectWrite::IDWriteLocalizedStrings;
  use windows::core::BOOL;
  unsafe {
    let mut strings: Option<IDWriteLocalizedStrings> = None;
    let mut exists = BOOL(0);
    let _ = font.GetInformationalStrings(id, &mut strings, &mut exists);
    match strings {
      Some(values) => dwrite_first_string(&values),
      None => String::new(),
    }
  }
}

/// Enumerate every locally installed font face through DirectWrite. This sees
/// system fonts, per-user fonts and faces inside TTC collections. No font
/// bytes are copied: the frontend reads a face on demand by path and index.
#[cfg(windows)]
fn enumerate_installed_fonts() -> Result<Vec<InstalledFontRecord>, String> {
  use windows::Win32::Graphics::DirectWrite::{
    DWRITE_FACTORY_TYPE_SHARED, DWRITE_INFORMATIONAL_STRING_FULL_NAME,
    DWRITE_INFORMATIONAL_STRING_POSTSCRIPT_NAME,
    DWRITE_INFORMATIONAL_STRING_TYPOGRAPHIC_FAMILY_NAMES,
    DWRITE_INFORMATIONAL_STRING_TYPOGRAPHIC_SUBFAMILY_NAMES, DWRITE_FONT_STYLE_ITALIC,
    DWRITE_FONT_STYLE_OBLIQUE, DWriteCreateFactory, IDWriteFactory, IDWriteFontCollection,
    IDWriteFontFace3, IDWriteLocalFontFileLoader,
  };
  use windows::core::Interface;
  unsafe {
    let factory: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)
      .map_err(|error| format!("DirectWrite factory failed: {error}"))?;
    let mut collection: Option<IDWriteFontCollection> = None;
    factory
      .GetSystemFontCollection(&mut collection, false)
      .map_err(|error| format!("Installed font collection failed: {error}"))?;
    let collection = collection.ok_or_else(|| "Installed font collection is empty".to_string())?;
    let family_count = collection.GetFontFamilyCount();
    let mut records = Vec::new();
    for family_index in 0..family_count {
      let Ok(family) = collection.GetFontFamily(family_index) else {
        continue;
      };
      let fallback_family = family
        .GetFamilyNames()
        .map(|names| dwrite_first_string(&names))
        .unwrap_or_default();
      let font_count = family.GetFontCount();
      for font_index in 0..font_count {
        let Ok(font) = family.GetFont(font_index) else {
          continue;
        };
        let Ok(face) = font.CreateFontFace() else {
          continue;
        };
        let Ok(face3) = face.cast::<IDWriteFontFace3>() else {
          continue;
        };
        let Ok(reference) = face3.GetFontFaceReference() else {
          continue;
        };
        let Ok(font_file) = reference.GetFontFile() else {
          continue;
        };
        let Ok(loader) = font_file.GetLoader() else {
          continue;
        };
        let Ok(local_loader) = loader.cast::<IDWriteLocalFontFileLoader>() else {
          continue;
        };
        let mut key_ptr: *mut core::ffi::c_void = core::ptr::null_mut();
        let mut key_size = 0u32;
        if font_file
          .GetReferenceKey(&mut key_ptr, &mut key_size)
          .is_err()
          || key_ptr.is_null()
        {
          continue;
        }
        let Ok(path_length) = local_loader.GetFilePathLengthFromKey(key_ptr, key_size) else {
          continue;
        };
        let mut path_buffer = vec![0u16; path_length as usize + 1];
        if local_loader
          .GetFilePathFromKey(key_ptr, key_size, &mut path_buffer)
          .is_err()
        {
          continue;
        }
        let path = String::from_utf16_lossy(
          &path_buffer[..path_length as usize],
        );
        let typographic_family =
          dwrite_info_string(&font, DWRITE_INFORMATIONAL_STRING_TYPOGRAPHIC_FAMILY_NAMES);
        let typographic_style =
          dwrite_info_string(&font, DWRITE_INFORMATIONAL_STRING_TYPOGRAPHIC_SUBFAMILY_NAMES);
        let family_name = if typographic_family.is_empty() {
          fallback_family.clone()
        } else {
          typographic_family
        };
        let style_name = if typographic_style.is_empty() {
          font.GetFaceNames()
            .map(|names| dwrite_first_string(&names))
            .unwrap_or_default()
        } else {
          typographic_style
        };
        let style = font.GetStyle();
        records.push(InstalledFontRecord {
          path,
          face_index: face.GetIndex(),
          family: family_name,
          style: style_name,
          full_name: dwrite_info_string(&font, DWRITE_INFORMATIONAL_STRING_FULL_NAME),
          postscript_name: dwrite_info_string(&font, DWRITE_INFORMATIONAL_STRING_POSTSCRIPT_NAME),
          weight: font.GetWeight().0 as u32,
          stretch: font.GetStretch().0 as u32,
          italic: style == DWRITE_FONT_STYLE_ITALIC || style == DWRITE_FONT_STYLE_OBLIQUE,
        });
      }
    }
    Ok(records)
  }
}

/// Last DirectWrite catalog. `read_installed_font` accepts paths only from
/// this list, so the frontend cannot use the command to read arbitrary files.
static INSTALLED_FONTS: OnceLock<Mutex<Vec<InstalledFontRecord>>> = OnceLock::new();

/// List all installed font faces (metadata only).
#[tauri::command]
fn list_installed_fonts() -> Result<Vec<InstalledFontRecord>, String> {
  #[cfg(windows)]
  {
    let records = enumerate_installed_fonts()?;
    let cache = INSTALLED_FONTS.get_or_init(|| Mutex::new(Vec::new()));
    if let Ok(mut guard) = cache.lock() {
      *guard = records.clone();
    }
    Ok(records)
  }
  #[cfg(not(windows))]
  {
    Ok(Vec::new())
  }
}

/// Read an installed font file on demand and return raw bytes (no JSON array
/// expansion). Paths come only from the DirectWrite catalog.
#[tauri::command]
fn read_installed_font(
  app: tauri::AppHandle,
  path: String,
) -> Result<tauri::ipc::Response, String> {
  let _ = app;
  let cache = INSTALLED_FONTS.get_or_init(|| Mutex::new(Vec::new()));
  let catalog = cache
    .lock()
    .map_err(|_| "Font catalog is unavailable".to_string())?;
  let normalized = path.replace('/', "\\").to_lowercase();
  if !catalog
    .iter()
    .any(|entry| entry.path.replace('/', "\\").to_lowercase() == normalized)
  {
    return Err("The requested file is not in the installed font catalog".into());
  }
  drop(catalog);
  let bytes = std::fs::read(&path).map_err(|error| format!("Could not read font file: {error}"))?;
  Ok(tauri::ipc::Response::new(bytes))
}

/// Grant the webview write access to exactly one file the user picked in the
/// native save dialog. The fs plugin scope starts empty, so nothing else on
/// disk becomes writable.
#[tauri::command]
fn allow_export_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
  use tauri_plugin_fs::FsExt;
  app
    .fs_scope()
    .allow_file(&path)
    .map_err(|error| error.to_string())
}

/// Reveal a file in Explorer (or open a folder when the path is a directory).
/// Windows is the only supported target, so this avoids a JS plugin scope.
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
  #[cfg(windows)]
  {
    let mut command = std::process::Command::new("explorer");
    if std::path::Path::new(&path).is_dir() {
      command.arg(&path);
    } else {
      command.arg(format!("/select,{path}"));
    }
    command.spawn().map(|_| ()).map_err(|error| error.to_string())
  }
  #[cfg(not(windows))]
  {
    let _ = path;
    Err("Revealing files is only implemented for Windows".into())
  }
}

/// Stop Windows from sleeping while a batch runs (the screen may still turn
/// off). Called at the start and end of every batch run.
#[tauri::command]
fn set_batch_active(active: bool) -> Result<(), String> {
  #[cfg(windows)]
  unsafe {
    let flags = if active {
      ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    } else {
      ES_CONTINUOUS
    };
    if SetThreadExecutionState(flags) == 0 {
      return Err("Could not change the sleep state".into());
    }
  }
  #[cfg(not(windows))]
  let _ = active;
  Ok(())
}

/// Write a frontend message into the same rotating log file as the Rust side,
/// so a release build's log tells the whole story.
#[tauri::command]
fn log_message(level: String, message: String) {
  match level.as_str() {
    "error" => log::error!("{message}"),
    "warn" => log::warn!("{message}"),
    "debug" => log::debug!("{message}"),
    _ => log::info!("{message}"),
  }
}

/// Absolute path of the app log folder (shown in Settings → Diagnostics).
#[tauri::command]
fn log_directory(app: tauri::AppHandle) -> Option<String> {
  app
    .path()
    .app_log_dir()
    .ok()
    .map(|path| path.display().to_string())
}

/// Read the rotating log files for a diagnostics bundle. Only text logs are
/// included and only the newest `MAX_LOG_READ_BYTES` of each.
#[tauri::command]
fn read_log_files(app: tauri::AppHandle) -> Result<Vec<LogFileEntry>, String> {
  let directory = app
    .path()
    .app_log_dir()
    .map_err(|error| error.to_string())?;
  let entries = match std::fs::read_dir(&directory) {
    Ok(entries) => entries,
    Err(_) => return Ok(Vec::new()),
  };

  let mut files = Vec::new();
  for entry in entries.flatten() {
    let path = entry.path();
    if !path.is_file() {
      continue;
    }
    let name = path
      .file_name()
      .and_then(|name| name.to_str())
      .unwrap_or_default()
      .to_string();
    if !(name.ends_with(".log") || name.ends_with(".txt")) {
      continue;
    }
    let bytes = match std::fs::read(&path) {
      Ok(bytes) => bytes,
      Err(_) => continue,
    };
    let start = bytes.len().saturating_sub(MAX_LOG_READ_BYTES);
    files.push(LogFileEntry {
      name,
      contents: String::from_utf8_lossy(&bytes[start..]).to_string(),
    });
  }
  files.sort_by(|left, right| left.name.cmp(&right.name));
  Ok(files)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let mut builder = tauri::Builder::default();

  // Single instance: a second launch focuses the running window instead of
  // opening a second webview over the same Dexie database. Must be the first
  // plugin registered.
  #[cfg(desktop)]
  {
    builder = builder.plugin(tauri_plugin_single_instance::init(
      |app, _arguments, _working_directory| {
        if let Some(window) = app.get_webview_window("main") {
          let _ = window.unminimize();
          let _ = window.show();
          let _ = window.set_focus();
        }
      },
    ));
  }

  builder
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_fs::init())
    // Remembers size, position and maximized state between launches.
    .plugin(tauri_plugin_window_state::Builder::default().build())
    .invoke_handler(tauri::generate_handler![
      allow_export_path,
      reveal_path,
      set_batch_active,
      log_message,
      log_directory,
      read_log_files,
      list_installed_fonts,
      read_installed_font
    ])
    .setup(|app| {
      // Safety net for the hidden main window: if the frontend never calls
      // `window.show()` (bootstrap error), still present the app after 10 s.
      let handle = app.handle().clone();
      std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(10));
        if let Some(window) = handle.get_webview_window("main") {
          if !window.is_visible().unwrap_or(true) {
            let _ = window.show();
          }
        }
      });

      // Release builds log too (v0.7.5): a rotating, size-capped file in the
      // app log folder feeds Settings → Export diagnostics. Debug builds also
      // mirror everything to stdout for `npm run tauri dev`.
      let level = if cfg!(debug_assertions) {
        log::LevelFilter::Debug
      } else {
        log::LevelFilter::Info
      };
      let mut log_plugin = tauri_plugin_log::Builder::default()
        .level(level)
        .max_file_size(2 * 1024 * 1024)
        .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepOne)
        .target(tauri_plugin_log::Target::new(
          tauri_plugin_log::TargetKind::LogDir {
            file_name: Some("id-stack".to_string()),
          },
        ));
      if cfg!(debug_assertions) {
        log_plugin = log_plugin.target(tauri_plugin_log::Target::new(
          tauri_plugin_log::TargetKind::Stdout,
        ));
      }
      app.handle().plugin(log_plugin.build())?;

      log::info!(
        "ID Stack {} starting on {}",
        app.package_info().version,
        std::env::consts::OS
      );
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
