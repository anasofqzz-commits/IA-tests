import { useEffect, useRef, useState, type ReactNode } from "react";
import { AgentChat } from "../ai/AgentChat";
import { sampleAgentScene } from "../core/sample";
import { emptyScene, isLight, normalizeScene } from "../core/scene-utils";
import { BASE_STATE, type SceneObject } from "../core/types";
import { I } from "./icons";
import { useEditor } from "./store";
import { AddMenuItems, OBJECT_ITEMS, SHAPE_ITEMS, pickImage } from "./ToolRail";

export function downloadScene() {
  const s = useEditor.getState().scene;
  const blob = new Blob([JSON.stringify(s, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${s.name.replace(/[^\w-]+/g, "-").toLowerCase() || "escena"}.foundly.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function openSceneFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    try {
      useEditor.getState().newScene(normalizeScene(JSON.parse(await f.text())));
    } catch (e) {
      alert(e instanceof Error ? e.message : "No se pudo abrir el archivo.");
    }
  };
  input.click();
}

function Popover({ button, children, className = "" }: { button: (toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="pop" ref={ref}>
      {button(() => setOpen(!open))}
      {open && <div className={`menu ${className}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function LeftPanel({ onOpenMcp }: { onOpenMcp: () => void }) {
  const { scene, setScene, leftTab, setLeftTab, toggleLeft, leftCollapsed, past, future, undo, redo } = useEditor();

  if (leftCollapsed) {
    return (
      <div className="left collapsed">
        <button className="icon-btn" title="Mostrar panel" onClick={toggleLeft}>
          <I.sidebar />
        </button>
      </div>
    );
  }

  return (
    <aside className="left">
      <header className="left-head">
        <Popover
          button={(t) => (
            <button className="icon-btn" onClick={t} title="Menú">
              <I.menu />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="menu-title">Foundly Studio</div>
              <button className="menu-item" onClick={() => (useEditor.getState().newScene(emptyScene()), close())}>
                Nuevo archivo
              </button>
              <button className="menu-item" onClick={() => (openSceneFile(), close())}>
                Abrir .json…
              </button>
              <button className="menu-item" onClick={() => (downloadScene(), close())}>
                Descargar .json
              </button>
              <button className="menu-item" onClick={() => (useEditor.getState().newScene(sampleAgentScene()), close())}>
                Abrir agente de ejemplo
              </button>
            </>
          )}
        </Popover>
        <input
          className="file-name"
          value={scene.name}
          onChange={(e) => setScene((s) => ({ ...s, name: e.target.value }), { history: false })}
        />
        <button className="icon-btn" title="Ocultar panel" onClick={toggleLeft}>
          <I.sidebar />
        </button>
      </header>

      <div className="tabs">
        <button className={`tab ${leftTab === "agent" ? "on" : ""}`} onClick={() => setLeftTab("agent")}>
          Agente
        </button>
        <button className={`tab ${leftTab === "layers" ? "on" : ""}`} onClick={() => setLeftTab("layers")}>
          Capas
        </button>
        <span className="grow" />
        <Popover
          button={(t) => (
            <button className="icon-btn sm" onClick={t} title="Añadir">
              <I.plus />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="menu-title">Formas</div>
              <AddMenuItems items={SHAPE_ITEMS} onDone={close} />
              <div className="menu-title">Objetos 3D</div>
              <AddMenuItems items={OBJECT_ITEMS} onDone={close} />
              <div className="menu-title">Otros</div>
              <AddMenuItems items={[{ label: "Texto", type: "text", props: { position: [0, 1, 0] } }]} onDone={close} />
              <button className="menu-item" onClick={() => (pickImage(), close())}>
                Imagen…
              </button>
            </>
          )}
        </Popover>
        <Popover
          button={(t) => (
            <button className="icon-btn sm" onClick={t} title="Historial">
              <I.clock />
            </button>
          )}
        >
          {() => (
            <>
              <div className="menu-title">Historial</div>
              <button className="menu-item" disabled={!past.length} onClick={undo}>
                <I.undo /> Deshacer <kbd>Ctrl Z</kbd>
              </button>
              <button className="menu-item" disabled={!future.length} onClick={redo}>
                <I.redo /> Rehacer <kbd>Ctrl ⇧ Z</kbd>
              </button>
              <p className="hint">{past.length} pasos guardados</p>
            </>
          )}
        </Popover>
      </div>

      {leftTab === "agent" ? <AgentChat onOpenMcp={onOpenMcp} /> : <Layers />}
    </aside>
  );
}

function typeIcon(o: SceneObject) {
  if (o.type === "group") return <I.folder />;
  if (isLight(o.type)) return <I.light />;
  if (o.type === "text") return <I.text />;
  if (o.type === "image") return <I.image />;
  if (o.type === "plane" || o.name === "Rectángulo") return <I.square />;
  return <I.cube />;
}

function Layers() {
  const { scene, selectedId, select, setParent, updateObject, updateProps, editingStateId } = useEditor();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dropOn, setDropOn] = useState<string | null>(null);

  const children = (pid: string | null) => scene.objects.filter((o) => o.parentId === pid);

  const row = (o: SceneObject, depth: number): ReactNode => {
    const kids = children(o.id);
    const visible = (editingStateId === BASE_STATE ? o.base : { ...o.base, ...o.overrides[editingStateId] }).visible;
    return (
      <div key={o.id}>
        <div
          className={`layer ${selectedId === o.id ? "sel" : ""} ${dropOn === o.id ? "drop" : ""} ${visible ? "" : "hidden"}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          draggable
          onDragStart={(e) => e.dataTransfer.setData("text/plain", o.id)}
          onDragOver={(e) => {
            if (o.type !== "group") return;
            e.preventDefault();
            setDropOn(o.id);
          }}
          onDragLeave={() => setDropOn(null)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDropOn(null);
            const id = e.dataTransfer.getData("text/plain");
            if (id && id !== o.id) setParent(id, o.id);
          }}
          onClick={() => select(o.id)}
          onDoubleClick={() => setRenaming(o.id)}
        >
          <span
            className={`caret ${kids.length ? "" : "invisible"} ${collapsed[o.id] ? "" : "open"}`}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed({ ...collapsed, [o.id]: !collapsed[o.id] });
            }}
          >
            <I.chevronRight width={12} height={12} />
          </span>
          <span className="layer-icon">{typeIcon(o)}</span>
          {renaming === o.id ? (
            <input
              autoFocus
              defaultValue={o.name}
              onBlur={(e) => {
                updateObject(o.id, { name: e.target.value || o.name });
                setRenaming(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
          ) : (
            <span className="layer-name">{o.name}</span>
          )}
          <button
            className="layer-eye"
            title={visible ? "Ocultar" : "Mostrar"}
            onClick={(e) => {
              e.stopPropagation();
              updateProps(o.id, { visible: !visible });
            }}
          >
            {visible ? <I.eye width={14} height={14} /> : <I.eyeOff width={14} height={14} />}
          </button>
        </div>
        {!collapsed[o.id] && kids.map((k) => row(k, depth + 1))}
      </div>
    );
  };

  return (
    <div
      className="layers"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const id = e.dataTransfer.getData("text/plain");
        if (id) setParent(id, null);
      }}
      onClick={(e) => e.target === e.currentTarget && select(null)}
    >
      {children(null).map((o) => row(o, 0))}
      <p className="hint pad">Arrastra una capa sobre un grupo para meterla dentro. Doble clic para renombrar.</p>
    </div>
  );
}
