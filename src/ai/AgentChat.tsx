import { useEffect, useMemo, useRef, useState } from "react";
import { useEditor } from "../editor/store";
import { I } from "../editor/icons";
import { openFilePicker } from "../editor/layout";
import { applyActions, describeScene } from "./actions";
import { ACCEPT_FILES, makeCutout, readAttachment, type Attachment } from "./attachments";
import { useBridge } from "./mcpBridge";
import { createSession, inClaudeViewer, PROVIDERS, type AgentConfig, type ProviderId } from "./providers";

const CFG_KEY = "foundly-studio:agent";

const SUGGESTIONS = [
  "Haz un logo 3D",
  "Crea un personaje mascota",
  "Haz que el agente salude",
  "Escena de producto con luces",
  "Haz un portfolio 3D",
];

interface Msg {
  role: "user" | "assistant" | "note" | "error";
  text: string;
  files?: Attachment[];
}

const MAX_FILES = 6;

function friendlyError(e: unknown, viewer = false): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (viewer && /failed to fetch|connection error|networkerror|load failed/i.test(msg)) {
    return "No se pudo hablar con Claude desde esta vista. Recarga la página y vuelve a intentarlo.";
  }
  if (/failed to fetch|connection error|networkerror|load failed/i.test(msg)) {
    return "No se pudo conectar con el proveedor. Revisa tu internet y la URL. Si es Ollama, arráncalo con OLLAMA_ORIGINS=*. Dentro de claude.ai el chat no puede salir a internet: usa la versión local (npm run dev).";
  }
  if (/401|invalid x-api-key|authentication|incorrect api key/i.test(msg)) return "La clave API no es válida. Revísala en los ajustes del agente.";
  if (/429|rate limit/i.test(msg)) return "El proveedor dice que vas demasiado rápido o sin saldo. Espera un poco y vuelve a intentarlo.";
  if (/404|model.*not.*found|not_found/i.test(msg)) return "Ese modelo no existe en este proveedor. Revisa el nombre del modelo.";
  return msg;
}

function loadCfg(): AgentConfig {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) ?? "");
    if (c && c.provider in PROVIDERS) return c;
  } catch {
    /* sin config */
  }
  // Dentro de claude.ai se usa la cuenta del propio usuario: sin clave y funciona al momento.
  if (inClaudeViewer()) return { provider: "claude-ai", apiKey: "", model: "", baseUrl: "" };
  return { provider: "anthropic", apiKey: "", model: PROVIDERS.anthropic.defaultModel, baseUrl: "" };
}

export function AgentChat({ onOpenMcp, hidden }: { onOpenMcp: () => void; hidden?: boolean }) {
  const [cfg, setCfg] = useState<AgentConfig>(loadCfg);
  const [showSettings, setShowSettings] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Attachment[]>([]);
  const [dragOver, setDragOver] = useState(false);
  // Todos los adjuntos de la conversación, por número, para que la IA los use después.
  const filesRef = useRef<{ next: number; all: Map<number, Attachment> }>({ next: 1, all: new Map() });
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const mcpStatus = useBridge((s) => s.status);

  const info = PROVIDERS[cfg.provider];
  const ready =
    info.kind === "claude-viewer"
      ? inClaudeViewer()
      : (!info.needsKey || !!cfg.apiKey) && (info.kind === "anthropic" || !!cfg.model);
  // Una conversación por configuración: si cambias de proveedor, empieza de cero.
  const session = useMemo(() => createSession(cfg), [cfg]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs]);

  const saveCfg = (c: AgentConfig) => {
    setCfg(c);
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(c));
    } catch {
      /* sin almacenamiento: la config dura hasta recargar */
    }
    setMsgs([]);
    setPending([]);
    filesRef.current = { next: 1, all: new Map() };
  };

  const addFiles = async (list: FileList | File[]) => {
    const files = Array.from(list);
    if (!files.length) return;
    const room = MAX_FILES - pending.length;
    if (room <= 0) {
      setMsgs((m) => [...m, { role: "error", text: `Máximo ${MAX_FILES} archivos por mensaje.` }]);
      return;
    }
    for (const f of files.slice(0, room)) {
      try {
        const reg = filesRef.current;
        const a = await readAttachment(f, reg.next);
        reg.next++;
        setPending((p) => [...p, a]);
      } catch (e) {
        setMsgs((m) => [...m, { role: "error", text: e instanceof Error ? e.message : String(e) }]);
      }
    }
  };

  const pickFiles = () => openFilePicker(ACCEPT_FILES, true, addFiles);

  const send = async (raw: string) => {
    const text = raw.trim();
    const files = pending;
    if ((!text && !files.length) || busy) return;
    if (!ready) {
      setShowSettings(true);
      return;
    }
    setInput("");
    setPending([]);
    for (const a of files) filesRef.current.all.set(a.n, a);
    setBusy(true);
    setMsgs((m) => [...m, { role: "user", text, files }, { role: "assistant", text: "" }]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let applied = false;

    const appendText = (delta: string) =>
      setMsgs((m) => {
        const last = m[m.length - 1];
        if (last?.role === "assistant") return [...m.slice(0, -1), { ...last, text: last.text + delta }];
        return [...m, { role: "assistant", text: delta }];
      });

    try {
      await session.send({ text, attachments: files }, describeScene(useEditor.getState().scene), {
        onText: appendText,
        onActions: (actions) => {
          const ed = useEditor.getState();
          const r = applyActions(ed.scene, actions, {
            resolveImage: (ref, opts) => {
              const a = filesRef.current.all.get(Number(ref));
              if (!a) throw new Error(`no hay adjunto ${ref}`);
              if (a.kind !== "image" || !a.img) throw new Error(`el adjunto ${ref} no es una imagen`);
              return makeCutout(a, opts);
            },
          });
          ed.setScene(r.scene);
          applied = true;
          setMsgs((m) => [
            ...m.filter((x) => !(x.role === "assistant" && !x.text)),
            { role: "note", text: `✦ ${r.log.length} cambio${r.log.length === 1 ? "" : "s"}${r.errors.length ? ` · ${r.errors.length} error(es)` : ""}` },
            { role: "assistant", text: "" },
          ]);
          return [...r.log, ...r.errors.map((e) => `ERROR ${e}`)].join("\n") || "sin cambios";
        },
      }, ctrl.signal);
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setMsgs((m) => [...m, { role: "error", text: friendlyError(e, info.kind === "claude-viewer") }]);
        // Si no llegó a cambiar nada, devolvemos el mensaje y los adjuntos a la caja para reintentar.
        if (!applied) {
          setInput((cur) => cur || text);
          setPending((cur) => (cur.length ? cur : files));
        }
      }
    } finally {
      setMsgs((m) => m.filter((x) => !(x.role === "assistant" && !x.text)));
      setBusy(false);
      abortRef.current = null;
    }
  };

  return (
    <div
      className={`agent ${dragOver ? "drag-over" : ""}`}
      hidden={hidden}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragOver(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      <div className="agent-scroll" ref={listRef}>
        {msgs.length === 0 ? (
          <div className="agent-empty">
            <h3>¡A construir!</h3>
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chip" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        ) : (
          <div className="msgs">
            {msgs.map((m, i) => (
              <div key={i} className={`msg msg-${m.role}`}>
                {m.files && m.files.length > 0 && (
                  <div className="msg-files">
                    {m.files.map((a) => (
                      <FileThumb key={a.n} a={a} />
                    ))}
                  </div>
                )}
                {m.text}
              </div>
            ))}
            {busy && <div className="msg msg-note typing">Pensando…</div>}
          </div>
        )}
      </div>

      <div className="agent-cards">
        <button className="card" onClick={() => setShowSettings((v) => !v)}>
          <div>
            <b>{ready ? info.label : "Conecta tu agente de IA"}</b>
            <span>
              {ready
                ? info.kind === "claude-viewer"
                  ? "Sin clave, con tu cuenta"
                  : cfg.model || info.defaultModel
                : "Claude, OpenAI, Gemini, Ollama…"}
            </span>
          </div>
          <span className={`pill ${ready ? "ok" : ""}`}>{ready ? "Listo" : "Gratis"}</span>
        </button>
        {showSettings && <AgentSettings cfg={cfg} onSave={(c) => (saveCfg(c), setShowSettings(false))} />}
        <button className="card card-soft card-mcp" onClick={onOpenMcp}>
          <I.bot />
          <div>
            <b>Conectar con MCP</b>
            <span>{mcpStatus === "on" ? "Conectado: tu agente ya puede editar" : "Construye con herramientas de agente."}</span>
          </div>
          {mcpStatus === "on" && <span className="dot-on" />}
        </button>
      </div>

      <form
        className="prompt"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        {pending.length > 0 && (
          <div className="prompt-files">
            {pending.map((a) => (
              <FileThumb key={a.n} a={a} onRemove={() => setPending((p) => p.filter((x) => x !== a))} />
            ))}
          </div>
        )}
        <textarea
          value={input}
          placeholder={pending.length ? "¿Qué hago con esto? Ej: anima la pelotita" : SUGGESTIONS[2]}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button type="button" className="prompt-btn prompt-attach" title="Adjuntar imagen o archivo" onClick={pickFiles}>
          <I.clip />
        </button>
        {busy ? (
          <button type="button" className="prompt-btn" title="Parar" onClick={() => abortRef.current?.abort()}>
            <I.stop />
          </button>
        ) : (
          <button type="submit" className="prompt-btn" title="Enviar">
            <I.enter />
          </button>
        )}
      </form>
    </div>
  );
}

function FileThumb({ a, onRemove }: { a: Attachment; onRemove?: () => void }) {
  return (
    <div className="file-thumb" title={a.name}>
      {a.kind === "image" ? <img src={a.dataUrl} alt={a.name} /> : <span className="file-ext">{a.kind === "pdf" ? "PDF" : (a.name.split(".").pop() ?? "TXT").slice(0, 4).toUpperCase()}</span>}
      <span className="file-n">{a.n}</span>
      {onRemove && (
        <button type="button" className="file-x" title="Quitar" onClick={onRemove}>
          <I.x width={12} height={12} />
        </button>
      )}
    </div>
  );
}

function AgentSettings({ cfg, onSave }: { cfg: AgentConfig; onSave: (c: AgentConfig) => void }) {
  const [c, setC] = useState(cfg);
  const info = PROVIDERS[c.provider];
  return (
    <div className="settings">
      <label>
        Proveedor
        <select
          value={c.provider}
          onChange={(e) => {
            const p = e.target.value as ProviderId;
            setC({ provider: p, apiKey: p === cfg.provider ? cfg.apiKey : "", model: PROVIDERS[p].defaultModel, baseUrl: "" });
          }}
        >
          {Object.entries(PROVIDERS).map(([id, p]) => (
            <option key={id} value={id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {(info.needsKey || c.provider === "custom") && (
        <label>
          Clave API
          <input
            type="password"
            value={c.apiKey}
            placeholder={info.needsKey ? "pega tu clave" : "opcional"}
            onChange={(e) => setC({ ...c, apiKey: e.target.value.trim() })}
          />
        </label>
      )}
      {info.kind !== "claude-viewer" && (
        <label>
          Modelo
          <input value={c.model} placeholder={info.modelHint} onChange={(e) => setC({ ...c, model: e.target.value.trim() })} />
        </label>
      )}
      {info.kind === "openai-compatible" && (
        <label>
          URL del servidor
          <input
            value={c.baseUrl}
            placeholder={info.baseUrl || "https://…/v1"}
            onChange={(e) => setC({ ...c, baseUrl: e.target.value.trim() })}
          />
        </label>
      )}
      <p className="hint">
        {info.keyHelp}
        {info.needsKey && " La clave se guarda solo en este navegador y va directa al proveedor."}
      </p>
      <button className="btn primary" onClick={() => onSave(c)}>
        Guardar
      </button>
    </div>
  );
}
