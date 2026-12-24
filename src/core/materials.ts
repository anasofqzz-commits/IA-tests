import * as THREE from "three";
import type { MaterialStyle, Pattern, Props, Shading } from "./types";

/**
 * Materiales del editor: estilos de render (realista, dibujo animado, sin luz, malla, arcoíris),
 * patrones con dos colores y la biblioteca de materiales listos para usar.
 * Lo usan el motor 3D, las vistas previas de la biblioteca y la IA.
 */

export type AnyMaterial =
  | THREE.MeshPhysicalMaterial
  | THREE.MeshStandardMaterial
  | THREE.MeshToonMaterial
  | THREE.MeshBasicMaterial
  | THREE.MeshNormalMaterial;

export const SHADING_LABELS: Record<Shading, string> = {
  standard: "Realista",
  toon: "Dibujo animado",
  unlit: "Sin luz (color plano)",
  wireframe: "Malla (alambre)",
  normal: "Arcoíris (normales)",
};

export const PATTERN_LABELS: Record<Pattern, string> = {
  none: "Ninguno",
  checker: "Cuadros",
  stripes: "Rayas",
  dots: "Lunares",
  grid: "Cuadrícula",
  noise: "Grano",
  marble: "Mármol",
  wood: "Madera",
  gradient: "Degradado",
  radial: "Degradado circular",
};

// ---------- Texturas de patrón (máscaras en gris, compartidas) ----------

const SIZE = 256;
const patternCache = new Map<Pattern, THREE.Texture>();

/**
 * Ruido suave (value noise) que se repite sin costuras: con coordenadas u*k, el periodo
 * es k, así el patrón encaja al dar la vuelta a una esfera o al repetirse.
 */
function makeNoise(seed: number) {
  const N = 256;
  const g = new Float32Array(N * N);
  let s = seed;
  for (let i = 0; i < g.length; i++) {
    s = (s * 16807) % 2147483647;
    g[i] = s / 2147483647;
  }
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const n = (x: number, y: number, px: number, py: number) => {
    const at = (a: number, b: number) => g[(((b % py) + py) % py) * N + (((a % px) + px) % px)];
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * xf;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * xf;
    return a + (b - a) * yf;
  };
  /** u, v en 0-1; kx, ky = cuántas celdas de ruido hay a lo ancho y a lo alto. */
  return (u: number, v: number, kx: number, ky: number, oct = 4) => {
    let val = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < oct; o++) {
      const px = Math.min(N, Math.round(kx * f));
      const py = Math.min(N, Math.round(ky * f));
      val += amp * n(u * px, v * py, px, py);
      amp *= 0.5;
      f *= 2;
    }
    return val / (1 - Math.pow(0.5, oct));
  };
}

function patternValue(p: Pattern, u: number, v: number, noise: ReturnType<typeof makeNoise>): number {
  switch (p) {
    case "checker":
      return (Math.floor(u * 2) + Math.floor(v * 2)) % 2;
    case "stripes":
      return Math.floor(u * 2) % 2;
    case "dots": {
      const du = ((u * 2) % 1) - 0.5;
      const dv = ((v * 2) % 1) - 0.5;
      const d = Math.hypot(du, dv);
      return d < 0.28 ? 0 : d < 0.3 ? (d - 0.28) / 0.02 : 1;
    }
    case "grid": {
      const fu = (u * 2) % 1;
      const fv = (v * 2) % 1;
      return fu < 0.05 || fv < 0.05 ? 0 : 1;
    }
    case "noise":
      return noise(u, v, 32, 32, 3);
    case "marble": {
      // Vetas: seno deformado por ruido (u*2 entero para que encaje al repetirse).
      const t = Math.sin((u * 2 + noise(u, v, 4, 4, 5) * 2.4) * Math.PI * 2);
      return Math.pow(0.5 + 0.5 * t, 0.35);
    }
    case "wood": {
      const r = v * 6 + noise(u, v, 4, 4, 3) * 1.6;
      const ring = r - Math.floor(r);
      return Math.min(1, 0.3 + 0.6 * Math.pow(ring, 2.5) + noise(u, v, 64, 4, 2) * 0.2);
    }
    case "gradient":
      return 1 - v;
    case "radial":
      return Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
    default:
      return 1;
  }
}

/** Máscara del patrón: blanco = color principal, negro = color2. */
export function patternTexture(p: Pattern): THREE.Texture | null {
  if (p === "none") return null;
  const hit = patternCache.get(p);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(SIZE, SIZE);
  const noise = makeNoise(p === "wood" ? 7 : p === "marble" ? 3 : 11);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const val = Math.max(0, Math.min(1, patternValue(p, x / SIZE, y / SIZE, noise)));
      const i = (y * SIZE + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(val * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  // Los degradados no se repiten: se estiran una vez sobre el objeto.
  const once = p === "gradient" || p === "radial";
  tex.wrapS = tex.wrapT = once ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace; // es una máscara, no un color
  tex.anisotropy = 4;
  tex.userData.shared = true;
  patternCache.set(p, tex);
  return tex;
}

let toonRamp: THREE.DataTexture | null = null;
function toonGradient() {
  if (!toonRamp) {
    toonRamp = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]), 3, 1);
    toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter;
    toonRamp.needsUpdate = true;
    toonRamp.userData.shared = true;
  }
  return toonRamp;
}

/**
 * Los patrones mezclan color y color2 con la máscara (en vez de multiplicar), y su tamaño
 * se controla por objeto con un uniform: la textura se comparte entre todos.
 */
function addPatternShader(m: AnyMaterial) {
  const uniforms = { uColor2: { value: new THREE.Color("#ffffff") }, uPatternScale: { value: 4 }, uPatternOnce: { value: 0 } };
  m.userData.pattern = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform vec3 uColor2;\nuniform float uPatternScale;\nuniform float uPatternOnce;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
  vec2 patUv = uPatternOnce > 0.5 ? vMapUv : vMapUv * uPatternScale;
  float patMask = texture2D( map, patUv ).r;
  diffuseColor.rgb = mix( uColor2, diffuseColor.rgb, patMask );
#endif`,
      )
      // El brillo (emissive) sigue al patrón: solo brilla la parte del color principal (vetas de lava).
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
#ifdef USE_MAP
  totalEmissiveRadiance *= patMask;
#endif`,
      );
  };
  m.customProgramCacheKey = () => "foundly-pattern";
}

/** Crea el material de una forma según su estilo. */
export function createMaterial(style: MaterialStyle): AnyMaterial {
  let m: AnyMaterial;
  switch (style.shading) {
    case "toon":
      m = new THREE.MeshToonMaterial({ gradientMap: toonGradient() });
      break;
    case "unlit":
      m = new THREE.MeshBasicMaterial();
      break;
    case "normal":
      m = new THREE.MeshNormalMaterial();
      break;
    default:
      // Físico: cristal (transmission), nacarado (iridescence), barniz (clearcoat), terciopelo (sheen).
      m = new THREE.MeshPhysicalMaterial({ iridescenceIOR: 1.5, iridescenceThicknessRange: [150, 600] });
      if (style.shading === "wireframe") m.wireframe = true;
  }
  if (style.pattern !== "none" && !(m instanceof THREE.MeshNormalMaterial)) {
    m.map = patternTexture(style.pattern);
    m.userData.patternOnce = style.pattern === "gradient" || style.pattern === "radial";
    addPatternShader(m);
  }
  return m;
}

/** Pasa las propiedades (ya animadas) al material, sea del tipo que sea. */
export function applyMaterialProps(m: AnyMaterial, p: Props) {
  if (!(m instanceof THREE.MeshNormalMaterial)) m.color.set(p.color);
  if (m instanceof THREE.MeshStandardMaterial) {
    m.roughness = p.roughness;
    m.metalness = p.metalness;
  }
  if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshToonMaterial) {
    m.emissive.set(p.emissive);
    m.emissiveIntensity = p.emissiveIntensity;
  }
  if (m instanceof THREE.MeshPhysicalMaterial) {
    m.transmission = p.transmission;
    m.thickness = p.thickness;
    m.ior = Math.min(2.333, Math.max(1, p.ior));
    m.iridescence = p.iridescence;
    m.clearcoat = p.clearcoat;
    m.clearcoatRoughness = 0.08;
    m.sheen = p.sheen;
    m.sheenColor.set(p.sheenColor);
    m.sheenRoughness = 0.45;
  }
  const pat = m.userData.pattern as { uColor2: { value: THREE.Color }; uPatternScale: { value: number }; uPatternOnce: { value: number } } | undefined;
  if (pat) {
    pat.uColor2.value.set(p.color2);
    pat.uPatternScale.value = Math.max(0.01, p.patternScale);
    pat.uPatternOnce.value = m.userData.patternOnce ? 1 : 0;
  }
}

// ---------- Biblioteca de materiales ----------

export interface MaterialPreset {
  id: string;
  label: string;
  group: "Básicos" | "Metales" | "Cristal y líquidos" | "Especiales" | "Naturales y patrones" | "Estilos";
  style: MaterialStyle;
  /** Lo que cambia. El resto de propiedades de material vuelve a su valor normal. */
  props: Partial<Props>;
  /** Si es false, se conserva el color que ya tuviera el objeto. */
  setsColor: boolean;
}

/** Valores "neutros" de las propiedades de material: al aplicar un preset se parte de aquí. */
export const MATERIAL_RESET: Partial<Props> = {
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
};

const STD: MaterialStyle = { shading: "standard", pattern: "none" };
const P = (
  id: string,
  label: string,
  group: MaterialPreset["group"],
  props: Partial<Props>,
  style: Partial<MaterialStyle> = {},
): MaterialPreset => ({ id, label, group, props, style: { ...STD, ...style }, setsColor: "color" in props });

export const MATERIAL_PRESETS: MaterialPreset[] = [
  // Básicos (conservan el color del objeto)
  P("plastico", "Plástico brillante", "Básicos", { roughness: 0.25, clearcoat: 0.6 }),
  P("mate", "Mate", "Básicos", { roughness: 0.9 }),
  P("arcilla", "Arcilla", "Básicos", { roughness: 1, sheen: 0.3, sheenColor: "#ffffff" }),
  P("goma", "Goma", "Básicos", { roughness: 0.7, clearcoat: 0.15 }),
  P("ceramica", "Cerámica", "Básicos", { roughness: 0.12, clearcoat: 1 }),
  P("caramelo", "Caramelo", "Básicos", { roughness: 0.05, clearcoat: 1, transmission: 0.35, thickness: 1 }),
  // Metales
  P("oro", "Oro", "Metales", { color: "#f5c242", metalness: 1, roughness: 0.22 }),
  P("plata", "Plata", "Metales", { color: "#e6e8ec", metalness: 1, roughness: 0.18 }),
  P("cromo", "Cromo", "Metales", { color: "#ffffff", metalness: 1, roughness: 0.02 }),
  P("cobre", "Cobre", "Metales", { color: "#e08a5a", metalness: 1, roughness: 0.25 }),
  P("bronce", "Bronce", "Metales", { color: "#b38550", metalness: 1, roughness: 0.4 }),
  P("oro-rosa", "Oro rosa", "Metales", { color: "#f0b2a0", metalness: 1, roughness: 0.2 }),
  P("acero", "Acero cepillado", "Metales", { color: "#b8bcc4", metalness: 1, roughness: 0.45, patternScale: 40, color2: "#a3a7af" }, { pattern: "stripes" }),
  P("metal-color", "Metal de color", "Metales", { metalness: 0.9, roughness: 0.3, clearcoat: 1 }),
  // Cristal y líquidos
  P("cristal", "Cristal", "Cristal y líquidos", { color: "#ffffff", transmission: 1, roughness: 0, thickness: 0.6, ior: 1.5 }),
  P("esmerilado", "Cristal esmerilado", "Cristal y líquidos", { color: "#ffffff", transmission: 0.9, roughness: 0.9, thickness: 0.4, ior: 1.25, clearcoat: 1 }),
  P("cristal-color", "Cristal de color", "Cristal y líquidos", { transmission: 1, roughness: 0.05, thickness: 1.2, ior: 1.5 }),
  P("agua", "Agua", "Cristal y líquidos", { color: "#bfe9ff", transmission: 1, roughness: 0, thickness: 1.5, ior: 1.33 }),
  P("hielo", "Hielo", "Cristal y líquidos", { color: "#dff4ff", transmission: 0.85, roughness: 0.35, thickness: 1.5, ior: 1.31 }),
  P("diamante", "Diamante", "Cristal y líquidos", { color: "#ffffff", transmission: 1, roughness: 0, thickness: 2, ior: 2.4, iridescence: 0.3 }),
  P("gel", "Gelatina", "Cristal y líquidos", { transmission: 0.7, roughness: 0.15, thickness: 2, clearcoat: 1 }),
  // Especiales
  P("perla", "Perla", "Especiales", { color: "#f6f1ec", roughness: 0.25, iridescence: 0.7, clearcoat: 1 }),
  P("holografico", "Holográfico", "Especiales", { color: "#d9d9e6", metalness: 1, roughness: 0.15, iridescence: 1 }),
  P("pompa", "Pompa de jabón", "Especiales", { color: "#ffffff", transmission: 1, roughness: 0, thickness: 0.05, iridescence: 1, opacity: 1 }),
  P("terciopelo", "Terciopelo", "Especiales", { roughness: 0.9, sheen: 1, sheenColor: "#ffffff" }),
  P("tela", "Tela", "Especiales", { roughness: 1, sheen: 0.6, sheenColor: "#ffffff", patternScale: 60, color2: "#d0d0d0" }, { pattern: "noise" }),
  P("neon", "Neón", "Especiales", { emissiveIntensity: 2.5, roughness: 0.3 }),
  P("lava", "Lava", "Especiales", { color: "#d63d08", emissive: "#ff5200", emissiveIntensity: 1.1, color2: "#140503", roughness: 0.8, patternScale: 2 }, { pattern: "marble" }),
  // Naturales y patrones
  P("marmol", "Mármol", "Naturales y patrones", { color: "#f4f2ee", color2: "#8f8a85", roughness: 0.15, clearcoat: 0.8, patternScale: 1 }, { pattern: "marble" }),
  P("madera", "Madera", "Naturales y patrones", { color: "#c8925a", color2: "#7a4a24", roughness: 0.6, patternScale: 1 }, { pattern: "wood" }),
  P("piedra", "Piedra", "Naturales y patrones", { color: "#9a958e", color2: "#5f5a55", roughness: 1, patternScale: 6 }, { pattern: "noise" }),
  P("cuadros", "Cuadros", "Naturales y patrones", { color2: "#ffffff", patternScale: 4 }, { pattern: "checker" }),
  P("rayas", "Rayas", "Naturales y patrones", { color2: "#ffffff", patternScale: 6 }, { pattern: "stripes" }),
  P("lunares", "Lunares", "Naturales y patrones", { color2: "#ffffff", patternScale: 5 }, { pattern: "dots" }),
  P("cuadricula", "Cuadrícula", "Naturales y patrones", { color2: "#1b1530", patternScale: 8 }, { pattern: "grid" }),
  P("degradado", "Degradado", "Naturales y patrones", { color2: "#ff8fd0" }, { pattern: "gradient" }),
  P("degradado-circular", "Degradado circular", "Naturales y patrones", { color2: "#2b1d66" }, { pattern: "radial" }),
  // Estilos de render
  P("dibujo", "Dibujo animado", "Estilos", {}, { shading: "toon" }),
  P("plano", "Sin luz (plano)", "Estilos", {}, { shading: "unlit" }),
  P("alambre", "Malla de alambre", "Estilos", { emissiveIntensity: 0.6, emissive: "#7c5cff" }, { shading: "wireframe" }),
  P("arcoiris", "Arcoíris", "Estilos", {}, { shading: "normal" }),
];

export const findPreset = (q: string) => {
  const k = q.trim().toLowerCase();
  return MATERIAL_PRESETS.find((m) => m.id === k || m.label.toLowerCase() === k);
};

/** Propiedades que aplica un preset: neutras + las suyas (+ el color actual si no lo cambia). */
export function presetProps(preset: MaterialPreset): Partial<Props> {
  return { ...MATERIAL_RESET, ...preset.props };
}
