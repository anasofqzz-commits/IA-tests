import { create } from "zustand";
import { useEditor } from "../editor/store";
import { viewportApi } from "../editor/Viewport";
import { applyActions, describeScene, SCENE_GUIDE, type SceneAction } from "./actions";

/** Conexión del editor con el servidor MCP local (mcp/server.mjs). */

type Status = "off" | "connecting" | "on";

interface BridgeState {
  status: Status;
  url: string;
  lastAction: string;
  connect: (url?: string) => void;
  disconnect: () => void;
}

let ws: WebSocket | null = null;

function safeGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
let retry = 0;
let wanted = false;

function handle(type: string, payload: Record<string, unknown> | undefined): unknown {
  const ed = useEditor.getState();
  switch (type) {
    case "get_scene":
      return `${SCENE_GUIDE}\n\n<escena_actual>\n${describeScene(ed.scene)}\n</escena_actual>`;
    case "edit_scene": {
      const r = applyActions(ed.scene, (payload?.actions ?? []) as SceneAction[]);
      ed.setScene(r.scene);
      useBridge.setState({ lastAction: r.log.slice(-1)[0] ?? "" });
      return [...r.log, ...r.errors.map((e) => `ERROR ${e}`)].join("\n") || "sin cambios";
    }
    case "play_state": {
      const name = String(payload?.state ?? "base");
      const ok = viewportApi.runtime?.goToState(name);
      return ok ? `reproduciendo "${name}"` : `el estado "${name}" no existe`;
    }
    case "export_scene":
      return JSON.stringify(ed.scene);
    default:
      throw new Error(`petición desconocida: ${type}`);
  }
}

export const useBridge = create<BridgeState>((set, get) => ({
  status: "off",
  url: safeGet("foundly-studio:mcp-url") ?? "ws://127.0.0.1:4777",
  lastAction: "",
  connect: (url = get().url) => {
    wanted = true;
    try {
      localStorage.setItem("foundly-studio:mcp-url", url);
    } catch {
      /* navegador sin almacenamiento: no pasa nada */
    }
    ws?.close();
    set({ status: "connecting", url });
    let sock: WebSocket;
    try {
      sock = new WebSocket(url);
    } catch {
      wanted = false;
      return set({ status: "off" }); // URL no válida o bloqueada
    }
    ws = sock;
    sock.onopen = () => {
      retry = 0;
      set({ status: "on" });
    };
    sock.onmessage = (ev) => {
      let msg: { id: number; type: string; payload?: Record<string, unknown> };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      try {
        sock.send(JSON.stringify({ id: msg.id, result: handle(msg.type, msg.payload) }));
      } catch (e) {
        sock.send(JSON.stringify({ id: msg.id, error: e instanceof Error ? e.message : String(e) }));
      }
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      if (!wanted) return set({ status: "off" });
      set({ status: "connecting" });
      setTimeout(() => wanted && !ws && get().connect(), Math.min(1000 * 2 ** retry++, 10000));
    };
  },
  disconnect: () => {
    wanted = false;
    ws?.close();
    ws = null;
    set({ status: "off" });
  },
}));
