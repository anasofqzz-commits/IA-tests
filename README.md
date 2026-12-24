# Foundly Studio

Editor 3D de animaciones propio y gratis, hecho para crear el agente animado de Foundly
(y lo que queráis) **sin gastar tokens en animaciones**: diseñáis en el editor, exportáis un
`.json` y en la web solo hace falta `agente.play("hablando")`.

![Foundly Studio](docs/preview.png)

## Arrancar

```bash
npm install
npm run dev
```

Abre http://localhost:5173. La escena se guarda sola en tu navegador.

## Qué tiene

| Zona | Opciones |
| --- | --- |
| **Izquierda** | Menú (nuevo, abrir/descargar `.json`, ejemplo), pestañas **Agente** y **Capas**, `+` añadir, historial (deshacer/rehacer) |
| **Agente** | Chat de IA que edita la escena. Funciona con Claude, OpenAI, Gemini, OpenRouter, Groq, Ollama o cualquier API compatible con OpenAI. Tarjeta **Conectar con MCP** |
| **Capas** | Árbol de objetos, arrastrar para agrupar, doble clic para renombrar, ojo para ocultar |
| **Barra de herramientas** | Seleccionar · Encuadre (guarda la cámara) · Formas · Objetos 3D · Texto · Biblioteca · Imagen · Comentarios · ▶ Reproducir |
| **Derecha** | Zoom, Compartir, Exportar · **Estados** · Página (fondo, perfil de color, ajustar a cuadrícula) · luz/entorno · inspector del objeto: transformación, material, animación en bucle y eventos |

### Estados (lo importante para el agente)

Cada escena tiene **estados** (`hablando`, `pensando`, `feliz`…). Elige un estado arriba a la derecha
y lo que cambies se guarda **solo en ese estado** (las etiquetas en morado son las cambiadas).
Al ir a un estado, todo se anima con la duración y la curva del estado (lineal, suave, muelle, rebote…).

**Animaciones en bucle** por objeto (y distintas por estado): flotar, girar, latir, balancear,
parpadear y hablar (boca).

**Eventos**: al empezar, al hacer clic, al pasar o quitar el ratón → ir a un estado.

### Atajos

`V` seleccionar · `W`/`E`/`R` mover/rotar/escalar · `T` texto · `C` comentarios · `P` reproducir ·
`Supr` borrar · `Ctrl+D` duplicar · `Ctrl+Z` / `Ctrl+Shift+Z` deshacer/rehacer · `Esc` salir.

### Materiales

En *Material* de cualquier forma:

- **Biblioteca de materiales** con vista previa: plásticos, cerámica, caramelo, metales (oro, plata,
  cromo, cobre, bronce, oro rosa, acero cepillado), cristal, esmerilado, agua, hielo, diamante,
  gelatina, perla, holográfico, pompa de jabón, terciopelo, tela, neón, lava, mármol, madera,
  piedra y patrones. Toca uno y luego ajusta lo que quieras (un solo Ctrl+Z lo deshace).
- **Estilo**: realista, dibujo animado, sin luz (color plano), malla de alambre o arcoíris.
- **Patrón**: cuadros, rayas, lunares, cuadrícula, grano, mármol, madera y degradados, con
  *Color 2* y *Repetir*.
- Valores finos: opacidad, rugosidad, metal, brillo, **Cristal** (con *Rugosidad* alta es
  esmerilado y lo de dentro se ve difuminado), **Grosor**, **Refracción**, **Nacarado**,
  **Barniz** y **Terciopelo**. Todos se pueden animar entre estados.

*Biblioteca → Muestrario de materiales* enseña todos juntos. La IA conoce la biblioteca por su
nombre ("ponle oro", "hazlo de cristal", "estilo dibujo animado"). Ejemplo listo en *Biblioteca → Agente burbuja de cristal*: una bola lechosa con una
nube de colores difuminada dentro que gira despacio. La IA conoce la receta, así que puedes
pedirle cosas así o mandarle una imagen para copiar.

### Móvil, iPad y PC

En pantallas estrechas (móvil, iPad en vertical) el 3D ocupa toda la pantalla. Arriba hay una
barra con **Agente IA**, **Capas**, deshacer/rehacer, reproducir y **Ajustes**. Los paneles se
abren encima: desde abajo en el móvil (toca el asa para agrandarlos) y desde el lado en la tablet.
Las herramientas están en una barra abajo que se desliza. Con un objeto seleccionado aparecen
Mover/Rotar/Escalar, Ajustes y Borrar. Para meter un objeto en un grupo sin arrastrar, usa
*Ajustes → Dentro de*.

## Usarlo en Foundly (o en cualquier web)

```bash
npm run build:player
```

Copia `dist-player/foundly-player.js` y tu `.foundly.json` a la web:

```html
<div id="agente" style="width:400px;height:400px"></div>
<script type="module">
  import { createPlayer } from "./foundly-player.js";
  const agente = await createPlayer(document.getElementById("agente"), "./agente.foundly.json", { transparent: true });
  agente.play("hablando");      // cuando la IA responde
  agente.play("pensando");      // mientras espera
  agente.play("base");          // volver al inicio
  agente.on((e) => console.log(e.trigger, e.objectName)); // clics, hover...
</script>
```

Ejemplo funcionando: con `npm run dev`, abre http://localhost:5173/examples/player.html

## Conectar agentes de IA

**Dentro de claude.ai** (abriendo el editor como artifact): el chat usa tu propia cuenta de
Claude, sin clave. La primera vez pide permiso. "Descargar .json" también funciona ahí.

**Desde el chat del editor en local**: pulsa *Conecta tu agente de IA*, elige proveedor, pega la clave
y el modelo. La clave se queda en tu navegador y va directa al proveedor. Con Claude se usa
`claude-opus-5-5` por defecto (con reintento automático en otro modelo si rechaza una petición).
Ollama es local y gratis (arráncalo con `OLLAMA_ORIGINS=*`).

**Imágenes y archivos en el chat**: pulsa el clip, pega una imagen o arrástrala al chat
(imágenes, PDF y archivos de texto, hasta 6 por mensaje). Ejemplo: sube una foto y escribe
"¿Ves la imagen? Quiero que me animes esa pelotita". La IA ve la imagen y puede meterla en la
escena entera o solo una parte: la recorta, le quita el fondo liso, le da forma redonda si hace
falta, y luego la anima. Los PDF solo van con Claude por clave API. Los demás proveedores
necesitan un modelo que vea imágenes.

**Por MCP** (Claude Code, Claude Desktop, Cursor…):

```bash
claude mcp add foundly-studio -- node /ruta/completa/a/IA-tests/mcp/server.mjs
```

Luego en el editor: *Conectar con MCP → Conectar*. El agente tiene las herramientas
`get_scene`, `edit_scene`, `play_state` y `export_scene`.

Por seguridad, el servidor solo acepta el editor abierto en `localhost` o `127.0.0.1`: otra web
no puede conectarse y hacerse pasar por él. Si abres el editor desde otra dirección tuya,
añádela con `FOUNDLY_MCP_ORIGINS=https://tu-direccion` al arrancar el servidor.

## Estructura

```
src/core/      motor 3D (three.js) compartido por editor y reproductor + formato de escena
src/editor/    interfaz del editor (paneles, viewport, estado)
src/ai/        acciones de la IA, proveedores, chat y puente MCP
src/player/    reproductor ligero para webs
mcp/server.mjs servidor MCP
examples/      agente de ejemplo + página de prueba del reproductor
```

## Trabajar en equipo

Cada uno en su rama, y las escenas como archivos `.foundly.json` dentro del repo
(por ejemplo en `examples/` o una carpeta `escenas/`). Para pasarle una escena a tu compañero,
súbela o mándasela, y que la abra con *Menú → Abrir .json*.
