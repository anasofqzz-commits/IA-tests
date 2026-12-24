import { Color } from "three";
import { findPreset, MATERIAL_PRESETS, presetProps } from "../core/materials";
import { createObject, DEFAULT_STYLE, descendants, findState, uid } from "../core/scene-utils";
import {
  BASE_STATE,
  EASINGS,
  EVENT_TRIGGERS,
  LOOP_ANIMS,
  OBJECT_TYPES,
  PATTERNS,
  SHADINGS,
  type Pattern,
  type Shading,
  type Easing,
  type EventTrigger,
  type ObjectType,
  type Props,
  type Scene,
  type SceneObject,
} from "../core/types";

/**
 * Lenguaje de acciones con el que un agente de IA edita la escena.
 * Lo usan el chat (Claude, OpenAI, Gemini, Ollama...) y el puente MCP.
 * Los objetos y estados se pueden nombrar por id o por nombre.
 */

export const EDIT_SCENE_TOOL = {
  name: "edit_scene",
  description:
    "Aplica una lista de acciones a la escena 3D, en orden. Los objetos y estados se referencian por id o por nombre. " +
    "Devuelve un resumen con los ids creados y los errores. Usa varias acciones en una sola llamada siempre que puedas.",
  input_schema: {
    type: "object" as const,
    properties: {
      actions: {
        type: "array",
        description: "Acciones a aplicar en orden.",
        items: {
          type: "object",
          properties: {
            op: {
              type: "string",
              enum: [
                "add_object",
                "update_object",
                "delete_object",
                "set_parent",
                "add_state",
                "update_state",
                "delete_state",
                "add_event",
                "clear_events",
                "set_scene",
                "clear_scene",
              ],
            },
            type: { type: "string", enum: [...OBJECT_TYPES], description: "add_object: tipo de objeto." },
            name: { type: "string", description: "add_object/add_state: nombre. update_object: nuevo nombre." },
            target: { type: "string", description: "Objeto (id o nombre) sobre el que actuar." },
            parent: {
              type: "string",
              description: "add_object/set_parent: grupo padre (id o nombre). Usa \"\" para sacarlo a la raíz.",
            },
            state: {
              type: "string",
              description:
                "update_object: estado en el que se guardan los cambios ('base' por defecto). add_event/update_state/delete_state: estado destino.",
            },
            props: {
              type: "object",
              description:
                "Propiedades: position/rotation(grados)/scale [x,y,z], color '#hex', opacity 0-1, roughness 0-1, metalness 0-1, emissive '#hex', emissiveIntensity, transmission 0-1 (cristal), thickness, ior 1-2.33 (refracción), iridescence 0-1 (nacarado), clearcoat 0-1 (barniz), sheen 0-1 + sheenColor (terciopelo), color2 '#hex' + patternScale (patrones), intensity (luces), visible, anim {type, amount, speed}.",
            },
            material: {
              type: "string",
              description: `add_object/update_object: material listo de la biblioteca (se aplica primero; luego props lo ajusta). Uno de: ${MATERIAL_PRESETS.map((m) => m.id).join(", ")}.`,
            },
            shading: {
              type: "string",
              enum: [...SHADINGS],
              description: "Estilo de render: standard (realista), toon (dibujo animado), unlit (color plano sin luz), wireframe (malla), normal (arcoíris).",
            },
            pattern: {
              type: "string",
              enum: [...PATTERNS],
              description: "Dibujo de la superficie mezclando color y props.color2; props.patternScale = repeticiones.",
            },
            text: { type: "string", description: "Objetos 'text': contenido del texto." },
            image: {
              type: "string",
              description:
                "add_object/update_object de tipo 'image': número del adjunto que compartió el usuario (ej. \"1\"). Mete esa imagen en la escena.",
            },
            crop: {
              type: "array",
              items: { type: "number" },
              description:
                "Con image: [x, y, ancho, alto] en fracciones 0-1 de la imagen (x,y = esquina superior izquierda) para quedarte solo con una parte, ej. la pelota de una foto. Deja algo de margen.",
            },
            remove_background: { type: "boolean", description: "Con image: quita el fondo liso alrededor del objeto." },
            mask: { type: "string", enum: ["none", "circle", "rounded"], description: "Con image: forma del recorte (circle para cosas redondas)." },
            reset: {
              type: "boolean",
              description: "update_object con state != base: borra los cambios de ese estado antes de aplicar props.",
            },
            duration: { type: "number", description: "add_state/update_state: segundos de transición." },
            easing: { type: "string", enum: [...EASINGS] },
            trigger: { type: "string", enum: [...EVENT_TRIGGERS], description: "add_event: qué lo dispara." },
            background: { type: "string" },
            ambient: { type: "number" },
            environment: { type: "boolean" },
            shadows: { type: "boolean" },
            startState: { type: "string" },
            camera: { type: "object", description: "set_scene: {position, target, fov}." },
          },
          required: ["op"],
        },
      },
    },
    required: ["actions"],
  },
};

export const SCENE_GUIDE = `Eres el agente de Foundly Studio, un editor 3D. Modificas la escena con la herramienta edit_scene.

Modelo de la escena:
- Unidades en metros; el suelo está en y=0. Y es arriba. La cámara mira hacia -Z, así que la "cara" de un personaje mira a +Z.
- Tipos: ${OBJECT_TYPES.join(", ")}. Tamaño base 1x1x1 (esferas de diámetro 1), se cambia con scale. "group" no se ve: sirve para agrupar piezas y mover/animar todo junto (posiciones de los hijos son relativas al grupo).
- Cada objeto tiene propiedades "base" y, por cada estado de escena, solo las propiedades que cambian. Al ir a un estado, todo se anima con la duración y easing del estado.
- Animaciones en bucle (props.anim): ${LOOP_ANIMS.join(", ")}. float (sube y baja, amount en metros), spin (gira en Y), pulse (late, amount fracción), wobble (balanceo, amount en grados), blink (parpadeo: amount = cuánto se cierra, 0.1 = casi del todo; speed = parpadeos/seg), talk (boca hablando, amount ~2-3, speed ~2.5). Se pueden cambiar por estado.
- Eventos: start, click, mouseEnter, mouseLeave -> ir a un estado ('base' vuelve al inicial). El clic en un hijo dispara los eventos del padre.
- Imágenes y archivos del usuario: llegan como "[Adjunto N: ...]". Si pide animar algo que sale en una imagen ("anima esa pelotita"), mete la imagen con add_object type "image", image "N" y, si es solo una parte, crop con la caja de esa parte; usa remove_background si el fondo es liso y mask "circle" si es redonda. La escala se ajusta sola a la proporción del recorte (puedes dar scale). Luego anímala (anim, estados, eventos). Si prefiere una versión 3D, constrúyela con formas imitando colores y forma.

Materiales (formas):
- Biblioteca: pon "material": "<id>" en add_object/update_object para aplicar uno listo y ajusta encima con props (los de metal, cristal, mármol, madera, piedra, lava y agua traen su color; los demás conservan el color del objeto o el que des en props). Lista con su id: ${MATERIAL_PRESETS.map((m) => `${m.id} (${m.label})`).join(", ")}.
- "shading": toon para estilo dibujo animado/cartoon, unlit para colores planos tipo ilustración o pegatina, wireframe para holograma o malla técnica, normal para arcoíris psicodélico. Se puede mezclar con material/props.
- "pattern" ${PATTERNS.filter((p) => p !== "none").join("/")}: mezcla props.color y props.color2; patternScale = cuántas veces se repite (degradados: no se repiten). Para quitarlo: pattern "none".
- Metal: metalness 1 y roughness 0-0.4 (necesita algo que reflejar: deja environment activado). Terciopelo y tela: sheen 1. Neón: emissive del mismo color, emissiveIntensity 2-3.

Materiales especiales:
- Cristal: transmission 1. Con roughness 0 es cristal limpio; con roughness alta es ESMERILADO y lo que haya dentro se ve borroso y difuminado. thickness deforma lo de dentro (más grosor = efecto lupa).
- Nacarado / pompa / perla: iridescence 0.6-1. Barniz brillante de juguete: clearcoat 1.
- RECETA "bola lechosa con nube de colores difuminada dentro" (degradados suaves que se mezclan), probada:
  · Esfera exterior (ej. scale [2,2,2] en position [0,0,0] del grupo): color #ffffff, transmission 0.9, roughness 0.9, thickness 0.4, iridescence 0.8, clearcoat 1.
  · Dentro, detrás del centro (z entre -0.05 y -0.15): 3-6 esferas de colores solapadas y algo aplastadas, que ocupen ~60% del diámetro, cada una con emissive de su mismo color y emissiveIntensity 0.6-0.7. El cristal las difumina y se mezclan solas.
  · Nunca hagas esto con opacity: con opacity las bolas se ven duras.
- Lo que deba verse nítido (ojos, boca) va entero POR FUERA del cristal, apoyado en la superficie: para una esfera de radio R, z = raíz(R² - x² - y²) + la mitad de su grosor.
- OJO: si no das position, un objeto nuevo aparece en [0,0.5,0]. Da siempre position (relativa al grupo padre).

Cómo trabajar:
- Si el usuario manda una imagen para copiar, fíjate en todo: proporciones, posición de cada detalle, qué es brillante, transparente, difuminado o mate, y los colores exactos. Copia también el fondo (set_scene background).
- Construye con formas simples bien proporcionadas; agrupa los personajes en un "group".
- Usa colores armoniosos, roughness 0.2-0.5, emissive para cosas que brillan.
- Agrupa todo lo posible en una sola llamada a edit_scene y luego responde en 1-3 frases en el idioma del usuario, sin JSON.`;

// ---------- Aplicación ----------

export interface SceneAction {
  op: string;
  [k: string]: unknown;
}

export interface ApplyResult {
  scene: Scene;
  log: string[];
  errors: string[];
}

const PROP_KEYS: (keyof Props)[] = [
  "position",
  "rotation",
  "scale",
  "color",
  "opacity",
  "roughness",
  "metalness",
  "emissive",
  "emissiveIntensity",
  "transmission",
  "thickness",
  "iridescence",
  "clearcoat",
  "sheen",
  "sheenColor",
  "ior",
  "color2",
  "patternScale",
  "intensity",
  "visible",
  "anim",
];

const isRoot = (v: unknown) => v == null || (typeof v === "string" && ["", "root", "raiz", "raíz", "null"].includes(v.trim().toLowerCase()));

/** Acepta "#abc", "#aabbcc", "red", "rgb(...)"... y lo deja siempre como "#rrggbb". */
function toHex(v: string): string | null {
  const SENTINEL = 0x123456;
  const c = new Color(SENTINEL);
  c.setStyle(v.trim()); // si no lo entiende, avisa por consola y no cambia el color
  if (c.getHex() === SENTINEL && !/^#?123456$/i.test(v.trim())) return null;
  return "#" + c.getHexString();
}

function isVec3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && isFinite(n));
}

/** Se queda con las propiedades válidas; el resto se ignora con aviso. */
function cleanProps(raw: unknown, base: Props, warn: (m: string) => void): Partial<Props> {
  const out: Partial<Props> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!PROP_KEYS.includes(k as keyof Props)) {
      warn(`propiedad desconocida "${k}"`);
      continue;
    }
    const key = k as keyof Props;
    if (key === "position" || key === "rotation" || key === "scale") {
      if (typeof v === "number" && key === "scale") out.scale = [v, v, v];
      else if (isVec3(v)) out[key] = v;
      else warn(`${k} debe ser [x,y,z]`);
    } else if (key === "color" || key === "emissive" || key === "sheenColor" || key === "color2") {
      const hex = typeof v === "string" ? toHex(v) : null;
      if (hex) out[key] = hex;
      else warn(`${k} no es un color válido`);
    } else if (key === "visible") {
      out.visible = !!v;
    } else if (key === "anim") {
      const a = v as Partial<Props["anim"]> | null;
      if (!a || (a.type && !LOOP_ANIMS.includes(a.type))) {
        out.anim = { ...base.anim, type: "none" };
      } else {
        const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d);
        out.anim = { type: a.type ?? base.anim.type, amount: num(a.amount, base.anim.amount), speed: num(a.speed, base.anim.speed) };
      }
    } else if (typeof v === "number" && isFinite(v)) {
      out[key] = v as never;
    }
  }
  return out;
}

export interface ApplyOptions {
  /** Convierte un adjunto del chat (con recorte opcional) en una imagen para la escena. */
  resolveImage?: (ref: string, opts: { crop?: unknown; removeBackground?: boolean; mask?: unknown }) => { src: string; aspect: number };
}

export function applyActions(input: Scene, actions: SceneAction[], opts: ApplyOptions = {}): ApplyResult {
  const scene: Scene = structuredClone(input);
  const log: string[] = [];
  const errors: string[] = [];

  const findObj = (ref: unknown): SceneObject | undefined => {
    if (typeof ref !== "string") return undefined;
    const q = ref.trim().toLowerCase();
    return (
      scene.objects.find((o) => o.id === ref) ??
      [...scene.objects].reverse().find((o) => o.name.toLowerCase() === q)
    );
  };

  /** Pone la imagen del adjunto en el objeto. Devuelve la proporción ancho/alto. */
  const setImage = (o: SceneObject, a: SceneAction): number => {
    if (o.type !== "image") throw new Error("'image' solo vale para objetos de tipo image");
    if (!opts.resolveImage) throw new Error("aquí no hay adjuntos del chat");
    const ref = String(a.image).replace(/[^0-9]/g, "");
    const r = opts.resolveImage(ref, { crop: a.crop, removeBackground: a.remove_background === true, mask: a.mask });
    o.image = r.src;
    return r.aspect;
  };

  /**
   * material (preset), shading y pattern. Devuelve las propiedades del preset para que props
   * se aplique encima. Si el preset conserva el color, se respeta el del objeto.
   */
  const applyLook = (o: SceneObject, a: SceneAction, err: (m: string) => void): Partial<Props> => {
    let props: Partial<Props> = {};
    let style = { ...(o.material ?? DEFAULT_STYLE) };
    if (a.material != null) {
      const preset = findPreset(String(a.material));
      if (!preset) err(`material "${String(a.material)}" no existe`);
      else {
        props = presetProps(preset);
        style = { ...preset.style };
      }
    }
    if (a.shading != null) {
      if ((SHADINGS as readonly string[]).includes(String(a.shading))) style.shading = a.shading as Shading;
      else err(`shading "${String(a.shading)}" no válido`);
    }
    if (a.pattern != null) {
      if ((PATTERNS as readonly string[]).includes(String(a.pattern))) style.pattern = a.pattern as Pattern;
      else err(`pattern "${String(a.pattern)}" no válido`);
    }
    if (a.material != null || a.shading != null || a.pattern != null) {
      if (o.type === "text" || o.type === "image") style = { shading: style.shading === "unlit" ? "unlit" : "standard", pattern: "none" };
      o.material = style;
    }
    return props;
  };

  actions.forEach((a, i) => {
    const err = (m: string) => errors.push(`#${i + 1} ${a.op}: ${m}`);
    try {
      switch (a.op) {
        case "add_object": {
          const type = a.type as ObjectType;
          if (!OBJECT_TYPES.includes(type)) return err(`tipo "${String(a.type)}" no válido`);
          const o = createObject(type, typeof a.name === "string" ? a.name : undefined);
          const props = { ...applyLook(o, a, err), ...cleanProps(a.props, o.base, err) };
          if (a.image != null) {
            const aspect = setImage(o, a);
            if (!props.scale) o.base.scale = [+(1.5 * aspect).toFixed(3), 1.5, 1];
          }
          o.base = { ...o.base, ...props };
          if (typeof a.text === "string") o.text = a.text;
          if (!isRoot(a.parent)) {
            const p = findObj(a.parent);
            if (p) o.parentId = p.id;
            else err(`padre "${String(a.parent)}" no encontrado`);
          }
          scene.objects.push(o);
          log.push(`creado ${o.name} (${o.id})`);
          break;
        }
        case "update_object": {
          const o = findObj(a.target);
          if (!o) return err(`objeto "${String(a.target)}" no encontrado`);
          const st = typeof a.state === "string" ? findState(scene, a.state) : undefined;
          if (typeof a.state === "string" && !st) return err(`estado "${a.state}" no existe`);
          const props = { ...applyLook(o, a, err), ...cleanProps(a.props, o.base, err) };
          if (a.image != null) {
            const aspect = setImage(o, a);
            if (!props.scale) o.base.scale = [+(o.base.scale[1] * aspect).toFixed(3), o.base.scale[1], 1];
          }
          if (!st || st.id === BASE_STATE) o.base = { ...o.base, ...props };
          else o.overrides[st.id] = { ...(a.reset ? {} : o.overrides[st.id]), ...props };
          if (typeof a.name === "string" && a.name) o.name = a.name;
          if (typeof a.text === "string") o.text = a.text;
          log.push(`editado ${o.name}${st && st.id !== BASE_STATE ? ` en "${st.name}"` : ""}`);
          break;
        }
        case "delete_object": {
          const o = findObj(a.target);
          if (!o) return err(`objeto "${String(a.target)}" no encontrado`);
          const ids = new Set(descendants(scene, o.id));
          scene.objects = scene.objects.filter((x) => !ids.has(x.id));
          log.push(`borrado ${o.name}`);
          break;
        }
        case "set_parent": {
          const o = findObj(a.target);
          if (!o) return err(`objeto "${String(a.target)}" no encontrado`);
          if (isRoot(a.parent)) o.parentId = null;
          else {
            const p = findObj(a.parent);
            if (!p) return err(`padre "${String(a.parent)}" no encontrado`);
            if (descendants(scene, o.id).includes(p.id)) return err("no se puede meter un objeto dentro de sí mismo");
            o.parentId = p.id;
          }
          log.push(`movido ${o.name}`);
          break;
        }
        case "add_state": {
          const name = typeof a.name === "string" ? a.name.trim() : "";
          if (!name) return err("falta name");
          if (findState(scene, name)) return err(`ya existe el estado "${name}"`);
          scene.states.push({
            id: uid("s"),
            name,
            duration: typeof a.duration === "number" ? a.duration : 0.5,
            easing: EASINGS.includes(a.easing as Easing) ? (a.easing as Easing) : "easeInOut",
          });
          log.push(`estado "${name}" creado`);
          break;
        }
        case "update_state": {
          const st = scene.states.find((s) => s.id === a.state || s.name.toLowerCase() === String(a.state).toLowerCase());
          if (!st) return err(`estado "${String(a.state)}" no existe`);
          if (typeof a.name === "string" && a.name) st.name = a.name;
          if (typeof a.duration === "number") st.duration = a.duration;
          if (EASINGS.includes(a.easing as Easing)) st.easing = a.easing as Easing;
          log.push(`estado "${st.name}" editado`);
          break;
        }
        case "delete_state": {
          const st = scene.states.find((s) => s.id === a.state || s.name.toLowerCase() === String(a.state).toLowerCase());
          if (!st) return err(`estado "${String(a.state)}" no existe`);
          scene.states = scene.states.filter((s) => s !== st);
          for (const o of scene.objects) {
            delete o.overrides[st.id];
            o.events = o.events.filter((e) => e.stateId !== st.id);
          }
          if (scene.startStateId === st.id) scene.startStateId = BASE_STATE;
          log.push(`estado "${st.name}" borrado`);
          break;
        }
        case "add_event": {
          const o = findObj(a.target);
          if (!o) return err(`objeto "${String(a.target)}" no encontrado`);
          const st = findState(scene, String(a.state ?? ""));
          if (!st) return err(`estado "${String(a.state)}" no existe`);
          const trigger = a.trigger as EventTrigger;
          if (!EVENT_TRIGGERS.includes(trigger)) return err(`trigger "${String(a.trigger)}" no válido`);
          o.events.push({ id: uid("e"), trigger, stateId: st.id });
          log.push(`evento ${trigger} en ${o.name} -> ${st.name}`);
          break;
        }
        case "clear_events": {
          const o = findObj(a.target);
          if (!o) return err(`objeto "${String(a.target)}" no encontrado`);
          o.events = [];
          log.push(`eventos de ${o.name} borrados`);
          break;
        }
        case "set_scene": {
          if (typeof a.background === "string") {
            const hex = toHex(a.background);
            if (hex) scene.background = hex;
            else err("background no es un color válido");
          }
          if (typeof a.ambient === "number") scene.ambient = a.ambient;
          if (typeof a.environment === "boolean") scene.environment = a.environment;
          if (typeof a.shadows === "boolean") scene.shadows = a.shadows;
          if (typeof a.startState === "string") {
            const st = findState(scene, a.startState);
            if (st) scene.startStateId = st.id;
            else err(`estado "${a.startState}" no existe`);
          }
          const cam = a.camera as Partial<Scene["camera"]> | undefined;
          if (cam && typeof cam === "object") {
            if (isVec3(cam.position)) scene.camera.position = cam.position;
            if (isVec3(cam.target)) scene.camera.target = cam.target;
            if (typeof cam.fov === "number") scene.camera.fov = cam.fov;
          }
          log.push("escena editada");
          break;
        }
        case "clear_scene": {
          scene.objects = [];
          scene.states = [];
          scene.startStateId = BASE_STATE;
          log.push("escena vaciada");
          break;
        }
        default:
          err("operación desconocida");
      }
    } catch (e) {
      err(e instanceof Error ? e.message : String(e));
    }
  });

  return { scene, log, errors };
}

/** Resumen compacto de la escena para dárselo al modelo (sin defaults repetidos). */
export function describeScene(scene: Scene): string {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const objects = scene.objects.map((o) => {
    const b = o.base;
    return {
      id: o.id,
      name: o.name,
      type: o.type,
      parent: o.parentId,
      ...(o.text ? { text: o.text } : {}),
      ...(o.material && (o.material.shading !== "standard" || o.material.pattern !== "none") ? { shading: o.material.shading, pattern: o.material.pattern } : {}),
      base: {
        position: b.position.map(r),
        rotation: b.rotation.map(r),
        scale: b.scale.map(r),
        color: b.color,
        ...(b.opacity !== 1 ? { opacity: b.opacity } : {}),
        roughness: r(b.roughness),
        ...(b.metalness ? { metalness: r(b.metalness) } : {}),
        ...(b.emissiveIntensity ? { emissive: b.emissive, emissiveIntensity: b.emissiveIntensity } : {}),
        ...(b.transmission ? { transmission: b.transmission, thickness: b.thickness } : {}),
        ...(b.iridescence ? { iridescence: b.iridescence } : {}),
        ...(b.clearcoat ? { clearcoat: b.clearcoat } : {}),
        ...(b.sheen ? { sheen: b.sheen, sheenColor: b.sheenColor } : {}),
        ...(b.transmission && b.ior !== 1.5 ? { ior: b.ior } : {}),
        ...(o.material && o.material.pattern !== "none" ? { color2: b.color2, patternScale: b.patternScale } : {}),
        ...(o.type.endsWith("Light") ? { intensity: b.intensity } : {}),
        ...(!b.visible ? { visible: false } : {}),
        ...(b.anim.type !== "none" ? { anim: b.anim } : {}),
      },
      ...(Object.keys(o.overrides).length ? { overrides: o.overrides } : {}),
      ...(o.events.length ? { events: o.events.map((e) => ({ trigger: e.trigger, state: e.stateId })) } : {}),
    };
  });
  return JSON.stringify({
    background: scene.background,
    states: scene.states,
    startState: scene.startStateId,
    camera: scene.camera,
    objects,
  });
}
