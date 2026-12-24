import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { findPreset, presetProps } from "../core/materials";
import { sampleAgentScene } from "../core/sample";
import { createObject, descendants, fixHierarchy, normalizeScene, uid } from "../core/scene-utils";
import { BASE_STATE, type ObjectType, type Props, type Scene, type SceneObject } from "../core/types";

export type Tool = "select" | "frame" | "shape" | "object" | "text" | "image" | "comment";
export type GizmoMode = "translate" | "rotate" | "scale";
export type LeftTab = "agent" | "layers";
/** En móvil y tablet los paneles se abren como hojas por encima del 3D. */
export type Sheet = "left" | "right" | null;

const STORAGE_KEY = "foundly-studio:scene";
const HISTORY_LIMIT = 100;

function loadInitial(): Scene {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeScene(JSON.parse(raw));
  } catch {
    /* escena guardada rota: empezamos con el ejemplo */
  }
  return sampleAgentScene();
}

interface EditorState {
  scene: Scene;
  selectedId: string | null;
  /** Estado en el que se están editando las propiedades ("base" o id de estado). */
  editingStateId: string;
  playing: boolean;
  tool: Tool;
  gizmo: GizmoMode;
  leftTab: LeftTab;
  leftCollapsed: boolean;
  sheet: Sheet;
  sheetFull: boolean;
  zoom: number;
  past: Scene[];
  future: Scene[];
  /** Mensaje si el autoguardado falla (p. ej. imágenes demasiado grandes). */
  saveError: string;

  /** Cambia la escena. Con history=false no crea un paso de deshacer (p. ej. mientras arrastras). */
  setScene: (next: Scene | ((s: Scene) => Scene), opts?: { history?: boolean }) => void;
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;

  select: (id: string | null) => void;
  setTool: (t: Tool) => void;
  setGizmo: (g: GizmoMode) => void;
  setLeftTab: (t: LeftTab) => void;
  toggleLeft: () => void;
  setSheet: (s: Sheet) => void;
  toggleSheetFull: () => void;
  setPlaying: (p: boolean) => void;
  setEditingState: (id: string) => void;
  setZoom: (z: number) => void;

  addObject: (type: ObjectType, extra?: Partial<SceneObject>, props?: Partial<Props>) => string;
  updateObject: (id: string, patch: Partial<Omit<SceneObject, "base">>, opts?: { history?: boolean }) => void;
  /** Cambia propiedades en el estado que se está editando. */
  updateProps: (id: string, props: Partial<Props>, opts?: { history?: boolean }) => void;
  resetOverride: (id: string, key: keyof Props) => void;
  /** Aplica un material de la biblioteca (un solo paso de deshacer). */
  applyMaterial: (id: string, presetId: string) => void;
  deleteObject: (id: string) => void;
  duplicateObject: (id: string) => void;
  setParent: (id: string, parentId: string | null) => void;
  addState: (name?: string) => string;
  newScene: (scene: Scene) => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  scene: loadInitial(),
  selectedId: null,
  editingStateId: BASE_STATE,
  playing: false,
  tool: "select",
  gizmo: "translate",
  leftTab: "agent",
  leftCollapsed: false,
  sheet: null,
  sheetFull: false,
  zoom: 100,
  past: [],
  future: [],
  saveError: "",

  setScene: (next, opts) =>
    set((st) => {
      const raw = typeof next === "function" ? next(st.scene) : next;
      if (raw === st.scene) return {};
      const scene = fixHierarchy(raw);
      const history = opts?.history ?? true;
      return {
        scene,
        ...validEditing(st, scene),
        past: history ? [...st.past, st.scene].slice(-HISTORY_LIMIT) : st.past,
        future: history ? [] : st.future,
      };
    }),
  checkpoint: () => set((st) => ({ past: [...st.past, st.scene].slice(-HISTORY_LIMIT), future: [] })),
  undo: () =>
    set((st) => {
      const prev = st.past[st.past.length - 1];
      if (!prev) return {};
      return { scene: prev, ...validEditing(st, prev), past: st.past.slice(0, -1), future: [st.scene, ...st.future] };
    }),
  redo: () =>
    set((st) => {
      const [next, ...rest] = st.future;
      if (!next) return {};
      return { scene: next, ...validEditing(st, next), past: [...st.past, st.scene], future: rest };
    }),

  select: (id) => set({ selectedId: id }),
  setTool: (tool) => set({ tool }),
  setGizmo: (gizmo) => set({ gizmo }),
  setLeftTab: (leftTab) => set({ leftTab, leftCollapsed: false }),
  toggleLeft: () => set((s) => ({ leftCollapsed: !s.leftCollapsed })),
  setSheet: (sheet) => set({ sheet }),
  toggleSheetFull: () => set((s) => ({ sheetFull: !s.sheetFull })),
  setPlaying: (playing) => set((s) => ({ playing, tool: "select", sheet: playing ? null : s.sheet })),
  setEditingState: (editingStateId) => set({ editingStateId }),
  setZoom: (zoom) => set({ zoom }),

  addObject: (type, extra, props) => {
    if (get().playing) set({ playing: false });
    const o = { ...createObject(type, undefined, props), ...extra };
    const sel = get().scene.objects.find((x) => x.id === get().selectedId);
    if (!extra?.parentId && sel?.type === "group") o.parentId = sel.id;
    get().setScene((s) => ({ ...s, objects: [...s.objects, o] }));
    set({ selectedId: o.id, tool: "select" });
    return o.id;
  },
  updateObject: (id, patch, opts) =>
    get().setScene((s) => ({ ...s, objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }), opts),
  updateProps: (id, props, opts) => {
    const stateId = get().editingStateId;
    get().setScene(
      (s) => ({
        ...s,
        objects: s.objects.map((o) => {
          if (o.id !== id) return o;
          if (stateId === BASE_STATE) return { ...o, base: { ...o.base, ...props } };
          return { ...o, overrides: { ...o.overrides, [stateId]: { ...o.overrides[stateId], ...props } } };
        }),
      }),
      opts,
    );
  },
  applyMaterial: (id, presetId) => {
    const preset = findPreset(presetId);
    if (!preset) return;
    const stateId = get().editingStateId;
    const props = presetProps(preset);
    get().setScene((s) => ({
      ...s,
      objects: s.objects.map((o) => {
        if (o.id !== id) return o;
        // El estilo (dibujo, malla...) y el patrón son del objeto; el resto va al estado que se edita.
        const next = { ...o, material: { ...preset.style } };
        if (stateId === BASE_STATE) return { ...next, base: { ...o.base, ...props } };
        return { ...next, overrides: { ...o.overrides, [stateId]: { ...o.overrides[stateId], ...props } } };
      }),
    }));
  },
  resetOverride: (id, key) => {
    const stateId = get().editingStateId;
    get().setScene((s) => ({
      ...s,
      objects: s.objects.map((o) => {
        if (o.id !== id || !o.overrides[stateId]) return o;
        const ov = { ...o.overrides[stateId] };
        delete ov[key];
        return { ...o, overrides: { ...o.overrides, [stateId]: ov } };
      }),
    }));
  },
  deleteObject: (id) => {
    const ids = new Set(descendants(get().scene, id));
    get().setScene((s) => ({ ...s, objects: s.objects.filter((o) => !ids.has(o.id)) }));
    if (ids.has(get().selectedId ?? "")) set({ selectedId: null });
  },
  duplicateObject: (id) => {
    const scene = get().scene;
    const ids = descendants(scene, id);
    const map = new Map(ids.map((x) => [x, uid()]));
    const copies = scene.objects
      .filter((o) => map.has(o.id))
      .map((o) => ({
        ...structuredClone(o),
        id: map.get(o.id)!,
        parentId: o.id === id ? o.parentId : (map.get(o.parentId!) ?? o.parentId),
        name: o.id === id ? `${o.name} copia` : o.name,
      }));
    const root = copies.find((c) => c.id === map.get(id))!;
    root.base = { ...root.base, position: [root.base.position[0] + 0.5, root.base.position[1], root.base.position[2]] };
    get().setScene((s) => ({ ...s, objects: [...s.objects, ...copies] }));
    set({ selectedId: root.id });
  },
  setParent: (id, parentId) => {
    if (parentId && descendants(get().scene, id).includes(parentId)) return;
    get().updateObject(id, { parentId });
  },
  addState: (name) => {
    // Nombre único: el reproductor busca los estados por nombre.
    const taken = new Set(get().scene.states.map((s) => s.name.toLowerCase()));
    let n = get().scene.states.length + 1;
    while (taken.has(`estado ${n}`)) n++;
    const st = { id: uid("s"), name: name ?? `Estado ${n}`, duration: 0.5, easing: "easeInOut" as const };
    get().setScene((s) => ({ ...s, states: [...s.states, st] }));
    set({ editingStateId: st.id });
    return st.id;
  },
  newScene: (scene) =>
    set((st) => ({
      scene,
      playing: false,
      selectedId: null,
      editingStateId: BASE_STATE,
      past: [...st.past, st.scene].slice(-HISTORY_LIMIT),
      future: [],
    })),
}));

/** Si el estado que se edita o el objeto seleccionado ya no existen, vuelve a Base / nada. */
function validEditing(st: EditorState, scene: Scene): Partial<EditorState> {
  const out: Partial<EditorState> = {};
  if (st.editingStateId !== BASE_STATE && !scene.states.some((s) => s.id === st.editingStateId)) {
    out.editingStateId = BASE_STATE;
  }
  if (st.selectedId && !scene.objects.some((o) => o.id === st.selectedId)) out.selectedId = null;
  return out;
}

/** Lee solo las claves pedidas: el componente no se repinta por cambios ajenos (zoom, etc.). */
export function useEditorPick<K extends keyof EditorState>(...keys: K[]): Pick<EditorState, K> {
  return useEditor(useShallow((s) => Object.fromEntries(keys.map((k) => [k, s[k]])) as Pick<EditorState, K>));
}

// Autoguardado en el navegador.
let saveTimer = 0;
useEditor.subscribe((st, prev) => {
  if (st.scene === prev.scene) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    let saveError = "";
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(st.scene));
    } catch {
      saveError = "No se pudo guardar en el navegador (¿imágenes muy grandes?). Descarga el .json para no perderlo.";
    }
    if (saveError !== useEditor.getState().saveError) useEditor.setState({ saveError });
  }, 400);
});

export const selectedObject = (s: EditorState) => s.scene.objects.find((o) => o.id === s.selectedId) ?? null;
