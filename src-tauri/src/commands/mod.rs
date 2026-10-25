//! Comandos Tauri que invoca el frontend, un módulo por dominio.
//!
//! Cada comando público se registra en `lib.rs` (`generate_handler!`). Los nombres de comando
//! están en español (`listar_mundos`); las funciones internas, en inglés.

pub mod backups;
pub mod extensions;
pub mod java;
pub mod mrpack;
pub mod server_files;
pub mod sessions;
pub mod system;
pub mod worlds;
