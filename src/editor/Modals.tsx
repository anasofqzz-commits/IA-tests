import { useEffect, useState, type ReactNode } from "react";
import { useBridge } from "../ai/mcpBridge";
import { I } from "./icons";
import { downloadScene, openSceneFile } from "./LeftPanel";
import { useEditor } from "./store";

/**
 * Copia texto. Dentro de claude.ai o en http el portapapeles moderno puede estar
 * bloqueado; entonces se usa el método antiguo.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <header>
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose}>
            <I.x />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function CopyBlock({ code }: { code: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="code">
      <pre>{code}</pre>
      <button
        className="btn ghost sm"
        onClick={() => {
          copyText(code).then((done) => {
            setOk(done);
            if (done) setTimeout(() => setOk(false), 1500);
          });
        }}
      >
        {ok ? "¡Copiado!" : "Copiar"}
      </button>
    </div>
  );
}

export function ExportModal({ onClose }: { onClose: () => void }) {
  const scene = useEditor((s) => s.scene);
  const states = scene.states.map((s) => s.name);
  const file = `${scene.name.replace(/[^\w-]+/g, "-").toLowerCase() || "escena"}.foundly.json`;
  const snippet = `<div id="agente" style="width:400px;height:400px"></div>
<script type="module">
  import { createPlayer } from "./foundly-player.js";

  const agente = await createPlayer(document.getElementById("agente"), "./${file}");
${states.length ? states.map((s) => `  // agente.play("${s}");`).join("\n") + "\n" : ""}  // agente.play("base");  // volver al inicio
</script>`;

  return (
    <Modal title="Exportar" onClose={onClose}>
      <div className="modal-row">
        <div>
          <b>Archivo de escena</b>
          <p className="hint">El .json con todo: objetos, estados, animaciones y eventos.</p>
        </div>
        <button className="btn primary" onClick={downloadScene}>
          Descargar .json
        </button>
      </div>
      <div className="modal-row col">
        <b>En tu web (Foundly)</b>
        <p className="hint">
          Copia <code>dist-player/foundly-player.js</code> (sale con <code>npm run build:player</code>) y el .json a tu web, y pega
          esto. No necesita React ni pagar nada.
        </p>
        <CopyBlock code={snippet} />
      </div>
      <div className="modal-row col">
        <b>Con React</b>
        <CopyBlock
          code={`import { createPlayer } from "./foundly-player.js";

useEffect(() => {
  let p;
  createPlayer(ref.current, "/${file}").then((x) => (p = x));
  return () => p?.dispose();
}, []);`}
        />
      </div>
    </Modal>
  );
}

export function ShareModal({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="Compartir" onClose={onClose}>
      <p className="hint">
        Todo se guarda en tu navegador. Para trabajar con tu amigo, pásale el archivo o súbelo al repo de GitHub, y él lo abre con
        <b> Menú → Abrir .json</b>.
      </p>
      <div className="modal-row">
        <div>
          <b>Descargar archivo</b>
          <p className="hint">Para mandarlo o subirlo al repo.</p>
        </div>
        <button className="btn primary" onClick={downloadScene}>
          Descargar
        </button>
      </div>
      <div className="modal-row">
        <div>
          <b>Copiar escena</b>
          <p className="hint">Copia el JSON para pegarlo en un chat.</p>
        </div>
        <button
          className="btn ghost"
          onClick={() => {
            copyText(JSON.stringify(useEditor.getState().scene)).then(setCopied);
          }}
        >
          {copied ? "¡Copiado!" : "Copiar"}
        </button>
      </div>
      <div className="modal-row">
        <div>
          <b>Abrir una escena</b>
          <p className="hint">La que te haya pasado tu amigo.</p>
        </div>
        <button className="btn ghost" onClick={() => (openSceneFile(), onClose())}>
          Abrir…
        </button>
      </div>
    </Modal>
  );
}

export function McpModal({ onClose }: { onClose: () => void }) {
  const { status, url, connect, disconnect, lastAction } = useBridge();
  const [u, setU] = useState(url);
  const path = "/ruta/a/IA-tests/mcp/server.mjs";
  return (
    <Modal title="Conectar con MCP" onClose={onClose}>
      <p className="hint">
        Conecta cualquier agente compatible con MCP (Claude Code, Claude Desktop, Cursor…) para que vea y edite esta escena
        desde fuera.
      </p>
      <div className="modal-row col">
        <b>1. Añade el servidor a tu agente</b>
        <p className="hint">Claude Code:</p>
        <CopyBlock code={`claude mcp add foundly-studio -- node ${path}`} />
        <p className="hint">Claude Desktop, Cursor y otros (en su configuración de MCP):</p>
        <CopyBlock
          code={`{
  "mcpServers": {
    "foundly-studio": { "command": "node", "args": ["${path}"] }
  }
}`}
        />
      </div>
      <div className="modal-row col">
        <b>2. Conecta este editor</b>
        <div className="inline">
          <input value={u} onChange={(e) => setU(e.target.value)} />
          {status === "off" ? (
            <button className="btn primary" onClick={() => connect(u)}>
              Conectar
            </button>
          ) : (
            <button className="btn ghost" onClick={disconnect}>
              Desconectar
            </button>
          )}
        </div>
        <p className="hint">
          Estado:{" "}
          <b className={`status-${status}`}>
            {status === "on" ? "conectado" : status === "connecting" ? "buscando el servidor…" : "desconectado"}
          </b>
          {lastAction && ` · último cambio: ${lastAction}`}
        </p>
      </div>
      <p className="hint">
        Herramientas: <code>get_scene</code>, <code>edit_scene</code>, <code>play_state</code>, <code>export_scene</code>.
      </p>
    </Modal>
  );
}
