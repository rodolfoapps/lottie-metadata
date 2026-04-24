// Types and helpers for Lottie JSON processing, ported from lottie_compress.py.
// All work runs in the browser.

export type LottieJSON = {
  v?: string;
  fr?: number;
  ip?: number;
  op?: number;
  w?: number;
  h?: number;
  nm?: string;
  meta?: LottieMeta;
  layers?: LottieLayer[];
  assets?: LottieAsset[];
  markers?: Array<{ tm?: number; dr?: number; cm?: string }>;
  [k: string]: unknown;
};

export type LottieMeta = {
  g?: string;   // generator
  a?: string;   // author
  d?: string;   // description
  tc?: string;  // theme color (hex)
  k?: string[]; // keywords
  [k: string]: unknown;
};

export type LottieLayer = {
  nm?: string;
  mn?: string;
  hd?: boolean;
  ty?: number;
  [k: string]: unknown;
};

export type LottieAsset = {
  id?: string;
  w?: number;
  h?: number;
  p?: string;
  u?: string;
  layers?: LottieLayer[];
  [k: string]: unknown;
};

export type MetadataInput = {
  author?: string;
  description?: string;
  generator?: string;
  color?: string;
  keywords?: string; // comma-separated
};

export type CompressOptions = {
  precision: number;
  keepNames: boolean;
  keepHidden: boolean;
  optimizeImages: boolean;
  jpegQuality: number; // 1..100
  resizeImages: boolean;
  pngToJpeg: boolean;
  forceJpeg: boolean;
  dotLottie: boolean;
};

export const defaultCompressOptions: CompressOptions = {
  precision: 3,
  keepNames: false,
  keepHidden: false,
  optimizeImages: true,
  jpegQuality: 85,
  resizeImages: false,
  pngToJpeg: false,
  forceJpeg: false,
  dotLottie: false,
};

// ── Pure JSON transforms ────────────────────────────────────────────────────

export function roundNumbers<T>(obj: T, precision: number): T {
  const factor = Math.pow(10, precision);
  const walk = (v: unknown): unknown => {
    if (typeof v === "number") {
      if (!Number.isFinite(v)) return v;
      if (Number.isInteger(v)) return v;
      const rounded = Math.round(v * factor) / factor;
      return Number.isInteger(rounded) ? rounded : rounded;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(obj) as T;
}

export function removeHiddenLayers(data: LottieJSON): LottieJSON {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const obj = { ...(v as Record<string, unknown>) };
      if (Array.isArray(obj.layers)) {
        obj.layers = (obj.layers as LottieLayer[])
          .filter((l) => !(l && typeof l === "object" && l.hd === true))
          .map((l) => walk(l) as LottieLayer);
      }
      for (const [k, val] of Object.entries(obj)) {
        if (k !== "layers") obj[k] = walk(val);
      }
      return obj;
    }
    return v;
  };
  return walk(data) as LottieJSON;
}

export function stripNonRenderingMetadata(data: LottieJSON, keepNames: boolean): LottieJSON {
  const strip = new Set(["mn", "cl", "ln"]);
  if (!keepNames) strip.add("nm");
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (!strip.has(k)) out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(data) as LottieJSON;
}

export function removeRedundantKeyframes(data: LottieJSON): LottieJSON {
  const sameVal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const obj = { ...(v as Record<string, unknown>) };
      if (obj.a === 1 && Array.isArray(obj.k)) {
        const k = obj.k as Array<Record<string, unknown>>;
        if (k.length > 2 && k.every((kf) => kf && typeof kf === "object")) {
          const cleaned: Array<Record<string, unknown>> = [k[0]];
          for (let i = 1; i < k.length - 1; i++) {
            const prev = cleaned[cleaned.length - 1].s;
            const curr = k[i].s;
            const next = k[i + 1].s;
            if (!sameVal(prev, curr) || !sameVal(curr, next)) cleaned.push(k[i]);
          }
          cleaned.push(k[k.length - 1]);
          obj.k = cleaned;
        }
      }
      for (const [key, val] of Object.entries(obj)) obj[key] = walk(val);
      return obj;
    }
    return v;
  };
  return walk(data) as LottieJSON;
}

// ── Metadata ────────────────────────────────────────────────────────────────

export function injectMetadata(data: LottieJSON, m: MetadataInput): LottieJSON {
  const meta: LottieMeta = { ...(data.meta ?? {}) };
  if (m.generator != null) meta.g = m.generator;
  if (m.author != null) meta.a = m.author;
  if (m.description != null) meta.d = m.description;
  if (m.color != null) meta.tc = m.color;
  if (m.keywords != null) {
    meta.k = m.keywords
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return { ...data, meta };
}

// ── Image optimization (browser Canvas) ─────────────────────────────────────

type ImageEncodeResult = {
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
};

async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mime: "image/png" | "image/jpeg",
  quality?: number,
): Promise<Uint8Array> {
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      mime,
      quality,
    );
  });
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadImage(bytes: Uint8Array, mime: string): Promise<HTMLImageElement> {
  // Copy into a fresh ArrayBuffer so Blob's typing is happy even if `bytes`
  // is a view over a SharedArrayBuffer-backed buffer.
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy.buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image decode failed"));
      img.src = url;
    });
    return img;
  } finally {
    // Give the image a chance to paint before revoke; but since we draw to canvas
    // synchronously in the caller this is safe.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

async function hasTransparency(img: HTMLImageElement): Promise<boolean> {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
}

function drawToCanvas(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  fillWhite: boolean,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  if (fillWhite) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas;
}

export type ImageReport = {
  id: string;
  oldSize: number;
  newSize: number;
  actions: string[];
  skipped?: string;
};

export async function optimizeEmbeddedImages(
  data: LottieJSON,
  opts: Pick<CompressOptions, "jpegQuality" | "resizeImages" | "pngToJpeg" | "forceJpeg">,
): Promise<{ data: LottieJSON; saved: number; reports: ImageReport[] }> {
  const canvasW = data.w ?? 0;
  const canvasH = data.h ?? 0;
  let totalSaved = 0;
  const reports: ImageReport[] = [];
  const assets = data.assets ?? [];

  for (const asset of assets) {
    const p = asset.p;
    if (typeof p !== "string" || !p.startsWith("data:image/")) continue;
    const aid = asset.id ?? "?";
    try {
      const commaIdx = p.indexOf(",");
      const header = p.slice(0, commaIdx);
      const b64 = p.slice(commaIdx + 1);
      const mime = header.split(";")[0].replace("data:", "") as "image/png" | "image/jpeg";
      const originalBytes = base64ToBytes(b64);
      const oldSize = originalBytes.length;
      const actions: string[] = [];

      const img = await loadImage(originalBytes, mime);
      let w = img.naturalWidth;
      let h = img.naturalHeight;

      // Target dimensions after optional resize
      let targetW = w;
      let targetH = h;
      if (opts.resizeImages && canvasW && canvasH && (w > canvasW || h > canvasH)) {
        const ratio = Math.min(canvasW / w, canvasH / h);
        targetW = Math.round(w * ratio);
        targetH = Math.round(h * ratio);
        actions.push(`resized ${w}x${h}->${targetW}x${targetH}`);
      }

      // Decide if PNG → JPEG conversion is permitted
      let canConvertJpeg = false;
      if (mime === "image/png" && (opts.pngToJpeg || opts.forceJpeg)) {
        if (opts.forceJpeg) canConvertJpeg = true;
        else canConvertJpeg = !(await hasTransparency(img));
      }

      const candidates: Array<{ bytes: Uint8Array; mime: "image/png" | "image/jpeg"; actions: string[] }> = [];

      // Strategy 1: keep original format
      if (mime === "image/jpeg") {
        const canvas = drawToCanvas(img, targetW, targetH, true);
        const bytes = await canvasToBytes(canvas, "image/jpeg", opts.jpegQuality / 100);
        candidates.push({ bytes, mime: "image/jpeg", actions: [...actions] });
      } else if (mime === "image/png") {
        const canvas = drawToCanvas(img, targetW, targetH, false);
        const bytes = await canvasToBytes(canvas, "image/png");
        candidates.push({ bytes, mime: "image/png", actions: [...actions] });
      }

      // Strategy 2: PNG → JPEG
      if (canConvertJpeg) {
        const canvas = drawToCanvas(img, targetW, targetH, true);
        const bytes = await canvasToBytes(canvas, "image/jpeg", opts.jpegQuality / 100);
        candidates.push({ bytes, mime: "image/jpeg", actions: [...actions, "png->jpeg"] });
      }

      if (candidates.length === 0) continue;

      candidates.sort((a, b) => a.bytes.length - b.bytes.length);
      const best = candidates[0];

      if (best.bytes.length < oldSize) {
        asset.p = `data:${best.mime};base64,${bytesToBase64(best.bytes)}`;
        const saved = oldSize - best.bytes.length;
        totalSaved += saved;
        reports.push({ id: aid, oldSize, newSize: best.bytes.length, actions: best.actions });
      } else {
        reports.push({ id: aid, oldSize, newSize: oldSize, actions: [], skipped: "already optimal" });
      }
      void w; void h;
    } catch (e) {
      reports.push({
        id: aid,
        oldSize: 0,
        newSize: 0,
        actions: [],
        skipped: e instanceof Error ? e.message : "error",
      });
    }
  }

  return { data, saved: totalSaved, reports };
}

// ── Serialization ───────────────────────────────────────────────────────────

export function toMinifiedJson(data: LottieJSON): string {
  return JSON.stringify(data);
}

export async function toDotLottieBlob(jsonText: string): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  zip.file("animations/animation.json", jsonText);
  zip.file(
    "manifest.json",
    JSON.stringify({
      animations: [{ id: "animation", speed: 1, loop: true }],
      version: "1.0",
    }),
  );
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 9 } });
}

// ── Top-level pipeline ──────────────────────────────────────────────────────

export type PipelineResult = {
  data: LottieJSON;
  originalSize: number;
  compressedSize: number;
  imageSaved: number;
  imageReports: ImageReport[];
  outputBlob: Blob;
  outputFilename: string;
};

export async function runPipeline(
  inputText: string,
  inputFilename: string,
  metadata: MetadataInput,
  opts: CompressOptions,
): Promise<PipelineResult> {
  const originalSize = new Blob([inputText]).size;
  let data = JSON.parse(inputText) as LottieJSON;
  if (!data || typeof data !== "object" || !("v" in data)) {
    throw new Error("Not a valid Lottie file — missing 'v' field");
  }

  // 1. Metadata first (per user's requested flow)
  const hasMeta =
    !!metadata.author ||
    !!metadata.description ||
    !!metadata.generator ||
    !!metadata.color ||
    !!metadata.keywords;
  if (hasMeta) data = injectMetadata(data, metadata);

  // 2. Compression
  if (!opts.keepHidden) data = removeHiddenLayers(data);
  data = stripNonRenderingMetadata(data, opts.keepNames);
  data = removeRedundantKeyframes(data);
  data = roundNumbers(data, opts.precision);

  let imageSaved = 0;
  let imageReports: ImageReport[] = [];
  if (opts.optimizeImages) {
    const res = await optimizeEmbeddedImages(data, opts);
    data = res.data;
    imageSaved = res.saved;
    imageReports = res.reports;
  }

  const jsonText = toMinifiedJson(data);
  const baseName = inputFilename.replace(/\.(json|lottie)$/i, "");

  let outputBlob: Blob;
  let outputFilename: string;
  if (opts.dotLottie) {
    outputBlob = await toDotLottieBlob(jsonText);
    outputFilename = `${baseName}.lottie`;
  } else {
    outputBlob = new Blob([jsonText], { type: "application/json" });
    outputFilename = `${baseName}_compressed.json`;
  }

  return {
    data,
    originalSize,
    compressedSize: outputBlob.size,
    imageSaved,
    imageReports,
    outputBlob,
    outputFilename,
  };
}

// ── Inspection (for the info panel) ─────────────────────────────────────────

export type InspectionReport = {
  version?: string;
  fps?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  compName?: string;
  meta: LottieMeta;
  layerCount: number;
  embeddedImages: Array<{ id: string; mime: string; width?: number; height?: number; bytes: number }>;
  preCompCount: number;
};

export function inspect(data: LottieJSON, originalSize: number): InspectionReport {
  const assets = data.assets ?? [];
  const embeddedImages = assets
    .filter((a) => typeof a.p === "string" && a.p.startsWith("data:image/"))
    .map((a) => {
      const p = a.p as string;
      const header = p.slice(0, p.indexOf(","));
      const mime = header.split(";")[0].replace("data:", "");
      const b64 = p.slice(p.indexOf(",") + 1);
      return {
        id: a.id ?? "?",
        mime,
        width: a.w,
        height: a.h,
        bytes: Math.floor((b64.length * 3) / 4),
      };
    });
  const preCompCount = assets.filter((a) => Array.isArray(a.layers)).length;

  const fr = data.fr;
  const op = data.op;
  return {
    version: data.v,
    fps: fr,
    durationSec: fr && op ? op / fr : undefined,
    width: data.w,
    height: data.h,
    compName: data.nm,
    meta: (data.meta ?? {}) as LottieMeta,
    layerCount: (data.layers ?? []).length,
    embeddedImages,
    preCompCount,
  };
  void originalSize;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
