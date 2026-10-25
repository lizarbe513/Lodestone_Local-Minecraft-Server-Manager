// Pintado general de la interfaz: navegación entre pantallas, estado del servidor, sesión
// activa, servidores guardados, jugadores y habilitado de controles. `applySnapshot` aplica
// el estado que devuelve el backend.

import { appState, statusLabels, connectedPlayers, globals } from "../core/state.js";
import { els } from "../core/dom.js";
import { showFeedback, clearLogs } from "./feedback.js";
import { requestConfirm } from "./dialogs.js";
import { escapeHtml } from "../core/html_safety.js";
import { invoke, ask } from "../core/api.js";
import { updateMetrics, clearMetrics } from "../features/metrics.js";
import { loadTasks } from "../features/backups.js";
import { t, onLanguageChange } from "../i18n/i18n.js";

onLanguageChange(() => {
  renderHomeHint();
  renderSavedServers();
  if (appState.status) setStatus(appState.status);
});

export function navigateTo(page) {
  appState.currentPage = page;
  setTimeout(() => {
    if (els.pageHome) els.pageHome.hidden = page !== "home";
    if (els.pageWelcome) els.pageWelcome.hidden = page !== "welcome";
    if (els.pageCreate) els.pageCreate.hidden = page !== "create";
    if (els.pageControl) els.pageControl.hidden = page !== "control";
    if (els.pageProperties) els.pageProperties.hidden = page !== "properties";
    if (els.pageConfig) els.pageConfig.hidden = page !== "config";
    if (els.pagePlayers) els.pagePlayers.hidden = page !== "players";
    if (els.pageWorlds) els.pageWorlds.hidden = page !== "worlds";
    if (els.pageEula) els.pageEula.hidden = page !== "eula";
    if (els.pageExtensions) els.pageExtensions.hidden = page !== "extensions";
    if (els.pageBackups) els.pageBackups.hidden = page !== "backups";
    if (els.pageCustomization) els.pageCustomization.hidden = page !== "customization";
    updateControls();
  }, 120); // Retardo para que el botón juegue su animación de subida antes de ocultarse
}

export function renderHomeHint() {
  if (!els.btnHomeOpenLastEl && !els.btnHomeOpenLast) return;
  const btn = els.btnHomeOpenLast || els.btnHomeOpenLastEl;
  const hint = els.homeSessionHint;
  if (!btn || !hint) return;

  const hasLastSession = Boolean(appState.activeSession);
  btn.hidden = !hasLastSession;

  if (!hasLastSession) {
    btn.textContent = t("home.open_last_default");
    hint.hidden = true;
    hint.textContent = "";
    return;
  }

  btn.textContent = t("home.open_last_server", { name: appState.activeSession.server_name });
  hint.hidden = true;
}

export function renderJavaOptions(selectedPath = null, targetSelect = null) {
  const select = targetSelect || els.javaVersion;
  if (!select) return;

  const rememberedPath = selectedPath || select.value || "";
  select.innerHTML = "";

  if (appState.javaVersions.length === 0) {
    const option = document.createElement("option");
    option.textContent = t("java.none_detected");
    option.value = "";
    select.appendChild(option);
    select.disabled = true;
    return;
  }

  select.disabled = false;

  for (const javaVersion of appState.javaVersions) {
    const option = document.createElement("option");
    option.value = javaVersion.path;
    option.textContent = javaVersion.label;
    select.appendChild(option);
  }

  if (
    rememberedPath &&
    appState.javaVersions.some((option) => option.path === rememberedPath)
  ) {
    select.value = rememberedPath;
  } else {
    select.selectedIndex = 0;
  }

  if (select === els.javaVersion && els.btnCreateJavaCycle) {
    const activeOption = select.options[select.selectedIndex];
    els.btnCreateJavaCycle.textContent = activeOption ? activeOption.textContent : t("java.none_selected");
  }
}

export async function syncControlConfigForm() {
  if (!els.controlServerName) return;

  if (!appState.activeSession) {
    els.controlServerName.value = "";
    els.controlServerJarPath.value = "";
    els.controlMemoryGb.value = "4";
    renderJavaOptions(null, els.controlJavaVersion);
    return;
  }

  els.controlServerName.value = appState.activeSession.server_name;
  els.controlServerJarPath.value = appState.activeSession.jar_file_name;
  els.controlMemoryGb.value = `${appState.activeSession.memory_gb}`;
  renderJavaOptions(appState.activeSession.java_path, els.controlJavaVersion);

  // Set default view to "Local File"
  if (els.controlSourceLocal) {
    els.controlSourceLocal.checked = true;
    els.controlSourceLocal.dispatchEvent(new Event('change')); // Sincroniza visualmente con el grupo de botones
    els.controlLocalContainer.style.display = "flex";
    els.controlDownloadContainer.style.display = "none";
    els.controlEngineSelect.disabled = true;
    els.controlVersionSelect.disabled = true;
    els.controlVersionSelect.innerHTML = `<option value="">${t("config.loading_versions")}</option>`;

    try {
      const engine = await invoke("detectar_motor_servidor", {
        serverDir: appState.activeSession.server_dir,
        jarName: appState.activeSession.jar_file_name
      });
      
      const supportedEngines = ["vanilla", "paper", "purpur", "fabric"];
      const btnDownload = document.querySelector("#group-control-jar-source button[data-value='download']");
      if (supportedEngines.includes(engine)) {
        els.controlEngineSelect.value = engine;
        els.controlSourceDownload.disabled = false;
        if (btnDownload) btnDownload.disabled = false;
      } else {
        els.controlSourceDownload.disabled = true;
        els.controlEngineSelect.value = "vanilla";
        if (btnDownload) btnDownload.disabled = true;
      }
    } catch (e) {
      console.error("Error detecting engine for config:", e);
      els.controlSourceDownload.disabled = true;
      const btnDownload = document.querySelector("#group-control-jar-source button[data-value='download']");
      if (btnDownload) btnDownload.disabled = true;
    }
  }
}

export function renderActiveSession() {
  if (!els.summaryServerName) return;

  const session = appState.activeSession;

  if (!session) {
    els.summaryServerName.textContent = "—";
    els.summaryServerDir.textContent = "—";
    els.summaryJarFile.textContent = "—";
    els.summaryJavaPath.textContent = "—";
    els.summaryMemory.textContent = "—";
    globals.lastRenderedSessionDir = null;
    renderHomeHint();
    return;
  }

  els.summaryServerName.textContent = session.server_name;
  els.summaryServerDir.textContent = session.server_dir;
  els.summaryJarFile.textContent = session.jar_file_name;
  els.summaryJavaPath.textContent = session.java_path;
  els.summaryMemory.textContent = `${session.memory_gb} GB`;

  if (globals.lastRenderedSessionDir !== session.server_dir) {
    clearLogs();
    globals.lastRenderedSessionDir = session.server_dir;
  }

  renderHomeHint();
  syncControlConfigForm();
  updateServerIdentityBadges(session);
}

export async function updateServerIdentityBadges(session) {
  const badges = document.querySelectorAll(".mc-server-identity-badge");
  if (badges.length === 0) return;

  if (!session) {
    badges.forEach(b => { b.style.display = "none"; });
    return;
  }

  let engine = "vanilla";
  let version = "1.20";

  try {
    const detectedEngine = await invoke("detectar_motor_servidor");
    if (detectedEngine && detectedEngine !== "unknown") engine = detectedEngine;
    const detectedVersion = await invoke("detectar_version_minecraft");
    if (detectedVersion && detectedVersion !== "unknown") {
      version = detectedVersion.includes('|') ? detectedVersion.split('|')[0].trim() : detectedVersion;
    }
  } catch (_) {
    const jar = (session.jar_file_name || "").toLowerCase();
    if (jar.includes("fabric")) engine = "fabric";
    else if (jar.includes("forge")) engine = "forge";
    else if (jar.includes("neoforge")) engine = "neoforge";
    else if (jar.includes("paper") || jar.includes("purpur")) engine = "paper";
  }

  badges.forEach(b => {
    b.style.display = "inline-flex";
    b.innerHTML = `<span class="engine-tag ${escapeHtml(engine)}">${escapeHtml(engine.toUpperCase())}</span><span class="version-tag">${escapeHtml(version)}</span>`;
  });
}

export function setStatus(status) {
  appState.status = status;

  if (els.serverStatus) {
    els.serverStatus.textContent = t(`status.${status}`);
    els.serverStatus.dataset.status = status;
  }
  
  updateControls();

  if (status === "running" || status === "starting") {
    if (!globals.statsInterval) {
      globals.statsInterval = setInterval(async () => {
        try {
          const stats = await invoke("obtener_estadisticas_servidor");
          if (els.statRam) els.statRam.textContent = `${stats.ram_mb} MB`;
          if (els.statCpu) els.statCpu.textContent = `${stats.cpu.toFixed(1)}%`;
          updateMetrics(stats.cpu, stats.ram_mb);
        } catch (e) {
          console.error(e);
        }
      }, 2000);
    }
  } else {
    if (globals.statsInterval) {
      clearInterval(globals.statsInterval);
      globals.statsInterval = null;
    }
    if (els.statRam) els.statRam.textContent = "--";
    if (els.statCpu) els.statCpu.textContent = "--";
    clearMetrics();

    if (status === "offline" || status === "waiting_eula") {
      connectedPlayers.clear();
      renderPlayersList();
    }
  }
}

export function renderPlayersList() {
  if (!els.playersCount || !els.playersList) return;

  els.playersCount.textContent = connectedPlayers.size;
  els.playersList.innerHTML = "";
  if (connectedPlayers.size === 0) {
    els.playersList.innerHTML = '<p class="hint" style="text-align: center; margin: 16px 0;">No hay jugadores conectados.</p>';
    return;
  }

  for (const player of connectedPlayers) {
    const item = document.createElement('div');
    item.style = "display: flex; justify-content: space-between; align-items: center; padding: 12px; border: 1px solid var(--border-color); border-radius: 6px; background: var(--bg-hover);";

    const name = document.createElement('strong');
    name.style.fontSize = "1rem";
    name.textContent = player;

    const row = document.createElement('div');
    row.className = "row";
    row.style.gap = "8px";

    const btnKick = document.createElement('button');
    btnKick.className = "mc-btn-secondary btn-small";
    btnKick.textContent = t("players.btn_kick");
    btnKick.onclick = () => { invoke("enviar_comando", { comando: `kick ${player}` }); };

    const btnOp = document.createElement('button');
    btnOp.className = "mc-btn-secondary btn-small";
    btnOp.textContent = t("players.btn_op");
    btnOp.onclick = () => requestConfirm(
      t("players.op_confirm_title", { player }),
      t("players.op_confirm_msg", { player }),
      {
        type: "primary",
        acceptText: t("common.accept"),
        action: `op ${player}`
      }
    );

    const btnBan = document.createElement('button');
    btnBan.className = "mc-btn-danger btn-small";
    btnBan.textContent = t("players.btn_ban");
    btnBan.onclick = () => requestConfirm(
      t("players.ban_confirm_title", { player }),
      t("players.ban_confirm_msg", { player }),
      {
        type: "danger",
        acceptText: t("players.btn_ban"),
        action: `ban ${player}`
      }
    );

    row.appendChild(btnKick);
    row.appendChild(btnOp);
    row.appendChild(btnBan);
    item.appendChild(name);
    item.appendChild(row);
    els.playersList.appendChild(item);
  }
}

export function formIsValid() {
  if (!els.memoryGb || !els.serverJarPath) return false;
  
  const memoryGb = Number.parseInt(els.memoryGb.value, 10);

  const isLocal = els.radioJarSourceLocal && els.radioJarSourceLocal.checked;
  const jarValid = isLocal
    ? els.serverJarPath.value.trim() !== ""
    : els.selectDownloadVersion && els.selectDownloadVersion.value !== "";

  return (
    jarValid &&
    els.serverParentDir.value.trim() !== "" &&
    els.serverName.value.trim() !== "" &&
    els.javaVersion.value.trim() !== "" &&
    Number.isFinite(memoryGb) &&
    memoryGb > 0
  );
}

export function updateControls() {
  if (!els.btnHomeCreate) return;
  const busy = appState.status === "starting" || appState.status === "running";
  const waitingEula = appState.status === "waiting_eula";
  const hasSession = Boolean(appState.activeSession);
  const canNavigateBack = !busy && !waitingEula;

  els.btnHomeCreate.disabled = busy || waitingEula;
  els.btnHomeOpenExisting.disabled = busy || waitingEula;
  if (els.btnHomeOpenLast) els.btnHomeOpenLast.disabled = busy || waitingEula || !hasSession;

  els.btnCreateBack.disabled = !canNavigateBack;
  els.btnSelectServerJar.disabled = busy || waitingEula;
  els.btnSelectServerParentDir.disabled = busy || waitingEula;
  els.btnCreateServer.disabled = busy || waitingEula || !formIsValid();

  els.btnControlBack.disabled = !canNavigateBack;
  els.btnControlStart.disabled = !hasSession || busy || waitingEula;
  els.btnControlStop.disabled = !(
    appState.status === "starting" || appState.status === "running"
  );
  els.btnControlOpenFolder.disabled = !hasSession;
  if (els.btnControlDeleteServer) {
    els.btnControlDeleteServer.disabled = !hasSession || busy || waitingEula;
  }
  if (els.btnToggleConfigPanel) els.btnToggleConfigPanel.disabled = !hasSession || busy;
  if (els.btnOpenProperties) els.btnOpenProperties.disabled = !hasSession || busy;
  if (els.btnOpenExtensions) els.btnOpenExtensions.disabled = !hasSession || busy;
  if (els.btnControlEula) {
    els.btnControlEula.hidden = !waitingEula;
    els.btnControlEula.disabled = !waitingEula;
  }
  if (els.inputCommand) els.inputCommand.disabled = appState.status !== "running";
  if (els.btnSendCommand) els.btnSendCommand.disabled = appState.status !== "running";
}

export function applySnapshot(snapshot) {
  appState.activeSession = snapshot.activeSession ?? snapshot.active_session ?? null;
  appState.javaVersions = snapshot.javaVersions ?? snapshot.java_versions ?? [];
  appState.eulaPending = snapshot.eulaPending ?? snapshot.eula_pending ?? false;
  appState.savedServers = snapshot.savedServers ?? snapshot.saved_servers ?? [];

  renderJavaOptions(appState.activeSession?.java_path ?? null);
  renderActiveSession();
  renderSavedServers();
  setStatus(snapshot.status ?? "offline");
  loadTasks().catch((err) => console.error(err));

  if (!appState.activeSession && appState.currentPage === "control") {
    navigateTo("home");
  }
}

export function renderSavedServers() {
  if (!els.listSavedServers) return;
  const servers = [...(appState.savedServers || [])].reverse();
  els.listSavedServers.innerHTML = "";

  // Actualizar botón de directorio en el footer del home
  if (els.btnHomeOpenDir) {
    if (servers.length > 0) {
      els.btnHomeOpenDir.dataset.serverDir = servers[0].server_dir;
      els.btnHomeOpenDir.hidden = false;
    } else {
      els.btnHomeOpenDir.hidden = true;
    }
  }

  if (servers.length === 0) {
    els.listSavedServers.innerHTML = `<p class="hint" style="text-align:center;margin:20px 0;">${t("home.no_saved_servers")}</p>`;
    return;
  }

  servers.forEach(server => {
    const card = document.createElement("div");
    card.className = "home-server-card";

    // ── Fila principal: nombre + botón Abrir ──
    const header = document.createElement("div");
    header.className = "home-card-header";

    const name = document.createElement("p");
    name.className = "home-card-name";
    name.textContent = server.server_name;
    name.title = server.server_name;

    const actions = document.createElement("div");
    actions.className = "home-card-actions";

    const btnOpen = document.createElement("button");
    btnOpen.className = "mc-btn-primary btn-small";
    btnOpen.textContent = t("common.open");
    btnOpen.title = `${t("common.open")} "${server.server_name}"`;
    btnOpen.onclick = async () => {
      btnOpen.disabled = true;
      btnOpen.textContent = "...";
      try {
        showFeedback(t("home.opening_server", { name: server.server_name }), "info");
        const snapshot = await invoke("abrir_servidor_existente", { serverDir: server.server_dir });
        applySnapshot(snapshot);
        navigateTo("control");
        showFeedback(t("home.server_opened", { name: server.server_name }), "success");
      } catch (err) {
        showFeedback(t("home.open_error", { err }), "error");
        btnOpen.disabled = false;
        btnOpen.textContent = t("common.open");
      }
    };

    // Botón Ocultar (icono compacto)
    const btnRemove = document.createElement("button");
    btnRemove.className = "mc-btn-warning btn-small";
    btnRemove.textContent = t("home.hide_server_btn");
    btnRemove.title = t("home.hide_server_title");
    btnRemove.onclick = () => {
      requestConfirm(
        t("home.hide_confirm_title"),
        t("home.hide_confirm_msg", { name: server.server_name }),
        async () => {
          try {
            const snapshot = await invoke("remover_servidor_guardado", { serverDir: server.server_dir, deleteFiles: false });
            applySnapshot(snapshot);
            showFeedback(t("home.server_hidden"), "success");
          } catch (e) {
            showFeedback(`Error: ${e}`, "error");
          }
        }
      );
    };

    // Botón Borrar
    const btnDelete = document.createElement("button");
    btnDelete.className = "mc-btn-danger btn-small";
    btnDelete.textContent = t("common.delete");
    btnDelete.title = t("home.delete_server_title");

    const isActiveServer = appState.activeSession && appState.activeSession.server_dir === server.server_dir;
    const isBusy = appState.status === "starting" || appState.status === "running";
    if (isActiveServer && isBusy) {
      btnDelete.disabled = true;
      btnDelete.title = t("home.cannot_delete_running");
    }

    btnDelete.onclick = () => {
      requestConfirm(
        t("home.delete_confirm_title"),
        t("home.delete_confirm_msg", { name: server.server_name }),
        {
          type: "danger",
          acceptText: t("common.delete"),
          action: async () => {
            try {
              showFeedback(t("home.deleting_server"), "info");
              const snapshot = await invoke("remover_servidor_guardado", { serverDir: server.server_dir, deleteFiles: true });
              if (appState.activeSession && appState.activeSession.server_dir === server.server_dir) {
                appState.activeSession = null;
                navigateTo("home");
              }
              applySnapshot(snapshot);
              showFeedback(t("home.server_deleted"), "success");
            } catch (e) {
              showFeedback(t("home.delete_error", { err: e }), "error");
            }
          }
        }
      );
    };

    actions.appendChild(btnOpen);
    actions.appendChild(btnRemove);
    actions.appendChild(btnDelete);
    header.appendChild(name);
    header.appendChild(actions);

    // ── Fila secundaria: detalles compactos ──
    const details = document.createElement("div");
    details.className = "home-card-details";
    const software = server.jar_file_name || "—";
    const ram = server.memory_gb ? `${server.memory_gb} GB` : "—";
    details.textContent = `${software} · ${ram} RAM`;
    details.title = server.server_dir;

    card.appendChild(header);
    card.appendChild(details);
    els.listSavedServers.appendChild(card);
  });
}
