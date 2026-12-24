import { MATERIAL_PRESETS, presetProps } from "./materials";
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

/**
 * Agente burbuja: bola de cristal lechoso con una nube de colores difuminada dentro.
 * Ejemplo del material Cristal (esmerilado + nacarado + barniz).
 */
export function bubbleAgentScene(): Scene {
  const scene = emptyScene();
  scene.name = "Agente burbuja";
  scene.background = "#f4f3f8";
  scene.shadows = false;
  scene.ambient = 0.9;
  scene.camera = { position: [0, 1.2, 5.2], target: [0, 1.2, 0], fov: 38 };
  const [sun] = scene.objects;
  sun.base.position = [2, 5, 5];
  sun.base.intensity = 1.6;
  const objs: SceneObject[] = [sun];
  const add = (type: SceneObject["type"], name: string, parent: SceneObject | null, p: Partial<Props>) => {
    const o = createObject(type, name, p);
    o.parentId = parent?.id ?? null;
    objs.push(o);
    return o;
  };

  const agent = add("group", "Burbuja", null, { position: [0, 1.2, 0], anim: { type: "float", amount: 0.06, speed: 0.4 } });
  // La nube gira despacio dentro del cristal: los colores se mueven y se mezclan.
  const cloud = add("group", "Nube", agent, { position: [0, 0, -0.08], anim: { type: "spin", amount: 0, speed: 0.04 } });
  const blob = (name: string, color: string, position: Props["position"], scale: Props["scale"]) =>
    add("sphere", name, cloud, { position, scale, color, emissive: color, emissiveIntensity: 0.65 });
  blob("Rosa", "#ff5c93", [-0.11, 0.29, -0.02], [0.73, 0.6, 0.52]);
  blob("Naranja", "#ff9a4a", [0.11, 0.05, 0.02], [0.69, 0.69, 0.52]);
  blob("Amarillo", "#f0ff5a", [0, -0.27, -0.02], [0.73, 0.52, 0.52]);
  blob("Azul", "#7fd8ff", [-0.43, -0.04, -0.06], [0.3, 0.39, 0.35]);
  blob("Verde", "#9dffb0", [0.4, -0.08, -0.06], [0.3, 0.35, 0.35]);
  const glass = add("sphere", "Cristal", agent, {
    position: [0, 0, 0],
    scale: [2, 2, 2],
    color: "#ffffff",
    roughness: 0.9,
    transmission: 0.9,
    thickness: 0.4,
    ior: 1.25,
    iridescence: 0.8,
    clearcoat: 1,
  });
  const eye = (name: string, x: number) =>
    add("sphere", name, agent, {
      position: [x, -0.08, 0.97],
      scale: [0.18, 0.18, 0.1],
      color: "#050505",
      roughness: 0.08,
      clearcoat: 1,
      anim: { type: "blink", amount: 0.1, speed: 0.25 },
    });
  const eyeL = eye("Ojo izquierdo", -0.4);
  const eyeR = eye("Ojo derecho", 0.4);

  const happy = { id: uid("s"), name: "feliz", duration: 0.5, easing: "spring" as const };
  const thinking = { id: uid("s"), name: "pensando", duration: 0.8, easing: "easeInOut" as const };
  scene.states = [happy, thinking];
  // feliz: ojos sonrientes, la nube brilla y gira más rápido, da saltitos
  for (const e of [eyeL, eyeR]) e.overrides[happy.id] = { scale: [0.2, 0.08, 0.1], position: [e.base.position[0], -0.02, 0.98] };
  cloud.overrides[happy.id] = { anim: { type: "spin", amount: 0, speed: 0.25 } };
  agent.overrides[happy.id] = { anim: { type: "float", amount: 0.14, speed: 1.4 } };
  // pensando: mira hacia arriba y la nube se calma
  for (const e of [eyeL, eyeR]) e.overrides[thinking.id] = { position: [e.base.position[0] * 0.9, 0.18, 0.93] };
  agent.overrides[thinking.id] = { rotation: [-8, 0, 6] };
  glass.overrides[thinking.id] = { roughness: 1 };

  agent.events.push({ id: uid("e"), trigger: "click", stateId: happy.id });
  agent.events.push({ id: uid("e"), trigger: "mouseLeave", stateId: "base" });

  scene.objects = objs;
  return scene;
}

/** Muestrario: una pieza por cada material de la biblioteca, girando despacio. */
export function materialShowcaseScene(): Scene {
  const scene = emptyScene();
  scene.name = "Muestrario de materiales";
  scene.background = "#e9e7ef";
  scene.shadows = false;
  scene.camera = { position: [0, 0, 21], target: [0, 0, 0], fov: 40 };
  const [sun] = scene.objects;
  sun.base.position = [3, 5, 8];
  sun.base.intensity = 2;
  const objs: SceneObject[] = [sun];
  // Barra detrás para que se note la refracción de los cristales.
  const bar = createObject("box", "Barra de fondo", { position: [0, 0, -3], scale: [30, 0.4, 0.4], color: "#ffcf4a" });
  objs.push(bar);
  const cols = 9;
  const rows = Math.ceil(MATERIAL_PRESETS.length / cols);
  MATERIAL_PRESETS.forEach((m, i) => {
    const x = ((i % cols) - (cols - 1) / 2) * 1.5;
    const y = ((rows - 1) / 2 - Math.floor(i / cols)) * 1.5;
    const o = createObject(i % 3 === 1 ? "torus" : "sphere", m.label, {
      position: [x, y, 0],
      scale: [1.1, 1.1, 1.1],
      color: "#8f7bff",
      ...presetProps(m),
      ...(m.setsColor ? {} : { color: "#8f7bff" }),
      ...(m.id === "neon" ? { emissive: "#8f7bff" } : {}),
      anim: { type: "spin", amount: 0, speed: 0.15 },
    });
    o.material = { ...m.style };
    objs.push(o);
  });
  scene.objects = objs;
  return scene;
}
