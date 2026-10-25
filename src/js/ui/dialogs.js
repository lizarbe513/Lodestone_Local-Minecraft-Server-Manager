// Diálogos propios de la app (el WebView de macOS no muestra `prompt`/`confirm`): confirmación,
// petición de texto y visor de imágenes con zoom.

import { els } from "../core/dom.js";
import { globals } from "../core/state.js";
import { t } from "../i18n/i18n.js";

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
