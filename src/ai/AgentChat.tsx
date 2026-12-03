import { useEffect, useMemo, useRef, useState } from "react";
import { useEditor } from "../editor/store";
import { I } from "../editor/icons";
import { applyActions, describeScene } from "./actions";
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
}

function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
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

export function AgentChat({ onOpenMcp }: { onOpenMcp: () => void }) {
  const [cfg, setCfg] = useState<AgentConfig>(loadCfg);
  const [showSettings, setShowSettings] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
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
  };

  const send = async (text: string) => {
    text = text.trim();
    if (!text || busy) return;
    if (!ready) {
      setShowSettings(true);
      return;
    }
    setInput("");
    setBusy(true);
    setMsgs((m) => [...m, { role: "user", text }, { role: "assistant", text: "" }]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const appendText = (delta: string) =>
      setMsgs((m) => {
        const last = m[m.length - 1];
        if (last?.role === "assistant") return [...m.slice(0, -1), { ...last, text: last.text + delta }];
        return [...m, { role: "assistant", text: delta }];
      });

    try {
      await session.send(text, describeScene(useEditor.getState().scene), {
        onText: appendText,
        onActions: (actions) => {
          const ed = useEditor.getState();
          const r = applyActions(ed.scene, actions);
          ed.setScene(r.scene);
          setMsgs((m) => [
            ...m.filter((x) => !(x.role === "assistant" && !x.text)),
            { role: "note", text: `✦ ${r.log.length} cambio${r.log.length === 1 ? "" : "s"}${r.errors.length ? ` · ${r.errors.length} error(es)` : ""}` },
            { role: "assistant", text: "" },
          ]);
          return [...r.log, ...r.errors.map((e) => `ERROR ${e}`)].join("\n") || "sin cambios";
        },
      }, ctrl.signal);
    } catch (e) {
      if (!ctrl.signal.aborted) setMsgs((m) => [...m, { role: "error", text: friendlyError(e) }]);
    } finally {
      setMsgs((m) => m.filter((x) => !(x.role === "assistant" && !x.text)));
      setBusy(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="agent">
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
        <button className="card card-soft" onClick={onOpenMcp}>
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
        <textarea
          value={input}
          placeholder={SUGGESTIONS[2]}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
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
