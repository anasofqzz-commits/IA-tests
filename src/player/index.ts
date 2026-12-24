import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SceneRuntime, type RuntimeEventListener } from "../core/runtime";
import { normalizeScene } from "../core/scene-utils";
import { BASE_STATE, type Easing, type Scene } from "../core/types";

/**
 * Reproductor de Foundly Studio: carga una escena exportada y la anima.
 *
 *   const agente = await createPlayer(div, "/agente.foundly.json");
 *   agente.play("hablando");
 */

export interface PlayerOptions {
  /** Permite girar la cámara con el ratón. Por defecto false. */
  orbit?: boolean;
  /** Fondo transparente para que se vea la web de detrás. */
  transparent?: boolean;
  maxPixelRatio?: number;
}

export interface FoundlyPlayer {
  /** Va a un estado por nombre ("hablando") o "base". */
  play(state: string, opts?: { duration?: number; easing?: Easing; instant?: boolean }): boolean;
  /** Nombres de los estados disponibles. */
  states(): string[];
  /** Estado actual. */
  current(): string;
  /** Escucha clics y eventos de la escena. Devuelve una función para dejar de escuchar. */
  on(listener: RuntimeEventListener): () => void;
  /** Cambia la escena sin crear otro reproductor. */
  load(scene: Scene | string): Promise<void>;
  dispose(): void;
  runtime: SceneRuntime;
}

async function fetchScene(src: Scene | string): Promise<Scene> {
  if (typeof src !== "string") return normalizeScene(src);
  const res = await fetch(src);
  if (!res.ok) throw new Error(`[Foundly] No se pudo cargar ${src} (${res.status})`);
  return normalizeScene(await res.json());
}

export async function createPlayer(
  container: HTMLElement,
  src: Scene | string,
  opts: PlayerOptions = {},
): Promise<FoundlyPlayer> {
  const runtime = new SceneRuntime(container, { maxPixelRatio: opts.maxPixelRatio });
  let cleanupOrbit: (() => void) | undefined;
  let orbit: OrbitControls | undefined;

  const load = async (s: Scene | string) => {
    const scene = await fetchScene(s);
    runtime.setScene(scene, scene.startStateId || BASE_STATE);
    if (opts.transparent) runtime.scene3.background = null;
    runtime.applyCameraSettings();
    if (orbit) {
      orbit.target.set(...scene.camera.target);
      orbit.update();
    }
    runtime.fireStart();
  };
  try {
    await load(src);
  } catch (e) {
    // Si la escena no carga, no dejamos un lienzo vacío colgando en la página.
    runtime.dispose();
    throw e;
  }

  if (opts.orbit) {
    orbit = new OrbitControls(runtime.camera, runtime.renderer.domElement);
    orbit.target.set(...runtime.getScene().camera.target);
    orbit.enableDamping = true;
    const o = orbit;
    const off = runtime.onFrame(() => o.update());
    cleanupOrbit = () => {
      off();
      o.dispose();
    };
  }

  return {
    play: (state, o) => runtime.goToState(state, o),
    states: () => runtime.getScene().states.map((s) => s.name),
    current: () => {
      const id = runtime.currentStateId;
      return runtime.getScene().states.find((s) => s.id === id)?.name ?? "base";
    },
    on: (l) => runtime.on(l) as () => void,
    load,
    dispose: () => {
      cleanupOrbit?.();
      runtime.dispose();
    },
    runtime,
  };
}

export type { Scene } from "../core/types";
