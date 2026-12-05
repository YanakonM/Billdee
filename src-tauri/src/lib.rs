/// Stable identifier of this computer, used by the license system to bind a
/// key to one machine. The frontend hashes it before showing a device code,
/// so the raw value never leaves the app.
#[tauri::command]
fn license_machine_id() -> Result<String, String> {
  machine_uid::get()
    .map(|id| id.trim().to_string())
    .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![license_machine_id])
    .plugin(tauri_plugin_sql::Builder::default().build())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
