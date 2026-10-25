// Ciclo de vida del servidor desde la interfaz: crear (descargando el motor si hace falta),
// abrir una carpeta existente, arrancar, detener, enviar comandos, guardar la configuración y
// aceptar el EULA. También detecta entradas y salidas de jugadores en el log.

import { invoke, open, getPaperDownloadUrl, getVanillaDownloadUrl, getPurpurDownloadUrl, getFabricDownloadUrl, getForgeDownloadUrl, getNeoForgeDownloadUrl } from "../core/api.js";
import { els } from "../core/dom.js";
import { appState, connectedPlayers } from "../core/state.js";
import { navigateTo, updateControls, applySnapshot, renderJavaOptions, renderPlayersList } from "../ui/ui.js";
import { showFeedback, clearLogs, normalizeError, appendLog, normalizeMessage, showLoadingOverlay, hideLoadingOverlay } from "../ui/feedback.js";
import { suggestedServerName } from "../core/paths.js";
import { requestConfirm } from "../ui/dialogs.js";
import { t } from "../i18n/i18n.js";

export function collectNewServerPayload() {
  const memoryGb = Number.parseInt(els.memoryGb.value, 10);

  if (!Number.isFinite(memoryGb) || memoryGb <= 0) {
    throw new Error(t("srv.ram_invalid"));
  }

  const maxPlayers = Number.parseInt(els.createMaxPlayers.value, 10);

  return {
    server_name: els.serverName.value.trim(),
    server_jar_path: els.serverJarPath.value.trim(),
    parent_dir: els.serverParentDir.value.trim(),
    java_path: els.javaVersion.value.trim(),
    memory_gb: memoryGb,
    world_name: els.createWorldName.value.trim() || "world",
    gamemode: els.btnCreateGamemodeCycle.dataset.value || "survival",
    difficulty: els.btnCreateDifficultyCycle.dataset.value || "normal",
    max_players: Number.isFinite(maxPlayers) && maxPlayers > 0 ? maxPlayers : 20,
    online_mode: els.createOnlineMode.checked,
    hardcore: els.createHardcore.checked,
    pvp: els.createPvp.checked,
    allow_flight: els.createAllowFlight.checked,
  };
}

export function resetNewServerForm() {
  if (els.serverJarPath) els.serverJarPath.value = "";
  if (els.serverParentDir) {
    els.serverParentDir.value = localStorage.getItem("last_server_parent_dir") || "";
  }
  if (els.serverName) els.serverName.value = "";
  if (els.radioJarSourceLocal) els.radioJarSourceLocal.checked = false;
  if (els.radioJarSourceDownload) {
    els.radioJarSourceDownload.checked = true;
    els.radioJarSourceDownload.dispatchEvent(new Event('change'));
  }
  if (els.downloadStatusHint) els.downloadStatusHint.textContent = "";
  if (els.memoryGb) els.memoryGb.value = "4";
  
  if (els.btnCreateModpackClearFinal) els.btnCreateModpackClearFinal.click();

  // Reset tabs
  if (els.btnTabCreateGame) {
    els.btnTabCreateGame.classList.add("active");
    els.btnTabCreateServer.classList.remove("active");
    els.btnTabCreateModpacks.classList.remove("active");
    els.tabCreateGameContent.hidden = false;
    els.tabCreateServerContent.hidden = true;
    els.tabCreateModpacksContent.hidden = true;
  }

  // Reset new game controls
  if (els.createWorldName) els.createWorldName.value = "world";
  if (els.btnCreateGamemodeCycle) {
    els.btnCreateGamemodeCycle.dataset.value = "survival";
    els.btnCreateGamemodeCycle.querySelectorAll('.mc-btn-group-item').forEach(b => {
      b.classList.toggle('active', b.dataset.value === 'survival');
    });
    els.createGamemodeDesc.textContent = t("create.gamemode_desc_survival");
  }
  if (els.btnCreateDifficultyCycle) {
    els.btnCreateDifficultyCycle.dataset.value = "normal";
    els.btnCreateDifficultyCycle.querySelectorAll('.mc-btn-group-item').forEach(b => {
      b.classList.toggle('active', b.dataset.value === 'normal');
      b.disabled = false;
    });
    els.createDifficultyDesc.textContent = t("create.diff_desc_normal");
  }
  if (els.btnCreateSoftwareCycle) {
    els.btnCreateSoftwareCycle.dataset.value = "vanilla";
    els.btnCreateSoftwareCycle.querySelectorAll('.mc-btn-group-item').forEach(b => {
      b.classList.toggle('active', b.dataset.value === 'vanilla');
    });
    const descEl = document.querySelector("#create-software-desc");
    if (descEl) descEl.textContent = t("create.sw_desc_vanilla");
  }
  if (els.createMaxPlayers) els.createMaxPlayers.value = "20";
  if (els.createOnlineMode) els.createOnlineMode.checked = true;
  if (els.createHardcore) {
    els.createHardcore.checked = false;
    if (els.createWorldPreview) els.createWorldPreview.classList.remove("hardcore-mode");
  }
  if (els.createPvp) els.createPvp.checked = true;
  if (els.createAllowFlight) els.createAllowFlight.checked = false;

  renderJavaOptions();
  updateControls();
}

export async function browseServerJar(targetInput = null) {
  const selectedPath = await open({
    directory: false,
    multiple: false,
    title: t("srv.pick_jar_title"),
    filters: [{ name: "Java Archive", extensions: ["jar"] }],
  });

  if (!selectedPath || Array.isArray(selectedPath)) {
    return;
  }

  if (targetInput === "control") {
    els.controlServerJarPath.value = selectedPath;
    return;
  }

  els.serverJarPath.value = selectedPath;
  if (!els.serverName.value.trim()) {
    els.serverName.value = suggestedServerName(selectedPath);
  }
  updateControls();
}

export async function browseServerParentDir() {
  const savedParentDir = localStorage.getItem("last_server_parent_dir") || undefined;
  const currentDir = els.serverParentDir ? els.serverParentDir.value.trim() : "";
  const selectedPath = await open({
    directory: true,
    multiple: false,
    defaultPath: currentDir || savedParentDir,
    title: t("srv.pick_parent_title"),
  });

  if (!selectedPath || Array.isArray(selectedPath)) {
    return;
  }

  els.serverParentDir.value = selectedPath;
  localStorage.setItem("last_server_parent_dir", selectedPath);
  updateControls();
}

export async function openExistingServer() {
  const selectedPath = await open({
    directory: true,
    multiple: false,
    defaultPath: appState.activeSession?.server_dir || undefined,
    title: t("srv.pick_existing_title"),
  });

  if (!selectedPath || Array.isArray(selectedPath)) {
    return;
  }

  appState.pendingCreateFlow = false;
  clearLogs();
  const snapshot = await invoke("abrir_servidor_existente", {
    serverDir: selectedPath,
  });
  applySnapshot(snapshot);
  navigateTo("control");
  showFeedback(t("srv.existing_opened"), "success");
}

// Nombres de archivo seguros para el backend (`validate_plain_name`) y el sistema de archivos.
const toSafeFileName = (value) => `${value}`.trim().replace(/[^a-zA-Z0-9_.-]/g, "_");

/**
 * URL de descarga y nombre del jar de un motor. `version` es la del selector: en Forge y
 * NeoForge puede venir como "mc|motor".
 */
async function resolveEngineDownload(software, version) {
  const [first, second] = version.includes("|") ? version.split("|") : [version, ""];
  let url = "";
  let jarName = "";

  if (software === "paper") {
    url = await getPaperDownloadUrl(version);
    jarName = `paper-${version}.jar`;
  } else if (software === "vanilla") {
    url = await getVanillaDownloadUrl(version);
    jarName = `vanilla-${version}.jar`;
  } else if (software === "purpur") {
    url = await getPurpurDownloadUrl(version);
    jarName = `purpur-${version}.jar`;
  } else if (software === "fabric") {
    url = await getFabricDownloadUrl(version);
    jarName = `fabric-${version}.jar`;
  } else if (software === "forge") {
    const mcVersion = first.trim();
    const forgeVersion = second.trim();
    url = await getForgeDownloadUrl(mcVersion, forgeVersion);
    jarName = `forge-${toSafeFileName(mcVersion)}-${toSafeFileName(forgeVersion || "latest")}-installer.jar`;
  } else if (software === "neoforge") {
    const neoVersion = toSafeFileName(version.includes("|") ? second : version);
    url = await getNeoForgeDownloadUrl(neoVersion);
    jarName = `neoforge-${neoVersion}-installer.jar`;
  }

  if (!url) throw new Error(t("srv.download_url_error"));
  return { url, jarName: toSafeFileName(jarName) };
}

/** Descarga el jar en la carpeta base con prefijo `temp_`; el backend lo mueve al crear. */
async function downloadServerJar(parentDir, { url, jarName }) {
  return invoke("descargar_servidor_jar", { url, carpeta: parentDir, nombre: `temp_${jarName}` });
}

/** Versión de Minecraft sin la parte del motor ("1.20.1|47.2.0" → "1.20.1"). */
const minecraftPart = (version) => (version.includes("|") ? version.split("|")[0].trim() : version);

/** Motor y versiones que declara el índice de un `.mrpack`. */
function engineFromMrpackIndex(index) {
  const deps = index.dependencies;
  const mcVersion = deps.minecraft;
  if (deps.forge) return { engine: "forge", engineVersion: deps.forge, mcVersion };
  if (deps.neoforge) return { engine: "neoforge", engineVersion: deps.neoforge, mcVersion };
  return { engine: "fabric", engineVersion: deps.fabric || deps["fabric-loader"], mcVersion };
}

/** Lee un `.mrpack`, descarga el motor que pide y deja preparada la instalación de sus mods. */
async function prepareMrpack(payload, mrpackPath, feedbackKey) {
  const index = JSON.parse(await invoke("parse_mrpack", { path: mrpackPath }));
  const { engine, engineVersion, mcVersion } = engineFromMrpackIndex(index);
  payload.minecraft_version = mcVersion;
  showFeedback(t(feedbackKey, { engine, version: engineVersion || "" }), "info");

  const selectorVersion = engine === "forge" ? `${mcVersion}|${engineVersion}` : engine === "neoforge" ? engineVersion : mcVersion;
  payload.server_jar_path = await downloadServerJar(payload.parent_dir, await resolveEngineDownload(engine, selectorVersion));

  appState.mrpackToInstall = {
    mrpackPath,
    files: index.files,
    serverName: payload.server_name,
    parentDir: payload.parent_dir,
  };
}

/** Motor y versión elegidos en el formulario de crear servidor. */
const selectedEngine = () => ({ software: els.btnCreateSoftwareCycle.dataset.value, version: els.selectDownloadVersion.value });

async function prepareLocalZipModpack(payload) {
  showFeedback(t("srv.preparing_local_zip"), "info");
  const { software, version } = selectedEngine();
  payload.server_jar_path = await downloadServerJar(payload.parent_dir, await resolveEngineDownload(software, version));
  payload.minecraft_version = minecraftPart(version);
}

async function prepareCurseForgeModpack(payload) {
  showFeedback(t("srv.downloading_curseforge"), "info");
  const { software, version } = selectedEngine();
  const download = await resolveEngineDownload(software, version);
  showFeedback(t("srv.downloading_software", { software, version }), "info");
  payload.server_jar_path = await downloadServerJar(payload.parent_dir, download);
  payload.minecraft_version = minecraftPart(version);

  const modpackZipName = appState.mrpackToInstall.filename || "curseforge_modpack.zip";
  showFeedback(t("srv.downloading_modpack_file", { name: modpackZipName }), "info");
  appState.localZipModpackPath = await invoke("descargar_servidor_jar", {
    url: appState.mrpackToInstall.url,
    carpeta: payload.parent_dir,
    nombre: `temp_${modpackZipName}`,
  });
  appState.mrpackToInstall = null;
}

async function prepareModrinthModpack(payload) {
  showFeedback(t("srv.fetching_modpack_info"), "info");
  const response = await fetch(`https://api.modrinth.com/v2/project/${appState.selectedModpackId}/version`, {
    headers: { "User-Agent": "lizarbe513/Lodestone-Minecraft-ServerManager/1.0.0-beta.1 (github.com/lizarbe513/Lodestone-Minecraft-ServerManager)" },
  });
  const versions = await response.json();

  const { software } = selectedEngine();
  const validVersions = versions.filter((v) => v.loaders.includes(software));
  if (validVersions.length === 0) {
    throw new Error(t("srv.modpack_no_compatible", { software }));
  }
  const bestVersion = validVersions.find((v) => v.files.some((f) => f.primary && f.filename.endsWith(".mrpack"))) || validVersions[0];
  const mrpackFile = bestVersion.files.find((f) => f.filename.endsWith(".mrpack")) || bestVersion.files[0];

  showFeedback(t("srv.downloading_modpack", { name: mrpackFile.filename }), "info");
  const mrpackPath = await invoke("descargar_servidor_jar", { url: mrpackFile.url, carpeta: payload.parent_dir, nombre: mrpackFile.filename });
  showFeedback(t("srv.processing_modpack"), "info");
  await prepareMrpack(payload, mrpackPath, "srv.engine_detected");
}

const isCurseForgeModpack = () => {
  const pending = appState.mrpackToInstall;
  return Boolean(pending?.url) && (pending.url.includes("curse") || pending.url.includes("forgecdn") || /^\d+$/.test(appState.selectedModpackId));
};

/** Descarga lo que pida el modpack elegido antes de crear el servidor. */
async function prepareModpack(payload) {
  if (appState.selectedModpackId === "local_mrpack") {
    await prepareMrpack(payload, appState.mrpackToInstall.mrpackPath, "srv.mrpack_engine_local");
  } else if (appState.selectedModpackId === "local_zip") {
    await prepareLocalZipModpack(payload);
  } else if (isCurseForgeModpack()) {
    await prepareCurseForgeModpack(payload);
  } else {
    await prepareModrinthModpack(payload);
  }
}

/** Descarga el motor elegido en el formulario (sin modpack). */
async function prepareDownloadedJar(payload) {
  showFeedback(t("srv.fetching_download_info"), "info");
  const { software, version } = selectedEngine();
  const download = await resolveEngineDownload(software, version);
  showFeedback(t("srv.downloading_software_slow", { software, version }), "info");
  payload.server_jar_path = await downloadServerJar(payload.parent_dir, download);
}

/** Versión de Minecraft para la sesión: la del selector, o la que aparezca en el nombre del jar. */
function guessMinecraftVersion(isDownload) {
  if (isDownload) {
    const version = els.selectDownloadVersion.value;
    return version ? minecraftPart(version) : version;
  }
  const match = els.serverJarPath.value.trim().match(/1\.\d+(?:\.\d+)?/);
  return match ? match[0] : null;
}

// Mods que solo funcionan en el cliente: si se instalan en el servidor, no arranca.
const CLIENT_ONLY_MOD_PATTERNS = [
  "sodium-", "iris-", "rubidium-", "oculus-", "embeddium-", "entityculling-",
  "notenoughanimations-", "appleskin-", "modmenu-", "controlling-", "inventoryhud",
  "optifine", "dynamiclights", "itemphysic", "continuity-", "indium-",
  "resourcify-", "soundphysics", "skinlayers", "3dskinlayers", "cherishedworlds",
  "borderless", "smoothboot", "lazydfu", "reeses-sodium-options",
];

const isServerSideFile = (file) => {
  if (file.env && file.env.server === "unsupported") return false;
  const lowerPath = (file.path || "").toLowerCase();
  return !CLIENT_ONLY_MOD_PATTERNS.some((pattern) => lowerPath.includes(pattern));
};

async function disableClientMods() {
  try {
    const disabledCount = await invoke("deshabilitar_mods_cliente_en_ruta");
    if (disabledCount > 0) {
      showFeedback(t("srv.client_mods_disabled", { count: disabledCount }), "info");
    }
  } catch (e) {
    console.warn("No se pudieron deshabilitar mods de cliente:", e);
  }
}

async function startAfterModpackInstall() {
  showLoadingOverlay(t("srv.starting"), t("srv.starting_engine_desc"));
  await invoke("iniciar_servidor_actual");
  hideLoadingOverlay();
}

/** Ya creado el servidor: extrae los overrides del .mrpack y descarga sus mods. */
async function installMrpackContent(mrpack) {
  showFeedback(t("srv.extracting_overrides"), "info");
  try {
    await invoke("extract_mrpack_overrides", { path: mrpack.mrpackPath });
    const filesToDownload = mrpack.files.filter(isServerSideFile);
    for (const [index, file] of filesToDownload.entries()) {
      showFeedback(t("srv.downloading_mod_n", { current: index + 1, total: filesToDownload.length }), "info");
      // El backend valida la ruta, el dominio y el hash antes de escribir.
      await invoke("descargar_archivo_modpack", {
        ruta: file.path,
        urls: file.downloads || [],
        hashes: file.hashes || {},
      });
    }
    await disableClientMods();
    showFeedback(t("srv.modpack_installed"), "success");
    await startAfterModpackInstall();
  } catch (e) {
    hideLoadingOverlay();
    showFeedback(t("srv.modpack_mods_error", { error: e.message || e }), "error");
  }
}

/** Ya creado el servidor: extrae el .zip de modpack local o de CurseForge. */
async function installLocalZipContent(zipPath) {
  showFeedback(t("srv.extracting_local_zip"), "info");
  try {
    await invoke("extraer_zip", { path: zipPath });
    await disableClientMods();
    showFeedback(t("srv.local_zip_extracted"), "success");
    await startAfterModpackInstall();
  } catch (e) {
    hideLoadingOverlay();
    showFeedback(t("srv.local_zip_error", { error: e.message || e }), "error");
  }
}

/**
 * Crea el servidor del formulario: descarga el motor o el modpack si hace falta, pide al
 * backend que cree la sesión y, con modpack, instala su contenido y lo arranca.
 */
export async function createServer() {
  const isDownload = els.radioJarSourceDownload && els.radioJarSourceDownload.checked;
  const payload = collectNewServerPayload();

  if (payload.parent_dir) {
    localStorage.setItem("last_server_parent_dir", payload.parent_dir);
  }
  if (appState.selectedModpackId) {
    // Con modpack se arranca después de instalar su contenido.
    payload.start_immediately = false;
  } else {
    payload.minecraft_version = guessMinecraftVersion(isDownload);
  }

  appState.pendingCreateFlow = true;
  clearLogs();

  if (appState.selectedModpackId || isDownload) {
    try {
      if (appState.selectedModpackId) await prepareModpack(payload);
      else await prepareDownloadedJar(payload);
    } catch (err) {
      appState.pendingCreateFlow = false;
      const errorKey = appState.selectedModpackId ? "srv.modpack_error" : "srv.download_error";
      showFeedback(t(errorKey, { error: err.message || err }), "error");
      appendLog("stderr", err.message || err);
      return;
    }
  }

  showFeedback(t("srv.creating"), "info");
  showLoadingOverlay(t("srv.creating_title"), t("srv.creating_desc"));
  let snapshot;
  try {
    snapshot = await invoke("crear_e_iniciar_servidor", { request: payload });
  } finally {
    hideLoadingOverlay();
  }
  applySnapshot(snapshot);

  if (appState.mrpackToInstall) {
    await installMrpackContent(appState.mrpackToInstall);
    appState.mrpackToInstall = null;
  } else if (appState.localZipModpackPath) {
    await installLocalZipContent(appState.localZipModpackPath);
    appState.localZipModpackPath = null;
  }

  appState.pendingCreateFlow = false;
  navigateTo("control");
  showFeedback(t("srv.created"), "success");
}

export async function startCurrentServer() {
  appState.pendingCreateFlow = false;
  clearLogs();
  showFeedback(t("srv.starting"), "info");
  
  showLoadingOverlay(t("srv.starting"), t("srv.starting_background_desc"));
  let snapshot;
  try {
    snapshot = await invoke("iniciar_servidor_actual");
  } catch (err) {
    hideLoadingOverlay();
    throw err;
  }
  hideLoadingOverlay();
  applySnapshot(snapshot);
}

// Marca cuándo se envió `stop`; si el usuario vuelve a pulsar Detener y el servidor
// sigue vivo, se ofrece forzar el cierre (por si `stop` no responde).
let stopRequestedAt = 0;
const FORCE_STOP_AFTER_MS = 5000;

export function resetStopRequest() {
  stopRequestedAt = 0;
}

export async function stopServer() {
  if (stopRequestedAt && Date.now() - stopRequestedAt > FORCE_STOP_AFTER_MS) {
    requestConfirm(t("control.force_stop_title"), t("control.force_stop_message"), {
      type: "danger",
      acceptText: t("control.force_stop_accept"),
      action: async () => {
        try {
          await invoke("forzar_detencion_servidor");
        } catch (error) {
          showFeedback(normalizeError(error), "error");
        }
      },
    });
    return;
  }

  showFeedback(t("srv.stopping"), "info");
  await invoke("detener_servidor");
  stopRequestedAt = stopRequestedAt || Date.now();
}

export async function sendCommand() {
  const comando = els.inputCommand.value.trim();
  if (!comando) {
    return;
  }

  await invoke("enviar_comando", { comando });
  appendLog("system", t("terminal.command_sent", { cmd: comando }));
  els.inputCommand.value = "";
}

export async function continueAfterEulaAcceptance() {
  showFeedback(t("srv.accepting_eula"), "info");
  showLoadingOverlay(t("srv.restarting_title"), t("srv.accepting_eula_desc"));
  let snapshot;
  try {
    snapshot = await invoke("aceptar_eula_y_reiniciar");
  } catch(err) {
    hideLoadingOverlay();
    throw err;
  }
  hideLoadingOverlay();
  applySnapshot(snapshot);
}

export async function saveServerConfig() {
  if (!appState.activeSession) {
    showFeedback(t("srv.no_active_server"), "info");
    return;
  }

  const memoryGb = Number.parseInt(els.controlMemoryGb.value, 10);
  if (!Number.isFinite(memoryGb) || memoryGb <= 0) {
    showFeedback(t("srv.ram_invalid"), "error");
    return;
  }

  let jarSelection = "";
  const isDownload = els.controlSourceDownload && els.controlSourceDownload.checked;

  if (isDownload) {
    showFeedback(t("srv.preparing_download"), "info");
    const software = els.controlEngineSelect.value;
    const version = els.controlVersionSelect.value;

    if (!version) {
      showFeedback(t("srv.select_version"), "error");
      return;
    }

    let url = "";
    let jarName = "";

    try {
      if (software === "paper") {
        url = await getPaperDownloadUrl(version);
        jarName = `paper-${version}.jar`;
      } else if (software === "vanilla") {
        url = await getVanillaDownloadUrl(version);
        jarName = `vanilla-${version}.jar`;
      } else if (software === "purpur") {
        url = await getPurpurDownloadUrl(version);
        jarName = `purpur-${version}.jar`;
      } else if (software === "fabric") {
        url = await getFabricDownloadUrl(version);
        jarName = `fabric-${version}.jar`;
      } else if (software === "forge") {
        const [mcVersion, forgeVersion] = version.split('|');
        url = await getForgeDownloadUrl(mcVersion, forgeVersion);
        jarName = `forge-${mcVersion}-${forgeVersion}-installer.jar`;
      } else if (software === "neoforge") {
        url = await getNeoForgeDownloadUrl(version);
        jarName = `neoforge-${version}-installer.jar`;
      }

      if (!url) throw new Error(t("srv.download_url_error"));

      const serverDir = appState.activeSession.server_dir;
            
      showFeedback(t("srv.downloading_software_slow", { software, version }), "info");
      const tempDest = await invoke("descargar_servidor_jar", { url: url, carpeta: serverDir, nombre: "temp_" + jarName });
      
      jarSelection = tempDest;
    } catch (err) {
      showFeedback(t("srv.download_error", { error: err.message || err }), "error");
      appendLog("stderr", err.message || err);
      return;
    }
  } else {
    const jarSelectionValue = els.controlServerJarPath.value.trim();
    jarSelection =
      jarSelectionValue &&
        (jarSelectionValue.includes("/") || jarSelectionValue.includes("\\"))
        ? jarSelectionValue
        : "";
  }

  const payload = {
    server_name: els.controlServerName.value.trim(),
    server_jar_path: jarSelection,
    java_path: els.controlJavaVersion.value.trim(),
    memory_gb: memoryGb,
  };

  try {
    const snapshot = await invoke("actualizar_configuracion_servidor", {
      request: payload,
    });
    applySnapshot(snapshot);
    navigateTo("control");
    showFeedback(t("srv.config_saved"), "success");
  } catch (err) {
    showFeedback(t("srv.config_save_error", { error: err }), "error");
  }
}

export async function acceptEulaAndRestart() {
  if (!appState.eulaPending) {
    showFeedback(t("srv.no_eula_pending"), "info");
    return;
  }

  try {
    await continueAfterEulaAcceptance();
    navigateTo("control");
  } catch (error) {
    const message = normalizeError(error);
    showFeedback(message, "error");
    appendLog("stderr", message);
  }
}

export async function loadAndShowEula() {
  els.eulaTextContainer.textContent = t("srv.eula_loading");
  els.checkboxAcceptEula.checked = false;
  els.checkboxAcceptEula.disabled = true;
  els.checkboxAcceptEula.style.cursor = "not-allowed";
  els.btnEulaAcceptContinue.disabled = true;

  const hint = document.querySelector("#eula-scroll-hint");
  const label = document.querySelector("#label-accept-eula");
  if (hint) {
    hint.textContent = t("eula.scroll_hint");
    hint.style.color = "#fbbf24";
  }
  if (label) {
    label.style.cursor = "not-allowed";
    label.style.color = "#888";
  }

  navigateTo("eula");
  try {
    const text = await invoke("obtener_eula_texto");
    els.eulaTextContainer.textContent = text;
    els.eulaTextContainer.scrollTop = 0;

    let eulaUnlocked = false;
    const checkScrollBottom = () => {
      if (eulaUnlocked) return;
      const isAtBottom = els.eulaTextContainer.scrollHeight - els.eulaTextContainer.scrollTop - els.eulaTextContainer.clientHeight < 15;
      if (isAtBottom) {
        eulaUnlocked = true;
        els.checkboxAcceptEula.disabled = false;
        els.checkboxAcceptEula.style.cursor = "pointer";
        if (label) {
          label.style.cursor = "pointer";
          label.style.color = "#ffffff";
        }
        if (hint) {
          const done = document.createElement("span");
          done.style.cssText = "color: var(--mc-green, #22c55e); font-weight: bold;";
          done.textContent = t("eula.scroll_done");
          hint.replaceChildren(done);
        }
      }
    };

    els.eulaTextContainer.onscroll = checkScrollBottom;
    // Si el texto es muy corto y cabe completo en pantalla, desbloquear de inmediato
    setTimeout(checkScrollBottom, 100);
  } catch (error) {
    const message = normalizeError(error);
    showFeedback(t("srv.eula_fetch_error", { error: message }), "error");
    els.eulaTextContainer.textContent = t("srv.eula_download_error");
  }
}

const PLAYER_JOIN_RE = /(?:INFO\]|INFO\]:)\s*(?:\[[^\]]+\]:?\s*)*([a-zA-Z0-9_]{1,16})\s+joined the game\s*$/i;
const PLAYER_LEAVE_RE = /(?:INFO\]|INFO\]:)\s*(?:\[[^\]]+\]:?\s*)*([a-zA-Z0-9_]{1,16})\s+left the game\s*$/i;

export function handleServerLogLine(message) {
  // Un bloque de stdout puede traer varias líneas: cada una puede ser una entrada o salida.
  const text = normalizeMessage(message).replace(/\x1b\[[0-9;]*m/g, "");
  if (!text.includes("joined the game") && !text.includes("left the game")) return;

  let changed = false;
  for (const line of text.split("\n")) {
    const joinMatch = line.match(PLAYER_JOIN_RE);
    if (joinMatch) {
      connectedPlayers.add(joinMatch[1]);
      changed = true;
      continue;
    }
    const leaveMatch = line.match(PLAYER_LEAVE_RE);
    if (leaveMatch) {
      connectedPlayers.delete(leaveMatch[1]);
      changed = true;
    }
  }

  if (changed) renderPlayersList();
}
