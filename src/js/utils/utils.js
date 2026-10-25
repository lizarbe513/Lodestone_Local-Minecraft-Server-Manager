// Piezas de interfaz compartidas: avisos, terminal de logs, diálogos de confirmación y de
// texto, overlay de carga, visor de imágenes y escape de HTML.

import { els } from "../core/dom.js";
import { globals } from "../core/state.js";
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
export function escapeHtml(value) {
  return `${value ?? ""}`
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SAFE_TAGS = new Set([
  "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "code", "pre", "blockquote",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "a", "img", "span", "div",
  "table", "thead", "tbody", "tr", "th", "td",
]);

function isSafeUrl(url) {
  try {
    return new URL(url, "https://invalid.local").protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Limpia HTML de terceros (p. ej. descripciones de CurseForge) con una lista blanca:
 * solo etiquetas de formato, sin atributos salvo href/src https. Lo demás se descarta o
 * se reduce a su texto.
 */
export function sanitizeHtml(html) {
  const source = new DOMParser().parseFromString(`${html ?? ""}`, "text/html").body;
  const output = document.createElement("div");

  const copyChildren = (from, to) => {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(node.textContent));
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = node.tagName.toLowerCase();
      if (["script", "style", "iframe", "object", "embed", "template", "noscript"].includes(tag)) continue;
      if (!SAFE_TAGS.has(tag)) {
        copyChildren(node, to);
        continue;
      }

      const clean = document.createElement(tag);
      if (tag === "a" && isSafeUrl(node.getAttribute("href"))) {
        clean.setAttribute("href", node.getAttribute("href"));
        clean.setAttribute("target", "_blank");
        clean.setAttribute("rel", "noopener noreferrer");
      }
      if (tag === "img") {
        if (!isSafeUrl(node.getAttribute("src"))) continue;
        clean.setAttribute("src", node.getAttribute("src"));
        clean.setAttribute("alt", node.getAttribute("alt") || "");
        clean.style.maxWidth = "100%";
      }
      copyChildren(node, clean);
      to.appendChild(clean);
    }
  };

  copyChildren(source, output);
  return output;
}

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

export function fileNameFromPath(filePath) {
  return filePath.split(/[\\/]/).pop() ?? "";
}

export function suggestedServerName(filePath) {
  return fileNameFromPath(filePath).replace(/\.jar$/i, "");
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

export function requestConfirm(title, message, commandOrOptions, legacyCommand) {
  if (!els.confirmDialog) return;

  let options = {};
  if (typeof commandOrOptions === "function" || typeof commandOrOptions === "string") {
    options = {
      action: commandOrOptions,
      type: "primary", // "primary" (normal) | "danger" (destructive)
      acceptText: null,
      cancelText: null
    };
  } else if (typeof commandOrOptions === "object" && commandOrOptions !== null) {
    options = {
      action: commandOrOptions.action || legacyCommand,
      type: commandOrOptions.type || "primary",
      acceptText: commandOrOptions.acceptText || null,
      cancelText: commandOrOptions.cancelText || null
    };
  }

  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  globals.pendingConfirmAction = options.action;

  // Actualizar estilo del botón Aceptar según la severidad de la acción
  if (els.btnConfirmAccept) {
    els.btnConfirmAccept.className = options.type === "danger" ? "mc-btn-danger" : "mc-btn-primary";
    if (options.acceptText) {
      els.btnConfirmAccept.textContent = options.acceptText;
    } else {
      els.btnConfirmAccept.setAttribute("data-i18n", "common.accept");
      els.btnConfirmAccept.textContent = t("common.accept");
    }
  }

  if (els.btnConfirmCancel) {
    els.btnConfirmCancel.className = "mc-btn-secondary";
    if (options.cancelText) {
      els.btnConfirmCancel.textContent = options.cancelText;
    } else {
      els.btnConfirmCancel.setAttribute("data-i18n", "common.cancel");
      els.btnConfirmCancel.textContent = t("common.cancel");
    }
  }

  els.confirmDialog.showModal();
}

/**
 * Pide un texto con el diálogo de la app (sustituye a `window.prompt`, que el WebView de
 * macOS no muestra). Devuelve el texto sin espacios en los extremos, o `null` si se cancela
 * o se deja vacío.
 */
export function requestText(message, defaultValue = "") {
  if (!els.textDialog) return Promise.resolve(null);

  els.textDialogLabel.textContent = message;
  els.textDialogInput.value = defaultValue;
  els.btnTextDialogCancel.onclick = () => els.textDialog.close("cancel");

  return new Promise((resolve) => {
    els.textDialog.addEventListener("close", () => {
      const value = els.textDialogInput.value.trim();
      resolve(els.textDialog.returnValue === "ok" && value !== "" ? value : null);
    }, { once: true });
    els.textDialog.returnValue = "";
    els.textDialog.showModal();
    els.textDialogInput.select();
  });
}

let currentLightboxZoom = 1.0;
let currentLightboxPanX = 0;
let currentLightboxPanY = 0;
let isDraggingLightbox = false;
let startDragX = 0;
let startDragY = 0;

export function openImageLightbox(src, title = t("common.preview")) {
  const dialog = document.querySelector("#gallery-lightbox-dialog");
  const img = document.querySelector("#lightbox-img");
  const viewport = document.querySelector("#lightbox-viewport");
  const titleEl = document.querySelector("#lightbox-title");
  const zoomLabel = document.querySelector("#lightbox-zoom-label");
  const btnZoomIn = document.querySelector("#btn-lightbox-zoom-in");
  const btnZoomOut = document.querySelector("#btn-lightbox-zoom-out");
  const btnReset = document.querySelector("#btn-lightbox-reset");
  const btnClose = document.querySelector("#btn-lightbox-close");

  if (!dialog || !img || !src) return;

  currentLightboxZoom = 1.0;
  currentLightboxPanX = 0;
  currentLightboxPanY = 0;
  isDraggingLightbox = false;

  const updateTransform = () => {
    img.style.transform = `translate(${currentLightboxPanX}px, ${currentLightboxPanY}px) scale(${currentLightboxZoom})`;
    if (zoomLabel) {
      zoomLabel.textContent = `${Math.round(currentLightboxZoom * 100)}%`;
    }
    if (viewport) {
      viewport.style.cursor = currentLightboxZoom > 1.0 ? "grab" : "default";
    }
  };

  img.src = src;
  img.style.imageRendering = "auto";
  img.style.filter = "none";
  if (titleEl) titleEl.textContent = title;
  updateTransform();
  dialog.showModal();

  const setZoom = (newZoom) => {
    currentLightboxZoom = Math.min(Math.max(Math.round(newZoom * 100) / 100, 1.0), 3.0);
    if (currentLightboxZoom === 1.0) {
      currentLightboxPanX = 0;
      currentLightboxPanY = 0;
    }
    updateTransform();
  };

  if (btnZoomIn) {
    btnZoomIn.onclick = (e) => {
      e.stopPropagation();
      setZoom(currentLightboxZoom + 0.25);
    };
  }
  if (btnZoomOut) {
    btnZoomOut.onclick = (e) => {
      e.stopPropagation();
      setZoom(currentLightboxZoom - 0.25);
    };
  }
  if (btnReset) {
    btnReset.onclick = (e) => {
      e.stopPropagation();
      currentLightboxPanX = 0;
      currentLightboxPanY = 0;
      setZoom(1.0);
    };
  }
  if (btnClose) {
    btnClose.onclick = (e) => {
      e.stopPropagation();
      dialog.close();
    };
  }

  if (viewport) {
    viewport.onwheel = (e) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoom(currentLightboxZoom + 0.15);
      } else {
        setZoom(currentLightboxZoom - 0.15);
      }
    };

    viewport.onmousedown = (e) => {
      if (currentLightboxZoom <= 1.0 || e.button !== 0) return;
      isDraggingLightbox = true;
      startDragX = e.clientX - currentLightboxPanX;
      startDragY = e.clientY - currentLightboxPanY;
      viewport.style.cursor = "grabbing";
      e.preventDefault();
    };

    window.onmousemove = (e) => {
      if (!isDraggingLightbox) return;
      currentLightboxPanX = e.clientX - startDragX;
      currentLightboxPanY = e.clientY - startDragY;
      updateTransform();
    };

    window.onmouseup = () => {
      if (isDraggingLightbox) {
        isDraggingLightbox = false;
        if (viewport) {
          viewport.style.cursor = currentLightboxZoom > 1.0 ? "grab" : "default";
        }
      }
    };
  }

  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
}
