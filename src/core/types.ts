// Formato de escena de Foundly Studio. Es lo que se exporta a .json y lo que lee el reproductor.

export type Vec3 = [number, number, number];

export const MESH_TYPES = [
  "box",
  "sphere",
  "cylinder",
  "cone",
  "torus",
  "capsule",
  "plane",
  "icosahedron",
] as const;
export const LIGHT_TYPES = ["pointLight", "directionalLight"] as const;
export const OBJECT_TYPES = [...MESH_TYPES, "text", "image", ...LIGHT_TYPES, "group"] as const;

export type MeshType = (typeof MESH_TYPES)[number];
export type LightType = (typeof LIGHT_TYPES)[number];
export type ObjectType = (typeof OBJECT_TYPES)[number];

/** Animaciones en bucle que se suman encima del estado actual. */
export const LOOP_ANIMS = ["none", "float", "spin", "pulse", "wobble", "blink", "talk"] as const;
export type LoopAnimType = (typeof LOOP_ANIMS)[number];

export interface LoopAnim {
  type: LoopAnimType;
  /** Intensidad: unidades para float, fracción para pulse/talk, grados para wobble. */
  amount: number;
  /** Ciclos por segundo. */
  speed: number;
}

/** Propiedades animables. Un estado guarda solo las que cambia respecto a "Base". */
export interface Props {
  position: Vec3;
  /** En grados. */
  rotation: Vec3;
  scale: Vec3;
  color: string;
  opacity: number;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  /** Cristal: 0 = opaco, 1 = deja pasar la luz. Con rugosidad, lo de dentro se ve borroso (esmerilado). */
  transmission: number;
  /** Grosor del cristal (más grosor = más deforma lo de dentro). */
  thickness: number;
  /** Reflejo nacarado de colores, como una pompa o una perla (0-1). */
  iridescence: number;
  /** Barniz brillante por encima (0-1). */
  clearcoat: number;
  /** Terciopelo / tela: brillo suave en los bordes (0-1). */
  sheen: number;
  sheenColor: string;
  /** Índice de refracción del cristal (1 aire, 1.33 agua, 1.5 vidrio, 2.4 diamante). */
  ior: number;
  /** Segundo color de los patrones (cuadros, rayas, degradado...). */
  color2: string;
  /** Tamaño del patrón: cuántas veces se repite. */
  patternScale: number;
  /** Solo luces. */
  intensity: number;
  visible: boolean;
  anim: LoopAnim;
}

/** Cómo se pinta la superficie. */
export const SHADINGS = ["standard", "toon", "unlit", "wireframe", "normal"] as const;
export type Shading = (typeof SHADINGS)[number];

/** Dibujo de la superficie, mezclando color y color2. */
export const PATTERNS = ["none", "checker", "stripes", "dots", "grid", "noise", "marble", "wood", "gradient", "radial"] as const;
export type Pattern = (typeof PATTERNS)[number];

/** Ajustes del material que no se animan entre estados (cambian el tipo de material). */
export interface MaterialStyle {
  shading: Shading;
  pattern: Pattern;
}

export const EVENT_TRIGGERS = ["start", "click", "mouseEnter", "mouseLeave"] as const;
export type EventTrigger = (typeof EVENT_TRIGGERS)[number];

export interface SceneEvent {
  id: string;
  trigger: EventTrigger;
  /** Id del estado de escena al que ir. "base" vuelve a Base. */
  stateId: string;
}

export interface SceneObject {
  id: string;
  name: string;
  type: ObjectType;
  parentId: string | null;
  base: Props;
  /** stateId -> propiedades que cambian en ese estado. */
  overrides: Record<string, Partial<Props>>;
  events: SceneEvent[];
  /** Solo "text": el texto que se muestra. */
  text?: string;
  /** Solo "image": la imagen como data URL. */
  image?: string;
  /** Estilo de render y patrón (si falta: realista y sin patrón). */
  material?: MaterialStyle;
}

export interface SceneComment {
  id: string;
  position: Vec3;
  text: string;
  author: string;
}

export const EASINGS = ["linear", "easeIn", "easeOut", "easeInOut", "spring", "bounce"] as const;
export type Easing = (typeof EASINGS)[number];

export interface SceneState {
  id: string;
  name: string;
  /** Segundos que tarda la transición hacia este estado. */
  duration: number;
  easing: Easing;
}

export interface CameraSettings {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface Scene {
  format: "foundly-scene";
  version: 1;
  name: string;
  background: string;
  /** Luz ambiental suave (hemisférica). */
  ambient: number;
  /** Reflejos de entorno tipo estudio. */
  environment: boolean;
  shadows: boolean;
  camera: CameraSettings;
  states: SceneState[];
  /** Estado con el que arranca el reproductor. "base" por defecto. */
  startStateId: string;
  objects: SceneObject[];
  comments: SceneComment[];
  /** Perfil de color del render. */
  colorProfile: "sRGB" | "Linear";
  /** Paso de ajuste al mover (0 = sin ajuste). */
  snap: number;
}

export const BASE_STATE = "base";
