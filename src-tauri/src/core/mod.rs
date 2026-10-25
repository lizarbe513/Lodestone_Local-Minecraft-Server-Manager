//! Núcleo del backend: estado del servidor en ejecución, modelos compartidos, eventos hacia el
//! frontend, errores traducibles y diagnóstico de logs.

pub mod constants;
pub mod diagnostics;
pub mod errores;
pub mod events;
pub mod models;
pub mod runtime;
