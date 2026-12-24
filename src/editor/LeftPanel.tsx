import { useEffect, useRef, useState, type ReactNode } from "react";
import { AgentChat } from "../ai/AgentChat";
import { sampleAgentScene } from "../core/sample";
import { descendants, emptyScene, isLight, normalizeScene, resolveProps } from "../core/scene-utils";
import { BASE_STATE, type SceneObject, type Vec3 } from "../core/types";
import { I } from "./icons";
import * as THREE from "three";
import { openFilePicker } from "./layout";
import { useEditor, useEditorPick } from "./store";
import { viewportApi } from "./Viewport";
import { AddMenuItems, OBJECT_ITEMS, SHAPE_ITEMS, pickImage } from "./ToolRail";

/**
 * Mete un objeto en otro grupo (o en la raíz) sin que se mueva en pantalla:
 * recalcula su posición, rotación y escala respecto al nuevo padre.
 */
export function reparentKeepingPlace(id: string, parentId: string | null) {
  const st = useEditor.getState();
  const rt = viewportApi.runtime;
  const obj = st.scene.objects.find((o) => o.id === id);
  if (!obj || obj.parentId === parentId) return;
  const node = rt?.getObject3D(id);
  const parentNode = parentId ? rt?.getObject3D(parentId) : undefined;
  if (!rt || !node || st.editingStateId !== BASE_STATE || st.playing) {
    st.setParent(id, parentId);
    return;
  }
  // Matrices de Base (las que se están viendo al editar en Base).
  node.updateWorldMatrix(true, false);
  const world = node.matrixWorld.clone();
  const parentWorld = parentNode ? (parentNode.updateWorldMatrix(true, false), parentNode.matrixWorld.clone()) : new THREE.Matrix4();
  const local = parentWorld.invert().multiply(world);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  local.decompose(pos, quat, scl);
  const e = new THREE.Euler().setFromQuaternion(quat);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const D = 180 / Math.PI;
  const light = isLight(obj.type);
  const base = resolveProps(obj, BASE_STATE);
  st.checkpoint();
  st.setScene(
    (s) => ({
      ...s,
      objects: s.objects.map((o) =>
        o.id !== id
          ? o
          : {
              ...o,
              parentId,
              base: {
                ...base,
                position: [r(pos.x), r(pos.y), r(pos.z)] as Vec3,
                rotation: [r(e.x * D), r(e.y * D), r(e.z * D)] as Vec3,
                scale: light ? base.scale : ([r(scl.x), r(scl.y), r(scl.z)] as Vec3),
              },
            },
      ),
    }),
    { history: false },
  );
}

export async function downloadScene() {
  const s = useEditor.getState().scene;
  const json = JSON.stringify(s, null, 2);
  const filename = `${s.name.replace(/[^\w-]+/g, "-").toLowerCase() || "escena"}.foundly.json`;
  // Dentro de claude.ai las descargas pasan por el visor (pide confirmación).
  const host = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
  if (typeof host?.use === "function") {
    const dl = (await host.use("downloads").catch(() => null)) as {
      save: (r: { filename: string; data: string }) => Promise<unknown>;
    } | null;
    if (dl) {
      try {
        await dl.save({ filename, data: json });
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code !== "declined") useEditor.setState({ saveError: "No se pudo descargar aquí. Usa Compartir → Copiar escena." });
      }
      return;
    }
  }
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function openSceneFile() {
  openFilePicker(".json,application/json", false, async ([f]) => {
    try {
      useEditor.getState().newScene(normalizeScene(JSON.parse(await f.text())));
    } catch (e) {
      alert(e instanceof Error ? e.message : "No se pudo abrir el archivo.");
    }
  });
}

function Popover({ button, children, className = "" }: { button: (toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", h);
    return () => window.removeEventListener("pointerdown", h);
  }, [open]);
  return (
    <div className="pop" ref={ref}>
      {button(() => setOpen(!open))}
      {open && <div className={`menu ${className}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** Asa de las hojas en móvil: toca para hacerla más alta o más baja. */
export function SheetHandle() {
  const toggle = useEditor((s) => s.toggleSheetFull);
  return (
    <button className="sheet-handle" onClick={toggle} title="Más grande / más pequeño">
      <span />
    </button>
  );
}

export function LeftPanel({ onOpenMcp, compact }: { onOpenMcp: () => void; compact: boolean }) {
  const { saveError, scene, setScene, leftTab, setLeftTab, toggleLeft, leftCollapsed, past, future, undo, redo, setSheet } = useEditorPick("saveError", "scene", "setScene", "leftTab", "setLeftTab", "toggleLeft", "leftCollapsed", "past", "future", "undo", "redo", "setSheet");

  // El panel plegado se oculta, pero no se desmonta: así no se pierde la conversación con la IA.
  const collapsed = leftCollapsed && !compact;

  return (
    <>
    {collapsed && (
      <div className="left collapsed">
        <button className="icon-btn" title="Mostrar panel" onClick={toggleLeft}>
          <I.sidebar />
        </button>
      </div>
    )}
    <aside className="left" hidden={collapsed}>
      {compact && <SheetHandle />}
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
        {compact ? (
          <button className="icon-btn" title="Cerrar" onClick={() => setSheet(null)}>
            <I.x />
          </button>
        ) : (
          <button className="icon-btn" title="Ocultar panel" onClick={toggleLeft}>
            <I.sidebar />
          </button>
        )}
      </header>

      {saveError && <div className="save-error">{saveError}</div>}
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

      {/* El chat sigue montado al ir a Capas para no perder la conversación. */}
      <AgentChat onOpenMcp={onOpenMcp} hidden={leftTab !== "agent"} />
      {leftTab === "layers" && <Layers />}
    </aside>
    </>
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
  const { scene, selectedId, select, updateObject, updateProps, editingStateId } = useEditorPick("scene", "selectedId", "select", "updateObject", "updateProps", "editingStateId");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dropOn, setDropOn] = useState<string | null>(null);

  const ids = new Set(scene.objects.map((o) => o.id));
  // Raíz = sin padre o con un padre que ya no existe (así nunca se pierde una capa).
  const children = (pid: string | null) =>
    scene.objects.filter((o) => (pid === null ? !o.parentId || !ids.has(o.parentId) : o.parentId === pid));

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
            if (o.type !== "group") return; // solo los grupos aceptan capas
            e.preventDefault();
            e.stopPropagation();
            setDropOn(null);
            const id = e.dataTransfer.getData("text/plain");
            if (id && id !== o.id && !descendants(scene, id).includes(o.id)) reparentKeepingPlace(id, o.id);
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
              onKeyUp={(e) => e.key === "Escape" && setRenaming(null)}
              onBlur={(e) => {
                if (e.target.value && e.target.value !== o.name) updateObject(o.id, { name: e.target.value });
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
        // Solo al soltar en el hueco vacío de la lista: sacar a la raíz.
        if ((e.target as HTMLElement).closest(".layer")) return;
        const id = e.dataTransfer.getData("text/plain");
        if (id) reparentKeepingPlace(id, null);
      }}
      onClick={(e) => e.target === e.currentTarget && select(null)}
    >
      {children(null).map((o) => row(o, 0))}
      <p className="hint pad hint-mouse">Arrastra una capa sobre un grupo para meterla dentro. Doble clic para renombrar.</p>
      <p className="hint pad hint-touch">Toca una capa para elegirla. En Ajustes puedes renombrarla o meterla en un grupo.</p>
    </div>
  );
}
