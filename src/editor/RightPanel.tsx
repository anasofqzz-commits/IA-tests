import { useEffect, useRef, useState, type ReactNode } from "react";
import { EASING_LABELS } from "../core/easing";
import { PATTERN_LABELS, SHADING_LABELS } from "../core/materials";
import { descendants, isLight, resolveProps, styleOf, TYPE_LABELS, uid } from "../core/scene-utils";
import { MaterialGallery } from "./MaterialGallery";
import {
  BASE_STATE,
  EASINGS,
  EVENT_TRIGGERS,
  LOOP_ANIMS,
  PATTERNS,
  SHADINGS,
  type MaterialStyle,
  type Pattern,
  type Shading,
  type Easing,
  type EventTrigger,
  type LoopAnimType,
  type Props,
  type SceneObject,
  type Vec3,
} from "../core/types";
import { I } from "./icons";
import { selectedObject, useEditor, useEditorPick } from "./store";
import { viewportApi } from "./Viewport";
import { reparentKeepingPlace, SheetHandle } from "./LeftPanel";

const TRIGGER_LABELS: Record<EventTrigger, string> = {
  start: "Al empezar",
  click: "Al hacer clic / tocar",
  mouseEnter: "Al pasar el ratón",
  mouseLeave: "Al quitar el ratón",
};
const ANIM_LABELS: Record<LoopAnimType, string> = {
  none: "Ninguna",
  float: "Flotar",
  spin: "Girar",
  pulse: "Latir",
  wobble: "Balancear",
  blink: "Parpadear",
  talk: "Hablar (boca)",
};

// ---------- Controles ----------

/** Número con arrastre en la etiqueta, como en los editores de diseño. */
function Num({
  value,
  onChange,
  step = 0.1,
  label,
  min,
  max,
}: {
  value: number;
  onChange: (v: number, live?: boolean) => void;
  step?: number;
  label?: string;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(Math.round(value * 1000) / 1000));
  }, [value]);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));

  const scrub = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const start = value;
    // Un solo paso de deshacer por arrastre; los cambios intermedios van con live=true.
    useEditor.getState().checkpoint();
    const move = (ev: PointerEvent) => {
      const v = clamp(start + Math.round((ev.clientX - startX) / 2) * step);
      onChange(Math.round(v * 1000) / 1000, true);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="num">
      {label && (
        <span className="num-label" onPointerDown={scrub}>
          {label}
        </span>
      )}
      <input
        value={text}
        onFocus={() => (focused.current = true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          focused.current = false;
          const v = parseFloat(text.replace(",", "."));
          if (isFinite(v) && clamp(v) !== value) onChange(clamp(v));
          setText(String(Math.round((isFinite(v) ? clamp(v) : value) * 1000) / 1000));
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </div>
  );
}

function Color({ value, onChange }: { value: string; onChange: (v: string, live?: boolean) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value.replace("#", "").toUpperCase()), [value]);
  return (
    <div className="color">
      <label className="swatch" style={{ background: value }} onPointerDown={() => useEditor.getState().checkpoint()}>
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value, true)} />
      </label>
      <input
        className="hex"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (/^[0-9a-f]{6}$/i.test(text) ? onChange(`#${text.toLowerCase()}`) : setText(value.replace("#", "").toUpperCase()))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </div>
  );
}

function Row({ label, children, overridden, onReset }: { label: string; children: ReactNode; overridden?: boolean; onReset?: () => void }) {
  return (
    <div className="row">
      <span className={`row-label ${overridden ? "overridden" : ""}`} title={overridden ? "Cambiado en este estado. Clic para volver al valor de Base." : undefined} onClick={overridden ? onReset : undefined}>
        {label}
      </span>
      <div className="row-body">{children}</div>
    </div>
  );
}

/** Biblioteca de materiales, estilo de render y patrón de un objeto. */
function MaterialStyleRows({
  obj,
  p,
  isOv,
  reset,
  set,
}: {
  obj: SceneObject;
  p: Props;
  isOv: (k: keyof Props) => boolean;
  reset: (k: keyof Props) => () => void;
  set: (props: Partial<Props>, live?: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const style = styleOf(obj);
  const flat = obj.type === "text" || obj.type === "image";
  const setStyle = (patch: Partial<MaterialStyle>) => useEditor.getState().updateObject(obj.id, { material: { ...style, ...patch } });
  return (
    <>
      {!flat && (
        <>
          <button className="btn ghost mat-open" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <I.sparkle /> {open ? "Cerrar biblioteca" : "Biblioteca de materiales"}
          </button>
          {open && <MaterialGallery onPick={(id) => useEditor.getState().applyMaterial(obj.id, id)} />}
        </>
      )}
      <Row label="Estilo">
        <select value={style.shading} onChange={(e) => setStyle({ shading: e.target.value as Shading })}>
          {(flat ? (["standard", "unlit"] as const) : SHADINGS).map((k) => (
            <option key={k} value={k}>
              {SHADING_LABELS[k]}
            </option>
          ))}
        </select>
      </Row>
      {!flat && style.shading !== "normal" && (
        <>
          <Row label="Patrón">
            <select value={style.pattern} onChange={(e) => setStyle({ pattern: e.target.value as Pattern })}>
              {PATTERNS.map((k) => (
                <option key={k} value={k}>
                  {PATTERN_LABELS[k]}
                </option>
              ))}
            </select>
          </Row>
          {style.pattern !== "none" && (
            <>
              <Row label="Color 2" overridden={isOv("color2")} onReset={reset("color2")}>
                <Color value={p.color2} onChange={(color2, l) => set({ color2 }, l)} />
              </Row>
              {style.pattern !== "gradient" && style.pattern !== "radial" && (
                <Row label="Repetir" overridden={isOv("patternScale")} onReset={reset("patternScale")}>
                  <Num value={p.patternScale} step={0.5} min={0.1} onChange={(patternScale, l) => set({ patternScale }, l)} />
                </Row>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="section">
      <header onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <span className="grow" />
        {right}
        <span className={`caret ${open ? "open" : ""}`}>
          <I.chevronRight width={14} height={14} />
        </span>
      </header>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}

// ---------- Panel ----------

export function RightPanel({ onShare, onExport, compact }: { onShare: () => void; onExport: () => void; compact: boolean }) {
  const obj = useEditor(selectedObject);
  const zoom = useEditor((s) => s.zoom);
  const setSheet = useEditor((s) => s.setSheet);
  return (
    <aside className="right">
      {compact && <SheetHandle />}
      <header className="right-head">
        {compact ? (
          <button className="icon-btn" title="Cerrar" onClick={() => setSheet(null)}>
            <I.x />
          </button>
        ) : (
          <span className="avatar">A</span>
        )}
        <span className="grow" />
        <select
          className="zoom"
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (v === "fit") viewportApi.frameSelection?.();
            else viewportApi.setZoom?.(Number(v));
          }}
        >
          <option value="" hidden>
            {zoom}%
          </option>
          <option value="50">50%</option>
          <option value="100">100%</option>
          <option value="200">200%</option>
          <option value="fit">Ajustar a la selección</option>
        </select>
        <button className="btn ghost" onClick={onShare}>
          Compartir
        </button>
        <button className="btn ghost" onClick={onExport}>
          Exportar
        </button>
      </header>
      <div className="right-body">
        <StatesBar />
        {obj ? <Inspector obj={obj} /> : <PagePanel />}
      </div>
    </aside>
  );
}

function StatesBar() {
  const { scene, editingStateId, setEditingState, addState, playing } = useEditorPick("scene", "editingStateId", "setEditingState", "addState", "playing");
  return (
    <section className="section states">
      <header>
        <span>Estados</span>
        <span className="grow" />
        <button className="icon-btn sm" title="Nuevo estado" onClick={() => addState()}>
          <I.plus />
        </button>
      </header>
      <div className="state-chips">
        {[{ id: BASE_STATE, name: "Base" }, ...scene.states].map((s) => (
          <button key={s.id} className={`state-chip ${editingStateId === s.id ? "on" : ""}`} onClick={() => setEditingState(s.id)}>
            {s.name}
          </button>
        ))}
      </div>
      {editingStateId !== BASE_STATE && (
        <p className="hint">
          {playing
            ? "Reproduciendo: pulsa un estado para ver su transición."
            : "Lo que cambies ahora se guarda solo en este estado. Las etiquetas en morado están cambiadas (clic para restaurar)."}
        </p>
      )}
    </section>
  );
}

function PagePanel() {
  const { scene, setScene, editingStateId, setEditingState } = useEditorPick("scene", "setScene", "editingStateId", "setEditingState");
  const [snapOpen, setSnapOpen] = useState(false);
  const set = (patch: Partial<typeof scene>, live?: boolean) => setScene((s) => ({ ...s, ...patch }), { history: !live });
  const editing = scene.states.find((s) => s.id === editingStateId);

  return (
    <>
      <Section title="Página">
        <Row label="Color de fondo">
          <Color value={scene.background} onChange={(background, l) => set({ background }, l)} />
        </Row>
        <Row label="Perfil">
          <select value={scene.colorProfile} onChange={(e) => set({ colorProfile: e.target.value as "sRGB" | "Linear" })}>
            <option value="sRGB">sRGB</option>
            <option value="Linear">Lineal</option>
          </select>
        </Row>
      </Section>
      <section className="section">
        <header onClick={() => setSnapOpen(!snapOpen)}>
          <span>Ajustar a</span>
          <span className="grow" />
          <span className={`caret ${snapOpen ? "open" : ""}`}>
            <I.chevronRight width={14} height={14} />
          </span>
        </header>
        {snapOpen && (
          <div className="section-body">
            <Row label="Cuadrícula">
              <select value={scene.snap} onChange={(e) => set({ snap: Number(e.target.value) })}>
                <option value={0}>Sin ajuste</option>
                <option value={0.05}>5 cm</option>
                <option value={0.1}>10 cm</option>
                <option value={0.25}>25 cm</option>
                <option value={0.5}>50 cm</option>
                <option value={1}>1 m</option>
              </select>
            </Row>
          </div>
        )}
      </section>
      <Section title="Luz y entorno">
        <Row label="Ambiente">
          <Num value={scene.ambient} step={0.05} min={0} onChange={(ambient, l) => set({ ambient }, l)} />
        </Row>
        <Row label="Reflejos">
          <input type="checkbox" checked={scene.environment} onChange={(e) => set({ environment: e.target.checked })} />
        </Row>
        <Row label="Sombras">
          <input type="checkbox" checked={scene.shadows} onChange={(e) => set({ shadows: e.target.checked })} />
        </Row>
      </Section>
      <Section title="Animación">
        <Row label="Estado inicial">
          <select value={scene.startStateId} onChange={(e) => set({ startStateId: e.target.value })}>
            <option value={BASE_STATE}>Base</option>
            {scene.states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Row>
        {editing ? (
          <>
            <Row label="Nombre">
              <input
                value={editing.name}
                onFocus={() => useEditor.getState().checkpoint()}
                onBlur={() => {
                  // El reproductor busca los estados por nombre: no pueden quedar vacíos ni repetidos.
                  const fixName = (s: typeof scene) => {
                    const others = new Set(s.states.filter((x) => x.id !== editing.id).map((x) => x.name.trim().toLowerCase()));
                    let name = editing.name.trim() || "Estado";
                    if (name.toLowerCase() === "base") name = "Base 2";
                    let n = 2;
                    const root = name;
                    while (others.has(name.toLowerCase())) name = `${root} ${n++}`;
                    return name;
                  };
                  const name = fixName(scene);
                  if (name !== editing.name)
                    setScene((s) => ({ ...s, states: s.states.map((x) => (x.id === editing.id ? { ...x, name } : x)) }), { history: false });
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                onChange={(e) =>
                  setScene((s) => ({ ...s, states: s.states.map((x) => (x.id === editing.id ? { ...x, name: e.target.value } : x)) }), {
                    history: false,
                  })
                }
              />
            </Row>
            <Row label="Duración (s)">
              <Num
                value={editing.duration}
                step={0.05}
                min={0}
                onChange={(duration, l) =>
                  setScene((s) => ({ ...s, states: s.states.map((x) => (x.id === editing.id ? { ...x, duration } : x)) }), { history: !l })
                }
              />
            </Row>
            <Row label="Curva">
              <select
                value={editing.easing}
                onChange={(e) =>
                  setScene((s) => ({
                    ...s,
                    states: s.states.map((x) => (x.id === editing.id ? { ...x, easing: e.target.value as Easing } : x)),
                  }))
                }
              >
                {EASINGS.map((e) => (
                  <option key={e} value={e}>
                    {EASING_LABELS[e]}
                  </option>
                ))}
              </select>
            </Row>
            <button
              className="btn danger"
              onClick={() => {
                setScene((s) => ({
                  ...s,
                  states: s.states.filter((x) => x.id !== editing.id),
                  startStateId: s.startStateId === editing.id ? BASE_STATE : s.startStateId,
                  objects: s.objects.map((o) => {
                    const overrides = { ...o.overrides };
                    delete overrides[editing.id];
                    return { ...o, overrides, events: o.events.filter((ev) => ev.stateId !== editing.id) };
                  }),
                }));
                setEditingState(BASE_STATE);
              }}
            >
              Borrar estado “{editing.name}”
            </button>
          </>
        ) : (
          <p className="hint">Selecciona un estado arriba para cambiar su duración y curva.</p>
        )}
      </Section>
    </>
  );
}

function Inspector({ obj }: { obj: SceneObject }) {
  const { scene, editingStateId, updateProps, updateObject, resetOverride, deleteObject, duplicateObject } = useEditorPick("scene", "editingStateId", "updateProps", "updateObject", "resetOverride", "deleteObject", "duplicateObject");
  const p = resolveProps(obj, editingStateId);
  const ov = editingStateId === BASE_STATE ? {} : (obj.overrides[editingStateId] ?? {});
  const isOv = (k: keyof Props) => k in ov;
  const reset = (k: keyof Props) => () => resetOverride(obj.id, k);
  const set = (props: Partial<Props>, live?: boolean) => updateProps(obj.id, props, { history: !live });
  const light = isLight(obj.type);
  const mesh = !light && obj.type !== "group";

  const vec = (key: "position" | "rotation" | "scale", step: number) => {
    const v = p[key];
    const upd = (i: number) => (n: number, live?: boolean) => {
      const next = [...v] as Vec3;
      next[i] = n;
      set({ [key]: next }, live);
    };
    return (
      <div className="vec">
        {(["X", "Y", "Z"] as const).map((axis, i) => (
          <Num key={axis} label={axis} value={v[i]} step={step} onChange={upd(i)} />
        ))}
      </div>
    );
  };

  return (
    <>
      <section className="section">
        <div className="obj-head">
          <input className="obj-name" value={obj.name} onChange={(e) => updateObject(obj.id, { name: e.target.value }, { history: false })} onFocus={() => useEditor.getState().checkpoint()} />
          <span className="obj-type">{TYPE_LABELS[obj.type]}</span>
          <button className="icon-btn sm" title="Duplicar (Ctrl D)" onClick={() => duplicateObject(obj.id)}>
            <I.copy />
          </button>
          <button className="icon-btn sm" title="Borrar (Supr)" onClick={() => deleteObject(obj.id)}>
            <I.trash />
          </button>
        </div>
      </section>

      <Section title="Transformación">
        <Row label="Posición" overridden={isOv("position")} onReset={reset("position")}>
          {vec("position", 0.02)}
        </Row>
        <Row label="Rotación" overridden={isOv("rotation")} onReset={reset("rotation")}>
          {vec("rotation", 1)}
        </Row>
        {!light && (
          <Row label="Escala" overridden={isOv("scale")} onReset={reset("scale")}>
            {vec("scale", 0.02)}
          </Row>
        )}
        <Row label="Dentro de">
          <select
            value={obj.parentId ?? ""}
            onChange={(e) => reparentKeepingPlace(obj.id, e.target.value || null)}
          >
            <option value="">— Escena (sin grupo)</option>
            {scene.objects
              .filter((g) => g.type === "group" && g.id !== obj.id && !descendants(scene, obj.id).includes(g.id))
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
          </select>
        </Row>
        <Row label="Visible" overridden={isOv("visible")} onReset={reset("visible")}>
          <input type="checkbox" checked={p.visible} onChange={(e) => set({ visible: e.target.checked })} />
        </Row>
      </Section>

      {obj.type === "text" && (
        <Section title="Texto">
          <textarea
            className="text-content"
            value={obj.text ?? ""}
            onFocus={() => useEditor.getState().checkpoint()}
            onChange={(e) => updateObject(obj.id, { text: e.target.value }, { history: false })}
          />
        </Section>
      )}

      {(mesh || light) && (
        <Section title={light ? "Luz" : "Material"}>
          {mesh && <MaterialStyleRows obj={obj} p={p} isOv={isOv} reset={reset} set={set} />}
          <Row label="Color" overridden={isOv("color")} onReset={reset("color")}>
            <Color value={p.color} onChange={(color, l) => set({ color }, l)} />
          </Row>
          {light ? (
            <Row label="Intensidad" overridden={isOv("intensity")} onReset={reset("intensity")}>
              <Num value={p.intensity} step={0.2} min={0} onChange={(intensity, l) => set({ intensity }, l)} />
            </Row>
          ) : (
            <>
              <Row label="Opacidad" overridden={isOv("opacity")} onReset={reset("opacity")}>
                <Num value={p.opacity} step={0.01} min={0} max={1} onChange={(opacity, l) => set({ opacity }, l)} />
              </Row>
              <Row label="Rugosidad" overridden={isOv("roughness")} onReset={reset("roughness")}>
                <Num value={p.roughness} step={0.01} min={0} max={1} onChange={(roughness, l) => set({ roughness }, l)} />
              </Row>
              <Row label="Metal" overridden={isOv("metalness")} onReset={reset("metalness")}>
                <Num value={p.metalness} step={0.01} min={0} max={1} onChange={(metalness, l) => set({ metalness }, l)} />
              </Row>
              <Row label="Brillo" overridden={isOv("emissive") || isOv("emissiveIntensity")} onReset={() => (resetOverride(obj.id, "emissive"), resetOverride(obj.id, "emissiveIntensity"))}>
                <Color value={p.emissive} onChange={(emissive, l) => set({ emissive }, l)} />
                <Num value={p.emissiveIntensity} step={0.05} min={0} onChange={(emissiveIntensity, l) => set({ emissiveIntensity }, l)} />
              </Row>
              {obj.type !== "text" && obj.type !== "image" && (
                <>
                  <Row label="Cristal" overridden={isOv("transmission")} onReset={reset("transmission")}>
                    <Num value={p.transmission} step={0.01} min={0} max={1} onChange={(transmission, l) => set({ transmission }, l)} />
                  </Row>
                  {p.transmission > 0 && (
                    <>
                      <Row label="Grosor" overridden={isOv("thickness")} onReset={reset("thickness")}>
                        <Num value={p.thickness} step={0.05} min={0} onChange={(thickness, l) => set({ thickness }, l)} />
                      </Row>
                      <Row label="Refracción" overridden={isOv("ior")} onReset={reset("ior")}>
                        <Num value={p.ior} step={0.01} min={1} max={2.33} onChange={(ior, l) => set({ ior }, l)} />
                      </Row>
                    </>
                  )}
                  <Row label="Nacarado" overridden={isOv("iridescence")} onReset={reset("iridescence")}>
                    <Num value={p.iridescence} step={0.01} min={0} max={1} onChange={(iridescence, l) => set({ iridescence }, l)} />
                  </Row>
                  <Row label="Barniz" overridden={isOv("clearcoat")} onReset={reset("clearcoat")}>
                    <Num value={p.clearcoat} step={0.01} min={0} max={1} onChange={(clearcoat, l) => set({ clearcoat }, l)} />
                  </Row>
                  <Row label="Terciopelo" overridden={isOv("sheen") || isOv("sheenColor")} onReset={() => (resetOverride(obj.id, "sheen"), resetOverride(obj.id, "sheenColor"))}>
                    <Color value={p.sheenColor} onChange={(sheenColor, l) => set({ sheenColor }, l)} />
                    <Num value={p.sheen} step={0.01} min={0} max={1} onChange={(sheen, l) => set({ sheen }, l)} />
                  </Row>
                  {p.transmission > 0 && (
                    <p className="hint">Cristal + rugosidad alta = esmerilado: lo que pongas dentro se verá difuminado. Refracción: 1.33 agua, 1.5 vidrio, 2.4 diamante.</p>
                  )}
                </>
              )}
            </>
          )}
        </Section>
      )}

      <Section title="Animación en bucle">
        <Row label="Tipo" overridden={isOv("anim")} onReset={reset("anim")}>
          <select value={p.anim.type} onChange={(e) => set({ anim: { ...p.anim, type: e.target.value as LoopAnimType } })}>
            {LOOP_ANIMS.map((a) => (
              <option key={a} value={a}>
                {ANIM_LABELS[a]}
              </option>
            ))}
          </select>
        </Row>
        {p.anim.type !== "none" && (
          <>
            <Row label="Cantidad">
              <Num value={p.anim.amount} step={0.01} onChange={(amount, l) => set({ anim: { ...p.anim, amount } }, l)} />
            </Row>
            <Row label="Velocidad">
              <Num value={p.anim.speed} step={0.05} min={0} onChange={(speed, l) => set({ anim: { ...p.anim, speed } }, l)} />
            </Row>
            <p className="hint">Se ve al pulsar ▶ Reproducir.</p>
          </>
        )}
      </Section>

      <Section
        title="Eventos"
        right={
          <button
            className="icon-btn sm"
            title="Añadir evento"
            onClick={(e) => {
              e.stopPropagation();
              updateObject(obj.id, {
                events: [...obj.events, { id: uid("e"), trigger: "click", stateId: scene.states[0]?.id ?? BASE_STATE }],
              });
            }}
          >
            <I.plus />
          </button>
        }
      >
        {obj.events.length === 0 && <p className="hint">Sin eventos. Con + puedes hacer que un clic o el ratón cambien de estado.</p>}
        {obj.events.map((ev) => (
          <div className="event" key={ev.id}>
            <select
              value={ev.trigger}
              onChange={(e) =>
                updateObject(obj.id, { events: obj.events.map((x) => (x.id === ev.id ? { ...x, trigger: e.target.value as EventTrigger } : x)) })
              }
            >
              {EVENT_TRIGGERS.map((t) => (
                <option key={t} value={t}>
                  {TRIGGER_LABELS[t]}
                </option>
              ))}
            </select>
            <span>→</span>
            <select
              value={ev.stateId}
              onChange={(e) => updateObject(obj.id, { events: obj.events.map((x) => (x.id === ev.id ? { ...x, stateId: e.target.value } : x)) })}
            >
              <option value={BASE_STATE}>Base</option>
              {scene.states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button className="icon-btn sm" onClick={() => updateObject(obj.id, { events: obj.events.filter((x) => x.id !== ev.id) })}>
              <I.x />
            </button>
          </div>
        ))}
      </Section>
    </>
  );
}
