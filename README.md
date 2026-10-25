<div align="center">

<img src="docs/assets/icon.png" width="120" height="120" alt="Lodestone Icon" />

# Lodestone

### El gestor moderno de servidores de Minecraft Java

**Crea, configura y administra servidores locales de Minecraft Java Edition con una interfaz visual,<br/>sin tocar la terminal ni editar archivos a mano.**

<br/>

[![Release](https://img.shields.io/github/v/release/lizarbe513/Lodestone-Minecraft-ServerManager?include_prereleases&style=for-the-badge&color=4a8c2a&label=Versi%C3%B3n)](https://github.com/lizarbe513/Lodestone-Minecraft-ServerManager/releases)
[![Licencia](https://img.shields.io/badge/Licencia-GPLv3-blue?style=for-the-badge)](LICENSE)
[![Plataformas](https://img.shields.io/badge/Linux%20%C2%B7%20Windows%20%C2%B7%20macOS-1f2937?style=for-the-badge)](#-requisitos)

[![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![Tauri v2](https://img.shields.io/badge/Tauri%20v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app/)
[![JavaScript](https://img.shields.io/badge/JavaScript%20vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](#-por-dentro)
[![Minecraft](https://img.shields.io/badge/Minecraft-Java%20Edition-62B47A?style=flat-square&logo=minecraft&logoColor=white)](https://minecraft.net/)

<br/>

<img src="docs/screenshots/home.png" alt="Panel principal de Lodestone" width="880" />

<br/>

[**⬇️ Descargar**](https://github.com/lizarbe513/Lodestone-Minecraft-ServerManager/releases) ·
[**✨ Características**](#-características) ·
[**📖 Guía de uso**](#-guía-de-uso) ·
[**🛠️ Compilar**](#-compilar-desde-el-código)

</div>

---

## ✨ Características

<table>
<tr>
<td width="50%" valign="top">

### 🚀 Creación en un clic
Descarga automáticamente el motor y la versión que elijas, o usa tu propio `.jar`. Lodestone genera el script de arranque (`start.sh` / `start.bat`) por ti.

</td>
<td width="50%" valign="top">

### 💻 Consola en tiempo real
Envía comandos (`op`, `gamemode`, `whitelist`, `stop`…) y mira los registros con resaltado de sintaxis, además del consumo de RAM y el estado del servidor.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🧠 Diagnóstico inteligente
Detecta al instante los fallos más comunes: **Java incompatible**, **RAM insuficiente** o **puerto ya ocupado**, y te explica qué hacer en la propia consola.

</td>
<td width="50%" valign="top">

### 🧩 Mods, plugins y datapacks
Instálalos, actívalos o desactívalos desde la interfaz. Compatible con modpacks de Modrinth (`.mrpack`).

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🗺️ Mundos y respaldos
Cambia el mundo activo, renómbralo, importa un `.zip` o crea copias de seguridad completas del servidor.

</td>
<td width="50%" valign="top">

### 🎨 A tu estilo
Interfaz en **español e inglés**, temas, colores de acento, fuentes, y efectos de sonido personalizables.

</td>
</tr>
</table>

Además: lista de **acceso rápido** a tus servidores guardados, gestión de **jugadores** (operadores, whitelist, baneos), editor de **propiedades** y aceptación del **EULA** con un solo botón.

---

## ⚡ Instalación

### Opción 1 · Descargar el instalador

Ve a la página de [**Releases**](https://github.com/lizarbe513/Lodestone-Minecraft-ServerManager/releases) y descarga el paquete para tu sistema (Windows, macOS o Linux).

### Opción 2 · Un comando en Linux

```bash
git clone https://github.com/lizarbe513/Lodestone-Minecraft-ServerManager.git && cd Lodestone-Minecraft-ServerManager && ./install.sh
```

<details>
<summary><b>¿Qué hace el instalador?</b></summary>

1. Compila o copia el binario optimizado a `~/.local/bin/lodestone`.
2. Registra el icono de Lodestone en tu sistema.
3. Genera el lanzador `lodestone.desktop` para que aparezca en tu menú (Rofi, Wofi, GNOME, KDE, Hyprland…).
4. Para desinstalar: `./install.sh --uninstall`.

En macOS usa `install-macos.sh`.

</details>

---

## 🧰 Motores soportados

<div align="center">

| Motor | Ideal para | Fuente de descarga |
| :--- | :--- | :--- |
| 🟩 **Vanilla** | Jugar tal cual lo hizo Mojang | Manifiesto oficial de Mojang |
| 📄 **Paper** | Rendimiento y plugins | API Paper v3 |
| 🟣 **Purpur** | Más rendimiento y configuración | API PurpurMC |
| 🧵 **Fabric** | Mods ligeros | Fabric Meta |
| 🔨 **Forge** | Mods clásicos | Promociones de Forge |
| 🔥 **NeoForge** | Mods de nueva generación | Maven de NeoForged |

</div>

---

## 📖 Guía de uso

<details open>
<summary><b>1 · Crear un servidor nuevo</b></summary>

1. En la pantalla principal pulsa **`CREAR`**.
2. Elige **descargar el motor automáticamente** (software + versión de Minecraft) o selecciona un **`.jar` existente**.
3. Escoge la carpeta del servidor y ponle un nombre.
4. Ajusta la RAM (por ejemplo `4 GB`) y la versión de Java.
5. Pulsa **`Iniciar Servidor`**. Lodestone prepara todo y arranca el proceso.

</details>

<details>
<summary><b>2 · Aceptar el EULA</b></summary>

La primera vez, el servidor se detiene pidiendo aceptar el EULA de Mojang. Lodestone lo detecta y te muestra un botón **Aceptar EULA y Reiniciar**: sin editar archivos.

</details>

<details>
<summary><b>3 · Abrir un servidor que ya tienes</b></summary>

Pulsa **`ABRIR`** y elige la carpeta. Lodestone detecta el `.jar`, la configuración de arranque y los mundos disponibles.

</details>

<details>
<summary><b>4 · Administrar el servidor en marcha</b></summary>

- **Consola:** escribe comandos en la barra inferior (`op <jugador>`, `time set day`…).
- **Monitor:** consumo de RAM y estado en tiempo real.
- **Propiedades:** edita `server-port`, `motd`, `difficulty`, `max-players`… desde su pestaña.

</details>

---

## 🛡️ Seguridad

- **Anti Zip-Slip:** la extracción de mundos `.zip`, modpacks `.mrpack` y respaldos valida cada ruta para impedir escribir fuera de la carpeta destino.
- **Rutas saneadas:** se bloquean secuencias `..` al leer y editar archivos de configuración.
- **Comprobación de puertos:** avisa de colisiones antes de arrancar el servidor.
- **Modpacks verificados:** cada archivo de un `.mrpack` se descarga solo de dominios permitidos y se comprueba su hash.
- **Borrado acotado:** solo se pueden mandar a la papelera carpetas de servidores creados o abiertos en Lodestone.
- **Interfaz aislada:** política CSP estricta y todo dato externo se escapa antes de mostrarse.

---

## 💻 Requisitos

| | |
| :--- | :--- |
| **Sistema** | Linux (Ubuntu/Debian, Arch/Omarchy, Fedora), Windows 10/11 o macOS |
| **Java 21** | Minecraft 1.20.5 en adelante |
| **Java 17** | Minecraft 1.18 a 1.20.4 |
| **Java 8** | Minecraft 1.12.2 y anteriores |
| **Linux** | GTK 3 y WebKit2GTK (en Arch: `sudo pacman -S webkit2gtk gst-plugins-good`) |

---

## 🔬 Por dentro

Lodestone es una app **Tauri v2**: un backend en **Rust** que gestiona el proceso del servidor, y una interfaz en **JavaScript vanilla** (sin bundler) que se comunica con él por comandos IPC y eventos.

```mermaid
flowchart LR
    UI["🖥️ Interfaz<br/>JS vanilla · HTML · CSS"] -- "invoke (comandos)" --> BE["🦀 Backend Rust<br/>Tauri v2"]
    BE -- "server-status · server-log" --> UI
    BE --> MC["⛏️ Proceso del servidor<br/>Minecraft Java"]
    UI -. "descargas de motores" .-> API[("APIs: Paper · Purpur<br/>Fabric · Forge · NeoForge")]
```

### Mapa del código

| Carpeta / archivo | Qué hace |
| :--- | :--- |
| `src-tauri/src/lib.rs` | Arranca Tauri y registra todos los comandos que la interfaz puede llamar. |
| `src-tauri/src/commands/` | Un archivo por tema: `sessions` (crear/abrir servidores), `server_files` (scripts, EULA, `server.properties`, validación de rutas), `system` (consola, parar, estadísticas), `worlds`, `extensions`, `backups`, `mrpack` (modpacks), `java`. |
| `src-tauri/src/core/runtime.rs` | El servidor en marcha: arranca el proceso Java, lee su salida y guarda el estado. |
| `src-tauri/src/core/errores.rs` | `ErrorApp`: errores con clave de traducción en vez de texto fijo. |
| `src-tauri/src/core/` (resto) | Modelos compartidos, eventos hacia la interfaz, constantes y diagnóstico de errores de la JVM. |
| `src/index.html`, `src/views/` | Esqueleto, diálogos compartidos y fragmentos HTML de cada pantalla (`views/configurations/` son las pestañas del control del servidor). |
| `src/js/main.js` | Carga las vistas, aplica idioma y tema y conecta los eventos. |
| `src/js/core/` | `api.js` (puente con Rust y APIs de descarga), `dom.js` (elementos), `state.js` (estado global), `events.js` (eventos del backend), `html_safety.js` (escape de HTML), `paths.js` (nombres de archivo). |
| `src/js/modules/` | Lógica de cada pantalla: bienvenida, crear servidor, modpacks, control del servidor, personalización. |
| `src/js/features/` | Funciones del servidor: arrancar/parar, mundos, jugadores, propiedades, extensiones, backups y tareas, métricas. |
| `src/js/ui/` | Pintado general (`ui.js`), avisos y terminal (`feedback.js`), diálogos (`dialogs.js`), tema, sonido y efectos. |
| `src/js/i18n/` | `t()` y los textos en español e inglés. |
| `src/css/` | Estilos por capa: variables, tipografía, layout, botones, formularios, componentes, páginas y temas. |

### Flujo de datos

1. Un botón llama a `invoke("comando", datos)` (`src/js/core/api.js`).
2. Rust ejecuta el comando en `src-tauri/src/commands/` y devuelve el resultado o un `ErrorApp`, que `api.js` traduce al idioma activo.
3. Mientras el servidor corre, `core/runtime.rs` emite `server-status` y `server-log`; `src/js/core/events.js` los recibe y actualiza la pantalla.
4. Los comandos que cambian el estado devuelven un *snapshot* que `applySnapshot` (`src/js/ui/ui.js`) pinta.

<details>
<summary><b>Cómo cambiar…</b></summary>

- **Un texto de la interfaz:** búscalo en `src/js/i18n/locales/es.js` y cámbialo también en `en.js`. En HTML se enlaza con `data-i18n="clave"`; en JS, con `t("clave")`.
- **Añadir un comando de Rust:** escribe la función `#[tauri::command]` en el archivo de `commands/` que toque, regístrala en `generate_handler!` (`lib.rs`) y llámala desde JS con `invoke("nombre")`. Si puede fallar, devuelve `Result<_, ErrorApp>` y añade la clave `error.…` en los dos locales.
- **Añadir una pantalla:** crea su HTML en `src/views/`, añádela a la lista de `loadViews` en `main.js`, sus elementos en `core/dom.js` y sus eventos en un `init…Events` de `modules/`.
- **Soportar un motor nuevo:** su URL de descarga va en `core/api.js` (`get…DownloadUrl`) y su caso en `resolveEngineDownload` (`features/server.js`); la detección desde el jar, en `detect_server_engine` (`commands/extensions.rs`).
- **Un nuevo error de arranque de Java:** añade el patrón en `core/diagnostics.rs` y su texto `terminal.diag_…` en los locales.
- **Dónde busca Java:** `java_install_roots` en `commands/java.rs`.

</details>

---

## 🛠️ Compilar desde el código

<details>
<summary><b>Ver instrucciones de desarrollo</b></summary>

**Requisitos:** [Rust y Cargo](https://rustup.rs/) 1.75+ y [Tauri CLI](https://tauri.app/start/) v2.

```bash
# Tauri CLI (Arch Linux)
sudo pacman -S cargo-tauri
# o con Cargo
cargo install tauri-cli --version "^2"

git clone https://github.com/lizarbe513/Lodestone-Minecraft-ServerManager.git
cd Lodestone-Minecraft-ServerManager

cargo tauri dev                                      # modo desarrollo
cargo test --manifest-path src-tauri/Cargo.toml      # pruebas (incluye revisión estática del JS)
cargo tauri build                                    # binario de producción
```

El instalador o binario generado queda en `src-tauri/target/release/`.

</details>

---

## 📄 Licencia

Distribuido bajo la **GNU General Public License v3.0**, la misma que usan proyectos como Prism Launcher. Consulta [LICENSE](LICENSE).

<div align="center">
<br/>

Hecho con 🧭 por <a href="https://github.com/lizarbe513"><b>lizarbe513</b></a> y <b>Norditeon</b>

<sub>Lodestone no es un producto oficial de Mojang ni de Microsoft.</sub>

</div>
