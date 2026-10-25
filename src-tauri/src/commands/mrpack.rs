//! Modpacks de Modrinth (`.mrpack`): lee el índice, descarga cada archivo validando ruta,
//! dominio y hash, y extrae los `overrides`.
//!
//! Lo usa el asistente de modpacks (`modules/modpacks.js`) al crear un servidor.

use crate::core::errores::ErrorApp;
use sha1::Sha1;
use sha2::{Digest, Sha512};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use zip::ZipArchive;

/// Dominios desde los que un `.mrpack` puede descargar archivos (especificación de Modrinth).
const MRPACK_ALLOWED_HOSTS: &[&str] = &[
    "cdn.modrinth.com",
    "github.com",
    "raw.githubusercontent.com",
    "gitlab.com",
];

/// Valida una ruta de `modrinth.index.json`: relativa y sin `..`, para que un modpack
/// malicioso no pueda escribir fuera de la carpeta del servidor.
fn validate_mrpack_path(path: &str) -> Result<PathBuf, ErrorApp> {
    let mut clean = PathBuf::new();
    for component in Path::new(path).components() {
        match component {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            _ => return Err(ErrorApp::new("error.mrpack_path_forbidden").con("ruta", path)),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err(ErrorApp::new("error.mrpack_empty_path"));
    }
    Ok(clean)
}

fn is_allowed_mrpack_url(url: &str) -> bool {
    reqwest::Url::parse(url)
        .map(|parsed| {
            parsed.scheme() == "https"
                && parsed
                    .host_str()
                    .is_some_and(|host| MRPACK_ALLOWED_HOSTS.contains(&host))
        })
        .unwrap_or(false)
}

/// Comprueba el contenido contra sha512 (preferido) o sha1 del índice del modpack.
fn verify_mrpack_hash(bytes: &[u8], hashes: &HashMap<String, String>) -> Result<(), ErrorApp> {
    let (expected, actual) = if let Some(expected) = hashes.get("sha512") {
        (expected, hex::encode(Sha512::digest(bytes)))
    } else if let Some(expected) = hashes.get("sha1") {
        (expected, hex::encode(Sha1::digest(bytes)))
    } else {
        return Err(ErrorApp::new("error.mrpack_no_hash"));
    };

    if expected.eq_ignore_ascii_case(&actual) {
        Ok(())
    } else {
        Err(ErrorApp::new("error.mrpack_hash_mismatch"))
    }
}

/// Descarga un archivo listado en `modrinth.index.json` dentro de la carpeta del servidor activo.
#[tauri::command]
pub async fn descargar_archivo_modpack(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    ruta: String,
    urls: Vec<String>,
    hashes: HashMap<String, String>,
) -> Result<(), ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let relative = validate_mrpack_path(&ruta)?;
    let destination = PathBuf::from(&session.server_dir).join(&relative);

    let mut last_error = ErrorApp::new("error.mrpack_no_allowed_url").con("ruta", &ruta);
    for url in urls.iter().filter(|url| is_allowed_mrpack_url(url)) {
        let response = match reqwest::get(url).await {
            Ok(response) if response.status().is_success() => response,
            Ok(response) => {
                last_error = ErrorApp::new("error.download_http")
                    .con("estado", response.status())
                    .con("url", url);
                continue;
            }
            Err(e) => {
                last_error = ErrorApp::new("error.download_url")
                    .con("url", url)
                    .con("detalle", e);
                continue;
            }
        };

        let bytes = response.bytes().await.map_err(|e| {
            ErrorApp::new("error.download_url")
                .con("url", url)
                .con("detalle", e)
        })?;
        verify_mrpack_hash(&bytes, &hashes)?;

        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent).map_err(|e| {
                ErrorApp::new("error.dir_create_for")
                    .con("ruta", &ruta)
                    .con("detalle", e)
            })?;
        }
        return fs::write(&destination, &bytes).map_err(|e| {
            ErrorApp::new("error.save_path")
                .con("ruta", &ruta)
                .con("detalle", e)
        });
    }

    Err(last_error)
}

#[tauri::command]
pub fn parse_mrpack(path: String) -> Result<String, ErrorApp> {
    let file =
        fs::File::open(&path).map_err(|e| ErrorApp::new("error.mrpack_open").con("detalle", e))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| ErrorApp::new("error.zip_read").con("detalle", e))?;

    let mut index_file = archive
        .by_name("modrinth.index.json")
        .map_err(|e| ErrorApp::new("error.mrpack_no_index").con("detalle", e))?;

    let mut content = String::new();
    index_file
        .read_to_string(&mut content)
        .map_err(|e| ErrorApp::new("error.mrpack_index_read").con("detalle", e))?;

    Ok(content)
}

/// Carpeta del servidor activo: los modpacks siempre se extraen ahí, nunca en una ruta
/// elegida por el frontend.
fn active_server_dir(
    state: &tauri::State<'_, crate::core::runtime::AppState>,
) -> Result<PathBuf, ErrorApp> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    Ok(PathBuf::from(session.server_dir))
}

#[tauri::command]
pub async fn extract_mrpack_overrides(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    path: String,
) -> Result<(), ErrorApp> {
    let dest_dir = active_server_dir(&state)?;
    tauri::async_runtime::spawn_blocking(move || extract_overrides(&path, &dest_dir))
        .await
        .map_err(|e| ErrorApp::new("error.extract_interrupted").con("detalle", e))?
}

fn extract_overrides(path: &str, dest_path: &Path) -> Result<(), ErrorApp> {
    let file =
        fs::File::open(path).map_err(|e| ErrorApp::new("error.mrpack_open").con("detalle", e))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| ErrorApp::new("error.zip_read").con("detalle", e))?;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| {
            ErrorApp::new("error.zip_entry_read")
                .con("entrada", i)
                .con("detalle", e)
        })?;

        let enclosed = match file.enclosed_name() {
            Some(p) => p,
            None => continue,
        };

        let name = enclosed.to_string_lossy();

        let extract_path = if name.starts_with("overrides/") || name.starts_with("overrides\\") {
            &name[10..]
        } else if name.starts_with("server-overrides/") || name.starts_with("server-overrides\\") {
            &name[17..]
        } else {
            continue;
        };

        if extract_path.is_empty() {
            continue;
        }

        let outpath = dest_path.join(extract_path);
        if !outpath.starts_with(dest_path) {
            continue;
        }

        if file.is_dir() {
            fs::create_dir_all(&outpath).map_err(|e| {
                ErrorApp::new("error.dir_create")
                    .con("ruta", format!("{:?}", outpath))
                    .con("detalle", e)
            })?;
        } else {
            if let Some(p) = outpath.parent() {
                if !p.exists() {
                    fs::create_dir_all(p).map_err(|e| {
                        ErrorApp::new("error.parent_dir_create")
                            .con("ruta", format!("{:?}", outpath))
                            .con("detalle", e)
                    })?;
                }
            }
            let mut outfile = fs::File::create(&outpath).map_err(|e| {
                ErrorApp::new("error.file_create")
                    .con("ruta", format!("{:?}", outpath))
                    .con("detalle", e)
            })?;
            std::io::copy(&mut file, &mut outfile).map_err(|e| {
                ErrorApp::new("error.file_write_content")
                    .con("ruta", format!("{:?}", outpath))
                    .con("detalle", e)
            })?;
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn extraer_zip(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    path: String,
) -> Result<(), ErrorApp> {
    let dest_dir = active_server_dir(&state)?;
    tauri::async_runtime::spawn_blocking(move || extract_zip(&path, &dest_dir))
        .await
        .map_err(|e| ErrorApp::new("error.extract_interrupted").con("detalle", e))?
}

fn extract_zip(path: &str, dest_path: &Path) -> Result<(), ErrorApp> {
    let file =
        fs::File::open(path).map_err(|e| ErrorApp::new("error.zip_open").con("detalle", e))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| ErrorApp::new("error.zip_read").con("detalle", e))?;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| {
            ErrorApp::new("error.zip_entry_read")
                .con("entrada", i)
                .con("detalle", e)
        })?;

        let enclosed = match file.enclosed_name() {
            Some(p) => p,
            None => continue,
        };

        let outpath = dest_path.join(enclosed);
        if !outpath.starts_with(dest_path) {
            continue;
        }

        if file.is_dir() {
            fs::create_dir_all(&outpath).map_err(|e| {
                ErrorApp::new("error.dir_create")
                    .con("ruta", format!("{:?}", outpath))
                    .con("detalle", e)
            })?;
        } else {
            if let Some(p) = outpath.parent() {
                if !p.exists() {
                    fs::create_dir_all(p).map_err(|e| {
                        ErrorApp::new("error.parent_dir_create")
                            .con("ruta", format!("{:?}", outpath))
                            .con("detalle", e)
                    })?;
                }
            }
            let mut outfile = fs::File::create(&outpath).map_err(|e| {
                ErrorApp::new("error.file_create")
                    .con("ruta", format!("{:?}", outpath))
                    .con("detalle", e)
            })?;
            std::io::copy(&mut file, &mut outfile).map_err(|e| {
                ErrorApp::new("error.file_write_content")
                    .con("ruta", format!("{:?}", outpath))
                    .con("detalle", e)
            })?;
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_mrpack_path_rechaza_rutas_fuera_del_servidor() {
        assert_eq!(
            validate_mrpack_path("mods/a.jar").unwrap(),
            PathBuf::from("mods/a.jar")
        );
        assert_eq!(
            validate_mrpack_path("./config/x.toml").unwrap(),
            PathBuf::from("config/x.toml")
        );
        for bad in ["../.bashrc", "mods/../../x", "/etc/passwd", "", "."] {
            assert!(
                validate_mrpack_path(bad).is_err(),
                "debería rechazar `{bad}`"
            );
        }
    }

    #[test]
    fn is_allowed_mrpack_url_solo_acepta_https_de_dominios_permitidos() {
        assert!(is_allowed_mrpack_url(
            "https://cdn.modrinth.com/data/x/a.jar"
        ));
        assert!(!is_allowed_mrpack_url(
            "http://cdn.modrinth.com/data/x/a.jar"
        ));
        assert!(!is_allowed_mrpack_url("https://evil.com/a.jar"));
        assert!(!is_allowed_mrpack_url(
            "https://cdn.modrinth.com.evil.com/a.jar"
        ));
    }

    #[test]
    fn verify_mrpack_hash_detecta_contenido_alterado() {
        let mut hashes = HashMap::new();
        hashes.insert("sha1".to_string(), hex::encode(Sha1::digest(b"hola")));
        assert!(verify_mrpack_hash(b"hola", &hashes).is_ok());
        assert!(verify_mrpack_hash(b"adios", &hashes).is_err());

        hashes.insert("sha512".to_string(), hex::encode(Sha512::digest(b"hola")));
        assert!(verify_mrpack_hash(b"hola", &hashes).is_ok());
        assert!(verify_mrpack_hash(b"hola", &HashMap::new()).is_err());
    }
}
