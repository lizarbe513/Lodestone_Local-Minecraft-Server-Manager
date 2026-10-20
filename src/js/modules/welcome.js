import { els } from "../core/dom.js";
import { appState } from "../core/state.js";
import { invoke } from "../core/api.js";
import { navigateTo, applySnapshot } from "../ui/ui.js";
import { resetNewServerForm } from "../features/server.js";
import { t } from "../i18n/i18n.js";
import { showFeedback } from "../utils/utils.js";

const STORAGE_WELCOME_SEEN_KEY = "mc_gui_welcome_seen";

let currentWelcomeStep = 1;

export function isWelcomeCompleted() {
  return localStorage.getItem(STORAGE_WELCOME_SEEN_KEY) === "true";
}

export function setWelcomeCompleted(completed = true) {
  if (completed) {
    localStorage.setItem(STORAGE_WELCOME_SEEN_KEY, "true");
  } else {
    localStorage.removeItem(STORAGE_WELCOME_SEEN_KEY);
  }
}

export function renderWelcomeJavaStatus() {
  const badge = document.querySelector("#welcome-java-badge");
  const countEl = document.querySelector("#welcome-java-count");
  const listEl = document.querySelector("#welcome-java-list");
  const alertEl = document.querySelector("#welcome-java-alert");

  if (!badge || !listEl) return;

  const versions = appState.javaVersions || [];

  listEl.innerHTML = "";

  if (versions.length > 0) {
    badge.textContent = `✔ ${t("welcome.java_detected") || "JAVA DETECTADO"}`;
    badge.className = "welcome-badge-status status-success";
    if (countEl) {
      countEl.textContent = `${versions.length} ${versions.length === 1 ? (t("welcome.java_version_found") || "versión encontrada") : (t("welcome.java_versions_found") || "versiones encontradas")}`;
    }
    if (alertEl) alertEl.hidden = true;

    for (const v of versions) {
      const item = document.createElement("div");
      item.className = "welcome-java-item";
      item.innerHTML = `
        <span class="java-bullet">■</span>
        <div class="java-details">
          <span class="java-name">${v.label || "Java Runtime"}</span>
          <code class="java-path">${v.path}</code>
        </div>
      `;
      listEl.appendChild(item);
    }
  } else {
    badge.textContent = `⚠ ${t("welcome.java_none") || "SIN DETECTAR"}`;
    badge.className = "welcome-badge-status status-warning";
    if (countEl) {
      countEl.textContent = t("welcome.java_none_found") || "No se detectaron ejecutables de Java en PATH";
    }
    if (alertEl) alertEl.hidden = false;

    const noItem = document.createElement("p");
    noItem.className = "hint";
    noItem.style.margin = "8px 0";
    noItem.textContent = t("welcome.java_install_hint") || "Instala Java 17 o 21 para correr servidores de Minecraft.";
    listEl.appendChild(noItem);
  }
}

export function setWelcomeStep(step) {
  currentWelcomeStep = Math.max(1, Math.min(3, step));

  for (let i = 1; i <= 3; i++) {
    const pane = document.querySelector(`#welcome-step-${i}-content`);
    const tab = document.querySelector(`#tab-welcome-step-${i}`);
    if (pane) pane.hidden = i !== currentWelcomeStep;
    if (tab) tab.classList.toggle("active", i === currentWelcomeStep);
  }

  const prevBtn = document.querySelector("#btn-welcome-prev");
  const nextBtn = document.querySelector("#btn-welcome-next");

  if (prevBtn) {
    prevBtn.disabled = currentWelcomeStep === 1;
  }

  if (nextBtn) {
    if (currentWelcomeStep === 3) {
      nextBtn.textContent = t("welcome.btn_finish") || "FINALIZAR";
    } else {
      nextBtn.textContent = t("welcome.btn_next") || "Siguiente";
    }
  }

  if (currentWelcomeStep === 2) {
    renderWelcomeJavaStatus();
  }
}

export function initWelcomeEvents() {
  const skipBtn = document.querySelector("#btn-welcome-skip");
  const prevBtn = document.querySelector("#btn-welcome-prev");
  const nextBtn = document.querySelector("#btn-welcome-next");
  const createBtn = document.querySelector("#btn-welcome-create-server");
  const openBtn = document.querySelector("#btn-welcome-open-server");
  const rescanJavaBtn = document.querySelector("#btn-welcome-rescan-java");
  const dontShowCheck = document.querySelector("#check-welcome-dont-show");

  // Botón en Home para volver a abrir la guía
  const homeWelcomeBtn = document.querySelector("#btn-home-welcome");
  if (homeWelcomeBtn) {
    homeWelcomeBtn.addEventListener("click", () => {
      setWelcomeStep(1);
      navigateTo("welcome");
    });
  }

  // Tabs de pasos interactivos
  for (let i = 1; i <= 3; i++) {
    const tab = document.querySelector(`#tab-welcome-step-${i}`);
    if (tab) {
      tab.addEventListener("click", () => {
        setWelcomeStep(i);
      });
    }
  }

  // Navegación Anterior / Siguiente
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      if (currentWelcomeStep > 1) {
        setWelcomeStep(currentWelcomeStep - 1);
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      if (currentWelcomeStep < 3) {
        setWelcomeStep(currentWelcomeStep + 1);
      } else {
        // Finalizar
        if (dontShowCheck && dontShowCheck.checked) {
          setWelcomeCompleted(true);
        }
        navigateTo("home");
        showFeedback(t("header.initial_feedback") || "Selecciona una opción para comenzar.", "info");
      }
    });
  }

  // Saltar al inicio
  if (skipBtn) {
    skipBtn.addEventListener("click", () => {
      if (dontShowCheck && dontShowCheck.checked) {
        setWelcomeCompleted(true);
      }
      navigateTo("home");
      showFeedback(t("header.initial_feedback") || "Selecciona una opción para comenzar.", "info");
    });
  }

  // Crear servidor desde bienvenida
  if (createBtn) {
    createBtn.addEventListener("click", () => {
      if (dontShowCheck && dontShowCheck.checked) {
        setWelcomeCompleted(true);
      }
      resetNewServerForm();
      appState.pendingCreateFlow = false;
      navigateTo("create");
      showFeedback(
        "Configura el software, el directorio, el nombre, Java y la RAM del nuevo servidor.",
        "info"
      );
    });
  }

  // Abrir servidor existente desde bienvenida
  if (openBtn) {
    openBtn.addEventListener("click", () => {
      if (dontShowCheck && dontShowCheck.checked) {
        setWelcomeCompleted(true);
      }
      const homeOpenBtn = document.querySelector("#btn-home-open-existing");
      if (homeOpenBtn) {
        homeOpenBtn.click();
      } else {
        navigateTo("home");
      }
    });
  }

  // Reescanear Java
  if (rescanJavaBtn) {
    rescanJavaBtn.addEventListener("click", async () => {
      rescanJavaBtn.disabled = true;
      rescanJavaBtn.textContent = "...";
      try {
        const snapshot = await invoke("obtener_estado_aplicacion");
        applySnapshot(snapshot);
        renderWelcomeJavaStatus();
        showFeedback(t("welcome.java_rescanned") || "Entorno Java actualizado.", "success");
      } catch (e) {
        console.error("Error al reescanear Java:", e);
      } finally {
        rescanJavaBtn.disabled = false;
        rescanJavaBtn.textContent = t("welcome.btn_rescan_java") || "Reescanear";
      }
    });
  }

  // Checkbox de no volver a mostrar
  if (dontShowCheck) {
    dontShowCheck.checked = isWelcomeCompleted();
    dontShowCheck.addEventListener("change", () => {
      setWelcomeCompleted(dontShowCheck.checked);
    });
  }
}
