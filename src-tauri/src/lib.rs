//! Punto de entrada de la app Tauri: plugins, estado compartido (`AppState`), cierre ordenado
//! al salir y registro de todos los comandos que el frontend puede invocar.

pub mod commands;
pub mod core;

use crate::core::runtime::{AppState, ServerRuntime};
use std::sync::{Arc, Mutex};
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(AppState {
            runtime: Arc::new(Mutex::new(ServerRuntime::default())),
        })
        .on_window_event(|window, event| {
            // Cerrar la ventana con el servidor encendido: detenerlo ordenadamente primero.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app_handle = window.app_handle().clone();
                if commands::system::server_is_running(&app_handle) {
                    api.prevent_close();
                    commands::system::exit_safely(app_handle);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Sessions
            commands::sessions::obtener_estado_aplicacion,
            commands::sessions::crear_e_iniciar_servidor,
            commands::sessions::abrir_servidor_existente,
            commands::sessions::iniciar_servidor_actual,
            commands::sessions::remover_servidor_guardado,
            commands::sessions::actualizar_configuracion_servidor,
            // Server Files & EULA
            commands::server_files::aceptar_eula_y_reiniciar,
            commands::server_files::obtener_eula_texto,
            commands::server_files::leer_server_properties,
            commands::server_files::guardar_server_properties,
            commands::server_files::leer_archivo_servidor,
            commands::server_files::guardar_archivo_servidor,
            // System & Process Control
            commands::system::enviar_comando,
            commands::system::detener_servidor,
            commands::system::obtener_estadisticas_servidor,
            commands::system::abrir_carpeta_servidor,
            commands::system::abrir_carpeta_por_ruta,
            commands::system::salir_aplicacion,
            commands::system::forzar_detencion_servidor,
            commands::system::audio_disponible,
            commands::system::descargar_servidor_jar,
            // Worlds
            commands::worlds::listar_mundos,
            commands::worlds::obtener_mundo_activo,
            commands::worlds::cambiar_mundo_activo,
            commands::worlds::respaldar_mundo,
            commands::worlds::borrar_mundo,
            commands::worlds::renombrar_mundo,
            commands::worlds::crear_mundo_nuevo,
            commands::worlds::importar_mundo_zip,
            // Extensions
            commands::extensions::listar_extensiones,
            commands::extensions::alternar_extension,
            commands::extensions::eliminar_extension,
            commands::extensions::instalar_extension,
            commands::extensions::importar_extensiones_locales,
            commands::extensions::detectar_motor_servidor,
            commands::extensions::detectar_version_minecraft,
            commands::extensions::deshabilitar_mods_cliente_en_ruta,
            // Backups
            commands::backups::crear_backup_completo,
            commands::backups::listar_backups,
            commands::backups::restaurar_backup,
            commands::backups::eliminar_backup,
            // Modpacks & Zip
            commands::mrpack::parse_mrpack,
            commands::mrpack::extract_mrpack_overrides,
            commands::mrpack::descargar_archivo_modpack,
            commands::mrpack::extraer_zip
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
