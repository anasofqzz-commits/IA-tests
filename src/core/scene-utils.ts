import {
  BASE_STATE,
  EASINGS,
  EVENT_TRIGGERS,
  LIGHT_TYPES,
  LOOP_ANIMS,
  OBJECT_TYPES,
  PATTERNS,
  SHADINGS,
  type MaterialStyle,
  type LightType,
  type ObjectType,
  type Props,
  type Scene,
  type SceneObject,
} from "./types";

export const uid = (prefix = "o") => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

export const isLight = (t: ObjectType): t is LightType => (LIGHT_TYPES as readonly string[]).includes(t);

export const TYPE_LABELS: Record<ObjectType, string> = {
  box: "Cubo",
  sphere: "Esfera",
  cylinder: "Cilindro",
  cone: "Cono",
  torus: "Dona",
  capsule: "Cápsula",
  plane: "Plano",
  icosahedron: "Gema",
  text: "Texto",
  image: "Imagen",
  pointLight: "Luz puntual",
  directionalLight: "Luz direccional",
  group: "Grupo",
};

export function defaultProps(type: ObjectType): Props {
  const light = isLight(type);
  return {
    position: type === "directionalLight" ? [3, 5, 4] : type === "pointLight" ? [0, 2, 2] : [0, 0.5, 0],
    rotation: type === "plane" ? [-90, 0, 0] : [0, 0, 0],
    scale: type === "plane" ? [6, 6, 1] : type === "image" ? [1.6, 1, 1] : [1, 1, 1],
    color: light || type === "image" ? "#ffffff" : type === "text" ? "#1b1530" : "#7c5cff",
    opacity: 1,
    roughness: 0.35,
    metalness: 0,
    emissive: "#000000",
    emissiveIntensity: 0,
    transmission: 0,
    thickness: 0.5,
    iridescence: 0,
    clearcoat: 0,
    sheen: 0,
    sheenColor: "#ffffff",
    ior: 1.5,
    color2: "#ffffff",
    patternScale: 4,
    intensity: type === "directionalLight" ? 2 : type === "pointLight" ? 15 : 1,
    visible: true,
    anim: { type: "none", amount: 0.1, speed: 0.5 },
  };
}

export function createObject(type: ObjectType, name?: string, props?: Partial<Props>): SceneObject {
  const extra: Partial<SceneObject> = type === "text" ? { text: "Hola" } : {};
  return {
    ...extra,
    id: uid(),
    name: name ?? TYPE_LABELS[type],
    type,
    parentId: null,
    base: { ...defaultProps(type), ...props },
    overrides: {},
    events: [],
  };
}

/** Propiedades efectivas de un objeto en un estado (Base + cambios del estado). */
export function resolveProps(obj: SceneObject, stateId: string): Props {
  if (stateId === BASE_STATE) return obj.base;
  const o = obj.overrides[stateId];
  return o ? { ...obj.base, ...o } : obj.base;
}

export function emptyScene(): Scene {
  const sun = createObject("directionalLight", "Sol");
  const floor = createObject("plane", "Suelo", { color: "#e9e6f5", position: [0, 0, 0] });
  return {
    format: "foundly-scene",
    version: 1,
    name: "Escena nueva",
    background: "#f4f2fb",
    ambient: 0.8,
    environment: true,
    shadows: true,
    camera: { position: [4, 3, 6], target: [0, 0.5, 0], fov: 40 },
    states: [],
    startStateId: BASE_STATE,
    objects: [sun, floor],
    comments: [],
    colorProfile: "sRGB",
    snap: 0,
  };
}

const isVec = (v: unknown): v is [number, number, number] =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && isFinite(n));
const isNum = (v: unknown): v is number => typeof v === "number" && isFinite(v);
const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

/**
 * Se queda solo con las propiedades con el tipo correcto. Un .json editado a mano
 * o roto no puede tumbar el motor 3D (p. ej. position: "arriba").
 */
export function sanitizeProps(raw: unknown, fallback: Props): Partial<Props> {
  const out: Partial<Props> = {};
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const k of ["position", "rotation", "scale"] as const) if (isVec(r[k])) out[k] = r[k];
  for (const k of ["color", "emissive", "sheenColor", "color2"] as const) if (isColor(r[k])) out[k] = r[k];
  for (const k of ["opacity", "roughness", "metalness", "emissiveIntensity", "intensity", "transmission", "thickness", "iridescence", "clearcoat", "sheen", "ior", "patternScale"] as const) if (isNum(r[k])) out[k] = r[k];
  if (typeof r.visible === "boolean") out.visible = r.visible;
  const a = r.anim as Partial<Props["anim"]> | undefined;
  if (a && typeof a === "object") {
    out.anim = {
      type: (LOOP_ANIMS as readonly string[]).includes(a.type as string) ? a.type! : fallback.anim.type,
      amount: isNum(a.amount) ? a.amount : fallback.anim.amount,
      speed: isNum(a.speed) ? a.speed : fallback.anim.speed,
    };
  }
  return out;
}

export const DEFAULT_STYLE: MaterialStyle = { shading: "standard", pattern: "none" };

export function sanitizeStyle(raw: unknown): MaterialStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<MaterialStyle>;
  return {
    shading: (SHADINGS as readonly string[]).includes(r.shading as string) ? r.shading! : "standard",
    pattern: (PATTERNS as readonly string[]).includes(r.pattern as string) ? r.pattern! : "none",
  };
}

export const styleOf = (o: SceneObject): MaterialStyle => o.material ?? DEFAULT_STYLE;

/** Comprueba un .json importado, arregla lo que esté roto y rellena campos que falten. */
export function normalizeScene(raw: unknown): Scene {
  const s = raw as Partial<Scene>;
  if (!s || typeof s !== "object" || !Array.isArray(s.objects)) {
    throw new Error("El archivo no es una escena de Foundly Studio válida.");
  }
  const base = emptyScene();
  const states = (Array.isArray(s.states) ? s.states : [])
    .filter((st) => st && typeof st.id === "string")
    .map((st, i) => ({
      id: st.id,
      name: typeof st.name === "string" && st.name.trim() ? st.name : `Estado ${i + 1}`,
      duration: isNum(st.duration) && st.duration >= 0 ? st.duration : 0.5,
      easing: (EASINGS as readonly string[]).includes(st.easing) ? st.easing : ("easeInOut" as const),
    }));
  const stateIds = new Set([BASE_STATE, ...states.map((st) => st.id)]);
  const usedIds = new Set<string>();
  const objects = s.objects
    .filter((o) => o && typeof o.id === "string" && (OBJECT_TYPES as readonly string[]).includes(o.type))
    .map((o) => {
      const def = defaultProps(o.type);
      const baseProps = { ...def, ...sanitizeProps(o.base, def) };
      const overrides: Record<string, Partial<Props>> = {};
      if (o.overrides && typeof o.overrides === "object") {
        for (const [sid, ov] of Object.entries(o.overrides)) if (stateIds.has(sid)) overrides[sid] = sanitizeProps(ov, baseProps);
      }
      // Ids repetidos (copiar y pegar a mano) romperían la selección y la jerarquía.
      let id = o.id;
      while (usedIds.has(id)) id = uid();
      usedIds.add(id);
      return {
        ...o,
        id,
        name: typeof o.name === "string" ? o.name : TYPE_LABELS[o.type],
        parentId: typeof o.parentId === "string" ? o.parentId : null,
        base: baseProps,
        overrides,
        events: (Array.isArray(o.events) ? o.events : []).filter(
          (e) => e && (EVENT_TRIGGERS as readonly string[]).includes(e.trigger) && stateIds.has(e.stateId),
        ),
        ...(o.type === "text" ? { text: typeof o.text === "string" ? o.text : "" } : {}),
        ...(o.type === "image" && typeof o.image === "string" ? { image: o.image } : {}),
        material: sanitizeStyle(o.material),
      };
    });
  const scene: Scene = {
    ...base,
    ...s,
    format: "foundly-scene",
    version: 1,
    name: typeof s.name === "string" ? s.name : base.name,
    background: isColor(s.background) ? s.background : base.background,
    ambient: isNum(s.ambient) ? s.ambient : base.ambient,
    environment: typeof s.environment === "boolean" ? s.environment : base.environment,
    shadows: typeof s.shadows === "boolean" ? s.shadows : base.shadows,
    colorProfile: s.colorProfile === "Linear" ? "Linear" : "sRGB",
    snap: isNum(s.snap) ? s.snap : 0,
    camera: {
      position: isVec(s.camera?.position) ? s.camera.position : base.camera.position,
      target: isVec(s.camera?.target) ? s.camera.target : base.camera.target,
      fov: isNum(s.camera?.fov) && s.camera.fov > 1 && s.camera.fov < 170 ? s.camera.fov : base.camera.fov,
    },
    states,
    startStateId: stateIds.has(s.startStateId as string) ? s.startStateId! : BASE_STATE,
    comments: (Array.isArray(s.comments) ? s.comments : []).filter(
      (c) => c && typeof c.id === "string" && typeof c.text === "string" && isVec(c.position),
    ),
    objects,
  };
  return fixHierarchy(scene);
}

/** Quita padres que no existen y rompe ciclos (A dentro de B dentro de A). */
export function fixHierarchy(scene: Scene): Scene {
  const ids = new Map(scene.objects.map((o) => [o.id, o]));
  let changed = false;
  const objects = scene.objects.map((o) => {
    if (!o.parentId) return o;
    let p = ids.get(o.parentId);
    const seen = new Set([o.id]);
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      p = p.parentId ? ids.get(p.parentId) : undefined;
    }
    const broken = !ids.has(o.parentId) || (p !== undefined && seen.has(p.id));
    if (!broken) return o;
    changed = true;
    return { ...o, parentId: null };
  });
  return changed ? { ...scene, objects } : scene;
}

/** Ids de un objeto y todos sus descendientes. */
export function descendants(scene: Scene, id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) {
    for (const o of scene.objects) if (o.parentId === out[i]) out.push(o.id);
  }
  return out;
}

export function findState(scene: Scene, nameOrId: string) {
  const q = nameOrId.trim().toLowerCase();
  if (q === BASE_STATE) return { id: BASE_STATE, name: "Base" };
  return scene.states.find((s) => s.id === nameOrId || s.name.toLowerCase() === q);
}
