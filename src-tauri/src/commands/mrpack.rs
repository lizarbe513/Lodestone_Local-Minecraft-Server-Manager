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
fn validate_mrpack_path(path: &str) -> Result<PathBuf, String> {
    let mut clean = PathBuf::new();
    for component in Path::new(path).components() {
        match component {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            _ => return Err(format!("Ruta no permitida en el modpack: `{path}`")),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("El modpack contiene un archivo sin ruta.".into());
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
fn verify_mrpack_hash(bytes: &[u8], hashes: &HashMap<String, String>) -> Result<(), String> {
    let (expected, actual) = if let Some(expected) = hashes.get("sha512") {
        (expected, hex::encode(Sha512::digest(bytes)))
    } else if let Some(expected) = hashes.get("sha1") {
        (expected, hex::encode(Sha1::digest(bytes)))
    } else {
        return Err("El modpack no indica el hash del archivo; no se puede verificar.".into());
    };

    if expected.eq_ignore_ascii_case(&actual) {
        Ok(())
    } else {
        Err("El archivo descargado no coincide con el hash del modpack.".into())
    }
}

/// Descarga un archivo listado en `modrinth.index.json` dentro de la carpeta del servidor activo.
#[tauri::command]
pub async fn descargar_archivo_modpack(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    ruta: String,
    urls: Vec<String>,
    hashes: HashMap<String, String>,
) -> Result<(), String> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    let relative = validate_mrpack_path(&ruta)?;
    let destination = PathBuf::from(&session.server_dir).join(&relative);

    let mut last_error = format!("Ninguna URL permitida para `{ruta}`.");
    for url in urls.iter().filter(|url| is_allowed_mrpack_url(url)) {
        let response = match reqwest::get(url).await {
            Ok(response) if response.status().is_success() => response,
            Ok(response) => {
                last_error = format!("Error {} al descargar {url}", response.status());
                continue;
            }
            Err(e) => {
                last_error = format!("Error al descargar {url}: {e}");
                continue;
            }
        };

        let bytes = response
            .bytes()
            .await
            .map_err(|e| format!("Error al descargar {url}: {e}"))?;
        verify_mrpack_hash(&bytes, &hashes)?;

        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Error creando carpeta para `{ruta}`: {e}"))?;
        }
        return fs::write(&destination, &bytes)
            .map_err(|e| format!("Error guardando `{ruta}`: {e}"));
    }

    Err(last_error)
}

#[tauri::command]
pub fn parse_mrpack(path: String) -> Result<String, String> {
    let file = fs::File::open(&path).map_err(|e| format!("Error abriendo mrpack: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Error leyendo zip: {e}"))?;

    let mut index_file = archive
        .by_name("modrinth.index.json")
        .map_err(|e| format!("No se encontró modrinth.index.json: {e}"))?;

    let mut content = String::new();
    index_file
        .read_to_string(&mut content)
        .map_err(|e| format!("Error leyendo modrinth.index.json: {e}"))?;

    Ok(content)
}

/// Carpeta del servidor activo: los modpacks siempre se extraen ahí, nunca en una ruta
/// elegida por el frontend.
fn active_server_dir(
    state: &tauri::State<'_, crate::core::runtime::AppState>,
) -> Result<PathBuf, String> {
    let session = crate::core::runtime::current_session(&state.runtime)?;
    Ok(PathBuf::from(session.server_dir))
}

#[tauri::command]
pub async fn extract_mrpack_overrides(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    path: String,
) -> Result<(), String> {
    let dest_dir = active_server_dir(&state)?;
    tauri::async_runtime::spawn_blocking(move || extract_overrides(&path, &dest_dir))
        .await
        .map_err(|e| format!("La extracción se interrumpió: {e}"))?
}

fn extract_overrides(path: &str, dest_path: &Path) -> Result<(), String> {
    let file = fs::File::open(path).map_err(|e| format!("Error abriendo mrpack: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Error leyendo zip: {e}"))?;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Error leyendo archivo {i} en zip: {e}"))?;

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
            fs::create_dir_all(&outpath)
                .map_err(|e| format!("Error creando carpeta {:?}: {e}", outpath))?;
        } else {
            if let Some(p) = outpath.parent() {
                if !p.exists() {
                    fs::create_dir_all(p).map_err(|e| {
                        format!("Error creando carpetas padre para {:?}: {e}", outpath)
                    })?;
                }
            }
            let mut outfile = fs::File::create(&outpath)
                .map_err(|e| format!("Error creando archivo {:?}: {e}", outpath))?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| format!("Error copiando contenido a {:?}: {e}", outpath))?;
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn extraer_zip(
    state: tauri::State<'_, crate::core::runtime::AppState>,
    path: String,
) -> Result<(), String> {
    let dest_dir = active_server_dir(&state)?;
    tauri::async_runtime::spawn_blocking(move || extract_zip(&path, &dest_dir))
        .await
        .map_err(|e| format!("La extracción se interrumpió: {e}"))?
}

fn extract_zip(path: &str, dest_path: &Path) -> Result<(), String> {
    let file = fs::File::open(path).map_err(|e| format!("Error abriendo zip: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Error leyendo zip: {e}"))?;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Error leyendo archivo {i} en zip: {e}"))?;

        let enclosed = match file.enclosed_name() {
            Some(p) => p,
            None => continue,
        };

        let outpath = dest_path.join(enclosed);
        if !outpath.starts_with(dest_path) {
            continue;
        }

        if file.is_dir() {
            fs::create_dir_all(&outpath)
                .map_err(|e| format!("Error creando carpeta {:?}: {e}", outpath))?;
        } else {
            if let Some(p) = outpath.parent() {
                if !p.exists() {
                    fs::create_dir_all(p).map_err(|e| {
                        format!("Error creando carpetas padre para {:?}: {e}", outpath)
                    })?;
                }
            }
            let mut outfile = fs::File::create(&outpath)
                .map_err(|e| format!("Error creando archivo {:?}: {e}", outpath))?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| format!("Error copiando contenido a {:?}: {e}", outpath))?;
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
