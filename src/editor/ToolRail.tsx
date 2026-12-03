import { useEffect, useRef, useState, type ReactNode } from "react";
import { sampleAgentScene } from "../core/sample";
import { emptyScene, TYPE_LABELS } from "../core/scene-utils";
import type { ObjectType, Props } from "../core/types";
import { I } from "./icons";
import { useEditor, useEditorPick } from "./store";
import { viewportApi } from "./Viewport";

type Item = { label: string; type: ObjectType; props?: Partial<Props>; name?: string };

export const SHAPE_ITEMS: Item[] = [
  { label: "Rectángulo", type: "box", name: "Rectángulo", props: { scale: [1.2, 0.8, 0.06] } },
  { label: "Elipse", type: "cylinder", name: "Elipse", props: { rotation: [90, 0, 0], scale: [1, 0.06, 1] } },
  { label: "Triángulo", type: "cone", name: "Triángulo", props: { rotation: [90, 0, 0], scale: [1, 0.06, 1] } },
  { label: "Plano", type: "plane" },
];

export const OBJECT_ITEMS: Item[] = (
  ["box", "sphere", "cylinder", "cone", "torus", "capsule", "icosahedron", "group", "pointLight", "directionalLight"] as ObjectType[]
).map((type) => ({ label: TYPE_LABELS[type], type }));

/** Abre un selector de archivos y crea un objeto imagen. */
export function pickImage() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const aspect = img.width / img.height || 1;
        useEditor
          .getState()
          .addObject("image", { image: src, name: file.name.replace(/\.[^.]+$/, "") }, {
            scale: [1.5 * aspect, 1.5, 1],
            position: [0, 1, 0],
          });
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

export function AddMenuItems({ items, onDone }: { items: Item[]; onDone: () => void }) {
  const add = useEditor((s) => s.addObject);
  return (
    <>
      {items.map((it) => (
        <button
          key={it.label}
          className="menu-item"
          onClick={() => {
            add(it.type, it.name ? { name: it.name } : undefined, it.props);
            onDone();
          }}
        >
          {it.label}
        </button>
      ))}
    </>
  );
}

function RailButton({
  icon,
  title,
  active,
  onClick,
  menu,
}: {
  icon: ReactNode;
  title: string;
  active?: boolean;
  onClick?: () => void;
  menu?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="rail-slot" ref={ref}>
      <button
        className={`rail-btn ${active || open ? "active" : ""}`}
        title={title}
        onClick={() => (menu ? setOpen(!open) : onClick?.())}
      >
        {icon}
      </button>
      {open && menu && (
        <div className="menu rail-menu">
          <div className="menu-title">{title}</div>
          {menu(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function ToolRail() {
  const { tool, setTool, playing, setPlaying } = useEditorPick("tool", "setTool", "playing", "setPlaying");
  const [flash, setFlash] = useState("");

  const saveFrame = () => {
    const rt = viewportApi.runtime;
    const orbit = viewportApi.orbit;
    if (!rt || !orbit) return;
    const p = rt.camera.position;
    const t = orbit.target;
    const r = (v: number) => Math.round(v * 100) / 100;
    useEditor.getState().setScene((s) => ({
      ...s,
      camera: { position: [r(p.x), r(p.y), r(p.z)], target: [r(t.x), r(t.y), r(t.z)], fov: rt.camera.fov },
    }));
    setFlash("Encuadre guardado: el reproductor usará esta vista");
    setTimeout(() => setFlash(""), 2200);
  };

  return (
    <div className="rail">
      <RailButton icon={<I.cursor />} title="Seleccionar (V)" active={tool === "select" && !playing} onClick={() => setTool("select")} />
      <RailButton icon={<I.frame />} title="Encuadre: guardar la vista actual como cámara" onClick={saveFrame} />
      <RailButton
        icon={<I.square />}
        title="Formas"
        menu={(close) => <AddMenuItems items={SHAPE_ITEMS} onDone={close} />}
      />
      <RailButton
        icon={<I.cube />}
        title="Objetos 3D"
        menu={(close) => <AddMenuItems items={OBJECT_ITEMS} onDone={close} />}
      />
      <RailButton
        icon={<I.text />}
        title="Texto (T)"
        onClick={() => useEditor.getState().addObject("text", undefined, { position: [0, 1, 0] })}
      />
      <RailButton
        icon={<I.tag />}
        title="Biblioteca"
        menu={(close) => (
          <>
            <button
              className="menu-item"
              onClick={() => {
                useEditor.getState().newScene(sampleAgentScene());
                close();
              }}
            >
              Agente animado (ejemplo)
            </button>
            <button
              className="menu-item"
              onClick={() => {
                useEditor.getState().newScene(emptyScene());
                close();
              }}
            >
              Escena vacía
            </button>
          </>
        )}
      />
      <RailButton icon={<I.image />} title="Imagen" onClick={pickImage} />
      <RailButton
        icon={<I.comment />}
        title="Comentarios (C)"
        active={tool === "comment"}
        onClick={() => setTool(tool === "comment" ? "select" : "comment")}
      />
      <div className="rail-sep" />
      <RailButton
        icon={playing ? <I.stop /> : <I.play />}
        title={playing ? "Volver a editar" : "Reproducir"}
        active={playing}
        onClick={() => setPlaying(!playing)}
      />
      {flash && <div className="toast">{flash}</div>}
    </div>
  );
}
