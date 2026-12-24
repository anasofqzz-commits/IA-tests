import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { easings } from "./easing";
import { applyMaterialProps, createMaterial, type AnyMaterial } from "./materials";
import { isLight, resolveProps, styleOf } from "./scene-utils";
import {
  BASE_STATE,
  type Easing,
  type EventTrigger,
  type ObjectType,
  type Props,
  type Scene,
  type SceneObject,
  type Vec3,
} from "./types";

/**
 * Motor 3D compartido por el editor y el reproductor.
 * Convierte una Scene (json) en objetos de three.js, anima transiciones entre estados
 * y aplica las animaciones en bucle.
 */

interface Node {
  id: string;
  type: ObjectType;
  /** Cambia si hay que reconstruir el objeto (tipo, texto o imagen distintos). */
  key: string;
  obj: THREE.Object3D;
  mesh?: THREE.Mesh<THREE.BufferGeometry, AnyMaterial>;
  /** Texto e imagen: su textura tiene transparencia (recorte). */
  cutout?: boolean;
  light?: THREE.PointLight | THREE.DirectionalLight;
  helper?: THREE.Mesh;
  phase: number;
  /** Hay cristal en la escena y este objeto está fuera de él (p. ej. los ojos sobre una burbuja). */
  outsideGlass?: boolean;
}

interface Tween {
  from: Map<string, Props>;
  to: Map<string, Props>;
  start: number;
  duration: number;
  ease: (t: number) => number;
}

export interface RuntimeOptions {
  /** En modo editor se ven las ayudas de las luces y no se disparan eventos. */
  editor?: boolean;
  /** Límite de pixel ratio para no fundir GPUs modestas. */
  maxPixelRatio?: number;
}

export type RuntimeEventListener = (e: { trigger: EventTrigger; objectId: string; objectName: string }) => void;

const DEG = Math.PI / 180;

function makeGeometry(type: ObjectType): THREE.BufferGeometry | null {
  switch (type) {
    case "box":
      return new RoundedBoxGeometry(1, 1, 1, 4, 0.08);
    case "sphere":
      return new THREE.SphereGeometry(0.5, 64, 48);
    case "cylinder":
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 64);
    case "cone":
      return new THREE.ConeGeometry(0.5, 1, 64);
    case "torus":
      return new THREE.TorusGeometry(0.4, 0.15, 32, 96);
    case "capsule":
      return new THREE.CapsuleGeometry(0.3, 0.5, 16, 32);
    case "plane":
      return new THREE.PlaneGeometry(1, 1);
    case "icosahedron":
      return new THREE.IcosahedronGeometry(0.5, 0);
    default:
      return null;
  }
}

/** Si cambia, hay que reconstruir el objeto (tipo, texto, imagen o tipo de material distintos). */
const nodeKey = (o: SceneObject) => {
  const st = styleOf(o);
  return `${o.type}|${o.text ?? ""}|${o.image ?? ""}|${st.shading}|${st.pattern}`;
};

/** Texto como textura (cualquier fuente del sistema, emojis incluidos). */
function textTexture(text: string) {
  const lines = (text || " ").split("\n").slice(0, 60);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  // Textos muy largos: letra más pequeña para que el lienzo no pase del máximo de la GPU (si no, sale en blanco).
  ctx.font = "600 128px Inter, system-ui, sans-serif";
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
  const px = Math.max(8, Math.floor(Math.min(128, (128 * 3800) / widest, 3800 / (lines.length * 1.2 + 0.2))));
  const font = `600 ${px}px Inter, system-ui, sans-serif`;
  ctx.font = font;
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width), 1) + px * 0.4;
  const h = lines.length * px * 1.2 + px * 0.2;
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  ctx.font = font;
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "top";
  ctx.textAlign = "center";
  lines.forEach((l, i) => ctx.fillText(l, c.width / 2, px * 0.1 + i * px * 1.2));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: c.width / c.height, lines: lines.length };
}

function hashPhase(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
const lerpColor = (a: string, b: string, t: number) =>
  a === b ? a : "#" + tmpA.set(a).lerp(tmpB.set(b), t).getHexString();

function lerpProps(a: Props, b: Props, t: number, done = t >= 1): Props {
  return {
    position: lerp3(a.position, b.position, t),
    rotation: lerp3(a.rotation, b.rotation, t),
    scale: lerp3(a.scale, b.scale, t),
    color: lerpColor(a.color, b.color, t),
    opacity: lerp(a.opacity, b.opacity, t),
    roughness: lerp(a.roughness, b.roughness, t),
    metalness: lerp(a.metalness, b.metalness, t),
    emissive: lerpColor(a.emissive, b.emissive, t),
    emissiveIntensity: lerp(a.emissiveIntensity, b.emissiveIntensity, t),
    transmission: lerp(a.transmission, b.transmission, t),
    thickness: lerp(a.thickness, b.thickness, t),
    iridescence: lerp(a.iridescence, b.iridescence, t),
    clearcoat: lerp(a.clearcoat, b.clearcoat, t),
    sheen: lerp(a.sheen, b.sheen, t),
    sheenColor: lerpColor(a.sheenColor, b.sheenColor, t),
    ior: lerp(a.ior, b.ior, t),
    color2: lerpColor(a.color2, b.color2, t),
    patternScale: lerp(a.patternScale, b.patternScale, t),
    intensity: lerp(a.intensity, b.intensity, t),
    // Lo que aparece, aparece al principio; lo que desaparece, al final.
    // "done" va aparte de t: con Muelle o Rebote t pasa de 1 antes de acabar y parpadearía.
    visible: done ? b.visible : a.visible || b.visible,
    anim: b.anim,
  };
}

export class SceneRuntime {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene3 = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly container: HTMLElement;

  private data!: Scene;
  private nodes = new Map<string, Node>();
  private live = new Map<string, Props>();
  private tween: Tween | null = null;
  private hemi = new THREE.HemisphereLight("#ffffff", "#b9b4cc", 0.8);
  private envTexture: THREE.Texture | null = null;
  private raf = 0;
  private clock = new THREE.Clock();
  private resizeObs: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private hovered: string | null = null;
  private downAt = { x: 0, y: 0, touch: false };
  private listeners = new Set<RuntimeEventListener>();
  private frameHooks = new Set<(dt: number) => void>();
  private readonly editor: boolean;
  private helpersVisible: boolean;

  /** Estado de escena actual (o al que se está yendo). */
  currentStateId = BASE_STATE;
  /** Si false, las animaciones en bucle se pausan (útil al editar). */
  loopsEnabled = true;
  private _interactive = true;
  /** Si true, los eventos (clic, hover...) disparan transiciones. */
  get interactive() {
    return this._interactive;
  }
  set interactive(on: boolean) {
    this._interactive = on;
    // Olvida qué había bajo el ratón: si no, al volver a reproducir saltaría un "mouseLeave" viejo.
    this.hovered = null;
    this.renderer.domElement.style.cursor = "";
  }

  constructor(container: HTMLElement, opts: RuntimeOptions = {}) {
    this.container = container;
    this.editor = !!opts.editor;
    this.helpersVisible = this.editor;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.maxPixelRatio ?? 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 500);
    this.scene3.add(this.hemi);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();

    const el = this.renderer.domElement;
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("click", this.onClick);
    el.addEventListener("pointerleave", this.onPointerLeave);

    this.loop();
  }

  // ---------- Escena ----------

  /** Carga o actualiza la escena. Reutiliza los objetos 3D que ya existan. */
  setScene(scene: Scene, stateId = this.currentStateId) {
    this.data = scene;
    this.scene3.background = new THREE.Color(scene.background);
    this.hemi.intensity = scene.ambient;
    const colorSpace = scene.colorProfile === "Linear" ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
    // Cambiar sombras o espacio de color exige recompilar los shaders de los materiales.
    const recompile =
      this.renderer.shadowMap.enabled !== scene.shadows || this.renderer.outputColorSpace !== colorSpace;
    this.renderer.shadowMap.enabled = scene.shadows;
    this.renderer.outputColorSpace = colorSpace;
    this.setEnvironment(scene.environment);

    const seen = new Set<string>();
    for (const o of scene.objects) {
      seen.add(o.id);
      let node = this.nodes.get(o.id);
      if (node && node.key !== nodeKey(o)) {
        this.disposeNode(node);
        node = undefined;
      }
      if (!node) {
        node = this.createNode(o);
        this.nodes.set(o.id, node);
      }
    }
    for (const [id, node] of this.nodes) {
      if (!seen.has(id)) {
        this.disposeNode(node);
        this.nodes.delete(id);
        this.live.delete(id);
      }
    }
    // Jerarquía
    for (const o of scene.objects) {
      const node = this.nodes.get(o.id)!;
      const parent = (o.parentId && this.nodes.get(o.parentId)?.obj) || this.scene3;
      if (node.obj.parent !== parent) parent.add(node.obj);
    }
    // Sombras
    for (const node of this.nodes.values()) {
      if (node.mesh) {
        node.mesh.castShadow = scene.shadows && !["plane", "text", "image"].includes(node.type);
        node.mesh.receiveShadow = scene.shadows;
      }
      if (node.light instanceof THREE.DirectionalLight) node.light.castShadow = scene.shadows;
    }

    if (recompile) for (const n of this.nodes.values()) if (n.mesh) n.mesh.material.needsUpdate = true;

    this.tween = null;
    this.currentStateId = this.stateExists(stateId) ? stateId : BASE_STATE;
    for (const o of scene.objects) this.live.set(o.id, resolveProps(o, this.currentStateId));
    this.updateHelpers();
  }

  getScene() {
    return this.data;
  }

  applyCameraSettings() {
    const c = this.data.camera;
    this.camera.position.set(...c.position);
    this.camera.fov = c.fov;
    this.camera.lookAt(...c.target);
    this.camera.updateProjectionMatrix();
  }

  private stateExists(id: string) {
    return id === BASE_STATE || this.data.states.some((s) => s.id === id);
  }

  /** Transición animada a un estado (por id o por nombre). */
  goToState(idOrName: string, opts: { duration?: number; easing?: Easing; instant?: boolean } = {}) {
    const q = idOrName.toLowerCase();
    const st =
      q === BASE_STATE || q === "base"
        ? { id: BASE_STATE, duration: 0.6, easing: "easeInOut" as Easing }
        : this.data.states.find((s) => s.id === idOrName || s.name.toLowerCase() === q);
    if (!st) {
      console.warn(`[Foundly] Estado "${idOrName}" no existe.`);
      return false;
    }
    this.currentStateId = st.id;
    const to = new Map<string, Props>();
    for (const o of this.data.objects) to.set(o.id, resolveProps(o, st.id));
    const duration = opts.instant ? 0 : (opts.duration ?? st.duration);
    if (duration <= 0) {
      this.tween = null;
      this.live = to;
      return true;
    }
    this.tween = {
      from: new Map(this.live),
      to,
      start: performance.now(),
      duration: duration * 1000,
      ease: easings[opts.easing ?? st.easing] ?? easings.easeInOut,
    };
    return true;
  }

  /** Dispara los eventos "start" de la escena (lo usa el reproductor al cargar). */
  fireStart() {
    for (const o of this.data.objects) this.fire(o, "start");
  }

  on(listener: RuntimeEventListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onFrame(hook: (dt: number) => void) {
    this.frameHooks.add(hook);
    return () => this.frameHooks.delete(hook);
  }

  getObject3D(id: string) {
    return this.nodes.get(id)?.obj;
  }

  /** Busca qué objeto de la escena hay bajo un punto de la pantalla. */
  pick(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets: THREE.Object3D[] = [];
    for (const n of this.nodes.values()) {
      if (n.mesh && n.mesh.visible) targets.push(n.mesh);
      if (n.helper && n.helper.visible) targets.push(n.helper);
    }
    // Una pieza visible dentro de un grupo oculto tampoco se ve: no se puede tocar.
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    const hit = this.raycaster.intersectObjects(targets, false).find((h) => shown(h.object));
    if (!hit) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.objId) o = o.parent;
    return o?.userData.objId ?? null;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener("pointermove", this.onPointerMove);
    el.removeEventListener("pointerdown", this.onPointerDown);
    el.removeEventListener("click", this.onClick);
    el.removeEventListener("pointerleave", this.onPointerLeave);
    for (const n of this.nodes.values()) this.disposeNode(n);
    this.nodes.clear();
    this.envTexture?.dispose();
    this.renderer.dispose();
    el.remove();
  }

  // ---------- Internos ----------

  private setEnvironment(on: boolean) {
    if (on && !this.envTexture) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.scene3.environment = on ? this.envTexture : null;
    this.scene3.environmentIntensity = 0.6;
  }

  private createNode(o: SceneObject): Node {
    const node: Node = { id: o.id, type: o.type, key: nodeKey(o), obj: new THREE.Group(), phase: hashPhase(o.id) };
    const geo = makeGeometry(o.type);
    if (o.type === "text" || o.type === "image") {
      // "Sin luz" muestra la imagen o el texto con sus colores exactos, sin sombras.
      const opts = { side: THREE.DoubleSide, alphaTest: 0.05, transparent: true };
      const mat = styleOf(o).shading === "unlit" ? new THREE.MeshBasicMaterial(opts) : new THREE.MeshStandardMaterial(opts);
      node.cutout = true;
      let geom: THREE.BufferGeometry;
      if (o.type === "text") {
        const { tex, aspect, lines } = textTexture(o.text ?? "");
        mat.map = tex;
        const h = 0.4 * lines;
        geom = new THREE.PlaneGeometry(h * aspect, h);
      } else {
        geom = new THREE.PlaneGeometry(1, 1);
        if (o.image) {
          new THREE.TextureLoader().load(o.image, (tex) => {
            // Si el objeto se borró mientras cargaba, no se usa la textura.
            if (this.nodes.get(o.id) !== node) return tex.dispose();
            tex.colorSpace = THREE.SRGBColorSpace;
            mat.map = tex;
            mat.needsUpdate = true;
          });
        }
      }
      node.mesh = new THREE.Mesh(geom, mat);
      node.mesh.userData.objId = o.id;
      node.obj = node.mesh;
    } else if (geo) {
      const mat = createMaterial(styleOf(o));
      if (o.type === "plane") mat.side = THREE.DoubleSide;
      if (o.type === "icosahedron" && "flatShading" in mat) mat.flatShading = true;
      node.mesh = new THREE.Mesh(geo, mat);
      node.mesh.userData.objId = o.id;
      node.obj = node.mesh;
    } else if (isLight(o.type)) {
      const light =
        o.type === "pointLight" ? new THREE.PointLight("#fff", 10, 0, 2) : new THREE.DirectionalLight("#fff", 2);
      if (light instanceof THREE.DirectionalLight) {
        light.shadow.mapSize.set(2048, 2048);
        light.shadow.camera.left = light.shadow.camera.bottom = -8;
        light.shadow.camera.right = light.shadow.camera.top = 8;
        light.shadow.bias = -0.0005;
        light.shadow.normalBias = 0.02;
        light.shadow.radius = 4;
        this.scene3.add(light.target);
      }
      node.light = light;
      node.obj = light;
      // Bolita visible solo en el editor, para poder seleccionar la luz.
      const helper = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 16, 12),
        new THREE.MeshBasicMaterial({ color: "#ffd84d" }),
      );
      helper.userData.objId = o.id;
      light.add(helper);
      node.helper = helper;
    }
    node.obj.userData.objId = o.id;
    node.obj.name = o.name;
    return node;
  }

  private disposeNode(n: Node) {
    n.obj.removeFromParent();
    if (n.light instanceof THREE.DirectionalLight) n.light.target.removeFromParent();
    // Los hijos se recolocarán en el siguiente setScene.
    for (const child of [...n.obj.children]) if (child !== n.helper) this.scene3.add(child);
    n.mesh?.geometry.dispose();
    const map = n.mesh && "map" in n.mesh.material ? n.mesh.material.map : null;
    if (map && !map.userData.shared) map.dispose(); // los patrones se comparten entre objetos
    n.mesh?.material.dispose();
    n.helper?.geometry.dispose();
    (n.helper?.material as THREE.Material | undefined)?.dispose();
    n.light?.dispose();
  }

  /** Muestra u oculta las bolitas de las luces (solo existen en el editor). */
  setHelpersVisible(on: boolean) {
    this.helpersVisible = on && this.editor;
    this.updateHelpers();
  }

  private updateHelpers() {
    for (const n of this.nodes.values()) if (n.helper) n.helper.visible = this.helpersVisible;
  }

  private applyProps(n: Node, p: Props, time: number) {
    let [px, py, pz] = p.position;
    let [rx, ry, rz] = p.rotation;
    let [sx, sy, sz] = p.scale;

    const a = p.anim;
    if (this.loopsEnabled && a && a.type !== "none") {
      const w = 2 * Math.PI * a.speed;
      const ph = n.phase * 2 * Math.PI;
      const s = Math.sin(w * time + ph);
      switch (a.type) {
        case "float":
          py += s * a.amount;
          break;
        case "spin":
          ry += (360 * a.speed * time) % 360;
          break;
        case "pulse": {
          const k = 1 + s * a.amount;
          sx *= k;
          sy *= k;
          sz *= k;
          break;
        }
        case "wobble":
          rz += s * a.amount;
          break;
        case "blink": {
          const period = 1 / Math.max(a.speed, 0.01);
          // Sin desfase: así los dos ojos parpadean a la vez.
          const local = time % period;
          const dur = 0.16;
          if (local < dur) sy *= 1 - (1 - Math.min(Math.max(a.amount, 0), 1)) * Math.sin((local / dur) * Math.PI);
          break;
        }
        case "talk": {
          const k = Math.abs(Math.sin(w * time + ph)) * (0.6 + 0.4 * Math.abs(Math.sin(w * 0.37 * time)));
          sy *= 1 + a.amount * k;
          sx *= 1 - a.amount * 0.25 * k;
          break;
        }
      }
    }

    n.obj.position.set(px, py, pz);
    n.obj.rotation.set(rx * DEG, ry * DEG, rz * DEG);
    n.obj.scale.set(sx || 1e-4, sy || 1e-4, sz || 1e-4);
    n.obj.visible = p.visible;

    if (n.mesh) {
      const m = n.mesh.material;
      applyMaterialProps(m, p);
      // Lo que está fuera del cristal se pinta después de él (lista de transparentes):
      // si no, el cristal lo "ve" y deja una sombra borrosa al lado (los ojos sobre la burbuja).
      const transparent = p.opacity < 1 || !!n.cutout || !!n.outsideGlass;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.opacity = p.opacity;
      m.depthWrite = p.opacity >= 1 || !!n.cutout;
      // El cristal no tapa la luz como un objeto macizo: sombra solo si es casi opaco.
      if (m instanceof THREE.MeshPhysicalMaterial) n.mesh.castShadow = this.castsShadow(n) && p.transmission < 0.5;
    }
    if (n.light) {
      n.light.color.set(p.color);
      n.light.intensity = p.intensity;
      n.obj.scale.set(1, 1, 1);
    }
  }

  private tmpV = new THREE.Vector3();
  private tmpS = new THREE.Sphere();

  /** Marca qué objetos quedan fuera de todos los cristales visibles. */
  private updateGlassLayering() {
    const glass: THREE.Sphere[] = [];
    for (const n of this.nodes.values()) {
      const m = n.mesh?.material;
      if (n.mesh && m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0 && n.mesh.visible) {
        if (!n.mesh.geometry.boundingSphere) n.mesh.geometry.computeBoundingSphere();
        glass.push(this.tmpS.copy(n.mesh.geometry.boundingSphere!).applyMatrix4(n.mesh.matrixWorld).clone());
      }
    }
    for (const n of this.nodes.values()) {
      if (!n.mesh) continue;
      const m = n.mesh.material;
      const isGlass = m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0;
      if (!glass.length || isGlass) {
        n.outsideGlass = false;
        continue;
      }
      n.mesh.getWorldPosition(this.tmpV);
      n.outsideGlass = !glass.some((g) => g.containsPoint(this.tmpV));
    }
  }

  private castsShadow(n: Node) {
    return !!this.data?.shadows && !["plane", "text", "image"].includes(n.type);
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = this.clock.getDelta();
    const time = this.clock.elapsedTime;

    if (this.tween) {
      const tw = this.tween;
      const raw = Math.min((performance.now() - tw.start) / tw.duration, 1);
      const k = raw >= 1 ? 1 : tw.ease(raw);
      for (const [id, to] of tw.to) {
        const from = tw.from.get(id) ?? to;
        this.live.set(id, lerpProps(from, to, k, raw >= 1));
      }
      if (raw >= 1) {
        this.live = new Map(tw.to);
        this.tween = null;
      }
    }

    for (const [id, n] of this.nodes) {
      const p = this.live.get(id);
      if (p) this.applyProps(n, p, time);
    }
    this.updateGlassLayering();
    for (const hook of this.frameHooks) hook(dt);
    this.renderer.render(this.scene3, this.camera);
  };

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // En pantallas verticales (móvil) se abre el plano para que la escena quepa a lo ancho.
    this.camera.zoom = w < h ? Math.pow(w / h, 0.8) : 1;
    this.camera.updateProjectionMatrix();
  }

  /** Ids del objeto y sus padres, del objeto hacia la raíz. */
  private chain(id: string | null): string[] {
    const out: string[] = [];
    let cur = id ? this.data.objects.find((o) => o.id === id) : undefined;
    while (cur && !out.includes(cur.id)) {
      out.push(cur.id);
      const pid: string | null = cur.parentId;
      cur = pid ? this.data.objects.find((o) => o.id === pid) : undefined;
    }
    return out;
  }

  /** Ejecuta los eventos de un objeto para un disparador. Devuelve si tenía alguno. */
  private fire(o: SceneObject, trigger: EventTrigger) {
    const evs = o.events.filter((e) => e.trigger === trigger);
    if (this.interactive) for (const ev of evs) this.goToState(ev.stateId);
    if (evs.length && trigger !== "click") this.notify(trigger, o);
    return evs.length > 0;
  }

  private notify(trigger: EventTrigger, o: SceneObject) {
    for (const l of this.listeners) l({ trigger, objectId: o.id, objectName: o.name });
  }

  private onPointerMove = (e: PointerEvent) => {
    // Con el dedo no hay "pasar por encima": solo cuenta el toque (clic).
    if (!this.interactive || !this.data || e.pointerType === "touch") return;
    this.setHovered(this.pick(e.clientX, e.clientY));
  };

  /**
   * Al pasar de una pieza a otra del mismo grupo (del ojo al cuerpo) el grupo
   * no recibe "mouseLeave": solo salen/entran los objetos que cambian de verdad.
   */
  private setHovered(id: string | null) {
    if (id === this.hovered) return;
    const before = this.chain(this.hovered);
    const after = this.chain(id);
    this.hovered = id;
    const byId = (x: string) => this.data.objects.find((o) => o.id === x);
    for (const x of before) if (!after.includes(x)) { const o = byId(x); if (o) this.fire(o, "mouseLeave"); }
    for (const x of [...after].reverse()) if (!before.includes(x)) { const o = byId(x); if (o) this.fire(o, "mouseEnter"); }
    this.renderer.domElement.style.cursor = id && this.hasEventUp(id, "click") ? "pointer" : "";
  }

  private onPointerLeave = (e: PointerEvent) => {
    if (this.interactive && this.data && e.pointerType !== "touch") this.setHovered(null);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.downAt = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" };
  };

  private onClick = (e: MouseEvent) => {
    if (!this.interactive || !this.data) return;
    // Si se arrastró para girar la cámara, no es un clic.
    if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > (this.downAt.touch ? 12 : 5)) return;
    const id = this.pick(e.clientX, e.clientY);
    if (!id) return;
    // El clic sube por los padres hasta el primero que tenga eventos de clic.
    for (const x of this.chain(id)) {
      const o = this.data.objects.find((ob) => ob.id === x);
      if (o && this.fire(o, "click")) break;
    }
    const clicked = this.data.objects.find((o) => o.id === id);
    if (clicked) this.notify("click", clicked);
  };

  private hasEventUp(id: string, trigger: EventTrigger) {
    return this.chain(id).some((x) => this.data.objects.find((o) => o.id === x)?.events.some((e) => e.trigger === trigger));
  }
}
