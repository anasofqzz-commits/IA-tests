import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { SceneRuntime } from "../core/runtime";
import { isLight, uid } from "../core/scene-utils";
import type { Vec3 } from "../core/types";
import { useEditor } from "./store";

const RAD = 180 / Math.PI;
const round = (v: number) => Math.round(v * 1000) / 1000;
const DEFAULT_DIST = 7;

/** Acceso al runtime desde otros paneles (guardar cámara, zoom...). */
export const viewportApi: {
  runtime?: SceneRuntime;
  orbit?: OrbitControls;
  setZoom?: (pct: number) => void;
  frameSelection?: () => void;
} = {};

export function Viewport() {
  const hostRef = useRef<HTMLDivElement>(null);
  const commentsRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; pos: Vec3 } | null>(null);
  const tool = useEditor((s) => s.tool);
  const comments = useEditor((s) => s.scene.comments);

  useEffect(() => {
    const host = hostRef.current!;
    const runtime = new SceneRuntime(host, { editor: true });
    runtime.loopsEnabled = false;
    runtime.interactive = false;
    viewportApi.runtime = runtime;

    const cam = runtime.camera;
    const st0 = useEditor.getState();
    cam.position.set(...st0.scene.camera.position);
    cam.fov = st0.scene.camera.fov;
    cam.updateProjectionMatrix();

    const orbit = new OrbitControls(cam, runtime.renderer.domElement);
    orbit.target.set(...st0.scene.camera.target);
    orbit.enableDamping = true;
    orbit.update();
    viewportApi.orbit = orbit;

    const grid = new THREE.GridHelper(40, 80, "#b9b3d6", "#d9d5ea");
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.5;
    grid.position.y = 0.001;
    runtime.scene3.add(grid);

    const gizmo = new TransformControls(cam, runtime.renderer.domElement);
    // Con el dedo hace falta un gizmo más grande para poder agarrarlo.
    gizmo.setSize(window.matchMedia("(pointer: coarse)").matches ? 1.15 : 0.8);
    const gizmoHelper = gizmo.getHelper();
    runtime.scene3.add(gizmoHelper);

    const box = new THREE.BoxHelper(new THREE.Object3D(), "#7c5cff");
    box.visible = false;
    runtime.scene3.add(box);

    let dragging = false;
    // Vista del editor guardada al pulsar ▶ para recuperarla al volver a editar.
    let editorView: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    gizmo.addEventListener("dragging-changed", (e) => {
      dragging = !!e.value;
      orbit.enabled = !e.value;
      if (e.value) useEditor.getState().checkpoint();
    });
    gizmo.addEventListener("objectChange", () => {
      const st = useEditor.getState();
      const o = gizmo.object;
      const id = o?.userData.objId as string | undefined;
      if (!o || !id) return;
      const obj = st.scene.objects.find((x) => x.id === id);
      if (!obj) return;
      // Solo se guarda lo que cambia el gizmo: si se mueve un objeto en un estado,
      // ese estado no se queda también con una copia de la rotación y la escala.
      const props: Parameters<typeof st.updateProps>[1] = {};
      if (gizmo.mode === "translate") props.position = [round(o.position.x), round(o.position.y), round(o.position.z)];
      else if (gizmo.mode === "rotate")
        props.rotation = [round(o.rotation.x * RAD), round(o.rotation.y * RAD), round(o.rotation.z * RAD)];
      else if (!isLight(obj.type)) props.scale = [round(o.scale.x), round(o.scale.y), round(o.scale.z)];
      st.updateProps(id, props, { history: false });
    });

    // --- sincronizar estado del editor -> 3D ---
    const sync = () => {
      const st = useEditor.getState();
      if (st.playing) return;
      runtime.setScene(st.scene, st.editingStateId);
      const target = st.selectedId ? runtime.getObject3D(st.selectedId) : undefined;
      if (target && st.tool === "select") {
        if (gizmo.object !== target) gizmo.attach(target);
        gizmo.setMode(st.gizmo);
      } else gizmo.detach();
      const snap = st.scene.snap;
      gizmo.setTranslationSnap(snap > 0 ? snap : null);
      gizmo.setRotationSnap(snap > 0 ? THREE.MathUtils.degToRad(15) : null);
      gizmo.setScaleSnap(snap > 0 ? snap : null);
    };
    sync();

    const unsub = useEditor.subscribe((st, prev) => {
      if (st.playing !== prev.playing) {
        if (st.playing) {
          editorView = { pos: cam.position.clone(), target: orbit.target.clone() };
          gizmo.detach();
          box.visible = false;
          grid.visible = false;
          runtime.setHelpersVisible(false);
          runtime.setScene(st.scene, st.scene.startStateId);
          runtime.applyCameraSettings();
          orbit.target.set(...st.scene.camera.target);
          orbit.update();
          runtime.loopsEnabled = true;
          runtime.interactive = true;
          runtime.fireStart();
        } else {
          runtime.loopsEnabled = false;
          runtime.interactive = false;
          grid.visible = true;
          runtime.setHelpersVisible(true);
          if (editorView) {
            cam.position.copy(editorView.pos);
            orbit.target.copy(editorView.target);
            cam.fov = st.scene.camera.fov;
            cam.updateProjectionMatrix();
            orbit.update();
            editorView = null;
          }
          sync();
        }
        return;
      }
      if (st.playing) {
        // En modo play, pulsar un estado lo reproduce con su transición.
        if (st.editingStateId !== prev.editingStateId) runtime.goToState(st.editingStateId);
        return;
      }
      if (st.scene === prev.scene && st.editingStateId !== prev.editingStateId) {
        runtime.goToState(st.editingStateId);
        const t = st.selectedId ? runtime.getObject3D(st.selectedId) : undefined;
        if (t && st.tool === "select") gizmo.attach(t);
        return;
      }
      if (
        st.scene !== prev.scene ||
        st.selectedId !== prev.selectedId ||
        st.gizmo !== prev.gizmo ||
        st.tool !== prev.tool
      )
        sync();
    });

    // --- por frame: caja de selección, comentarios, zoom ---
    const v = new THREE.Vector3();
    const offFrame = runtime.onFrame(() => {
      orbit.update();
      const st = useEditor.getState();
      const sel = !st.playing && st.selectedId ? runtime.getObject3D(st.selectedId) : undefined;
      if (sel && sel.visible) {
        box.setFromObject(sel);
        box.visible = true;
      } else box.visible = false;

      const el = commentsRef.current;
      if (el) {
        const rect = host.getBoundingClientRect();
        for (const child of Array.from(el.children) as HTMLElement[]) {
          const c = st.scene.comments.find((x) => x.id === child.dataset.id);
          if (!c) continue;
          v.set(...c.position).project(cam);
          child.style.display = v.z < 1 && !st.playing ? "" : "none";
          child.style.transform = `translate(${((v.x + 1) / 2) * rect.width}px, ${((1 - v.y) / 2) * rect.height}px)`;
        }
      }
      const zoom = Math.round((DEFAULT_DIST / cam.position.distanceTo(orbit.target)) * 100);
      if (zoom !== st.zoom) st.setZoom(zoom);
    });

    viewportApi.setZoom = (pct) => {
      const dir = cam.position.clone().sub(orbit.target).normalize();
      cam.position.copy(orbit.target).addScaledVector(dir, (DEFAULT_DIST * 100) / pct);
    };
    viewportApi.frameSelection = () => {
      const st = useEditor.getState();
      const o = st.selectedId ? runtime.getObject3D(st.selectedId) : undefined;
      const b = new THREE.Box3();
      if (o) b.setFromObject(o);
      else
        for (const x of st.scene.objects) {
          const obj = runtime.getObject3D(x.id);
          if (obj && x.type !== "plane" && !isLight(x.type)) b.expandByObject(obj);
        }
      if (b.isEmpty()) return;
      const center = b.getCenter(new THREE.Vector3());
      const size = b.getSize(new THREE.Vector3()).length();
      const dir = cam.position.clone().sub(orbit.target).normalize();
      orbit.target.copy(center);
      cam.position.copy(center).addScaledVector(dir, Math.max(size * 1.6, 1.5));
    };

    // --- clic: seleccionar / comentar ---
    let downAt = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => (downAt = { x: e.clientX, y: e.clientY });
    const groundHit = (e: MouseEvent): Vec3 | null => {
      const rect = runtime.renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
        cam,
      );
      const hits = ray.intersectObjects(runtime.scene3.children, true).filter((h) => h.object.userData.objId);
      const p = hits[0]?.point ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v);
      return p ? [round(p.x), round(p.y), round(p.z)] : null;
    };
    const onUp = (e: PointerEvent) => {
      const slop = e.pointerType === "touch" ? 12 : 4; // el dedo tiembla más que el ratón
      if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > slop || dragging) return;
      const st = useEditor.getState();
      if (st.playing) return;
      if (st.tool === "comment") {
        const pos = groundHit(e);
        const rect = host.getBoundingClientRect();
        if (pos) setDraft({ x: e.clientX - rect.left, y: e.clientY - rect.top, pos });
        return;
      }
      if (gizmo.axis) return; // clic sobre el gizmo
      st.select(runtime.pick(e.clientX, e.clientY));
    };
    const canvas = runtime.renderer.domElement;
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);

    return () => {
      unsub();
      offFrame();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      gizmo.detach();
      gizmo.dispose();
      orbit.dispose();
      runtime.dispose();
      delete viewportApi.runtime;
    };
  }, []);

  // Enter y blur pueden llegar los dos: el ref asegura que solo se guarda una vez.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const saveComment = (text: string) => {
    const d = draftRef.current;
    draftRef.current = null;
    if (d && text.trim()) {
      const c = { id: uid("c"), position: d.pos, text: text.trim(), author: "Yo" };
      useEditor.getState().setScene((s) => ({ ...s, comments: [...s.comments, c] }));
    }
    setDraft(null);
  };

  return (
    <div className={`viewport ${tool === "comment" ? "is-commenting" : ""}`}>
      <div ref={hostRef} className="viewport-canvas" />
      <div ref={commentsRef} className="comments-layer">
        {comments.map((c, i) => (
          <div key={c.id} data-id={c.id} className="comment-pin">
            <span className="comment-dot" tabIndex={0}>{i + 1}</span>
            <div className="comment-bubble">
              <b>{c.author}</b>
              <p>{c.text}</p>
              <button
                onClick={() =>
                  useEditor.getState().setScene((s) => ({ ...s, comments: s.comments.filter((x) => x.id !== c.id) }))
                }
              >
                Resolver
              </button>
            </div>
          </div>
        ))}
      </div>
      {draft && (
        <form
          className="comment-draft"
          style={{ left: draft.x, top: draft.y }}
          onSubmit={(e) => {
            e.preventDefault();
            saveComment(new FormData(e.currentTarget).get("t") as string);
          }}
        >
          <input
            name="t"
            autoFocus
            placeholder="Escribe un comentario…"
            onBlur={(e) => saveComment(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && saveComment("")}
          />
        </form>
      )}
    </div>
  );
}
