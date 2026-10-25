// Guía de bienvenida de la primera ejecución: idioma, tema, detección de Java y primeros
// pasos.

import { els } from "../core/dom.js";
import { appState } from "../core/state.js";
import { invoke } from "../core/api.js";
import { navigateTo, applySnapshot } from "../ui/ui.js";
import { resetNewServerForm } from "../features/server.js";
import { t, setLanguage, getLanguage, onLanguageChange } from "../i18n/i18n.js";
import { AVAILABLE_LANGUAGES } from "../i18n/locales/index.js";
import { renderThemeCards } from "./customization.js";
import { showFeedback } from "../utils/utils.js";

const STORAGE_WELCOME_SEEN_KEY = "mc_gui_welcome_seen";

const TOTAL_STEPS = 5;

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
    badge.textContent = `✔ ${t("welcome.java_detected")}`;
    badge.className = "welcome-badge-status status-success";
    if (countEl) {
      countEl.textContent = `${versions.length} ${versions.length === 1 ? t("welcome.java_version_found") : t("welcome.java_versions_found")}`;
    }
    if (alertEl) alertEl.hidden = true;

    for (const v of versions) {
      const item = document.createElement("div");
      item.className = "welcome-java-item";
      const bullet = document.createElement("span");
      bullet.className = "java-bullet";
      bullet.textContent = "■";
      const details = document.createElement("div");
      details.className = "java-details";
      const name = document.createElement("span");
      name.className = "java-name";
      name.textContent = v.label || "Java Runtime";
      const path = document.createElement("code");
      path.className = "java-path";
      path.textContent = v.path;
      details.append(name, path);
      item.append(bullet, details);
      listEl.appendChild(item);
    }
  } else {
    badge.textContent = `⚠ ${t("welcome.java_none")}`;
    badge.className = "welcome-badge-status status-warning";
    if (countEl) {
      countEl.textContent = t("welcome.java_none_found");
    }
    if (alertEl) alertEl.hidden = false;

    const noItem = document.createElement("p");
    noItem.className = "hint";
    noItem.style.margin = "8px 0";
    noItem.textContent = t("welcome.java_install_hint");
    listEl.appendChild(noItem);
  }
}

export function renderWelcomeLanguages() {
  const container = document.querySelector("#welcome-language-options");
  if (!container) return;
  const current = getLanguage();
  container.innerHTML = "";
  for (const lang of AVAILABLE_LANGUAGES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `welcome-language-btn ${lang.code === current ? "active" : ""}`;
    btn.textContent = lang.label;
    btn.addEventListener("click", () => setLanguage(lang.code));
    container.appendChild(btn);
  }
}

function renderWelcomeNav() {
  const nextBtn = document.querySelector("#btn-welcome-next");
  const counter = document.querySelector("#welcome-step-counter");
  if (nextBtn) {
    nextBtn.textContent =
      currentWelcomeStep === TOTAL_STEPS ? t("welcome.btn_finish") : t("welcome.btn_next");
  }
  if (counter) counter.textContent = `${currentWelcomeStep} / ${TOTAL_STEPS}`;
}

export function setWelcomeStep(step) {
  currentWelcomeStep = Math.max(1, Math.min(TOTAL_STEPS, step));

  for (let i = 1; i <= TOTAL_STEPS; i++) {
    const pane = document.querySelector(`#welcome-step-${i}-content`);
    const tab = document.querySelector(`#tab-welcome-step-${i}`);
    if (pane) pane.hidden = i !== currentWelcomeStep;
    if (tab) tab.classList.toggle("active", i === currentWelcomeStep);
  }

  const prevBtn = document.querySelector("#btn-welcome-prev");

  if (prevBtn) {
    prevBtn.disabled = currentWelcomeStep === 1;
  }

  renderWelcomeNav();

  if (currentWelcomeStep === 1) renderWelcomeLanguages();
  if (currentWelcomeStep === 3) renderWelcomeJavaStatus();
  if (currentWelcomeStep === 4) renderThemeCards(document.querySelector("#welcome-theme-cards"));
}

export function initWelcomeEvents() {
  const skipBtn = document.querySelector("#btn-welcome-skip");
  const prevBtn = document.querySelector("#btn-welcome-prev");
  const nextBtn = document.querySelector("#btn-welcome-next");
  const createBtn = document.querySelector("#btn-welcome-create-server");
  const openBtn = document.querySelector("#btn-welcome-open-server");
  const rescanJavaBtn = document.querySelector("#btn-welcome-rescan-java");

  onLanguageChange(() => {
    renderWelcomeLanguages();
    renderWelcomeNav();
    renderWelcomeJavaStatus();
    renderThemeCards(document.querySelector("#welcome-theme-cards"));
  });

  // Botón en Home para volver a abrir la guía
  const homeWelcomeBtn = document.querySelector("#btn-home-welcome");
  if (homeWelcomeBtn) {
    homeWelcomeBtn.addEventListener("click", () => {
      setWelcomeStep(1);
      navigateTo("welcome");
    });
  }

  // Tabs de pasos interactivos
  for (let i = 1; i <= TOTAL_STEPS; i++) {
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
      if (currentWelcomeStep < TOTAL_STEPS) {
        setWelcomeStep(currentWelcomeStep + 1);
      } else {
        // Finalizar
        setWelcomeCompleted(true);
        navigateTo("home");
        showFeedback(t("header.initial_feedback"), "info");
      }
    });
  }

  // Saltar al inicio
  if (skipBtn) {
    skipBtn.addEventListener("click", () => {
      setWelcomeCompleted(true);
      navigateTo("home");
      showFeedback(t("header.initial_feedback"), "info");
    });
  }

  // Crear servidor desde bienvenida
  if (createBtn) {
    createBtn.addEventListener("click", () => {
      setWelcomeCompleted(true);
      resetNewServerForm();
      appState.pendingCreateFlow = false;
      navigateTo("create");
      showFeedback(t("welcome.create_feedback"), "info");
    });
  }

  // Abrir servidor existente desde bienvenida
  if (openBtn) {
    openBtn.addEventListener("click", () => {
      setWelcomeCompleted(true);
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
}
