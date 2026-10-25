// Conexiones globales: escucha `server-status` y `server-log` del backend y llama a las
// funciones `init…Events` de cada pantalla.

import { listen } from "./api.js";
import { appState } from "./state.js";
import { setStatus, updateControls } from "../ui/ui.js";
import { showFeedback, appendLog } from "../utils/utils.js";
import { handleServerLogLine, resetStopRequest } from "../features/server.js";
import { handleSchedulerStatus } from "../features/backups.js";
import { t } from "../i18n/i18n.js";

import { initCreateServerEvents } from "../modules/create_server.js";
import { initServerControlEvents } from "../modules/server_control.js";
import { initModpacksEvents } from "../modules/modpacks.js";
import { initCustomizationEvents } from "../modules/customization.js";
import { initWelcomeEvents } from "../modules/welcome.js";

export async function registerTauriEvents() {
  await listen("server-status", async (event) => {
    setStatus(event.payload.status);

    if (event.payload.status === "running") {
      showFeedback(t("status.running"), "success");
    } else if (event.payload.status === "offline") {
      resetStopRequest();
      showFeedback(t("status.offline"), "info");
    } else if (event.payload.status === "starting") {
      showFeedback(t("status.starting"), "info");
    } else if (event.payload.status === "waiting_eula") {
      appState.eulaPending = true;
      showFeedback(t("terminal.eula_required"), "info");
      updateControls();
    }

    handleSchedulerStatus(event.payload.status).catch((err) => console.error(err));
  });

  await listen("server-log", (event) => {
    let message = event.payload.message;
    if (event.payload.i18n_key) {
      message = t(event.payload.i18n_key, event.payload.i18n_params || {});
    }
    appendLog(event.payload.kind, message);
    handleServerLogLine(event.payload.message);
  });
}

export function setupEvents() {
  try {
    initCreateServerEvents();
    initServerControlEvents();
    initModpacksEvents();
    initCustomizationEvents();
    initWelcomeEvents();
  } catch (e) {
    console.error(e);
    appendLog("stderr", t("app.setup_error", { error: e.stack || e }));
    showFeedback(t("app.setup_error", { error: e.message || e }), "error");
  }
}
