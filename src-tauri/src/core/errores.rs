//! Errores que los comandos devuelven al frontend.
//!
//! Un error es una clave de traducción (`error.*` en `src/js/i18n/locales/{es,en}.js`) y los
//! datos que el texto interpola como `{nombre}`. El backend no fija el idioma: `core/api.js`
//! traduce el error con `t()` antes de que llegue a quien llamó a `invoke`.

use serde::Serialize;
use std::{collections::BTreeMap, fmt};

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ErrorApp {
    pub clave: &'static str,
    pub datos: BTreeMap<&'static str, String>,
}

impl ErrorApp {
    pub fn new(clave: &'static str) -> Self {
        Self {
            clave,
            datos: BTreeMap::new(),
        }
    }

    /// Añade un dato que el texto traducido muestra en el hueco `{nombre}`.
    pub fn con(mut self, nombre: &'static str, valor: impl fmt::Display) -> Self {
        self.datos.insert(nombre, valor.to_string());
        self
    }
}

/// Texto sin traducir (clave y datos), para los registros de consola (`eprintln!`).
impl fmt::Display for ErrorApp {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.clave)?;
        for (nombre, valor) in &self.datos {
            write!(f, " {nombre}={valor}")?;
        }
        Ok(())
    }
}

impl std::error::Error for ErrorApp {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_app_se_serializa_con_clave_y_datos() {
        let error = ErrorApp::new("error.zip_open").con("detalle", "sin permiso");
        let json = serde_json::to_value(&error).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "clave": "error.zip_open", "datos": { "detalle": "sin permiso" } })
        );
        assert_eq!(error.to_string(), "error.zip_open detalle=sin permiso");
    }

    /// Cada `ErrorApp::new("…")` del backend necesita su texto en los dos idiomas.
    #[test]
    fn toda_clave_de_error_tiene_traduccion() {
        let raiz = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let locales = raiz.join("../src/js/i18n/locales");
        let es = std::fs::read_to_string(locales.join("es.js")).unwrap();
        let en = std::fs::read_to_string(locales.join("en.js")).unwrap();

        let mut faltan = Vec::new();
        for entrada in walkdir::WalkDir::new(raiz.join("src")) {
            let entrada = entrada.unwrap();
            if entrada.path().extension().is_none_or(|ext| ext != "rs") {
                continue;
            }
            let codigo = std::fs::read_to_string(entrada.path()).unwrap();
            for trozo in codigo.split("ErrorApp::new(\"").skip(1) {
                let clave = &trozo[..trozo.find('"').unwrap()];
                let buscada = format!("\"{clave}\":");
                if !clave.starts_with("error.") {
                    continue; // el propio test usa ejemplos
                }
                if !es.contains(&buscada) || !en.contains(&buscada) {
                    faltan.push(clave.to_string());
                }
            }
        }
        assert!(faltan.is_empty(), "claves sin traducir: {faltan:?}");
    }
}
