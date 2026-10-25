//! Busca instalaciones de Java (JAVA_HOME, PATH y carpetas típicas de Linux, macOS y Windows),
//! lee su versión del archivo `release` y valida la ruta elegida.
//!
//! La lista va a los selectores de Java del frontend; la ruta elegida se guarda en la sesión.

use crate::core::errores::ErrorApp;
use crate::core::models::{JavaOption, ServerSession};
use std::{
    env, fs,
    path::{Path, PathBuf},
};

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

/// Primera Java encontrada (prioridad: `JAVA_HOME`, `PATH`, carpetas de instalación).
pub fn default_java_path() -> String {
    discover_java_installations()
        .into_iter()
        .next()
        .map(|option| option.path)
        .unwrap_or_else(|| JAVA_EXECUTABLE.to_string())
}

pub fn validate_java_path(java_path: &str) -> Result<String, ErrorApp> {
    let trimmed = java_path.trim();
    if trimmed.is_empty() {
        return Err(ErrorApp::new("error.java_required"));
    }

    let path = Path::new(trimmed);
    if !path.is_file() {
        return Err(ErrorApp::new("error.java_missing"));
    }

    #[cfg(unix)]
    {
        let metadata =
            fs::metadata(path).map_err(|e| ErrorApp::new("error.java_read").con("detalle", e))?;
        let permissions = metadata.permissions();
        if permissions.mode() & 0o111 == 0 {
            return Err(ErrorApp::new("error.java_not_executable"));
        }
    }

    Ok(trimmed.to_string())
}

const JAVA_EXECUTABLE: &str = if cfg!(windows) { "java.exe" } else { "java" };

fn home_dir() -> Option<PathBuf> {
    env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}

/// Carpetas cuyas subcarpetas suelen ser instalaciones de Java (JDK/JRE).
fn java_install_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Some(home) = home_dir() {
        roots.push(home.join(".sdkman/candidates/java"));
        roots.push(home.join(".jdks"));
    }

    if cfg!(windows) {
        const VENDORS: [&str; 8] = [
            "Java",
            "Eclipse Adoptium",
            "Microsoft",
            "Zulu",
            "BellSoft",
            "Amazon Corretto",
            "Semeru",
            "OpenJDK",
        ];
        for base_var in ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"] {
            if let Some(base) = env::var_os(base_var) {
                for vendor in VENDORS {
                    roots.push(Path::new(&base).join(vendor));
                }
            }
        }
    } else if cfg!(target_os = "macos") {
        roots.push(PathBuf::from("/Library/Java/JavaVirtualMachines"));
        if let Some(home) = home_dir() {
            roots.push(home.join("Library/Java/JavaVirtualMachines"));
        }
        roots.push(PathBuf::from("/opt/homebrew/opt"));
        roots.push(PathBuf::from("/usr/local/opt"));
    } else {
        roots.push(PathBuf::from("/usr/lib/jvm"));
        roots.push(PathBuf::from("/usr/lib64/jvm"));
        roots.push(PathBuf::from("/opt"));
        roots.push(PathBuf::from("/opt/java"));
    }
    roots
}

/// Ejecutable de Java dentro de una instalación: `bin/`, o los formatos de macOS
/// (`Contents/Home`) y de Homebrew (`libexec/openjdk.jdk/...`).
fn java_in_install(dir: &Path) -> Option<PathBuf> {
    [
        dir.to_path_buf(),
        dir.join("Contents/Home"),
        dir.join("libexec/openjdk.jdk/Contents/Home"),
    ]
    .into_iter()
    .map(|home| home.join("bin").join(JAVA_EXECUTABLE))
    .find(|candidate| candidate.is_file())
}

/// Lee `JAVA_VERSION` del archivo `release` de la instalación, sin ejecutar Java.
fn read_release_version(java_home: &Path) -> Option<String> {
    let content = fs::read_to_string(java_home.join("release")).ok()?;
    content
        .lines()
        .find_map(|line| line.strip_prefix("JAVA_VERSION="))
        .map(|value| value.trim().trim_matches('"').to_string())
        .filter(|value| !value.is_empty())
}

fn canonical_key(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

/// Etiqueta legible: "Java 21.0.2 (temurin-21)" si se conoce la versión.
fn java_option(java_path: &Path, name: &str) -> JavaOption {
    let version = canonical_key(java_path)
        .parent()
        .and_then(Path::parent)
        .and_then(read_release_version);
    let label = match version {
        Some(version) => format!("Java {version} ({name})"),
        None => name.to_string(),
    };
    JavaOption {
        label,
        path: java_path.to_string_lossy().to_string(),
    }
}

fn scan_java_installations(
    java_home: Option<std::ffi::OsString>,
    path_var: Option<std::ffi::OsString>,
    roots: &[PathBuf],
) -> Vec<JavaOption> {
    let mut found: Vec<(PathBuf, String)> = Vec::new();

    if let Some(java_home) = java_home {
        if let Some(java_path) = java_in_install(Path::new(&java_home)) {
            found.push((java_path, "JAVA_HOME".into()));
        }
    }

    if let Some(path_var) = path_var {
        for dir in env::split_paths(&path_var) {
            let java_path = dir.join(JAVA_EXECUTABLE);
            if java_path.is_file() {
                found.push((java_path, "PATH".into()));
            }
        }
    }

    for root in roots {
        let Ok(entries) = fs::read_dir(root) else {
            continue;
        };
        for entry in entries.flatten() {
            if let Some(java_path) = java_in_install(&entry.path()) {
                found.push((java_path, entry.file_name().to_string_lossy().to_string()));
            }
        }
    }

    // Un mismo Java puede aparecer varias veces (p. ej. /usr/bin/java es un enlace a
    // /usr/lib/jvm/...): se queda la primera aparición.
    let mut seen = std::collections::HashSet::new();
    found
        .into_iter()
        .filter(|(java_path, _)| seen.insert(canonical_key(java_path)))
        .map(|(java_path, name)| java_option(&java_path, &name))
        .collect()
}

fn discover_java_installations() -> Vec<JavaOption> {
    scan_java_installations(
        env::var_os("JAVA_HOME"),
        env::var_os("PATH"),
        &java_install_roots(),
    )
}

pub fn collect_java_versions(active_session: Option<&ServerSession>) -> Vec<JavaOption> {
    let mut options = discover_java_installations();

    if let Some(session) = active_session {
        let saved_key = canonical_key(Path::new(&session.java_path));
        let already_listed = options
            .iter()
            .any(|option| canonical_key(Path::new(&option.path)) == saved_key);
        if !already_listed && !session.java_path.trim().is_empty() {
            options.push(JavaOption {
                label: format!("Guardado ({})", session.java_path),
                path: session.java_path.clone(),
            });
        }
    }

    options.sort_by(|left, right| left.label.cmp(&right.label));
    options
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    };

    fn fake_java(home: &Path) -> PathBuf {
        let java_path = home.join("bin").join(JAVA_EXECUTABLE);
        fs::create_dir_all(java_path.parent().unwrap()).unwrap();
        fs::write(&java_path, "#!/bin/sh\nexit 0\n").unwrap();
        java_path
    }

    fn temp_test_dir(name: &str) -> PathBuf {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("{name}-{unique}"))
    }

    #[cfg(unix)]
    #[test]
    fn validate_java_path_rejects_non_executable_files() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let temp_path = PathBuf::from(format!("/tmp/java-check-{unique}"));
        fs::write(&temp_path, "#!/bin/sh\nexit 0\n").unwrap();

        let mut permissions = fs::metadata(&temp_path).unwrap().permissions();
        permissions.set_mode(0o644);
        fs::set_permissions(&temp_path, permissions).unwrap();

        let err = validate_java_path(temp_path.to_str().unwrap()).unwrap_err();
        assert_eq!(err.clave, "error.java_not_executable");

        let _ = fs::remove_file(&temp_path);
    }

    #[cfg(unix)]
    #[test]
    fn validate_java_path_accepts_executable_files() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let temp_path = PathBuf::from(format!("/tmp/java-check-{unique}"));
        fs::write(&temp_path, "#!/bin/sh\nexit 0\n").unwrap();

        let mut permissions = fs::metadata(&temp_path).unwrap().permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&temp_path, permissions).unwrap();

        let resolved = validate_java_path(temp_path.to_str().unwrap()).unwrap();
        assert_eq!(resolved, temp_path.to_string_lossy().to_string());

        let _ = fs::remove_file(&temp_path);
    }

    #[cfg(unix)]
    #[test]
    fn collect_java_versions_uses_java_home_when_available() {
        let java_home = temp_test_dir("java-home");
        let java_bin = java_home.join("bin");
        fs::create_dir_all(&java_bin).unwrap();

        let java_path = java_bin.join("java");
        fs::write(&java_path, "#!/bin/sh\nexit 0\n").unwrap();

        let mut permissions = fs::metadata(&java_path).unwrap().permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&java_path, permissions).unwrap();

        let previous_java_home = std::env::var("JAVA_HOME").ok();
        std::env::set_var("JAVA_HOME", &java_home);
        let options = collect_java_versions(None);

        if let Some(previous) = previous_java_home {
            std::env::set_var("JAVA_HOME", previous);
        } else {
            std::env::remove_var("JAVA_HOME");
        }

        assert!(
            options
                .iter()
                .any(|option| option.path == java_path.to_string_lossy()),
            "expected JAVA_HOME-based Java to be discovered"
        );
    }

    #[test]
    fn read_release_version_lee_java_version() {
        let home = temp_test_dir("java-release");
        fs::create_dir_all(&home).unwrap();
        fs::write(
            home.join("release"),
            "IMPLEMENTOR=\"Eclipse Adoptium\"\nJAVA_VERSION=\"21.0.2\"\n",
        )
        .unwrap();
        assert_eq!(read_release_version(&home).as_deref(), Some("21.0.2"));
        assert_eq!(read_release_version(&home.join("nada")), None);
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn scan_java_installations_encuentra_carpetas_y_quita_duplicados() {
        let root = temp_test_dir("java-roots");
        let jdk17 = fake_java(&root.join("jdk-17"));
        fs::write(root.join("jdk-17/release"), "JAVA_VERSION=\"17.0.9\"\n").unwrap();
        let mac_jdk = fake_java(&root.join("temurin-21.jdk/Contents/Home"));
        fs::create_dir_all(root.join("sin-java")).unwrap();

        // El mismo bin de jdk-17 en el PATH no debe duplicarse.
        let path_var = env::join_paths([jdk17.parent().unwrap()]).unwrap();
        let options = scan_java_installations(None, Some(path_var), std::slice::from_ref(&root));

        let paths: Vec<_> = options.iter().map(|o| o.path.clone()).collect();
        assert_eq!(
            paths
                .iter()
                .filter(|p| **p == jdk17.to_string_lossy())
                .count(),
            1
        );
        assert!(paths.contains(&mac_jdk.to_string_lossy().to_string()));
        assert!(options.iter().any(|o| o.label == "Java 17.0.9 (PATH)"));
        assert_eq!(options.len(), 2);

        fs::remove_dir_all(root).unwrap();
    }
}
