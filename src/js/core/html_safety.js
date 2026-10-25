// Escape y saneado de HTML: todo dato externo (APIs, nombres de archivos, errores) pasa por
// aquí antes de ir a `innerHTML`. Mejor aún, usar `textContent`.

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
