import { useSyncExternalStore } from "react";

/** Pantallas estrechas (móvil, iPad en vertical, panel de claude.ai): paneles como hojas. */
export const COMPACT_QUERY = "(max-width: 1099px)";
/** Móvil: las hojas salen desde abajo. */
export const PHONE_QUERY = "(max-width: 699px)";

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Pantalla táctil sin ratón. */
export const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

/**
 * Altura real visible (en móvil cambia al abrir el teclado o la barra del navegador).
 * La guardamos en --app-h para que el editor no quede tapado.
 */
export function trackViewportHeight() {
  const vv = window.visualViewport;
  const set = () => {
    const h = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty("--app-h", `${Math.round(h)}px`);
  };
  set();
  vv?.addEventListener("resize", set);
  window.addEventListener("resize", set);
}

/**
 * Abre el selector de archivos. El input se mete en la página mientras tanto:
 * algunos navegadores (Safari en iPhone/iPad) no lo abren si está suelto.
 */
export function openFilePicker(accept: string, multiple: boolean, onFiles: (files: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = multiple;
  input.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.appendChild(input);
  input.onchange = () => {
    const files = Array.from(input.files ?? []);
    input.remove();
    if (files.length) onFiles(files);
  };
  input.addEventListener("cancel", () => input.remove());
  input.click();
}
