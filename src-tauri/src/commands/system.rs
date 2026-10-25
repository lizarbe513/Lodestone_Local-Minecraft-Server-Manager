//! Comandos de sistema: enviar comandos a la consola, detener o forzar el cierre del servidor,
//! estadísticas de CPU/RAM, abrir carpetas, descargar el jar del servidor, salir de la app y
//! comprobar si el WebView puede reproducir audio.

use crate::core::errores::ErrorApp;
use crate::core::models::ServerStatsPayload;
use crate::core::runtime::{current_session, send_console_command, stop_server, AppState};
use std::path::PathBuf;

#[tauri::command]
pub fn enviar_comando(comando: String, state: tauri::State<AppState>) -> Result<(), ErrorApp> {
    send_console_command(&state.runtime, &comando)
}

#[tauri::command]
pub fn detener_servidor(state: tauri::State<AppState>) -> Result<(), ErrorApp> {
    stop_server(&state.runtime)
}

#[tauri::command]
pub async fn obtener_estadisticas_servidor(
    state: tauri::State<'_, AppState>,
) -> Result<ServerStatsPayload, ErrorApp> {
    // Se llama cada 2 s y recorre la lista de procesos: fuera del hilo de la ventana.
    let runtime = state.runtime.clone();
    let (cpu, ram_bytes) = tauri::async_runtime::spawn_blocking(move || {
        crate::core::runtime::get_server_stats(&runtime)
    })
    .await
    .map_err(|e| ErrorApp::new("error.stats_read").con("detalle", e))?;
    Ok(ServerStatsPayload {
        cpu,
        ram_mb: ram_bytes / 1024 / 1024,
    })
}

#[tauri::command]
pub fn abrir_carpeta_servidor(state: tauri::State<AppState>) -> Result<(), ErrorApp> {
    let session = current_session(&state.runtime)?;
    let path = PathBuf::from(&session.server_dir);
    if !path.is_dir() {
        return Err(ErrorApp::new("error.server_dir_invalid"));
    }
    abrir_carpeta_en_sistema(&path)
}

#[tauri::command]
pub fn abrir_carpeta_por_ruta(ruta: String) -> Result<(), ErrorApp> {
    let path = PathBuf::from(&ruta);
    if !path.is_dir() {
        return Err(ErrorApp::new("error.dir_invalid"));
    }
    abrir_carpeta_en_sistema(&path)
}

fn abrir_carpeta_en_sistema(path: &PathBuf) -> Result<(), ErrorApp> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| ErrorApp::new("error.dir_open").con("detalle", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| ErrorApp::new("error.dir_open").con("detalle", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| ErrorApp::new("error.dir_open").con("detalle", e))?;
    }
    Ok(())
}

/// Tiempo que se da al servidor para guardar y cerrarse antes de forzarlo al salir.
const SHUTDOWN_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(60);
static SHUTTING_DOWN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn server_is_running(app_handle: &tauri::AppHandle) -> bool {
    use tauri::Manager;
    app_handle
        .state::<AppState>()
        .runtime
        .lock()
        .map(|guard| guard.child.is_some())
        .unwrap_or(false)
}

/// Cierra la app sin matar el servidor a lo bruto: primero `stop` (guarda el mundo),
/// y solo si no termina a tiempo se fuerza. Se usa al pulsar Salir y al cerrar la ventana.
pub fn exit_safely(app_handle: tauri::AppHandle) {
    use std::sync::atomic::Ordering;
    use tauri::Manager;
    if SHUTTING_DOWN.swap(true, Ordering::SeqCst) {
        return;
    }

    std::thread::spawn(move || {
        let runtime = app_handle.state::<AppState>().runtime.clone();
        if server_is_running(&app_handle) {
            let _ = crate::core::events::emit_log_i18n(
                &app_handle,
                crate::core::models::LogKind::System,
                "Deteniendo el servidor antes de salir...",
                "terminal.stopping_before_exit",
                None,
            );
        }
        if crate::core::runtime::shutdown_server_blocking(&runtime, SHUTDOWN_TIMEOUT) {
            eprintln!("El servidor no se detuvo a tiempo; se forzó su cierre.");
        }
        app_handle.exit(0);
    });
}

#[tauri::command]
pub fn salir_aplicacion(app_handle: tauri::AppHandle) {
    exit_safely(app_handle);
}

/// Mata el servidor sin esperar a que guarde: solo para cuando `stop` no responde.
#[tauri::command]
pub fn forzar_detencion_servidor(
    app_handle: tauri::AppHandle,
    state: tauri::State<AppState>,
) -> Result<(), ErrorApp> {
    crate::core::runtime::kill_server_tree(&state.runtime)?;
    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        "Servidor detenido a la fuerza.",
        "terminal.server_force_killed",
        None,
    );
    Ok(())
}

/// Descarga el software del servidor (o un modpack) a `carpeta/nombre` y devuelve la ruta.
/// `nombre` puede venir de APIs remotas, así que se valida como nombre simple de archivo.
/// `url` admite varias URLs separadas por comas (se prueban en orden).
#[tauri::command]
pub async fn descargar_servidor_jar(
    url: String,
    carpeta: String,
    nombre: String,
) -> Result<String, ErrorApp> {
    let nombre = crate::commands::server_files::validate_plain_name(&nombre)?;
    let carpeta = PathBuf::from(carpeta.trim());
    if !carpeta.is_dir() {
        return Err(ErrorApp::new("error.dest_dir_missing"));
    }
    let path = carpeta.join(nombre);

    let urls: Vec<&str> = url
        .split(',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();
    let mut last_error = ErrorApp::new("error.no_valid_urls");

    for current_url in urls {
        if !current_url.starts_with("https://") {
            last_error = ErrorApp::new("error.https_only").con("url", current_url);
            continue;
        }
        match reqwest::get(current_url).await {
            Ok(response) if response.status().is_success() => {
                let bytes = response.bytes().await.map_err(|e| {
                    ErrorApp::new("error.download_url")
                        .con("url", current_url)
                        .con("detalle", e)
                })?;

                std::fs::write(&path, &bytes)
                    .map_err(|e| ErrorApp::new("error.file_save").con("detalle", e))?;

                return Ok(path.to_string_lossy().to_string());
            }
            Ok(response) => {
                last_error = ErrorApp::new("error.download_http")
                    .con("estado", response.status())
                    .con("url", current_url);
            }
            Err(e) => {
                last_error = ErrorApp::new("error.download_url")
                    .con("url", current_url)
                    .con("detalle", e);
            }
        }
    }

    Err(last_error)
}

/// Indica si el WebView puede reproducir audio sin cerrarse.
/// En Linux, WebKitGTK aborta el proceso web al crear un `AudioContext` si GStreamer
/// no tiene `autoaudiosink` (plugin `autodetect`, paquete gst-plugins-good).
#[tauri::command]
pub fn audio_disponible() -> bool {
    #[cfg(target_os = "linux")]
    {
        plugin_autodetect_presente(&directorios_plugins_gstreamer())
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

#[cfg(target_os = "linux")]
fn directorios_plugins_gstreamer() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = [
        "GST_PLUGIN_PATH_1_0",
        "GST_PLUGIN_PATH",
        "GST_PLUGIN_SYSTEM_PATH_1_0",
        "GST_PLUGIN_SYSTEM_PATH",
    ]
    .iter()
    .filter_map(std::env::var_os)
    .flat_map(|valor| std::env::split_paths(&valor).collect::<Vec<_>>())
    .collect();

    dirs.extend(
        [
            "/usr/lib/gstreamer-1.0",
            "/usr/lib64/gstreamer-1.0",
            "/usr/local/lib/gstreamer-1.0",
            "/usr/lib/x86_64-linux-gnu/gstreamer-1.0",
            "/usr/lib/aarch64-linux-gnu/gstreamer-1.0",
        ]
        .iter()
        .map(PathBuf::from),
    );

    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(home).join(".local/share/gstreamer-1.0/plugins"));
    }
    dirs
}

#[cfg(target_os = "linux")]
fn plugin_autodetect_presente(dirs: &[PathBuf]) -> bool {
    dirs.iter()
        .any(|dir| dir.join("libgstautodetect.so").is_file())
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::{
        fs,
        time::{SystemTime, UNIX_EPOCH},
    };

    fn temp_test_dir(name: &str) -> PathBuf {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("{name}-{unique}"))
    }

    #[test]
    fn plugin_autodetect_presente_detecta_el_plugin() {
        let vacio = temp_test_dir("gst-vacio");
        let con_plugin = temp_test_dir("gst-con-plugin");
        fs::create_dir_all(&vacio).unwrap();
        fs::create_dir_all(&con_plugin).unwrap();
        fs::write(con_plugin.join("libgstautodetect.so"), b"").unwrap();

        assert!(!plugin_autodetect_presente(std::slice::from_ref(&vacio)));
        assert!(plugin_autodetect_presente(&[
            vacio.clone(),
            con_plugin.clone()
        ]));

        fs::remove_dir_all(vacio).unwrap();
        fs::remove_dir_all(con_plugin).unwrap();
    }
}
