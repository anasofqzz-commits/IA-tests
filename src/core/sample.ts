import { createObject, emptyScene, uid } from "./scene-utils";
import type { Props, Scene, SceneObject } from "./types";

/** Escena de ejemplo: un agente tipo mascota con estados hablando / pensando / feliz. */
export function sampleAgentScene(): Scene {
  const scene = emptyScene();
  scene.name = "Agente Foundly";
  scene.camera = { position: [0, 2.3, 6.2], target: [0, 1.25, 0], fov: 38 };
  const [sun, floor] = scene.objects;
  floor.base.color = "#ebe7fa";
  sun.base.position = [2.5, 6, 4];

  const objs: SceneObject[] = [sun, floor];
  const add = (type: SceneObject["type"], name: string, parent: SceneObject | null, p: Partial<Props>) => {
    const o = createObject(type, name, p);
    o.parentId = parent?.id ?? null;
    objs.push(o);
    return o;
  };

  const glow = { color: "#9ef0ff", emissive: "#6fe6ff", emissiveIntensity: 1.4, roughness: 0.2 };

  const agent = add("group", "Agente", null, {
    position: [0, 1.25, 0],
    anim: { type: "float", amount: 0.08, speed: 0.4 },
  });
  add("sphere", "Cuerpo", agent, { position: [0, 0, 0], scale: [1.45, 1.35, 1.3], color: "#7c5cff", roughness: 0.28 });
  add("sphere", "Cara", agent, {
    position: [0, 0.06, 0.42],
    scale: [1.0, 0.72, 0.5],
    color: "#1b1530",
    roughness: 0.12,
    metalness: 0.2,
  });
  const eyeL = add("sphere", "Ojo izquierdo", agent, {
    position: [-0.2, 0.12, 0.66],
    scale: [0.15, 0.24, 0.08],
    ...glow,
    anim: { type: "blink", amount: 0.1, speed: 0.28 },
  });
  const eyeR = add("sphere", "Ojo derecho", agent, {
    position: [0.2, 0.12, 0.66],
    scale: [0.15, 0.24, 0.08],
    ...glow,
    anim: { type: "blink", amount: 0.1, speed: 0.28 },
  });
  const mouth = add("box", "Boca", agent, {
    position: [0, -0.14, 0.66],
    scale: [0.2, 0.04, 0.04],
    ...glow,
  });
  add("cylinder", "Antena", agent, { position: [0, 0.88, 0], scale: [0.05, 0.4, 0.05], color: "#7c5cff" });
  const bulb = add("sphere", "Bombilla", agent, {
    position: [0, 1.12, 0],
    scale: [0.17, 0.17, 0.17],
    color: "#ffd84d",
    emissive: "#ffb800",
    emissiveIntensity: 0.6,
    anim: { type: "pulse", amount: 0.1, speed: 1 },
  });
  const armL = add("capsule", "Brazo izquierdo", agent, {
    position: [-0.8, -0.15, 0],
    rotation: [0, 0, -15],
    scale: [0.55, 0.6, 0.55],
    color: "#6a4bf0",
  });
  const armR = add("capsule", "Brazo derecho", agent, {
    position: [0.8, -0.15, 0],
    rotation: [0, 0, 15],
    scale: [0.55, 0.6, 0.55],
    color: "#6a4bf0",
  });
  add("pointLight", "Luz rosa", null, { position: [-2.2, 2.6, 2], color: "#ff9ad9", intensity: 14 });

  const talking = { id: uid("s"), name: "hablando", duration: 0.35, easing: "easeOut" as const };
  const thinking = { id: uid("s"), name: "pensando", duration: 0.6, easing: "easeInOut" as const };
  const happy = { id: uid("s"), name: "feliz", duration: 0.7, easing: "spring" as const };
  scene.states = [talking, thinking, happy];

  // hablando
  mouth.overrides[talking.id] = { scale: [0.2, 0.06, 0.04], anim: { type: "talk", amount: 2.5, speed: 2.6 } };
  bulb.overrides[talking.id] = { emissiveIntensity: 1.6 };

  // pensando
  for (const eye of [eyeL, eyeR]) {
    const [x, y, z] = eye.base.position;
    eye.overrides[thinking.id] = { position: [x + 0.07, y + 0.07, z], scale: [0.15, 0.2, 0.08] };
  }
  mouth.overrides[thinking.id] = { position: [0.06, -0.15, 0.66], scale: [0.1, 0.04, 0.04] };
  agent.overrides[thinking.id] = { rotation: [0, 0, 7] };
  bulb.overrides[thinking.id] = {
    color: "#6ee7ff",
    emissive: "#3fd4ff",
    emissiveIntensity: 1.2,
    anim: { type: "pulse", amount: 0.25, speed: 2 },
  };
  armR.overrides[thinking.id] = { position: [0.55, -0.2, 0.55], rotation: [-40, 0, 60] };

  // feliz
  for (const eye of [eyeL, eyeR]) eye.overrides[happy.id] = { scale: [0.17, 0.07, 0.08] };
  mouth.overrides[happy.id] = { scale: [0.32, 0.09, 0.04] };
  armL.overrides[happy.id] = { position: [-0.85, 0.45, 0], rotation: [0, 0, 35] };
  armR.overrides[happy.id] = { position: [0.85, 0.45, 0], rotation: [0, 0, -35] };
  agent.overrides[happy.id] = { anim: { type: "float", amount: 0.16, speed: 1.3 } };
  bulb.overrides[happy.id] = { color: "#ffe066", emissiveIntensity: 1.5 };

  agent.events.push({ id: uid("e"), trigger: "click", stateId: happy.id });
  agent.events.push({ id: uid("e"), trigger: "mouseLeave", stateId: "base" });

  scene.objects = objs;
  return scene;
}
