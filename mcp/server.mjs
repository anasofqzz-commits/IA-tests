#!/usr/bin/env node
// Servidor MCP de Foundly Studio.
// Cualquier agente con MCP (Claude Code, Claude Desktop, Cursor...) puede ver y editar
// la escena abierta en el navegador. El navegador se conecta a este proceso por WebSocket.
//
//   Agente IA  <--stdio/MCP-->  server.mjs  <--WebSocket :4777-->  Foundly Studio (navegador)

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { WebSocketServer } from "ws";
import { z } from "zod";

const PORT = Number(process.env.FOUNDLY_MCP_PORT || 4777);
const log = (...a) => console.error("[foundly-mcp]", ...a); // stdout es del protocolo MCP

let browser = null;
let nextId = 1;
const pending = new Map();

// Solo el editor abierto en este ordenador puede conectarse. Sin esto, cualquier web que
// visites podría conectarse a este puerto, hacerse pasar por el editor y mentirle al agente.
const EXTRA_ORIGINS = (process.env.FOUNDLY_MCP_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
function originAllowed(origin) {
  if (!origin) return true; // clientes que no son navegadores (pruebas locales)
  if (EXTRA_ORIGINS.includes(origin)) return true;
  try {
    const u = new URL(origin);
    return (u.protocol === "http:" || u.protocol === "https:") && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

const wss = new WebSocketServer({
  host: "127.0.0.1",
  port: PORT,
  verifyClient: ({ origin }, done) => {
    const ok = originAllowed(origin);
    if (!ok) log(`conexión rechazada desde ${origin} (añádela a FOUNDLY_MCP_ORIGINS si es tuya)`);
    done(ok, 403, "Origen no permitido");
  },
});
wss.on("listening", () => log(`esperando al editor en ws://127.0.0.1:${PORT}`));
let portError = null;
wss.on("error", (e) => {
  portError =
    e.code === "EADDRINUSE"
      ? `El puerto ${PORT} ya está en uso (¿otro agente tiene abierto Foundly MCP?). Ciérralo o usa FOUNDLY_MCP_PORT.`
      : e.message;
  log("error WebSocket:", portError);
});
wss.on("connection", (ws) => {
  browser = ws;
  log("editor conectado");
  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result);
  });
  ws.on("close", () => {
    if (browser !== ws) return;
    browser = null;
    for (const [id, p] of pending) {
      pending.delete(id);
      p.reject(new Error("El editor se desconectó antes de responder."));
    }
    log("editor desconectado");
  });
});

function ask(type, payload) {
  if (portError) return Promise.reject(new Error(portError));
  if (!browser || browser.readyState !== 1) {
    return Promise.reject(
      new Error("Foundly Studio no está conectado. Abre el editor y pulsa 'Conectar con MCP' → Conectar."),
    );
  }
  const id = nextId++;
  browser.send(JSON.stringify({ id, type, payload }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error("El editor no respondió a tiempo."));
    }, 15000);
  });
}

const text = (t) => ({ content: [{ type: "text", text: typeof t === "string" ? t : JSON.stringify(t) }] });
const safe = (fn) => async (args) => {
  try {
    return text(await fn(args));
  } catch (e) {
    return { ...text(e.message), isError: true };
  }
};

const server = new McpServer({ name: "foundly-studio", version: "0.1.0" });

server.registerTool(
  "get_scene",
  {
    title: "Ver escena",
    description:
      "Devuelve la guía del editor y la escena 3D abierta en Foundly Studio (objetos, estados, eventos). Llámala antes de editar.",
    inputSchema: {},
  },
  safe(() => ask("get_scene")),
);

server.registerTool(
  "edit_scene",
  {
    title: "Editar escena",
    description:
      "Aplica una lista de acciones a la escena en orden (add_object, update_object, delete_object, set_parent, add_state, update_state, delete_state, add_event, clear_events, set_scene, clear_scene). Mira get_scene para el formato.",
    inputSchema: {
      actions: z.array(z.object({ op: z.string() }).catchall(z.any())).describe("Acciones a aplicar en orden"),
    },
  },
  safe(({ actions }) => ask("edit_scene", { actions })),
);

server.registerTool(
  "play_state",
  {
    title: "Probar estado",
    description: "Reproduce en el editor la transición a un estado (por nombre, o 'base').",
    inputSchema: { state: z.string() },
  },
  safe(({ state }) => ask("play_state", { state })),
);

server.registerTool(
  "export_scene",
  {
    title: "Exportar escena",
    description: "Devuelve la escena completa en el formato .json que usa el reproductor.",
    inputSchema: {},
  },
  safe(() => ask("export_scene")),
);

await server.connect(new StdioServerTransport());
log("servidor MCP listo");
