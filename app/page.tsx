"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  CompressOptions,
  InspectionReport,
  LottieJSON,
  MetadataInput,
  PipelineResult,
  defaultCompressOptions,
  formatBytes,
  inspect,
  runPipeline,
} from "@/lib/lottie";

type LoadedFile = {
  name: string;
  size: number;
  text: string;
  data: LottieJSON;
  report: InspectionReport;
};

export default function Page() {
  const [loaded, setLoaded] = useState<LoadedFile | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PipelineResult | null>(null);

  const [metadata, setMetadata] = useState<MetadataInput>({
    author: "",
    description: "",
    generator: "lottie-metadata",
    color: "",
    keywords: "",
  });
  const [compress, setCompress] = useState(false);
  const [opts, setOpts] = useState<CompressOptions>(defaultCompressOptions);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const loadFile = useCallback(async (file: File) => {
    setError(null);
    setResult(null);
    try {
      const text = await file.text();
      const data = JSON.parse(text) as LottieJSON;
      if (!data || typeof data !== "object" || !("v" in data)) {
        throw new Error("Not a valid Lottie JSON (missing 'v' field).");
      }
      const report = inspect(data, file.size);
      setLoaded({ name: file.name, size: file.size, text, data, report });
      const existing = (data.meta ?? {}) as LottieJSON["meta"];
      if (existing) {
        setMetadata((m) => ({
          author: existing.a ?? m.author ?? "",
          description: existing.d ?? m.description ?? "",
          generator: existing.g ?? m.generator ?? "lottie-metadata",
          color: (existing.tc as string | undefined) ?? m.color ?? "",
          keywords: Array.isArray(existing.k) ? (existing.k as string[]).join(", ") : m.keywords ?? "",
        }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read file");
      setLoaded(null);
    }
  }, []);

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) await loadFile(file);
    },
    [loadFile],
  );

  const onFilePick = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) await loadFile(file);
      e.target.value = "";
    },
    [loadFile],
  );

  const onSubmit = useCallback(async () => {
    if (!loaded) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const pass: CompressOptions = compress
        ? opts
        : {
            ...defaultCompressOptions,
            precision: 15,
            keepNames: true,
            keepHidden: true,
            optimizeImages: false,
            dotLottie: false,
          };
      const res = await runPipeline(loaded.text, loaded.name, metadata, pass);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Processing failed");
    } finally {
      setBusy(false);
    }
  }, [loaded, compress, opts, metadata]);

  const download = useCallback(() => {
    if (!result) return;
    const url = URL.createObjectURL(result.outputBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.outputFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [result]);

  const reset = useCallback(() => {
    setLoaded(null);
    setResult(null);
    setError(null);
  }, []);

  const reduction = useMemo(() => {
    if (!result || !loaded) return null;
    return ((loaded.size - result.compressedSize) / loaded.size) * 100;
  }, [result, loaded]);

  return (
    <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-10">
      <Header />

      {!loaded && (
        <DropZone
          dragOver={dragOver}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onPick={() => fileInput.current?.click()}
        />
      )}
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={onFilePick}
      />

      {error && (
        <div className="mt-4 rounded-md border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {loaded && (
        <div className="mt-6 space-y-6">
          <FileInfo loaded={loaded} onReset={reset} />

          <Section title="1. Metadata" subtitle="Injected into the Lottie meta block.">
            <MetadataForm metadata={metadata} setMetadata={setMetadata} />
          </Section>

          <Section
            title="2. Compression (optional)"
            subtitle="Off by default — metadata-only mode preserves file structure."
          >
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <Toggle checked={compress} onChange={setCompress} />
              <span className="text-sm">
                Compress output{" "}
                <span className="text-[var(--muted)]">
                  (minify, round numbers, strip names, optimize images)
                </span>
              </span>
            </label>
            {compress && <CompressOptionsForm opts={opts} setOpts={setOpts} />}
          </Section>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onSubmit}
              disabled={busy}
              className="rounded-md bg-[var(--accent)] hover:bg-[var(--accent-2)] text-[#0a0a0b] font-medium px-5 py-2.5 text-sm disabled:opacity-50 transition-colors"
            >
              {busy ? "Working…" : compress ? "Apply metadata + compress" : "Apply metadata"}
            </button>
            <button
              type="button"
              onClick={reset}
              className="rounded-md border border-[var(--border)] hover:border-[var(--muted)] px-4 py-2.5 text-sm text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
            >
              Start over
            </button>
          </div>

          {result && (
            <ResultPanel
              loaded={loaded}
              result={result}
              reduction={reduction}
              onDownload={download}
            />
          )}
        </div>
      )}

      <Footer />
    </main>
  );
}

function Header() {
  return (
    <header className="mb-10 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <Logo className="w-8 h-8" />
        <div className="leading-tight">
          <div className="font-mono text-sm tracking-tight">
            <span>lottie</span>
            <span className="text-[var(--accent)]">·</span>
            <span>metadata</span>
          </div>
          <div className="text-xs text-[var(--muted)]">tag & compress Lottie files</div>
        </div>
      </div>
      <a
        href="https://github.com/rodolfoapps/lottie-metadata"
        target="_blank"
        rel="noopener noreferrer"
        className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
      >
        source ↗
      </a>
    </header>
  );
}

function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--surface)" stroke="var(--border)" />
      <path
        d="M6 22 C 10 22, 10 10, 16 10 C 22 10, 22 22, 26 22"
        stroke="var(--accent)"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.5" fill="var(--accent)" />
    </svg>
  );
}

function DropZone(props: {
  dragOver: boolean;
  onDragOver: React.DragEventHandler;
  onDragLeave: React.DragEventHandler;
  onDrop: React.DragEventHandler;
  onPick: () => void;
}) {
  return (
    <div
      onDragOver={props.onDragOver}
      onDragLeave={props.onDragLeave}
      onDrop={props.onDrop}
      onClick={props.onPick}
      className={`cursor-pointer rounded-xl border-2 border-dashed px-8 py-16 text-center transition-colors ${
        props.dragOver
          ? "border-[var(--accent)] bg-[var(--accent)]/5"
          : "border-[var(--border)] hover:border-[var(--muted)]"
      }`}
    >
      <div className="text-base font-medium">Drop a Lottie JSON file here</div>
      <div className="mt-1 text-sm text-[var(--muted)]">or click to choose a file</div>
      <div className="mt-6 text-xs text-[var(--muted)]">
        Processed in your browser — nothing is uploaded.
      </div>
    </div>
  );
}

function FileInfo({ loaded, onReset }: { loaded: LoadedFile; onReset: () => void }) {
  const r = loaded.report;
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="font-mono text-sm">{loaded.name}</div>
          <div className="mt-1 text-xs text-[var(--muted)]">
            {formatBytes(loaded.size)} · v{r.version ?? "?"} ·{" "}
            {r.width ?? "?"}×{r.height ?? "?"} ·{" "}
            {r.fps ? `${r.fps} fps` : "?"}
            {r.durationSec ? ` · ${r.durationSec.toFixed(1)}s` : ""} ·{" "}
            {r.layerCount} layer{r.layerCount === 1 ? "" : "s"}
            {r.embeddedImages.length > 0 &&
              ` · ${r.embeddedImages.length} embedded image${r.embeddedImages.length === 1 ? "" : "s"}`}
          </div>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          change
        </button>
      </div>
      {Object.keys(r.meta).length > 0 && (
        <div className="mt-3 pt-3 border-t border-[var(--border)] text-xs text-[var(--muted)]">
          Existing metadata:{" "}
          {(["g", "a", "d", "tc", "k"] as const)
            .filter((k) => r.meta[k])
            .map(
              (k) =>
                ({ g: "generator", a: "author", d: "description", tc: "color", k: "keywords" }[k]),
            )
            .join(", ") || "none"}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
      <h2 className="text-sm font-medium">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-[var(--muted)]">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function MetadataForm({
  metadata,
  setMetadata,
}: {
  metadata: MetadataInput;
  setMetadata: React.Dispatch<React.SetStateAction<MetadataInput>>;
}) {
  const set =
    (k: keyof MetadataInput) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setMetadata((m) => ({ ...m, [k]: e.target.value }));
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Field label="Author" hint="meta.a">
        <input
          type="text"
          value={metadata.author ?? ""}
          onChange={set("author")}
          placeholder="e.g. Rodolfo Vergara"
          className={inputClass}
        />
      </Field>
      <Field label="Generator" hint="meta.g">
        <input
          type="text"
          value={metadata.generator ?? ""}
          onChange={set("generator")}
          placeholder="lottie-metadata"
          className={inputClass}
        />
      </Field>
      <Field label="Description" hint="meta.d" className="md:col-span-2">
        <textarea
          value={metadata.description ?? ""}
          onChange={set("description")}
          rows={2}
          placeholder="Short description of the animation"
          className={`${inputClass} resize-y min-h-[60px]`}
        />
      </Field>
      <Field label="Theme color" hint="meta.tc (hex)">
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={metadata.color || "#22d3ee"}
            onChange={(e) =>
              setMetadata((m) => ({ ...m, color: e.target.value }))
            }
            className="h-9 w-12 rounded border border-[var(--border)] bg-[var(--surface-2)]"
          />
          <input
            type="text"
            value={metadata.color ?? ""}
            onChange={set("color")}
            placeholder="#22d3ee"
            className={inputClass}
          />
        </div>
      </Field>
      <Field label="Keywords" hint="meta.k (comma-separated)">
        <input
          type="text"
          value={metadata.keywords ?? ""}
          onChange={set("keywords")}
          placeholder="logo, brand, hero"
          className={inputClass}
        />
      </Field>
    </div>
  );
}

const inputClass =
  "w-full rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--accent)] transition-colors";

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <div className="flex items-baseline justify-between mb-1.5">
        <span className="text-xs font-medium">{label}</span>
        {hint && <span className="font-mono text-[10px] text-[var(--muted)]">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

function CompressOptionsForm({
  opts,
  setOpts,
}: {
  opts: CompressOptions;
  setOpts: React.Dispatch<React.SetStateAction<CompressOptions>>;
}) {
  const patch = (p: Partial<CompressOptions>) => setOpts((o) => ({ ...o, ...p }));
  return (
    <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[var(--border)] pt-4">
      <Field label="Decimal precision" hint={`${opts.precision} digits`}>
        <input
          type="range"
          min={0}
          max={6}
          value={opts.precision}
          onChange={(e) => patch({ precision: Number(e.target.value) })}
          className="w-full accent-[var(--accent)]"
        />
      </Field>
      <Field label="JPEG quality" hint={`${opts.jpegQuality}`}>
        <input
          type="range"
          min={40}
          max={100}
          value={opts.jpegQuality}
          onChange={(e) => patch({ jpegQuality: Number(e.target.value) })}
          className="w-full accent-[var(--accent)]"
          disabled={!opts.optimizeImages}
        />
      </Field>
      <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Check label="Keep layer names (nm)" checked={opts.keepNames} onChange={(v) => patch({ keepNames: v })} />
        <Check label="Keep hidden layers" checked={opts.keepHidden} onChange={(v) => patch({ keepHidden: v })} />
        <Check
          label="Optimize embedded images"
          checked={opts.optimizeImages}
          onChange={(v) => patch({ optimizeImages: v })}
        />
        <Check
          label="Resize oversized images to canvas"
          checked={opts.resizeImages}
          onChange={(v) => patch({ resizeImages: v })}
          disabled={!opts.optimizeImages}
        />
        <Check
          label="Convert opaque PNGs → JPEG"
          checked={opts.pngToJpeg}
          onChange={(v) => patch({ pngToJpeg: v })}
          disabled={!opts.optimizeImages}
        />
        <Check
          label="Force all PNGs → JPEG (flattens transparency)"
          checked={opts.forceJpeg}
          onChange={(v) => patch({ forceJpeg: v })}
          disabled={!opts.optimizeImages}
        />
        <Check
          label="Output as .lottie (zipped)"
          checked={opts.dotLottie}
          onChange={(v) => patch({ dotLottie: v })}
        />
      </div>
    </div>
  );
}

function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-center gap-2 text-xs ${disabled ? "opacity-40" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className="accent-[var(--accent)] h-4 w-4"
      />
      <span>{label}</span>
    </label>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
        checked ? "bg-[var(--accent)]" : "bg-[var(--border)]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? "translate-x-4" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function ResultPanel({
  loaded,
  result,
  reduction,
  onDownload,
}: {
  loaded: LoadedFile;
  result: PipelineResult;
  reduction: number | null;
  onDownload: () => void;
}) {
  const saved = loaded.size - result.compressedSize;
  const grew = saved < 0;
  return (
    <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/5 px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-sm font-medium">Ready to download</div>
          <div className="mt-1 text-xs text-[var(--muted)] font-mono">{result.outputFilename}</div>
          <div className="mt-3 grid grid-cols-3 gap-4 text-xs">
            <Stat label="Original" value={formatBytes(loaded.size)} />
            <Stat label="Output" value={formatBytes(result.compressedSize)} />
            <Stat
              label={grew ? "Size change" : "Saved"}
              value={`${grew ? "+" : ""}${formatBytes(Math.abs(saved))}${
                reduction != null ? ` (${reduction.toFixed(1)}%)` : ""
              }`}
              tone={grew ? "neutral" : "accent"}
            />
          </div>
          {result.imageSaved > 0 && (
            <div className="mt-2 text-xs text-[var(--muted)]">
              Embedded images saved {formatBytes(result.imageSaved)}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onDownload}
          className="rounded-md bg-[var(--accent)] hover:bg-[var(--accent-2)] text-[#0a0a0b] font-medium px-4 py-2 text-sm transition-colors whitespace-nowrap"
        >
          Download
        </button>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "accent" | "neutral";
}) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{label}</div>
      <div className={`mt-0.5 font-mono text-sm ${tone === "accent" ? "text-[var(--accent)]" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function Footer() {
  return (
    <footer className="mt-16 pt-6 border-t border-[var(--border)] text-xs text-[var(--muted)] flex items-center justify-between">
      <span>
        Built for Lottie files. Injects{" "}
        <code className="font-mono">meta.a / .d / .g / .tc / .k</code>.
      </span>
      <span>100% client-side</span>
    </footer>
  );
}
