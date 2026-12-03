import { useEffect, useState } from "react";
import { LeftPanel } from "./editor/LeftPanel";
import { ExportModal, McpModal, ShareModal } from "./editor/Modals";
import { RightPanel } from "./editor/RightPanel";
import { useEditor, useEditorPick } from "./editor/store";
import { ToolRail } from "./editor/ToolRail";
import { Viewport } from "./editor/Viewport";

type ModalKind = "share" | "export" | "mcp" | null;

export function App() {
  const [modal, setModal] = useState<ModalKind>(null);
  const playing = useEditor((s) => s.playing);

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
        if (st.playing) st.setPlaying(false);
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
    <div className={`app ${playing ? "is-playing" : ""}`}>
      <LeftPanel onOpenMcp={() => setModal("mcp")} />
      <main className="stage">
        <ToolRail />
        <Viewport />
        <GizmoSwitch />
      </main>
      <RightPanel onShare={() => setModal("share")} onExport={() => setModal("export")} />
      {modal === "share" && <ShareModal onClose={() => setModal(null)} />}
      {modal === "export" && <ExportModal onClose={() => setModal(null)} />}
      {modal === "mcp" && <McpModal onClose={() => setModal(null)} />}
    </div>
  );
}

function GizmoSwitch() {
  const { gizmo, setGizmo, selectedId, playing } = useEditorPick("gizmo", "setGizmo", "selectedId", "playing");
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
    </div>
  );
}
