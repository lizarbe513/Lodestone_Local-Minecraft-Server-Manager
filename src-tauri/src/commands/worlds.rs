//! Mundos del servidor activo: listar, elegir el activo (`level-name`), crear, renombrar,
//! borrar, importar desde zip y respaldar.
//!
//! Las operaciones destructivas exigen el servidor detenido.

use crate::commands::server_files::validate_plain_name;
use crate::core::errores::ErrorApp;
use std::{fs, path::Path};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;

pub fn is_world_directory(path: &Path) -> bool {
    if !path.is_dir() {
        return false;
    }

    // Lista negra explícita de carpetas del sistema y loaders que nunca son mundos
    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
        let lower = name.to_lowercase();
        const EXCLUDED_DIRS: &[&str] = &[
            "mods",
            "plugins",
            "config",
            "defaultconfigs",
            "logs",
            "crash-reports",
            "libraries",
            "versions",
            "datapacks",
            "cache",
            "world_backups",
            "backups",
            ".fabric",
            ".quilt",
            ".forge",
            ".neoforge",
            "assets",
            "natives",
        ];
        if EXCLUDED_DIRS.contains(&lower.as_str()) {
            return false;
        }
    }

    // Comprobación de archivos característicos de un mundo de Minecraft
    if path.join("level.dat").exists() || path.join("level.dat_old").exists() {
        return true;
    }
    if path.join("region").is_dir() || path.join("DIM-1").is_dir() || path.join("DIM1").is_dir() {
        return true;
    }

    false
}

pub fn get_worlds(server_dir: &Path) -> Result<Vec<String>, ErrorApp> {
    let mut worlds = Vec::new();

    if !server_dir.is_dir() {
        return Ok(worlds);
    }

    let entries = fs::read_dir(server_dir)
        .map_err(|e| ErrorApp::new("error.server_dir_read").con("detalle", e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if is_world_directory(&path) {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                worlds.push(name.to_string());
            }
        }
    }

    Ok(worlds)
}

pub fn get_active_world(server_dir: &Path) -> String {
    let properties_path = server_dir.join("server.properties");
    if let Ok(content) = fs::read_to_string(properties_path) {
        for line in content.lines() {
            let line = line.trim();
            if line.starts_with("level-name=") {
                return line.replace("level-name=", "").trim().to_string();
            }
        }
    }
    "world".to_string()
}

pub fn set_active_world(server_dir: &Path, world_name: &str) -> Result<(), ErrorApp> {
    let world_name = validate_plain_name(world_name)?;
    let properties_path = server_dir.join("server.properties");
    let content = fs::read_to_string(&properties_path).unwrap_or_else(|_| String::new());

    let mut new_content = String::new();
    let mut found = false;

    for line in content.lines() {
        if line.trim().starts_with("level-name=") {
            new_content.push_str(&format!("level-name={}\n", world_name));
            found = true;
        } else {
            new_content.push_str(line);
            new_content.push('\n');
        }
    }

    if !found {
        new_content.push_str(&format!("level-name={}\n", world_name));
    }

    fs::write(&properties_path, new_content)
        .map_err(|e| ErrorApp::new("error.properties_save").con("detalle", e))
}

pub fn delete_world(server_dir: &Path, world_name: &str) -> Result<(), ErrorApp> {
    let world_name = validate_plain_name(world_name)?;
    let world_path = server_dir.join(world_name);
    if !world_path.exists() {
        return Err(ErrorApp::new("error.world_not_found"));
    }
    // Solo se borran carpetas que realmente son mundos (nunca `mods`, `config`, ...).
    if !is_world_directory(&world_path) {
        return Err(ErrorApp::new("error.not_a_world").con("mundo", world_name));
    }

    fs::remove_dir_all(world_path)
        .map_err(|e| ErrorApp::new("error.world_delete").con("detalle", e))
}

pub fn rename_world(server_dir: &Path, old_name: &str, new_name: &str) -> Result<(), ErrorApp> {
    let old_name = validate_plain_name(old_name)?;
    let new_name = validate_plain_name(new_name)?;

    let old_path = server_dir.join(old_name);
    let new_path = server_dir.join(new_name);

    if !old_path.exists() {
        return Err(ErrorApp::new("error.world_not_found"));
    }
    if new_path.exists() {
        return Err(ErrorApp::new("error.name_taken"));
    }

    fs::rename(&old_path, &new_path)
        .map_err(|e| ErrorApp::new("error.world_rename").con("detalle", e))?;

    if get_active_world(server_dir) == old_name {
        let _ = set_active_world(server_dir, new_name);
    }

    Ok(())
}

pub fn create_new_world(server_dir: &Path, world_name: &str) -> Result<(), ErrorApp> {
    let world_name = validate_plain_name(world_name)?;

    let world_path = server_dir.join(world_name);
    if world_path.exists() {
        return Err(ErrorApp::new("error.name_taken"));
    }

    fs::create_dir_all(&world_path)
        .map_err(|e| ErrorApp::new("error.world_dir_create").con("detalle", e))
}

pub fn import_world_zip(
    server_dir: &Path,
    zip_path_str: &str,
    world_name: &str,
) -> Result<(), ErrorApp> {
    let world_name = validate_plain_name(world_name)?;

    let world_path = server_dir.join(world_name);
    if world_path.exists() {
        return Err(ErrorApp::new("error.name_taken"));
    }

    let zip_file = fs::File::open(zip_path_str)
        .map_err(|e| ErrorApp::new("error.zip_open").con("detalle", e))?;

    let mut archive = zip::ZipArchive::new(zip_file)
        .map_err(|e| ErrorApp::new("error.zip_invalid").con("detalle", e))?;

    fs::create_dir_all(&world_path)
        .map_err(|e| ErrorApp::new("error.world_dir_create").con("detalle", e))?;

    let result = extract_world_archive(&mut archive, &world_path);
    if result.is_err() {
        let _ = fs::remove_dir_all(&world_path);
    }
    result
}

fn extract_world_archive(
    archive: &mut zip::ZipArchive<fs::File>,
    world_path: &Path,
) -> Result<(), ErrorApp> {
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| {
            ErrorApp::new("error.zip_corrupt_entry")
                .con("entrada", i)
                .con("detalle", e)
        })?;
        let outpath = match file.enclosed_name() {
            Some(path) => path.to_owned(),
            None => continue,
        };

        let final_outpath = world_path.join(outpath);
        if !final_outpath.starts_with(world_path) {
            continue;
        }

        if (*file.name()).ends_with('/') {
            let _ = fs::create_dir_all(&final_outpath);
        } else {
            if let Some(p) = final_outpath.parent() {
                if !p.exists() {
                    let _ = fs::create_dir_all(p);
                }
            }
            let mut outfile = fs::File::create(&final_outpath)
                .map_err(|e| ErrorApp::new("error.extract_file").con("detalle", e))?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| ErrorApp::new("error.extract_write").con("detalle", e))?;
        }
    }

    Ok(())
}

fn zip_dir(
    it: &mut dyn Iterator<Item = walkdir::DirEntry>,
    prefix: &Path,
    writer: fs::File,
) -> zip::result::ZipResult<()> {
    let mut zip = zip::ZipWriter::new(writer);
    let options = SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o755);

    for entry in it {
        let path = entry.path();
        let name = path.strip_prefix(prefix).unwrap_or(path);
        let name = name.to_string_lossy().to_string();

        if path.is_file() {
            zip.start_file(name, options)?;
            let mut f = fs::File::open(path)?;
            std::io::copy(&mut f, &mut zip)?;
        } else if !name.is_empty() {
            zip.add_directory(name, options)?;
        }
    }
    zip.finish()?;
    Ok(())
}

pub fn backup_world(server_dir: &Path, world_name: &str) -> Result<String, ErrorApp> {
    let world_name = validate_plain_name(world_name)?;

    let world_path = server_dir.join(world_name);
    if !world_path.exists() {
        return Err(ErrorApp::new("error.world_not_found"));
    }

    let backups_dir = server_dir.join("backups");
    if !backups_dir.exists() {
        fs::create_dir_all(&backups_dir)
            .map_err(|e| ErrorApp::new("error.backup_dir_create").con("detalle", e))?;
    }

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();

    let backup_filename = format!("{}_{}.zip", world_name, timestamp);
    let backup_path = backups_dir.join(&backup_filename);

    let file = fs::File::create(&backup_path)
        .map_err(|e| ErrorApp::new("error.zip_create").con("detalle", e))?;

    let walkdir = WalkDir::new(&world_path);
    let it = walkdir.into_iter();

    zip_dir(&mut it.filter_map(|e| e.ok()), server_dir, file)
        .map_err(|e| ErrorApp::new("error.world_compress").con("detalle", e))?;

    Ok(backup_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn listar_mundos(
    state: tauri::State<crate::core::runtime::AppState>,
) -> Result<Vec<String>, ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    get_worlds(&path)
}

#[tauri::command]
pub fn obtener_mundo_activo(
    state: tauri::State<crate::core::runtime::AppState>,
) -> Result<String, ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    Ok(get_active_world(&path))
}

#[tauri::command]
pub fn cambiar_mundo_activo(
    app_handle: tauri::AppHandle,
    state: tauri::State<crate::core::runtime::AppState>,
    mundo: String,
) -> Result<(), ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    set_active_world(&path, &mundo)?;
    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Mundo activo cambiado a `{}`.", mundo),
        "terminal.world_switched",
        Some(serde_json::json!({ "name": &mundo })),
    );
    Ok(())
}

#[tauri::command]
pub async fn respaldar_mundo(
    app_handle: tauri::AppHandle,
    state: tauri::State<'_, crate::core::runtime::AppState>,
    mundo: String,
) -> Result<String, ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);

    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Creando respaldo del mundo `{}`...", mundo),
        "terminal.world_backup_started",
        Some(serde_json::json!({ "name": &mundo })),
    );

    let runtime = state.runtime.clone();
    let world = mundo.clone();
    let backup_path = tauri::async_runtime::spawn_blocking(move || {
        let paused = crate::core::runtime::pause_autosave(&runtime);
        let result = backup_world(&path, &world);
        crate::core::runtime::resume_autosave(&runtime, paused);
        result
    })
    .await
    .map_err(|e| ErrorApp::new("error.backup_interrupted").con("detalle", e))??;

    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Respaldo creado en `{}`.", backup_path),
        "terminal.world_backup_done",
        Some(serde_json::json!({ "path": &backup_path })),
    );
    Ok(backup_path)
}

#[tauri::command]
pub fn borrar_mundo(
    app_handle: tauri::AppHandle,
    state: tauri::State<crate::core::runtime::AppState>,
    mundo: String,
) -> Result<(), ErrorApp> {
    crate::core::runtime::ensure_server_is_idle(&state.runtime)?;
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    delete_world(&path, &mundo)?;
    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Mundo `{}` eliminado.", mundo),
        "terminal.world_deleted",
        Some(serde_json::json!({ "name": &mundo })),
    );
    Ok(())
}

#[tauri::command]
pub fn renombrar_mundo(
    app_handle: tauri::AppHandle,
    state: tauri::State<crate::core::runtime::AppState>,
    old_name: String,
    new_name: String,
) -> Result<(), ErrorApp> {
    crate::core::runtime::ensure_server_is_idle(&state.runtime)?;
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    rename_world(&path, &old_name, &new_name)?;
    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Mundo `{}` renombrado a `{}`.", old_name, new_name),
        "terminal.world_renamed",
        Some(serde_json::json!({ "old": &old_name, "name": &new_name })),
    );
    Ok(())
}

#[tauri::command]
pub fn crear_mundo_nuevo(
    app_handle: tauri::AppHandle,
    state: tauri::State<crate::core::runtime::AppState>,
    mundo: String,
) -> Result<(), ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    create_new_world(&path, &mundo)?;
    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Nuevo mundo `{}` creado.", mundo),
        "terminal.world_created",
        Some(serde_json::json!({ "name": &mundo })),
    );
    Ok(())
}

#[tauri::command]
pub async fn importar_mundo_zip(
    app_handle: tauri::AppHandle,
    state: tauri::State<'_, crate::core::runtime::AppState>,
    zip_path: String,
    mundo: String,
) -> Result<(), ErrorApp> {
    crate::core::runtime::ensure_server_is_idle(&state.runtime)?;
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);

    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Importando mundo desde `{}`...", zip_path),
        "terminal.world_importing",
        Some(serde_json::json!({ "path": &zip_path })),
    );

    {
        let (zip_path, mundo) = (zip_path.clone(), mundo.clone());
        tauri::async_runtime::spawn_blocking(move || import_world_zip(&path, &zip_path, &mundo))
            .await
            .map_err(|e| ErrorApp::new("error.import_interrupted").con("detalle", e))??;
    }

    let _ = crate::core::events::emit_log_i18n(
        &app_handle,
        crate::core::models::LogKind::System,
        format!("Mundo `{}` importado correctamente.", mundo),
        "terminal.world_imported",
        Some(serde_json::json!({ "name": &mundo })),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_test_dir(name: &str) -> std::path::PathBuf {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("{name}-{unique}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn delete_world_solo_borra_carpetas_de_mundo() {
        let server = temp_test_dir("delete-world");
        fs::create_dir_all(server.join("world")).unwrap();
        fs::write(server.join("world/level.dat"), b"").unwrap();
        fs::create_dir_all(server.join("mods")).unwrap();

        for bad in [".", "", "..", "../x", "mods"] {
            assert!(
                delete_world(&server, bad).is_err(),
                "debería rechazar `{bad}`"
            );
        }
        assert!(server.join("mods").is_dir());

        delete_world(&server, "world").unwrap();
        assert!(!server.join("world").exists());
        assert!(server.is_dir());

        fs::remove_dir_all(server).unwrap();
    }

    #[test]
    fn set_active_world_impide_inyectar_propiedades() {
        let server = temp_test_dir("active-world");
        fs::write(
            server.join("server.properties"),
            "online-mode=true\nlevel-name=world\n",
        )
        .unwrap();

        assert!(set_active_world(&server, "x\nonline-mode=false").is_err());
        set_active_world(&server, "nuevo").unwrap();

        let content = fs::read_to_string(server.join("server.properties")).unwrap();
        assert!(content.contains("level-name=nuevo"));
        assert!(content.contains("online-mode=true"));

        fs::remove_dir_all(server).unwrap();
    }
}
