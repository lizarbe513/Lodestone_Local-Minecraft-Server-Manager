# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es

Lodestone: gestor de escritorio de servidores locales de Minecraft Java (Vanilla, Paper, Purpur, Fabric, Forge, NeoForge). App **Tauri v2**: backend en Rust (`src-tauri/`), frontend en JS vanilla con ES modules, sin bundler ni `package.json` (`src/` se sirve tal cual como `frontendDist`). README e interfaz están en español; la UI soporta es/en.

## Comandos

Ejecutar desde la raíz del repo:

- Desarrollo: `cargo tauri dev` (requiere `tauri-cli` v2)
- Tests Rust: `cargo test --manifest-path src-tauri/Cargo.toml`
- Un test concreto: `cargo test --manifest-path src-tauri/Cargo.toml <nombre_del_test>`
- Build de producción: `cargo tauri build` (salida en `src-tauri/target/release/`)
- Instalar en Linux: `./install.sh` (`--uninstall` para quitarlo); macOS: `install-macos.sh`
- Lint HTML: hay un `.htmlhintrc` (htmlhint); no hay linter/formateador para JS ni para Rust configurado.
- Release: el workflow `.github/workflows/release.yml` se dispara con tags `v*` y construye instaladores Windows/macOS/Linux.

Los tests Rust son módulos `#[cfg(test)]` en línea (`sessions.rs`, `server_files.rs`, `java.rs`, `diagnostics.rs`, `models.rs`). No hay tests de frontend.

## Arquitectura

### Backend (`src-tauri/src`)
- `lib.rs` registra **todos** los comandos en `tauri::generate_handler![...]`; un comando nuevo en `commands/*.rs` debe añadirse ahí o el frontend no podrá invocarlo. Los nombres de comandos están en español (`crear_e_iniciar_servidor`, `listar_mundos`, ...).
- `commands/`: un módulo por dominio (sessions, server_files/EULA, system/proceso, worlds, extensions, backups, mrpack, java).
- `core/runtime.rs`: `AppState` con `Arc<Mutex<ServerRuntime>>` — guarda el proceso hijo (`tauri_plugin_shell`), estado, sesión activa, servidores guardados y `sysinfo::System`. Supervisa stdout/stderr del servidor.
- `core/events.rs` + `core/constants.rs`: emiten al frontend los eventos `server-status` y `server-log` (el log puede llevar `i18n_key`/`i18n_params` para traducir en el cliente).
- `core/diagnostics.rs`: detección de errores comunes de JVM (Java incompatible, RAM, puerto ocupado).
- `patch.rs` (`is_forge_server`) detecta servidores Forge/NeoForge, que arrancan con `run.sh`/`user_jvm_args.txt` en vez de `-jar`.
- Persistencia: la config de la app (`load_app_config`/`save_app_config`) y un `.minecraft-server-gui-session.json` por carpeta de servidor (metadatos de sesión). Se genera `start.sh`/`start.bat` en cada servidor.
- Las rutas que llegan del frontend (config files, zips, mrpack, backups) deben validarse contra path traversal / Zip-Slip; mantener esa protección al tocar `server_files.rs`, `worlds.rs`, `backups.rs`, `mrpack.rs`.

### Frontend (`src/`)
- `index.html` es un shell con `#app-container`; `js/main.js` carga con `fetch` todos los fragmentos de `views/*.html` y `views/configurations/*.html` e inserta el HTML en el contenedor (lista de vistas hardcodeada en `loadViews`: una vista nueva hay que añadirla ahí). Después `initDom()` cachea los elementos y `setupEvents()` conecta los listeners.
- Navegación entre "páginas" con `navigateTo()` en `ui/ui.js` (no hay router; se muestran/ocultan secciones). `appState` / `globals` en `core/state.js` son el estado global.
- Se usa `window.__TAURI__` (`withGlobalTauri: true`); `core/api.js` envuelve `invoke`/`listen` y además consulta directamente las APIs de descarga (Paper Fill v3, Mojang manifest, Purpur, Fabric Meta, Forge promotions, NeoForge Maven) desde el navegador.
- Organización JS: `core/` (dom, events, api, state), `modules/` (lógica por pantalla: welcome, create_server, server_control, modpacks, customization), `features/` (funciones de servidor: backups, worlds, players, properties, extensions, metrics), `ui/` (tema, audio, overscroll), `utils/`.
- i18n: `i18n/i18n.js` + `i18n/locales/{es,en}.js`; idioma en `localStorage('app_language')`, fallback `en`, `t(key, {param})` interpola `{param}`. Todo texto nuevo necesita clave en **ambos** locales (y `data-i18n` en HTML, procesado por `translateDOM()`).

## Grafo de conocimiento (graphify)

`graphify-out/` contiene un grafo del proyecto (`GRAPH_REPORT.md`, `graph.json`, `graph.html`); está en `.gitignore`. Para preguntas de arquitectura ("¿qué llama a X?", "¿cómo se conectan Y y Z?") consulta primero `graphify-out/GRAPH_REPORT.md` o usa `/graphify query "<pregunta>"`. Tras cambios grandes de código, `/graphify . --update` lo refresca.

## Commits

Todo commit se hace con la cuenta registrada en GitHub CLI (`gh auth status`) y con la identidad de git del usuario. No añadir líneas `Co-Authored-By` de Claude ni otra atribución a la IA en commits.
