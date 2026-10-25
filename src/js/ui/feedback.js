// Mensajes al usuario: aviso inferior (`showFeedback`), terminal de logs de la app y overlay
// de carga.

import { els } from "../core/dom.js";
import { t } from "../i18n/i18n.js";

export function showFeedback(message, type = "info") {
  if (!els.feedback) return;
  els.feedback.textContent = message;
  els.feedback.dataset.type = type;
}

export function normalizeError(error) {
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return `${error}`;
}

/**
 * Escapa texto para insertarlo en plantillas HTML (contenido o atributos entre comillas).
 * Usar SIEMPRE con datos externos: APIs, nombres de archivos, metadatos de jars, errores.
 */

export function normalizeMessage(message) {
  return `${message}`.replace(/\r/g, "").trimEnd();
}

export function appendLog(kind, message) {
  if (!els.logOutput) return;
  const text = normalizeMessage(message);
  if (!text) {
    return;
  }
  const line = document.createElement("div");
  line.className = `log-line log-${kind}`;
  
  let safeText = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  
  if (/Exception|WARN|ERROR|Caused by:|at /i.test(safeText)) {
      safeText = `<span style="color: #ffff55;">${safeText}</span>`;
  } else {
      const prefixMatch = safeText.match(/^(\[[0-9:]+\] \[[^\]]+\])(.*)$/);
      if (prefixMatch) {
          safeText = `<span style="color: #55ff55;">${prefixMatch[1]}</span>${prefixMatch[2]}`;
      }
  }
  
  line.innerHTML = safeText;
  els.logOutput.appendChild(line);

  while (els.logOutput.children.length > 500) {
    els.logOutput.removeChild(els.logOutput.firstChild);
  }

  els.logOutput.scrollTop = els.logOutput.scrollHeight;
}

export function clearLogs() {
  if (!els.logOutput) return;
  els.logOutput.innerHTML = "";
}

export function showLoadingOverlay(title = t("common.loading"), description = t("common.please_wait")) {
  const overlay = document.getElementById("loading-overlay");
  const titleEl = document.getElementById("loading-overlay-title");
  const descEl = document.getElementById("loading-overlay-desc");
  if (overlay) {
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = description;
    overlay.showModal();
  }
}

export function hideLoadingOverlay() {
  const overlay = document.getElementById("loading-overlay");
  if (overlay) overlay.close();
}
