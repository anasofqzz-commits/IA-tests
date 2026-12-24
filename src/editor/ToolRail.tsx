import { useEffect, useRef, useState, type ReactNode } from "react";
import { bubbleAgentScene, materialShowcaseScene, sampleAgentScene } from "../core/sample";
import { readAttachment } from "../ai/attachments";
import { emptyScene, TYPE_LABELS } from "../core/scene-utils";
import type { ObjectType, Props, Scene } from "../core/types";
import { I } from "./icons";
import { openFilePicker } from "./layout";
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

/**
 * Abre un selector de archivos y crea un objeto imagen. Las fotos grandes del móvil
 * se reducen: una de 12 MP llenaría el guardado del navegador y haría ir lento el editor.
 */
export function pickImage() {
  openFilePicker("image/*", false, async ([file]) => {
    try {
      // Los SVG se reducen solos: se rasterizan con su propio tamaño.
      const a =
        file.type === "image/svg+xml" ? await svgAsImage(file) : await readAttachment(file, 0);
      if (a.kind !== "image") throw new Error("Ese archivo no es una imagen.");
      const aspect = (a.width ?? 1) / (a.height ?? 1) || 1;
      useEditor.getState().addObject("image", { image: a.dataUrl, name: file.name.replace(/\.[^.]+$/, "") || "Imagen" }, {
        scale: [+(1.5 * aspect).toFixed(3), 1.5, 1],
        position: [0, 1, 0],
      });
    } catch (e) {
      useEditor.setState({ saveError: e instanceof Error ? e.message : "No se pudo abrir la imagen." });
    }
  });
}

async function svgAsImage(file: File) {
  const dataUrl = await new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => fail(new Error("No se pudo leer el SVG."));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error("No se pudo leer el SVG."));
    i.src = dataUrl;
  });
  return { kind: "image" as const, dataUrl, width: img.naturalWidth || 1, height: img.naturalHeight || 1 };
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
    const h = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", h);
    return () => window.removeEventListener("pointerdown", h);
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

/** Carga una escena de ejemplo y la encuadra como su cámara. */
function loadExample(scene: Scene) {
  useEditor.getState().newScene(scene);
  // El editor mira desde la cámara de la escena (la que se ve al reproducir).
  const { runtime, orbit } = viewportApi;
  if (runtime && orbit && scene.objects.some((o) => o.type !== "plane" && !o.type.endsWith("Light"))) {
    runtime.camera.position.set(...scene.camera.position);
    orbit.target.set(...scene.camera.target);
    orbit.update();
  }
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
                loadExample(sampleAgentScene());
                close();
              }}
            >
              Agente animado (ejemplo)
            </button>
            <button
              className="menu-item"
              onClick={() => {
                loadExample(bubbleAgentScene());
                close();
              }}
            >
              Agente burbuja de cristal (ejemplo)
            </button>
            <button
              className="menu-item"
              onClick={() => {
                loadExample(materialShowcaseScene());
                close();
              }}
            >
              Muestrario de materiales
            </button>
            <button
              className="menu-item"
              onClick={() => {
                loadExample(emptyScene());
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
