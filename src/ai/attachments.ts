/**
 * Archivos que el usuario comparte con la IA en el chat (imágenes, textos, PDF).
 * Cada adjunto tiene un número dentro de la conversación ("adjunto 1", "adjunto 2"...)
 * para que la IA pueda meter esa imagen en la escena (recortada, sin fondo...) y animarla.
 */

export interface Attachment {
  /** Número dentro de la conversación (1, 2, 3...). */
  n: number;
  name: string;
  kind: "image" | "text" | "pdf";
  mime: string;
  /** Imagen (reducida) o PDF como data URL. */
  dataUrl?: string;
  /** Contenido de los archivos de texto. */
  text?: string;
  width?: number;
  height?: number;
  /** Imagen ya decodificada, para recortarla al momento. */
  img?: HTMLImageElement;
}

const MAX_IMAGE_SIDE = 1568; // lo que los modelos miran sin reducir
const MAX_TEXT = 100_000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const TEXT_EXT = /\.(txt|md|markdown|json|csv|tsv|xml|html?|css|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|rb|php|sh|ya?ml|toml|ini|sql|log|svg)$/i;

export const ACCEPT_FILES =
  "image/*,application/pdf,text/*,.md,.json,.csv,.tsv,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.rb,.php,.sh,.yml,.yaml,.toml,.ini,.sql,.log";

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error("No se pudo leer la imagen."));
    img.src = src;
  });

const readAs = (file: Blob, how: "dataUrl" | "text") =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => fail(new Error("No se pudo leer el archivo."));
    if (how === "dataUrl") r.readAsDataURL(file);
    else r.readAsText(file);
  });

function hasAlpha(mime: string) {
  return /png|webp|gif|svg/.test(mime);
}

/** Lee un archivo y lo prepara para mandarlo a la IA. */
export async function readAttachment(file: File, n: number): Promise<Attachment> {
  const name = file.name || (file.type.startsWith("image/") ? "imagen" : "archivo");
  if (file.type.startsWith("image/") && file.type !== "image/svg+xml") {
    const src = await readAs(file, "dataUrl");
    const big = await loadImage(src);
    // Reducimos para no gastar de más y que quepa en el guardado.
    const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(big.naturalWidth, big.naturalHeight));
    const w = Math.max(1, Math.round(big.naturalWidth * k));
    const h = Math.max(1, Math.round(big.naturalHeight * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(big, 0, 0, w, h);
    const alpha = hasAlpha(file.type);
    const dataUrl = canvas.toDataURL(alpha ? "image/png" : "image/jpeg", 0.9);
    const img = await loadImage(dataUrl);
    return { n, name, kind: "image", mime: alpha ? "image/png" : "image/jpeg", dataUrl, width: w, height: h, img };
  }
  if (file.type === "application/pdf" || /\.pdf$/i.test(name)) {
    if (file.size > MAX_PDF_BYTES) throw new Error(`"${name}" es demasiado grande (máx. 20 MB).`);
    return { n, name, kind: "pdf", mime: "application/pdf", dataUrl: await readAs(file, "dataUrl") };
  }
  if (file.type.startsWith("text/") || TEXT_EXT.test(name) || /json|xml|javascript/.test(file.type)) {
    let text = await readAs(file, "text");
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + "\n…(recortado)";
    return { n, name, kind: "text", mime: file.type || "text/plain", text };
  }
  throw new Error(`No puedo leer "${name}". Prueba con una imagen, un PDF o un archivo de texto.`);
}

/** Descripción corta para el texto del mensaje (la IA ve el número y el nombre). */
export function attachmentLabel(a: Attachment) {
  if (a.kind === "image") return `[Adjunto ${a.n}: imagen "${a.name}", ${a.width}x${a.height}px]`;
  if (a.kind === "pdf") return `[Adjunto ${a.n}: PDF "${a.name}"]`;
  return `[Adjunto ${a.n}: archivo "${a.name}"]`;
}

export const base64Of = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(",") + 1);

/**
 * Convierte el data URL en Blob sin red. Ojo: fetch(dataUrl) está bloqueado dentro
 * de claude.ai (la página no puede hacer peticiones) y fallaba con "Failed to fetch".
 */
export async function blobOf(a: Attachment): Promise<Blob> {
  const url = a.dataUrl!;
  const comma = url.indexOf(",");
  const meta = url.slice(5, comma); // "image/png;base64"
  const mime = meta.split(";")[0] || a.mime;
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// ---------- Recortes para meter la imagen en la escena ----------

export interface CutoutOptions {
  /** [x, y, ancho, alto] en fracciones 0-1 de la imagen (desde arriba a la izquierda). */
  crop?: unknown;
  /** Quitar el fondo liso que rodea al objeto. */
  removeBackground?: boolean;
  /** Forma del recorte. */
  mask?: unknown;
}

const MAX_CUTOUT_SIDE = 1024;

/**
 * Recorta una parte de la imagen (p. ej. la pelota de una foto), opcionalmente
 * le quita el fondo y le da forma redonda. Devuelve un PNG con transparencia.
 */
export function makeCutout(a: Attachment, opts: CutoutOptions): { src: string; aspect: number } {
  const img = a.img!;
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  let [x, y, w, h] = [0, 0, 1, 1];
  if (opts.crop != null) {
    const c = opts.crop;
    if (!Array.isArray(c) || c.length !== 4 || !c.every((v) => typeof v === "number" && isFinite(v))) {
      throw new Error("crop debe ser [x, y, ancho, alto] con números de 0 a 1");
    }
    // Si llegan en píxeles, los pasamos a fracciones.
    const px = c.some((v) => v > 1.0001);
    [x, y, w, h] = px ? [c[0] / W, c[1] / H, c[2] / W, c[3] / H] : (c as number[]);
    x = Math.min(Math.max(x, 0), 1);
    y = Math.min(Math.max(y, 0), 1);
    w = Math.min(Math.max(w, 0.01), 1 - x);
    h = Math.min(Math.max(h, 0.01), 1 - y);
    if (w <= 0 || h <= 0) throw new Error("crop queda fuera de la imagen");
  }
  const sx = Math.round(x * W);
  const sy = Math.round(y * H);
  const sw = Math.max(1, Math.round(w * W));
  const sh = Math.max(1, Math.round(h * H));
  const k = Math.min(1, MAX_CUTOUT_SIDE / Math.max(sw, sh));
  const cw = Math.max(1, Math.round(sw * k));
  const ch = Math.max(1, Math.round(sh * k));

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);

  if (opts.removeBackground) removeBackground(ctx, cw, ch);

  const mask = typeof opts.mask === "string" ? opts.mask : "none";
  if (mask === "circle" || mask === "rounded") {
    ctx.globalCompositeOperation = "destination-in";
    ctx.beginPath();
    if (mask === "circle") ctx.ellipse(cw / 2, ch / 2, cw / 2, ch / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, cw, ch, Math.min(cw, ch) * 0.12);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  return { src: canvas.toDataURL("image/png"), aspect: cw / ch };
}

/**
 * Quita el fondo que toca los bordes: toma el color típico del borde y borra,
 * desde fuera hacia dentro, los píxeles parecidos. Funciona bien con fondos lisos.
 */
function removeBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  // Color de fondo = mediana de los píxeles del borde.
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const push = (i: number) => (rs.push(d[i * 4]), gs.push(d[i * 4 + 1]), bs.push(d[i * 4 + 2]));
  for (let px = 0; px < w; px++) push(px), push((h - 1) * w + px);
  for (let py = 0; py < h; py++) push(py * w), push(py * w + w - 1);
  const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
  const [br, bg, bb] = [med(rs), med(gs), med(bs)];

  const TOL = 48; // distancia de color que cuenta como "fondo"
  const SOFT = 80; // borde suave hasta aquí
  const dist = (i: number) => Math.hypot(d[i * 4] - br, d[i * 4 + 1] - bg, d[i * 4 + 2] - bb);
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!seen[i] && dist(i) < TOL) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let px = 0; px < w; px++) seed(px), seed((h - 1) * w + px);
  for (let py = 0; py < h; py++) seed(py * w), seed(py * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    d[i * 4 + 3] = 0;
    const px = i % w;
    const py = (i / w) | 0;
    if (px > 0) seed(i - 1);
    if (px < w - 1) seed(i + 1);
    if (py > 0) seed(i - w);
    if (py < h - 1) seed(i + w);
  }
  // Suaviza el borde: los píxeles junto al fondo borrado y parecidos a él, semitransparentes.
  for (let i = 0; i < w * h; i++) {
    if (seen[i]) continue;
    const px = i % w;
    const py = (i / w) | 0;
    const nearBg =
      (px > 0 && seen[i - 1]) || (px < w - 1 && seen[i + 1]) || (py > 0 && seen[i - w]) || (py < h - 1 && seen[i + w]);
    if (!nearBg) continue;
    const t = (dist(i) - TOL) / (SOFT - TOL);
    if (t < 1) d[i * 4 + 3] = Math.round(d[i * 4 + 3] * Math.max(0, t));
  }
  ctx.putImageData(im, 0, 0);
}
