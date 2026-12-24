import Anthropic from "@anthropic-ai/sdk";
import { EDIT_SCENE_TOOL, SCENE_GUIDE, type SceneAction } from "./actions";
import { attachmentLabel, base64Of, blobOf, type Attachment } from "./attachments";

/**
 * Conexión con agentes de IA. Claude va por el SDK oficial; el resto por cualquier
 * API compatible con OpenAI (OpenAI, Gemini, OpenRouter, Groq, Ollama, LM Studio...).
 * La clave se guarda solo en este navegador (localStorage) y se manda directo al proveedor.
 */

export type ProviderId = "claude-ai" | "anthropic" | "openai" | "gemini" | "openrouter" | "groq" | "ollama" | "custom";

export interface ProviderInfo {
  label: string;
  kind: "claude-viewer" | "anthropic" | "openai-compatible";
  baseUrl: string;
  defaultModel: string;
  modelHint: string;
  needsKey: boolean;
  keyHelp: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  "claude-ai": {
    label: "Claude (tu cuenta de claude.ai)",
    kind: "claude-viewer",
    baseUrl: "",
    defaultModel: "",
    modelHint: "",
    needsKey: false,
    keyHelp: "Usa tu propia cuenta de Claude, sin clave. Solo funciona con el editor abierto dentro de claude.ai; la primera vez te pedirá permiso.",
  },
  anthropic: {
    label: "Claude (Anthropic)",
    kind: "anthropic",
    baseUrl: "",
    defaultModel: "claude-opus-5-5",
    modelHint: "claude-opus-5-5",
    needsKey: true,
    keyHelp: "Crea una clave en platform.claude.com → API keys.",
  },
  openai: {
    label: "OpenAI",
    kind: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "",
    modelHint: "nombre del modelo de OpenAI",
    needsKey: true,
    keyHelp: "Crea una clave en platform.openai.com.",
  },
  gemini: {
    label: "Google Gemini",
    kind: "openai-compatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "",
    modelHint: "nombre del modelo de Gemini",
    needsKey: true,
    keyHelp: "Crea una clave en aistudio.google.com.",
  },
  openrouter: {
    label: "OpenRouter (cientos de modelos)",
    kind: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "",
    modelHint: "ej. proveedor/modelo",
    needsKey: true,
    keyHelp: "Crea una clave en openrouter.ai/keys.",
  },
  groq: {
    label: "Groq",
    kind: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "",
    modelHint: "nombre del modelo en Groq",
    needsKey: true,
    keyHelp: "Crea una clave en console.groq.com.",
  },
  ollama: {
    label: "Ollama (local, gratis)",
    kind: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "",
    modelHint: "un modelo con herramientas, ej. qwen o llama",
    needsKey: false,
    keyHelp: "Arranca Ollama con OLLAMA_ORIGINS=* para que el navegador pueda llamarlo.",
  },
  custom: {
    label: "Otro (compatible con OpenAI)",
    kind: "openai-compatible",
    baseUrl: "",
    defaultModel: "",
    modelHint: "modelo",
    needsKey: false,
    keyHelp: "Cualquier servidor con /chat/completions y herramientas (LM Studio, vLLM, Mistral...).",
  },
};

export interface AgentConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface TurnCallbacks {
  /** Texto del modelo a medida que llega. */
  onText: (delta: string) => void;
  /** El modelo quiere aplicar acciones; devuelve el resumen para el modelo. */
  onActions: (actions: SceneAction[]) => string;
}

/** Lo que escribe el usuario en un turno, con sus archivos adjuntos. */
export interface UserMessage {
  text: string;
  attachments: Attachment[];
}

export interface AgentSession {
  send(msg: UserMessage, sceneJson: string, cb: TurnCallbacks, signal: AbortSignal): Promise<void>;
}

const MAX_STEPS = 8;

/** Texto del turno: escena + etiquetas de adjuntos + contenido de los archivos de texto + mensaje. */
function userTurn(msg: UserMessage, sceneJson: string) {
  const files = msg.attachments
    .map((a) =>
      a.kind === "text"
        ? `${attachmentLabel(a)}\n<archivo nombre="${a.name}">\n${a.text}\n</archivo>`
        : attachmentLabel(a),
    )
    .join("\n");
  return `<escena_actual>\n${sceneJson}\n</escena_actual>\n\n${files ? files + "\n\n" : ""}${msg.text || "(mira los adjuntos)"}`;
}

/** Texto corto del turno para el historial de vistas sin memoria de imágenes. */
const shortTurn = (msg: UserMessage) =>
  [...msg.attachments.map(attachmentLabel), msg.text].filter(Boolean).join("\n");

function parseActions(input: unknown): SceneAction[] | null {
  const a = (input as { actions?: unknown } | null)?.actions;
  if (!Array.isArray(a) || !a.every((x) => x && typeof x === "object" && typeof (x as SceneAction).op === "string")) {
    return null;
  }
  return a as SceneAction[];
}

// ---------- Claude ----------

// Modelos que aceptan el reintento automático con otro modelo si el primero rechaza la petición.
const FALLBACK_MODELS = ["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"];

const SUPPORTS_EFFORT = /^claude-(opus-5|sonnet-5|haiku-5|fable|mythos|opus-4-[5-9]|sonnet-4-6)/;

class AnthropicSession implements AgentSession {
  private client: Anthropic;
  private history: Anthropic.Beta.BetaMessageParam[] = [];

  constructor(private cfg: AgentConfig) {
    this.client = new Anthropic({ apiKey: cfg.apiKey, dangerouslyAllowBrowser: true });
  }

  async send(msg: UserMessage, sceneJson: string, cb: TurnCallbacks, signal: AbortSignal) {
    // Si el turno falla a medias, se deshace entero para no dejar un tool_use sin respuesta.
    const mark = this.history.length;
    try {
      await this.run(msg, sceneJson, cb, signal);
    } catch (e) {
      this.history.length = mark;
      throw e;
    }
  }

  private async run(userMsg: UserMessage, sceneJson: string, cb: TurnCallbacks, signal: AbortSignal) {
    const media: Anthropic.Beta.BetaContentBlockParam[] = userMsg.attachments.flatMap(
      (a): Anthropic.Beta.BetaContentBlockParam[] =>
        a.kind === "image"
          ? [{ type: "image", source: { type: "base64", media_type: a.mime as "image/png", data: base64Of(a.dataUrl!) } }]
          : a.kind === "pdf"
            ? [{ type: "document", title: a.name, source: { type: "base64", media_type: "application/pdf", data: base64Of(a.dataUrl!) } }]
            : [],
    );
    this.history.push({
      role: "user",
      content: media.length ? [...media, { type: "text", text: userTurn(userMsg, sceneJson) }] : userTurn(userMsg, sceneJson),
    });
    const model = this.cfg.model || PROVIDERS.anthropic.defaultModel;
    const fallback = FALLBACK_MODELS.includes(model);

    for (let step = 0; step < MAX_STEPS; step++) {
      const stream = this.client.beta.messages.stream(
        {
          model,
          max_tokens: 64000,
          system: SCENE_GUIDE,
          // "effort" solo existe en modelos recientes; en otros daría error 400.
          ...(SUPPORTS_EFFORT.test(model) ? { output_config: { effort: "medium" as const } } : {}),
          tools: [{ ...EDIT_SCENE_TOOL, eager_input_streaming: true }],
          messages: this.history,
          // Reutiliza lo ya enviado en los siguientes pasos del bucle (más barato y rápido).
          cache_control: { type: "ephemeral" },
          ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        },
        { signal },
      );
      stream.on("text", (t) => cb.onText(t));
      const msg = await stream.finalMessage();
      this.history.push({ role: "assistant", content: msg.content });

      if (msg.stop_reason === "refusal") {
        throw new Error("El modelo ha rechazado esta petición. Prueba a reformularla.");
      }
      const toolUses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (!toolUses.length) return;
      if (msg.stop_reason === "max_tokens") {
        throw new Error("La respuesta se cortó por longitud antes de terminar las acciones. Pide algo más pequeño.");
      }

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = toolUses.map((tu) => {
        const actions = parseActions(tu.input);
        if (!actions) {
          return {
            type: "tool_result",
            tool_use_id: tu.id,
            is_error: true,
            content: "INVALID_JSON: 'actions' debe ser un array de objetos con 'op'.",
          };
        }
        return { type: "tool_result", tool_use_id: tu.id, content: cb.onActions(actions) };
      });
      this.history.push({ role: "user", content: results });
    }
    // Se acabaron los pasos con una herramienta pendiente de respuesta del modelo: cerramos el turno.
    this.history.push({ role: "assistant", content: "(He parado aquí: demasiados pasos seguidos.)" });
    cb.onText("\n(He parado aquí para no gastar de más. Dime si sigo.)");
  }
}

// ---------- Compatibles con OpenAI ----------

type OAPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

interface OAMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | OAPart[] | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

class OpenAICompatibleSession implements AgentSession {
  private history: OAMessage[] = [{ role: "system", content: SCENE_GUIDE }];

  constructor(private cfg: AgentConfig) {}

  async send(msg: UserMessage, sceneJson: string, cb: TurnCallbacks, signal: AbortSignal) {
    const mark = this.history.length;
    try {
      await this.run(msg, sceneJson, cb, signal);
    } catch (e) {
      this.history.length = mark;
      throw e;
    }
  }

  private async run(userMsg: UserMessage, sceneJson: string, cb: TurnCallbacks, signal: AbortSignal) {
    const base = (this.cfg.baseUrl || PROVIDERS[this.cfg.provider].baseUrl).replace(/\/+$/, "");
    if (!base) throw new Error("Falta la URL del servidor.");
    if (!this.cfg.model) throw new Error("Escribe el nombre del modelo en Ajustes del agente.");
    if (userMsg.attachments.some((a) => a.kind === "pdf")) {
      throw new Error("Este proveedor no lee PDF directamente. Usa Claude, o manda capturas del PDF como imágenes.");
    }
    const images = userMsg.attachments.filter((a) => a.kind === "image");
    const text = userTurn(userMsg, sceneJson);
    this.history.push({
      role: "user",
      content: images.length
        ? [{ type: "text", text }, ...images.map((a): OAPart => ({ type: "image_url", image_url: { url: a.dataUrl! } }))]
        : text,
    });

    const tool = {
      type: "function",
      function: {
        name: EDIT_SCENE_TOOL.name,
        description: EDIT_SCENE_TOOL.description,
        parameters: EDIT_SCENE_TOOL.input_schema,
      },
    };

    for (let step = 0; step < MAX_STEPS; step++) {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          ...(this.cfg.apiKey ? { Authorization: `Bearer ${this.cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({ model: this.cfg.model, messages: this.history, tools: [tool] }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Error ${res.status} del proveedor: ${body.slice(0, 300)}`);
      }
      const data = await res.json();
      const m = data.choices?.[0]?.message as OAMessage | undefined;
      if (!m) throw new Error("Respuesta vacía del proveedor.");
      this.history.push({ role: "assistant", content: m.content ?? null, tool_calls: m.tool_calls });
      if (typeof m.content === "string" && m.content) cb.onText(m.content);
      if (!m.tool_calls?.length) return;

      for (const call of m.tool_calls) {
        let content: string;
        try {
          const actions = parseActions(JSON.parse(call.function.arguments || "{}"));
          content = actions ? cb.onActions(actions) : "INVALID_JSON: 'actions' debe ser un array de objetos con 'op'.";
        } catch {
          content = "INVALID_JSON: argumentos no son JSON válido.";
        }
        this.history.push({ role: "tool", tool_call_id: call.id, content });
      }
    }
    this.history.push({ role: "assistant", content: "(He parado aquí: demasiados pasos seguidos.)" });
    cb.onText("\n(He parado aquí para no gastar de más. Dime si sigo.)");
  }
}

// ---------- Claude de la propia cuenta (editor abierto dentro de claude.ai) ----------

interface ViewerSampleError {
  code: string;
  message: string;
  text?: string;
}
type ViewerSample = {
  (input: unknown, opts?: Record<string, unknown>): Promise<{ text: string; truncated: boolean }>;
  json: (input: unknown, opts?: Record<string, unknown>) => Promise<unknown>;
  limits: () => Promise<{ tools?: unknown; images?: unknown }>;
};

/** ¿Está la página dentro de un visor de Claude (claude.ai, app de escritorio...)? */
export const inClaudeViewer = () =>
  typeof (window as unknown as { claude?: { use?: unknown } }).claude?.use === "function";

async function getViewerSample(): Promise<ViewerSample | null> {
  if (!inClaudeViewer()) return null;
  try {
    const c = (window as unknown as { claude: { use: (n: string) => Promise<unknown> } }).claude;
    return (await c.use("sample")) as ViewerSample | null;
  } catch {
    return null;
  }
}

function viewerErrorText(e: ViewerSampleError): string {
  switch (e.code) {
    case "not_granted":
      return "No has dado permiso a esta página para usar Claude. Recarga y acéptalo, o usa otro proveedor con tu clave.";
    case "sampling_disabled":
    case "capability_disabled":
    case "not_declared":
      return "Claude no está disponible en esta vista para tu cuenta.";
    case "rate_limited":
      return "Has llegado al límite de uso de Claude por ahora. Espera un poco y vuelve a intentarlo.";
    case "session_expired":
      return "Tu sesión de claude.ai ha caducado. Vuelve a iniciar sesión.";
    case "refused":
      return "Claude ha rechazado esta petición. Prueba a reformularla.";
    case "prompt_too_large":
      return "La escena es demasiado grande para enviarla entera. Prueba con una escena más pequeña.";
    default:
      return e.message || "Error al hablar con Claude. Vuelve a intentarlo.";
  }
}

const JSON_FALLBACK = `

Responde SOLO con un objeto JSON: {"actions": [ ...acciones de edit_scene... ], "reply": "respuesta corta para el usuario"}.
Ejemplo: {"actions":[{"op":"add_object","type":"sphere","name":"Bola","props":{"position":[0,1,0]}}],"reply":"He añadido una bola."}`;

class ClaudeViewerSession implements AgentSession {
  private turns: { role: "user" | "assistant"; content: string }[] = [];

  async send(msg: UserMessage, sceneJson: string, cb: TurnCallbacks, signal: AbortSignal) {
    const sample = await getViewerSample();
    if (!sample) {
      throw new Error("Esta opción solo funciona con el editor abierto dentro de claude.ai. En local, elige Claude con tu clave API u otro proveedor.");
    }
    const limits = await sample.limits().catch(() => null);
    // Las instrucciones van en un primer turno de usuario (aquí no hay "system").
    const history = [{ role: "user" as const, content: SCENE_GUIDE }, ...this.turns];
    if (msg.attachments.some((a) => a.kind === "pdf")) {
      throw new Error("Con tu cuenta de claude.ai aquí no se pueden mandar PDF. Manda capturas como imágenes o pega el texto.");
    }
    const imgs = msg.attachments.filter((a) => a.kind === "image");
    if (imgs.length && !limits?.images) {
      throw new Error("Esta vista de claude.ai no deja mandar imágenes a Claude. Prueba con la app actualizada o con tu clave API.");
    }
    const images = imgs.length ? await Promise.all(imgs.map(blobOf)) : undefined;
    const current = userTurn(msg, sceneJson);
    let reply: string;
    try {
      if (limits?.tools) {
        const r = await sample([...history, { role: "user", content: current }], {
          signal,
          ...(images ? { images } : {}),
          onText: ({ delta }: { delta: string }) => cb.onText(delta),
          tools: [
            {
              name: EDIT_SCENE_TOOL.name,
              description: EDIT_SCENE_TOOL.description,
              inputSchema: EDIT_SCENE_TOOL.input_schema,
              execute: (input: unknown) => {
                const actions = parseActions(input);
                if (!actions) throw new Error("'actions' debe ser un array de objetos con 'op'.");
                return cb.onActions(actions);
              },
            },
          ],
        });
        reply = r.text;
        if (r.truncated) cb.onText("\n(La respuesta se cortó por longitud.)");
      } else {
        // Vista sin herramientas: pedimos las acciones como JSON.
        const r = (await sample.json([...history, { role: "user", content: current + JSON_FALLBACK }], {
          signal,
          cache: false,
          ...(images ? { images } : {}),
        })) as { actions?: unknown; reply?: unknown };
        const actions = parseActions(r);
        if (actions?.length) cb.onActions(actions);
        reply = typeof r?.reply === "string" && r.reply ? r.reply : "Hecho.";
        cb.onText(reply);
      }
    } catch (e) {
      const err = e as ViewerSampleError;
      if (err?.code === "cancelled") throw new Error("cancelado");
      throw new Error(err?.code ? viewerErrorText(err) : String(e));
    }
    // Guardamos solo el texto (sin la escena) para que la conversación no crezca de más.
    this.turns.push({ role: "user", content: shortTurn(msg) }, { role: "assistant", content: reply || "Hecho." });
    if (this.turns.length > 20) this.turns = this.turns.slice(-20);
  }
}

export function createSession(cfg: AgentConfig): AgentSession {
  const kind = PROVIDERS[cfg.provider].kind;
  if (kind === "claude-viewer") return new ClaudeViewerSession();
  return kind === "anthropic" ? new AnthropicSession(cfg) : new OpenAICompatibleSession(cfg);
}
