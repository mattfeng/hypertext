"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  createSegments,
  createTicks,
  createTimelineModel,
  normalizeSources,
  positionAt,
  valueAt,
} from "./timeline.js";
import type {
  NormalizedItem,
  ScaleSegment,
  TimelineInput,
  TimelineItem,
  TimelineMomentShape,
  TimelineScale,
  TimelineSource,
  TimelineTick,
  TimelineValue,
  TimelineView,
} from "./timeline.js";

export interface TimelineFormatContext {
  scale: TimelineScale;
  purpose: "tick" | "value";
  unit?: TimelineTick["unit"];
}

export interface TimelineProps {
  items: TimelineInput;
  /** Dates use ISO strings, Date objects, or epoch milliseconds. Years and custom axes use numbers. */
  scale?: TimelineScale;
  view?: TimelineView;
  title?: string;
  sources?: readonly TimelineSource[];
  /** Explicit visible extent in the same coordinates as the items. */
  domain?: readonly [TimelineValue, TimelineValue];
  /** Optional compression of uncovered gaps; milliseconds for dates, years or custom units otherwise. */
  gapThreshold?: number;
  axisLabel?: string;
  emptyMessage?: string;
  formatValue?: (value: number, context: TimelineFormatContext) => string;
  renderDetails?: (item: TimelineItem) => ReactNode;
  onItemSelect?: (item: TimelineItem) => void;
  className?: string;
  style?: CSSProperties & { [key: `--timeline-${string}`]: string | number | undefined };
}

const LABEL_WIDTH = 160;
const MAX_ZOOM = 64;
const COLORS = [
  "var(--timeline-color-1, #2563eb)",
  "var(--timeline-color-2, #0f766e)",
  "var(--timeline-color-3, #9333ea)",
  "var(--timeline-color-4, #b45309)",
  "var(--timeline-color-5, #be185d)",
];
const BORDER = "1px solid var(--timeline-border, #cbd5e1)";
const SURFACE = "var(--timeline-background, #fff)";
const MUTED = "var(--timeline-muted, #475569)";
const buttonStyle: CSSProperties = {
  font: "inherit",
  lineHeight: 1.4,
  color: "inherit",
  background: SURFACE,
  border: BORDER,
  borderRadius: 5,
  padding: "5px 10px",
  cursor: "pointer",
};
const cellStyle: CSSProperties = {
  padding: "10px 12px",
  textAlign: "left",
  verticalAlign: "top",
  borderBottom: BORDER,
};
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", year: "numeric", month: "short", day: "numeric", era: "short",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const monthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", month: "short", year: "numeric", era: "short",
});
const numberFormatter = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 12 });
const scientificFormatter = new Intl.NumberFormat("en-US", { notation: "scientific", maximumSignificantDigits: 12 });

function formatNumber(value: number): string {
  const magnitude = Math.abs(value);
  return (magnitude !== 0 && (magnitude < 0.0001 || magnitude >= 1e12) ? scientificFormatter : numberFormatter).format(value);
}

function defaultFormat(value: number, context: TimelineFormatContext): string {
  if (context.scale === "number") return formatNumber(value);
  if (context.scale === "year") return value <= 0 ? `${formatNumber(1 - value)} BCE` : `${formatNumber(value)} CE`;
  const date = new Date(value);
  if (context.unit === "year") {
    const year = date.getUTCFullYear();
    return year <= 0 ? `${1 - year} BCE` : `${year} CE`;
  }
  if (context.unit === "month") return monthFormatter.format(date);
  if (context.purpose === "tick" && ["hour", "minute"].includes(context.unit ?? "")) {
    return timeFormatter.format(date);
  }
  if (context.unit === "millisecond" || context.unit === "second") {
    return date.toISOString().replace("T", " ").replace("Z", " UTC");
  }
  if (context.purpose === "value" && value % 86_400_000 !== 0) {
    return date.toISOString().replace("T", " ").replace("Z", " UTC");
  }
  return dateFormatter.format(date);
}

function categoryColor(category: string): string {
  let hash = 0;
  for (let index = 0; index < category.length; index++) hash = (hash * 31 + category.charCodeAt(index)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length]!;
}

function SourceLinks({ sources }: { sources: readonly TimelineSource[] }) {
  if (!sources.length) return null;
  return (
    <ul style={{ paddingInlineStart: 20, margin: "8px 0" }}>
      {sources.map((source) => (
        <li key={source.href}>
          <a href={source.href} style={{ color: "var(--timeline-link, #1d4ed8)", overflowWrap: "anywhere" }}>
            {source.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

function MomentMarker({ shape }: { shape: TimelineMomentShape }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" style={{ display: "block", margin: "auto" }}>
      {shape === "circle" && <circle cx="10" cy="10" r="6" fill="currentColor" />}
      {shape === "square" && <rect x="4" y="4" width="12" height="12" rx="1" fill="currentColor" />}
      {shape === "diamond" && <path d="M10 2 18 10 10 18 2 10Z" fill="currentColor" />}
      {shape === "cross" && <path d="m4 4 12 12M16 4 4 16" stroke="currentColor" strokeWidth="3" />}
      {shape === "caution" && (
        <>
          <path d="M10 2 19 18H1Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M10 7v5m0 2v1" stroke="currentColor" strokeWidth="2" />
        </>
      )}
    </svg>
  );
}

function itemPosition(item: NormalizedItem, segments: readonly ScaleSegment[], width: number) {
  const point = item.start === item.end;
  const start = positionAt(segments, item.start);
  const size = point ? 24 : Math.max(8, positionAt(segments, item.end) - start);
  const left = Math.max(0, Math.min(width - size, point ? start - size / 2 : start));
  return { left, width: Math.min(size, width - left) };
}

interface ChartProps {
  items: readonly NormalizedItem[];
  allItems: readonly NormalizedItem[];
  domain: readonly [number, number];
  scale: TimelineScale;
  gapThreshold: number | undefined;
  axisLabel: string;
  title: string;
  format: (value: number, context: TimelineFormatContext) => string;
  selectedKey: string | undefined;
  detailsId: string;
  onSelect: (item: NormalizedItem, anchor: HTMLButtonElement) => void;
}

function TimelineChart({
  items, allItems, domain, scale, gapThreshold, axisLabel, title, format,
  selectedKey, detailsId, onSelect,
}: ChartProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const pendingAnchor = useRef<{ value: number; x: number } | undefined>(undefined);
  const groupId = useId();
  const [baseWidth, setBaseWidth] = useState(640);
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const width = baseWidth * zoom;
  const segments = useMemo(
    () => createSegments(allItems, domain, width, gapThreshold),
    [allItems, domain, gapThreshold, width],
  );
  const laneSegments = useMemo(
    () => createSegments(allItems, domain, baseWidth, gapThreshold),
    [allItems, baseWidth, domain, gapThreshold],
  );
  const ticks = useMemo(() => createTicks(segments, scale, width), [scale, segments, width]);
  const groups = useMemo(() => {
    const categories = new Map<string, NormalizedItem[]>();
    for (const item of items) {
      if (item.end < domain[0] || item.start > domain[1]) continue;
      const group = categories.get(item.category);
      if (group) group.push(item);
      else categories.set(item.category, [item]);
    }
    return Array.from(categories, ([name, entries]) => {
      const ends: number[] = [];
      const positioned = entries.map((entry) => {
        const position = itemPosition(entry, laneSegments, baseWidth);
        let lane = ends.findIndex((end) => position.left >= end + 6);
        if (lane === -1) lane = ends.length;
        ends[lane] = position.left + position.width;
        return { entry, lane };
      });
      return { name, positioned, lanes: ends.length };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [baseWidth, domain, items, laneSegments]);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const resize = () => setBaseWidth(Math.max(320, element.clientWidth - LABEL_WIDTH));
    resize();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(resize);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    const element = scroller.current;
    const anchor = pendingAnchor.current;
    if (!element || !anchor) return;
    element.scrollLeft = LABEL_WIDTH + positionAt(segments, anchor.value) - anchor.x;
    pendingAnchor.current = undefined;
  }, [segments]);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey || event.deltaY === 0) return;
      const viewport = element!;
      const x = event.clientX - viewport.getBoundingClientRect().left;
      if (x < LABEL_WIDTH) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
      const next = Math.max(1, Math.min(MAX_ZOOM, zoom * Math.exp(-Math.max(-100, Math.min(100, delta)) * 0.01)));
      if (next === zoom) return;
      pendingAnchor.current = { value: valueAt(segments, viewport.scrollLeft + x - LABEL_WIDTH), x };
      setZoom(next);
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [segments, zoom]);

  function changeZoom(next: number) {
    const element = scroller.current;
    if (!element || next === zoom) return;
    const x = LABEL_WIDTH + Math.max(0, element.clientWidth - LABEL_WIDTH) / 2;
    pendingAnchor.current = { value: valueAt(segments, element.scrollLeft + x - LABEL_WIDTH), x };
    setZoom(next);
  }

  function toggle(name: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: 12, borderBottom: BORDER }}>
        <strong style={{ marginInlineEnd: "auto" }}>Timeline</strong>
        <span style={{ fontSize: 12, color: MUTED }}>Scroll horizontally; Ctrl + wheel or pinch to zoom.</span>
        <div role="group" aria-label="Timeline zoom" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" aria-label="Zoom out" disabled={zoom <= 1} style={buttonStyle} onClick={() => changeZoom(Math.max(1, zoom / 2))}>−</button>
          <output aria-live="polite" style={{ minWidth: 48, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{Math.round(zoom * 100)}%</output>
          <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} style={buttonStyle} onClick={() => changeZoom(Math.min(MAX_ZOOM, zoom * 2))}>+</button>
          <button type="button" disabled={zoom === 1} style={buttonStyle} onClick={() => changeZoom(1)}>Fit</button>
        </div>
      </div>
      <div ref={scroller} tabIndex={0} role="region" aria-label={`${title}: scrollable timeline`} style={{ overflowX: "auto", maxWidth: "100%", overscrollBehaviorX: "contain" }}>
        <div role="table" aria-label={`${title}: ${axisLabel}`} style={{ width: LABEL_WIDTH + width }}>
          <div role="row" style={{ display: "grid", gridTemplateColumns: `${LABEL_WIDTH}px ${width}px`, borderBottom: BORDER, minHeight: 76 }}>
            <div role="columnheader" style={{ position: "sticky", left: 0, zIndex: 2, background: SURFACE, borderRight: BORDER, padding: 12 }}>Category</div>
            <div role="columnheader" aria-label={axisLabel} style={{ position: "relative", overflow: "hidden", fontSize: 11, color: MUTED }}>
              <span style={{ display: "block", padding: "5px 8px", borderBottom: BORDER }}>{axisLabel}</span>
              {ticks.map((tick, index) => (
                <span key={`${tick.value}:${index}`} title={format(tick.value, { scale, purpose: "value" })} style={{ position: "absolute", left: tick.position, top: 30, bottom: 0, borderLeft: BORDER, whiteSpace: "nowrap", padding: "5px 6px" }}>
                  {format(tick.value, { scale, purpose: "tick", unit: tick.unit })}
                </span>
              ))}
              {segments.filter((part) => part.compressed).map((part) => (
                <span key={part.start} title={`Compressed gap: ${format(part.start, { scale, purpose: "value" })} – ${format(part.end, { scale, purpose: "value" })}`} style={{ position: "absolute", left: part.left, top: 30, width: part.width, bottom: 0, background: SURFACE, borderInline: BORDER, textAlign: "center", paddingTop: 5 }}>//</span>
              ))}
            </div>
          </div>
          {groups.map((group, index) => {
            const isCollapsed = collapsed.has(group.name);
            const height = isCollapsed ? 42 : Math.max(56, group.lanes * 32 + 16);
            const regionId = `${groupId}-${index}`;
            return (
              <div key={group.name} role="row" style={{ display: "grid", gridTemplateColumns: `${LABEL_WIDTH}px ${width}px`, height, borderBottom: BORDER }}>
                <div role="rowheader" style={{ position: "sticky", left: 0, zIndex: 2, borderRight: BORDER, background: SURFACE, minWidth: 0 }}>
                  <button type="button" aria-expanded={!isCollapsed} aria-controls={regionId} onClick={() => toggle(group.name)} style={{ ...buttonStyle, border: 0, borderRadius: 0, width: "100%", height: "100%", padding: 12, textAlign: "left", display: "flex", alignItems: "center", gap: 8 }}>
                    <span aria-hidden="true" style={{ color: categoryColor(group.name) }}>●</span>
                    <span title={group.name} style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{group.name} <small style={{ color: MUTED }}>({group.positioned.length})</small></span>
                    <span aria-hidden="true">{isCollapsed ? "▸" : "▾"}</span>
                  </button>
                </div>
                <div role="cell" id={regionId} aria-label={`${group.name} items`} style={{ position: "relative", overflow: "hidden" }}>
                  {!isCollapsed && (
                    <>
                      {ticks.map((tick, tickIndex) => <span key={`${tick.value}:${tickIndex}`} aria-hidden="true" style={{ position: "absolute", left: tick.position, top: 0, bottom: 0, borderLeft: BORDER, opacity: 0.4, pointerEvents: "none" }} />)}
                      {segments.filter((part) => part.compressed).map((part) => <span key={part.start} aria-hidden="true" style={{ position: "absolute", left: part.left, width: part.width, insetBlock: 0, borderInline: BORDER, background: "var(--timeline-gap, #f1f5f9)" }} />)}
                      {group.positioned.map(({ entry, lane }) => {
                        const position = itemPosition(entry, segments, width);
                        const point = entry.start === entry.end;
                        const selected = selectedKey === entry.key;
                        const range = format(entry.start, { scale, purpose: "value" }) + (point ? "" : ` – ${format(entry.end, { scale, purpose: "value" })}`);
                        return (
                          <button
                            key={entry.key}
                            type="button"
                            title={`${entry.item.title}: ${range}`}
                            aria-label={`${entry.item.title}: ${range}`}
                            aria-expanded={selected}
                            aria-controls={selected ? detailsId : undefined}
                            onClick={(event) => onSelect(entry, event.currentTarget)}
                            style={{
                              position: "absolute", ...position, top: 8 + lane * 32, height: 26,
                              border: selected ? "2px solid var(--timeline-foreground, #0f172a)" : "1px solid transparent",
                              borderRadius: point ? 3 : 6, padding: 0, cursor: "pointer",
                              background: point ? "transparent" : categoryColor(entry.category),
                              color: point ? categoryColor(entry.category) : "var(--timeline-bar-text, #fff)",
                              font: "inherit", fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                            }}
                          >
                            {point ? <MomentMarker shape={entry.shape} /> : <span style={{ paddingInline: 6 }}>{entry.item.title}</span>}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {!groups.length && <p style={{ padding: 12 }}>No items in this range.</p>}
        </div>
      </div>
    </div>
  );
}

export function Timeline({
  items: input,
  scale = "date",
  view = "both",
  title = "Timeline",
  sources,
  domain,
  gapThreshold,
  axisLabel = scale === "date" ? "Date / time (UTC)" : scale === "year" ? "Year (BCE / CE)" : "Time",
  emptyMessage = "No timeline items.",
  formatValue = defaultFormat,
  renderDetails,
  onItemSelect,
  className,
  style,
}: TimelineProps) {
  const headingId = useId();
  const detailsId = useId();
  const [filters, setFilters] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedKey, setSelectedKey] = useState<string>();
  const selectionAnchor = useRef<HTMLButtonElement | null>(null);
  const detailsPanel = useRef<HTMLDivElement>(null);
  const model = useMemo(() => createTimelineModel(input, scale, domain), [domain, input, scale]);
  const categories = useMemo(() => Array.from(new Set(model.items.map((item) => item.category))).sort(), [model.items]);
  const activeFilters = categories.filter((category) => filters.has(category));
  const visible = model.items.filter((item) => activeFilters.length === 0 || filters.has(item.category));
  const selected = visible.find((item) => item.key === selectedKey);
  const sourceLinks = useMemo(
    () => normalizeSources([...normalizeSources(sources), ...model.items.flatMap((item) => item.sources)]),
    [model.items, sources],
  );

  useEffect(() => {
    if (selected) detailsPanel.current?.focus();
  }, [selected]);

  function select(item: NormalizedItem, anchor: HTMLButtonElement) {
    selectionAnchor.current = anchor;
    setSelectedKey(item.key);
    if (selectedKey === item.key) detailsPanel.current?.focus();
    onItemSelect?.(item.item);
  }

  function closeDetails() {
    setSelectedKey(undefined);
    if (selectionAnchor.current?.isConnected) selectionAnchor.current.focus();
  }

  function range(item: NormalizedItem) {
    const start = formatValue(item.start, { scale, purpose: "value" });
    return item.start === item.end ? start : `${start} – ${formatValue(item.end, { scale, purpose: "value" })}`;
  }

  return (
    <section
      className={className}
      aria-labelledby={headingId}
      style={{ boxSizing: "border-box", minWidth: 0, maxWidth: "100%", color: "var(--timeline-foreground, #0f172a)", background: SURFACE, fontFamily: "inherit", fontSize: 14, lineHeight: 1.5, ...style }}
    >
      <header style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, paddingBlock: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id={headingId} style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{title}</h2>
          {model.items.length > 0 && <p style={{ margin: "4px 0 0", color: MUTED, fontSize: 12 }}>{formatValue(model.domain[0], { scale, purpose: "value" })} – {formatValue(model.domain[1], { scale, purpose: "value" })}</p>}
        </div>
        {sourceLinks.length > 0 && (
          <details style={{ maxWidth: "100%" }}>
            <summary style={{ cursor: "pointer" }}>Sources ({sourceLinks.length})</summary>
            <SourceLinks sources={sourceLinks} />
          </details>
        )}
      </header>
      {model.errors.length > 0 && (
        <div role="alert" style={{ border: "1px solid var(--timeline-error, #b91c1c)", color: "var(--timeline-error, #b91c1c)", padding: 12, marginBottom: 12, borderRadius: 6 }}>
          <strong>{model.items.length ? "Some timeline data is invalid" : "Timeline data is invalid"}</strong>
          <ul style={{ paddingInlineStart: 20, marginBlock: 4 }}>{model.errors.map((error, index) => <li key={index}>{error}</li>)}</ul>
        </div>
      )}
      {model.items.length === 0 ? <p style={{ border: BORDER, padding: 24, textAlign: "center" }}>{emptyMessage}</p> : (
        <div style={{ border: BORDER, borderRadius: 8, overflow: "hidden" }}>
          {categories.length > 1 && (
            <details style={{ padding: "8px 12px", borderBottom: BORDER }}>
              <summary style={{ cursor: "pointer" }}>Categories: {activeFilters.length ? activeFilters.join(", ") : "All"}</summary>
              <div role="group" aria-label="Filter timeline categories" style={{ display: "flex", flexWrap: "wrap", gap: 12, paddingBlock: 8 }}>
                {categories.map((category) => (
                  <label key={category} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <input type="checkbox" checked={filters.has(category)} onChange={() => setFilters((current) => {
                      const next = new Set(current);
                      if (next.has(category)) next.delete(category);
                      else next.add(category);
                      return next;
                    })} />
                    {category}
                  </label>
                ))}
                <button type="button" style={buttonStyle} onClick={() => setFilters(new Set())}>Show all</button>
              </div>
            </details>
          )}
          {(view === "timeline" || view === "both") && (
            <TimelineChart items={visible} allItems={model.items} domain={model.domain} scale={scale} gapThreshold={gapThreshold} axisLabel={axisLabel} title={title} format={formatValue} selectedKey={selected?.key} detailsId={detailsId} onSelect={select} />
          )}
          {selected && (
            <div ref={detailsPanel} id={detailsId} tabIndex={-1} role="region" aria-label={`${selected.item.title} details`} onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                closeDetails();
              }
            }} style={{ borderTop: BORDER, padding: 16, overflowWrap: "anywhere" }}>
              <div style={{ display: "flex", alignItems: "start", gap: 12 }}>
                <strong style={{ flex: 1 }}>{selected.item.title}</strong>
                <button type="button" aria-label="Close item details" style={buttonStyle} onClick={closeDetails}>Close</button>
              </div>
              <p style={{ color: MUTED, margin: "6px 0" }}>{selected.category} · {range(selected)}</p>
              {renderDetails ? renderDetails(selected.item) : selected.item.description && <p style={{ whiteSpace: "pre-wrap", marginBlock: 8 }}>{selected.item.description}</p>}
              <SourceLinks sources={selected.sources} />
            </div>
          )}
          {(view === "table" || view === "both") && (
            <details open={view === "table" ? true : undefined} style={{ borderTop: view === "both" ? BORDER : undefined }}>
              <summary style={{ padding: 12, cursor: "pointer", fontWeight: 600 }}>Timeline table ({visible.length} items)</summary>
              <div tabIndex={0} role="region" aria-label={`${title}: scrollable table`} style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <caption style={{ textAlign: "left", padding: "0 12px 8px", color: MUTED }}>{title} · {axisLabel}</caption>
                  <thead>
                    <tr>{["Item", "Start", "End", "Category", "Details"].map((name) => <th key={name} scope="col" style={cellStyle}>{name}</th>)}</tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <tr key={item.key}>
                        <th scope="row" style={{ ...cellStyle, fontWeight: 500, minWidth: 160 }}>
                          <button type="button" style={{ ...buttonStyle, textAlign: "left" }} aria-expanded={selectedKey === item.key} aria-controls={selectedKey === item.key ? detailsId : undefined} onClick={(event) => select(item, event.currentTarget)}>{item.item.title}</button>
                        </th>
                        <td style={{ ...cellStyle, whiteSpace: "nowrap" }}>{formatValue(item.start, { scale, purpose: "value" })}</td>
                        <td style={{ ...cellStyle, whiteSpace: "nowrap" }}>{item.start === item.end ? "—" : formatValue(item.end, { scale, purpose: "value" })}</td>
                        <td style={cellStyle}>{item.category}</td>
                        <td style={{ ...cellStyle, minWidth: 200, whiteSpace: "pre-wrap" }}>{item.item.description ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
