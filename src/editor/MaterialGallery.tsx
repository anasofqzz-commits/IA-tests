import { useEffect, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { applyMaterialProps, createMaterial, MATERIAL_PRESETS, presetProps, type MaterialPreset } from "../core/materials";
import { defaultProps } from "../core/scene-utils";

/**
 * Galería de materiales con bolitas de vista previa renderizadas de verdad
 * (con el mismo motor que la escena), una por fotograma para no trabar la página.
 */

const PREVIEW_COLOR = "#8f7bff"; // color de muestra para los materiales que conservan el del objeto
const SIZE = 96;
const cache = new Map<string, string>();
const listeners = new Set<() => void>();
let queue: MaterialPreset[] | null = null;

let r: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; mesh: THREE.Mesh } | null = null;
function previewRenderer() {
  if (r) return r;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE);
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // Fondo a cuadros detrás de la bola: así se nota si un material es transparente.
  const bg = document.createElement("canvas");
  bg.width = bg.height = 64;
  const g = bg.getContext("2d")!;
  g.fillStyle = "#ecebf1";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#d9d7e2";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(x * 8, y * 8, 8, 8);
  const bgTex = new THREE.CanvasTexture(bg);
  bgTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = bgTex;
  const key = new THREE.DirectionalLight("#ffffff", 2.2);
  key.position.set(2, 3, 4);
  scene.add(key, new THREE.AmbientLight("#ffffff", 0.5));
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0, 5);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32));
  // Una barrita detrás para que se vea la refracción de los cristales.
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3, 0.35), new THREE.MeshStandardMaterial({ color: "#ffcf4a" }));
  bar.position.set(0.25, 0, -1.6);
  bar.rotation.z = 0.5;
  scene.add(mesh, bar);
  r = { renderer, scene, camera, mesh };
  return r;
}

function renderPreview(preset: MaterialPreset) {
  const { renderer, scene, camera, mesh } = previewRenderer();
  const mat = createMaterial(preset.style);
  const props = { ...defaultProps("sphere"), color: PREVIEW_COLOR, ...presetProps(preset) };
  if (!preset.setsColor) props.color = PREVIEW_COLOR;
  if (preset.id === "neon") props.emissive = PREVIEW_COLOR;
  applyMaterialProps(mat, props);
  mat.transparent = props.opacity < 1;
  mat.opacity = props.opacity;
  mesh.material = mat;
  renderer.render(scene, camera);
  cache.set(preset.id, renderer.domElement.toDataURL("image/png"));
  mat.dispose();
}

function pump() {
  if (!queue?.length) return;
  const next = queue.shift()!;
  try {
    renderPreview(next);
  } catch {
    cache.set(next.id, "");
  }
  listeners.forEach((l) => l());
  requestAnimationFrame(pump);
}

function usePreviews() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    if (!queue) {
      queue = MATERIAL_PRESETS.slice();
      requestAnimationFrame(pump);
    }
    return () => void listeners.delete(l);
  }, []);
  return cache;
}

const GROUPS = Array.from(new Set(MATERIAL_PRESETS.map((m) => m.group)));

export function MaterialGallery({ onPick, current }: { onPick: (id: string) => void; current?: string }) {
  const previews = usePreviews();
  const [group, setGroup] = useState<string>(GROUPS[0]);
  const list = MATERIAL_PRESETS.filter((m) => m.group === group);
  return (
    <div className="mat-gallery">
      <div className="mat-tabs" role="tablist">
        {GROUPS.map((g) => (
          <button key={g} role="tab" aria-selected={g === group} className={g === group ? "on" : ""} onClick={() => setGroup(g)}>
            {g}
          </button>
        ))}
      </div>
      <div className="mat-grid">
        {list.map((m) => {
          const src = previews.get(m.id);
          return (
            <button key={m.id} className={"mat-swatch" + (current === m.id ? " on" : "")} title={m.label} onClick={() => onPick(m.id)}>
              {src ? <img src={src} alt="" draggable={false} /> : <span className="mat-loading" />}
              <span className="mat-name">{m.label}</span>
            </button>
          );
        })}
      </div>
      <p className="hint">{list.some((m) => !m.setsColor) ? "Los de color violeta usan el color que ya tenga el objeto." : "Toca uno para aplicarlo. Luego puedes ajustar los valores."}</p>
    </div>
  );
}
