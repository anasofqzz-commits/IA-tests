import { useEffect, useRef, useState } from "react";
import { LeftPanel } from "./editor/LeftPanel";
import { ExportModal, McpModal, ShareModal } from "./editor/Modals";
import { RightPanel } from "./editor/RightPanel";
import { I } from "./editor/icons";
import { COMPACT_QUERY, useMedia } from "./editor/layout";
import { useEditor, useEditorPick } from "./editor/store";
import { ToolRail } from "./editor/ToolRail";
import { Viewport } from "./editor/Viewport";

type ModalKind = "share" | "export" | "mcp" | null;

export function App() {
  const [modal, setModal] = useState<ModalKind>(null);
  const playing = useEditor((s) => s.playing);
  const { sheet, sheetFull, setSheet } = useEditorPick("sheet", "sheetFull", "setSheet");
  const compact = useMedia(COMPACT_QUERY);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const st = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      // Mientras se reproduce solo valen Esc y P (para no editar a ciegas).
      if (st.playing && k !== "escape" && k !== "p") return;
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        st.redo();
      } else if (mod && k === "d" && st.selectedId) {
        e.preventDefault();
        st.duplicateObject(st.selectedId);
      } else if ((k === "delete" || k === "backspace") && st.selectedId) {
        e.preventDefault();
        st.deleteObject(st.selectedId);
      } else if (k === "escape") {
        if (st.sheet) st.setSheet(null);
        else if (st.playing) st.setPlaying(false);
        else st.select(null);
        st.setTool("select");
      } else if (!mod && !e.altKey) {
        if (k === "v") st.setTool("select");
        else if (k === "w" || k === "g") st.setGizmo("translate");
        else if (k === "e" || k === "r") st.setGizmo(k === "e" ? "rotate" : "scale");
        else if (k === "c") st.setTool(st.tool === "comment" ? "select" : "comment");
        else if (k === "t") st.addObject("text", undefined, { position: [0, 1, 0] });
        else if (k === "p") st.setPlaying(!st.playing);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className={`app ${playing ? "is-playing" : ""} ${compact ? `compact ${sheet ? `sheet-${sheet}` : ""} ${sheetFull ? "sheet-full" : ""}` : ""}`}
    >
      {compact && <TopBar />}
      <LeftPanel onOpenMcp={() => setModal("mcp")} compact={compact} />
      <main className="stage">
        <ToolRail />
        <Viewport />
        <GizmoSwitch compact={compact} />
      </main>
      <RightPanel onShare={() => setModal("share")} onExport={() => setModal("export")} compact={compact} />
      {compact && sheet && <div className="sheet-backdrop" onClick={() => setSheet(null)} />}
      {modal === "share" && <ShareModal onClose={() => setModal(null)} />}
      {modal === "export" && <ExportModal onClose={() => setModal(null)} />}
      {modal === "mcp" && <McpModal onClose={() => setModal(null)} />}
    </div>
  );
}

/** Barra de arriba en móvil y tablet: abre los paneles, deshacer y reproducir. */
function TopBar() {
  const { scene, sheet, setSheet, leftTab, setLeftTab, playing, setPlaying, past, future, undo, redo } = useEditorPick(
    "scene", "sheet", "setSheet", "leftTab", "setLeftTab", "playing", "setPlaying", "past", "future", "undo", "redo",
  );
  const ref = useRef<HTMLElement>(null);
  // Las hojas laterales empiezan justo debajo de esta barra.
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const openLeft = (tab: "agent" | "layers") => {
    if (sheet === "left" && leftTab === tab) return setSheet(null);
    setLeftTab(tab);
    setSheet("left");
  };
  return (
    <header className="topbar" ref={ref}>
      <button className={`top-btn top-agent ${sheet === "left" && leftTab === "agent" ? "on" : ""}`} onClick={() => openLeft("agent")} title="Agente IA">
        <I.sparkle />
        <span>Agente IA</span>
      </button>
      <button className={`top-btn ${sheet === "left" && leftTab === "layers" ? "on" : ""}`} onClick={() => openLeft("layers")} title="Capas">
        <I.layers />
        <span>Capas</span>
      </button>
      <span className="top-name">{scene.name}</span>
      <button className="top-btn icon" disabled={!past.length || playing} onClick={undo} title="Deshacer">
        <I.undo />
      </button>
      <button className="top-btn icon" disabled={!future.length || playing} onClick={redo} title="Rehacer">
        <I.redo />
      </button>
      <button className={`top-btn icon ${playing ? "on" : ""}`} onClick={() => setPlaying(!playing)} title={playing ? "Volver a editar" : "Reproducir"}>
        {playing ? <I.stop /> : <I.play />}
      </button>
      <button className={`top-btn ${sheet === "right" ? "on" : ""}`} onClick={() => setSheet(sheet === "right" ? null : "right")} title="Propiedades">
        <I.sliders />
        <span>Ajustes</span>
      </button>
    </header>
  );
}

function GizmoSwitch({ compact }: { compact: boolean }) {
  const { gizmo, setGizmo, selectedId, playing, setSheet, deleteObject } = useEditorPick(
    "gizmo", "setGizmo", "selectedId", "playing", "setSheet", "deleteObject",
  );
  if (!selectedId || playing) return null;
  return (
    <div className="gizmo-switch">
      {(
        [
          ["translate", "Mover", "W"],
          ["rotate", "Rotar", "E"],
          ["scale", "Escalar", "R"],
        ] as const
      ).map(([m, label, key]) => (
        <button key={m} className={gizmo === m ? "on" : ""} onClick={() => setGizmo(m)} title={`${label} (${key})`}>
          {label}
        </button>
      ))}
      {compact && (
        <>
          <button onClick={() => setSheet("right")} title="Propiedades">
            <I.sliders width={16} height={16} />
          </button>
          <button onClick={() => deleteObject(selectedId)} title="Borrar">
            <I.trash width={16} height={16} />
          </button>
        </>
      )}
    </div>
  );
}
