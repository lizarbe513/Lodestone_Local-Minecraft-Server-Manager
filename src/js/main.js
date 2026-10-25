// Arranque del frontend: carga los fragmentos de `views/` en `#app-container`, aplica idioma
// y tema, cachea el DOM (`initDom`) y conecta eventos (`setupEvents`).

import { initDom } from "./core/dom.js";
import { initMetrics } from "./features/metrics.js";
import { setupEvents, registerTauriEvents } from "./core/events.js";
import { invoke } from "./core/api.js";
import { applySnapshot, navigateTo } from "./ui/ui.js";
import { showFeedback, appendLog, normalizeError } from "./ui/feedback.js";
import { appState } from "./core/state.js";
import { initAudio } from "./ui/audio.js";
import { initTheme } from "./ui/theme.js";
import { initOverscrollGlow } from "./ui/overscroll.js";
import { setLanguage, getLanguage, translateDOM, t } from "./i18n/i18n.js";
import { isWelcomeCompleted, setWelcomeStep } from "./modules/welcome.js";

async function loadInitialState() {
  const snapshot = await invoke("obtener_estado_aplicacion");
  applySnapshot(snapshot);

  if (!isWelcomeCompleted()) {
    setWelcomeStep(1);
    navigateTo("welcome");
  } else {
    navigateTo("home");
  }
  showFeedback(t("header.initial_feedback"), "info");
}
async function loadViews() {
  const container = document.getElementById("app-container");
  if (!container) return;
  const views = ["welcome", "home", "create", "control", "customization"];
  for (const view of views) {
    try {
      const response = await fetch(`views/${view}.html?v=${Date.now()}`);
      if (response.ok) {
        const html = await response.text();
        container.insertAdjacentHTML('beforeend', html);
      }
    } catch (e) {
      console.error(`Error loading view ${view}:`, e);
    }
  }

  const configViews = ["eula", "players", "worlds", "config", "properties", "extensions", "backups"];
  for (const view of configViews) {
    try {
      const response = await fetch(`views/configurations/${view}.html?v=${Date.now()}`);
      if (response.ok) {
        const html = await response.text();
        container.insertAdjacentHTML('beforeend', html);
      }
    } catch (e) {
      console.error(`Error loading configuration view ${view}:`, e);
    }
  }
}

// Errores no capturados: mostrarlos en la consola de la app sin reconstruir el DOM.
window.addEventListener("error", (event) => {
  appendLog("stderr", `ERROR: ${event.message} (${event.filename}:${event.lineno})`);
});
window.addEventListener("unhandledrejection", (event) => {
  const message = normalizeError(event.reason);
  appendLog("stderr", `PROMISE REJECTION: ${message}`);
  showFeedback(message, "error");
});

window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  await loadViews();
  initDom();
  
  // Configurar idioma y traducir toda la interfaz cargada de inmediato
  setLanguage(getLanguage());
  translateDOM();

  initMetrics();
  initAudio();
  initOverscrollGlow();
  setupEvents();

  try {
    await registerTauriEvents();
    await loadInitialState();
    
    appendLog("system", t("terminal.app_ready"));
  } catch (error) {
    const message = normalizeError(error);
    showFeedback(t("app.init_error", { error: message }), "error");
    appendLog("stderr", message);
  }
});
