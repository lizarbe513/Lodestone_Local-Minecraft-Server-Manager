//! Comprobaciones estáticas del frontend (`src/`), que no tiene tests propios.
//!
//! El JS se sirve sin bundler, así que un import roto o una clave de traducción que falta
//! solo se notan con la app abierta. Estos tests leen los archivos y lo detectan antes:
//! - cada `import { a } from "./x.js"` apunta a un archivo que existe y exporta `a`;
//! - cada clave usada con `t("…")` o `data-i18n*="…"` existe en `es.js` y `en.js`;
//! - los dos idiomas tienen exactamente las mismas claves.

use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};

fn frontend_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../src")
}

fn files_with_extension(dir: &Path, extension: &str) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            files.extend(files_with_extension(&path, extension));
        } else if path.extension().is_some_and(|ext| ext == extension) {
            files.push(path);
        }
    }
    files
}

/// Trozos de `text` entre cada aparición de `start` y el siguiente `end`.
fn between<'a>(text: &'a str, start: &'a str, end: char) -> impl Iterator<Item = &'a str> {
    text.split(start)
        .skip(1)
        .filter_map(move |rest| rest.find(end).map(|i| &rest[..i]))
}

/// Argumentos literales de las llamadas `t("…")`, sin confundirlas con `split(".")`.
fn translation_calls(source: &str) -> Vec<&str> {
    source
        .match_indices("t(\"")
        .filter(|(index, _)| {
            let previous = source[..*index].chars().next_back();
            !previous.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$' || c == '.')
        })
        .filter_map(|(index, _)| {
            let rest = &source[index + 3..];
            rest.find('"').map(|end| &rest[..end])
        })
        .collect()
}

fn is_identifier(word: &str) -> bool {
    !word.is_empty()
        && word
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

/// Nombres que exporta un módulo: `export function|const|let|class x` y `export { a, b }`.
fn exported_names(source: &str) -> BTreeSet<String> {
    let mut names = BTreeSet::new();
    for line in source.lines() {
        let Some(rest) = line.strip_prefix("export ") else {
            continue;
        };
        if let Some(list) = rest.strip_prefix('{') {
            let list = &list[..list.find('}').unwrap_or(list.len())];
            for item in list.split(',') {
                if let Some(name) = item.split(" as ").last().map(str::trim) {
                    names.insert(name.to_string());
                }
            }
            continue;
        }
        let words: Vec<&str> = rest
            .split(|c: char| !is_identifier(&c.to_string()))
            .collect();
        let keyword = words
            .iter()
            .position(|w| ["function", "const", "let", "var", "class"].contains(w));
        if let Some(name) = keyword.and_then(|i| words[i + 1..].iter().find(|w| !w.is_empty())) {
            names.insert(name.to_string());
        }
    }
    names
}

/// `(nombres, ruta)` de cada `import { … } from "…"` del archivo.
fn named_imports(source: &str) -> Vec<(Vec<String>, String)> {
    let mut imports = Vec::new();
    for statement in source.split("import ").skip(1) {
        let Some(list) = statement.strip_prefix('{') else {
            continue;
        };
        let Some(close) = list.find('}') else {
            continue;
        };
        let after = list[close + 1..].trim_start();
        let Some(from) = after.strip_prefix("from") else {
            continue;
        };
        let from = from.trim_start();
        let quote = from.chars().next().unwrap_or('"');
        let Some(target) = from[1..].split(quote).next() else {
            continue;
        };
        let names = list[..close]
            .split(',')
            .map(|item| item.split(" as ").next().unwrap_or("").trim().to_string())
            .filter(|name| !name.is_empty())
            .collect();
        imports.push((names, target.to_string()));
    }
    imports
}

#[test]
fn imports_del_frontend_apuntan_a_exports_reales() {
    let mut problems = Vec::new();
    for file in files_with_extension(&frontend_dir().join("js"), "js") {
        let source = fs::read_to_string(&file).unwrap();
        for (names, target) in named_imports(&source) {
            let target_path = file.parent().unwrap().join(&target);
            let Ok(target_source) = fs::read_to_string(&target_path) else {
                problems.push(format!("{}: no existe {target}", file.display()));
                continue;
            };
            let exports = exported_names(&target_source);
            for name in names.iter().filter(|name| !exports.contains(*name)) {
                problems.push(format!("{}: {target} no exporta {name}", file.display()));
            }
        }
    }
    assert!(problems.is_empty(), "{problems:#?}");
}

/// Claves `"clave":` de un archivo de idioma.
fn locale_keys(file: &str) -> BTreeSet<String> {
    let source = fs::read_to_string(frontend_dir().join("js/i18n/locales").join(file)).unwrap();
    source
        .lines()
        .filter_map(|line| line.trim().strip_prefix('"'))
        .filter_map(|rest| rest.split_once("\":").map(|(key, _)| key.to_string()))
        .collect()
}

/// Claves fijas usadas en JS (`t("…")`) y HTML (`data-i18n*="…"`). Las que se arman en
/// tiempo de ejecución (`t(\`theme.${id}.name\`)`) no se pueden comprobar así.
fn used_keys() -> BTreeSet<String> {
    let mut keys = BTreeSet::new();
    let root = frontend_dir();
    let mut files = files_with_extension(&root.join("js"), "js");
    files.extend(files_with_extension(&root, "html"));
    for file in files {
        let source = fs::read_to_string(&file).unwrap();
        let candidates = translation_calls(&source)
            .into_iter()
            .chain(between(&source, "data-i18n=\"", '"'))
            .chain(between(&source, "data-i18n-ph=\"", '"'))
            .chain(between(&source, "data-i18n-title=\"", '"'))
            .chain(between(&source, "data-i18n-aria=\"", '"'));
        for key in candidates {
            let is_key = key.contains('.')
                && key
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.');
            if is_key {
                keys.insert(key.to_string());
            }
        }
    }
    keys
}

#[test]
fn claves_de_traduccion_usadas_existen_en_ambos_idiomas() {
    let es = locale_keys("es.js");
    let en = locale_keys("en.js");
    let missing: Vec<String> = used_keys()
        .into_iter()
        .filter(|key| !es.contains(key) || !en.contains(key))
        .collect();
    assert!(missing.is_empty(), "claves sin traducir: {missing:#?}");
}

#[test]
fn los_dos_idiomas_tienen_las_mismas_claves() {
    let es = locale_keys("es.js");
    let en = locale_keys("en.js");
    let only_es: Vec<_> = es.difference(&en).collect();
    let only_en: Vec<_> = en.difference(&es).collect();
    assert!(
        only_es.is_empty() && only_en.is_empty(),
        "solo en es: {only_es:?}\nsolo en en: {only_en:?}"
    );
}
