//! Copias de seguridad completas del servidor: crear, listar, restaurar y borrar zips en
//! `<servidor>/backups`.
//!
//! Recibe órdenes del frontend (`features/backups.js`) y trabaja siempre sobre la sesión activa.
//! Restaurar exige el servidor detenido (`ensure_server_is_idle`).

use crate::commands::server_files::validate_plain_name;
use crate::core::errores::ErrorApp;
use std::{fs, path::Path};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;

#[derive(serde::Serialize)]
pub struct BackupInfo {
    pub filename: String,
    pub timestamp: u64,
    pub size_bytes: u64,
}

pub fn create_full_backup(server_dir: &Path) -> Result<String, ErrorApp> {
    let backups_dir = server_dir.join("backups");
    if !backups_dir.exists() {
        fs::create_dir_all(&backups_dir)
            .map_err(|e| ErrorApp::new("error.backup_dir_create").con("detalle", e))?;
    }

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();

    let backup_filename = format!("backup_completo_{}.zip", timestamp);
    let backup_path = backups_dir.join(&backup_filename);

    let file = fs::File::create(&backup_path)
        .map_err(|e| ErrorApp::new("error.backup_zip_create").con("detalle", e))?;

    let mut zip = zip::ZipWriter::new(file);
    let options = SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o755);

    for entry in WalkDir::new(server_dir).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();

        // Evitar comprimir la carpeta de backups
        if path.starts_with(&backups_dir) || path.starts_with(server_dir.join(RESTORE_TMP_DIR)) {
            continue;
        }

        // Evitar comprimir cualquier archivo zip en el directorio raíz
        if path.is_file()
            && path.extension().is_some_and(|ext| ext == "zip")
            && path.parent() == Some(server_dir)
        {
            continue;
        }

        let name = path.strip_prefix(server_dir).unwrap();
        let name_str = name.to_string_lossy().to_string();
        if name_str.is_empty() {
            continue;
        }

        if path.is_file() {
            zip.start_file(&name_str, options)
                .map_err(|e| ErrorApp::new("error.zip_start").con("detalle", e))?;
            let mut f = fs::File::open(path)
                .map_err(|e| ErrorApp::new("error.file_open").con("detalle", e))?;
            std::io::copy(&mut f, &mut zip)
                .map_err(|e| ErrorApp::new("error.zip_copy_file").con("detalle", e))?;
        } else {
            zip.add_directory(&name_str, options)
                .map_err(|e| ErrorApp::new("error.zip_add_dir").con("detalle", e))?;
        }
    }

    zip.finish()
        .map_err(|e| ErrorApp::new("error.zip_finish").con("detalle", e))?;

    Ok(backup_filename)
}

pub fn list_backups(server_dir: &Path) -> Result<Vec<BackupInfo>, ErrorApp> {
    let mut backups = Vec::new();
    let backups_dir = server_dir.join("backups");

    if !backups_dir.is_dir() {
        return Ok(backups);
    }

    let entries = fs::read_dir(backups_dir)
        .map_err(|e| ErrorApp::new("error.backup_dir_read").con("detalle", e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() && path.extension().is_some_and(|ext| ext == "zip") {
            if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                if let Ok(metadata) = entry.metadata() {
                    let size_bytes = metadata.len();
                    let timestamp = if let Ok(modified) = metadata.modified() {
                        modified
                            .duration_since(std::time::UNIX_EPOCH)
                            .unwrap_or_default()
                            .as_secs()
                    } else {
                        0
                    };

                    backups.push(BackupInfo {
                        filename: filename.to_string(),
                        timestamp,
                        size_bytes,
                    });
                }
            }
        }
    }

    // Ordenar de más reciente a más viejo
    backups.sort_by_key(|b| std::cmp::Reverse(b.timestamp));

    Ok(backups)
}

/// Carpeta temporal donde se extrae un backup antes de aplicarlo.
const RESTORE_TMP_DIR: &str = ".lodestone-restore";

fn extract_archive(backup_path: &Path, dest: &Path) -> Result<(), ErrorApp> {
    let file = fs::File::open(backup_path)
        .map_err(|e| ErrorApp::new("error.backup_open").con("detalle", e))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| ErrorApp::new("error.backup_invalid_zip").con("detalle", e))?;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| {
            ErrorApp::new("error.backup_corrupt_entry")
                .con("entrada", i)
                .con("detalle", e)
        })?;
        let outpath = match file.enclosed_name() {
            Some(path) => dest.join(path),
            None => continue,
        };

        if file.is_dir() {
            fs::create_dir_all(&outpath)
                .map_err(|e| ErrorApp::new("error.restore_dir").con("detalle", e))?;
        } else {
            if let Some(parent) = outpath.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| ErrorApp::new("error.restore_dir").con("detalle", e))?;
            }
            let mut outfile = fs::File::create(&outpath)
                .map_err(|e| ErrorApp::new("error.restore_file").con("detalle", e))?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| ErrorApp::new("error.restore_write").con("detalle", e))?;
        }
    }
    Ok(())
}

/// Restaura un backup de forma exacta: se extrae primero en una carpeta temporal y, solo si
/// todo salió bien, cada entrada de primer nivel del backup (p. ej. `world`, `mods`,
/// `server.properties`) reemplaza por completo a la actual. Así no se mezclan chunks nuevos
/// con el mundo restaurado y un zip dañado no deja el servidor a medias.
pub fn restore_backup(server_dir: &Path, backup_name: &str) -> Result<(), ErrorApp> {
    let backup_name = validate_plain_name(backup_name)?;
    let backup_path = server_dir.join("backups").join(backup_name);
    if !backup_path.is_file() {
        return Err(ErrorApp::new("error.backup_not_found"));
    }

    let tmp_dir = server_dir.join(RESTORE_TMP_DIR);
    if tmp_dir.exists() {
        fs::remove_dir_all(&tmp_dir)
            .map_err(|e| ErrorApp::new("error.temp_dir_clean").con("detalle", e))?;
    }
    if let Err(error) = extract_archive(&backup_path, &tmp_dir) {
        let _ = fs::remove_dir_all(&tmp_dir);
        return Err(error);
    }

    let entries = fs::read_dir(&tmp_dir)
        .map_err(|e| ErrorApp::new("error.restore_read_extracted").con("detalle", e))?;
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name == "backups" {
            continue;
        }
        let target = server_dir.join(&name);
        if target.is_dir() {
            fs::remove_dir_all(&target)
        } else if target.exists() {
            fs::remove_file(&target)
        } else {
            Ok(())
        }
        .map_err(|e| {
            ErrorApp::new("error.restore_replace")
                .con("nombre", name.to_string_lossy())
                .con("detalle", e)
        })?;
        fs::rename(entry.path(), &target).map_err(|e| {
            ErrorApp::new("error.restore_item")
                .con("nombre", name.to_string_lossy())
                .con("detalle", e)
        })?;
    }

    let _ = fs::remove_dir_all(&tmp_dir);
    Ok(())
}

pub fn delete_backup(server_dir: &Path, backup_name: &str) -> Result<(), ErrorApp> {
    let backup_name = validate_plain_name(backup_name)?;

    let backup_path = server_dir.join("backups").join(backup_name);
    if !backup_path.exists() {
        return Err(ErrorApp::new("error.backup_not_found"));
    }

    fs::remove_file(backup_path).map_err(|e| ErrorApp::new("error.backup_delete").con("detalle", e))
}

#[tauri::command]
pub async fn crear_backup_completo(
    state: tauri::State<'_, crate::core::runtime::AppState>,
) -> Result<String, ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    let runtime = state.runtime.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let paused = crate::core::runtime::pause_autosave(&runtime);
        let result = create_full_backup(&path);
        crate::core::runtime::resume_autosave(&runtime, paused);
        result
    })
    .await
    .map_err(|e| ErrorApp::new("error.backup_interrupted").con("detalle", e))?
}

#[tauri::command]
pub async fn listar_backups(
    state: tauri::State<'_, crate::core::runtime::AppState>,
) -> Result<Vec<BackupInfo>, ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    tauri::async_runtime::spawn_blocking(move || list_backups(&path))
        .await
        .map_err(|e| ErrorApp::new("error.backup_list").con("detalle", e))?
}

#[tauri::command]
pub async fn restaurar_backup(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    backup_name: String,
) -> Result<(), ErrorApp> {
    crate::core::runtime::ensure_server_is_idle(&state.runtime)?;
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    tauri::async_runtime::spawn_blocking(move || restore_backup(&path, &backup_name))
        .await
        .map_err(|e| ErrorApp::new("error.restore_interrupted").con("detalle", e))?
}

#[tauri::command]
pub fn eliminar_backup(
    state: tauri::State<crate::core::runtime::AppState>,
    backup_name: String,
) -> Result<(), ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let path = std::path::PathBuf::from(&session.server_dir);
    delete_backup(&path, &backup_name)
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
    fn restore_backup_reemplaza_el_mundo_sin_mezclar_archivos() {
        let server = temp_test_dir("restore");
        fs::create_dir_all(server.join("world/region")).unwrap();
        fs::write(server.join("world/region/r.0.0.mca"), b"original").unwrap();
        fs::write(server.join("server.properties"), b"motd=antes").unwrap();

        let backup = create_full_backup(&server).unwrap();

        // Cambios posteriores al backup: un chunk nuevo y propiedades modificadas.
        fs::write(server.join("world/region/r.0.0.mca"), b"modificado").unwrap();
        fs::write(server.join("world/region/r.1.0.mca"), b"nuevo").unwrap();
        fs::write(server.join("server.properties"), b"motd=despues").unwrap();

        restore_backup(&server, &backup).unwrap();

        assert_eq!(
            fs::read(server.join("world/region/r.0.0.mca")).unwrap(),
            b"original"
        );
        assert!(!server.join("world/region/r.1.0.mca").exists());
        assert_eq!(
            fs::read(server.join("server.properties")).unwrap(),
            b"motd=antes"
        );
        assert!(server.join("backups").join(&backup).is_file());
        assert!(!server.join(RESTORE_TMP_DIR).exists());

        fs::remove_dir_all(server).unwrap();
    }

    #[test]
    fn restore_backup_dañado_no_toca_el_servidor() {
        let server = temp_test_dir("restore-corrupt");
        fs::create_dir_all(server.join("backups")).unwrap();
        fs::create_dir_all(server.join("world")).unwrap();
        fs::write(server.join("world/level.dat"), b"intacto").unwrap();
        fs::write(server.join("backups/roto.zip"), b"esto no es un zip").unwrap();

        assert!(restore_backup(&server, "roto.zip").is_err());
        assert_eq!(
            fs::read(server.join("world/level.dat")).unwrap(),
            b"intacto"
        );
        assert!(restore_backup(&server, "../roto.zip").is_err());

        fs::remove_dir_all(server).unwrap();
    }
}
