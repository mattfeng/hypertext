export type TimelineScale = "date" | "year" | "number";
export type TimelineValue = string | number | Date;
export type TimelineDatePrecision = "year" | "month" | "day" | "time";
export type TimelineMomentShape = "circle" | "square" | "diamond" | "cross" | "caution";
export type TimelineView = "timeline" | "table" | "both";

export interface TimelineSource {
  label: string;
  href: string;
}

export interface TimelineItem {
  id?: string | number;
  title: string;
  start: TimelineValue;
  /** Omit for a point in time. Interval endpoints are exact, not inclusive days. */
  end?: TimelineValue;
  shape?: TimelineMomentShape;
  category?: string;
  description?: string;
  sources?: readonly TimelineSource[];
}

export type TimelineInput = readonly TimelineItem[] | { items: readonly TimelineItem[] } | string;

export interface TimelineCoordinate {
  value: number;
  precision: TimelineDatePrecision | undefined;
}

export interface NormalizedItem {
  key: string;
  item: TimelineItem;
  start: number;
  end: number;
  startPrecision: TimelineDatePrecision | undefined;
  endPrecision: TimelineDatePrecision | undefined;
  category: string;
  shape: TimelineMomentShape;
  sources: TimelineSource[];
}

export interface TimelineModel {
  items: NormalizedItem[];
  errors: string[];
  domain: readonly [number, number];
  range: readonly [TimelineCoordinate, TimelineCoordinate];
  datePrecision: TimelineDatePrecision | undefined;
}

export interface ScaleSegment {
  start: number;
  end: number;
  left: number;
  width: number;
  compressed: boolean;
}

const DAY = 86_400_000;
const DATE_LIMIT = 8_640_000_000_000_000;
const DATE_PRECISION_RANK: Record<TimelineDatePrecision, number> = { year: 0, month: 1, day: 2, time: 3 };
const SHAPES: readonly string[] = ["circle", "square", "diamond", "cross", "caution"];

interface ItemInput {
  id?: unknown;
  title?: unknown;
  start?: unknown;
  end?: unknown;
  category?: unknown;
  description?: unknown;
  shape?: unknown;
  sources?: unknown;
}

export function parseTimelineValue(value: unknown, scale: TimelineScale): TimelineCoordinate | undefined {
  if (scale !== "date") {
    return typeof value === "number" && Number.isFinite(value) ? { value, precision: undefined } : undefined;
  }
  if (value instanceof Date || typeof value === "number") {
    const result = value instanceof Date ? value.getTime() : value;
    return Number.isFinite(result) && Math.abs(result) <= DATE_LIMIT ? { value: result, precision: "time" } : undefined;
  }
  if (typeof value !== "string") return undefined;
  // Timestamp offsets are mandatory so server and browser parsing agree.
  const match = /^([+-]\d{6}|\d{4})(?:-(\d{2})(?:-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?)?)?$/.exec(value);
  if (!match || match[1] === "-000000") return undefined;
  const year = Number(match[1]);
  const month = Number(match[2] ?? 1);
  const day = Number(match[3] ?? 1);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return undefined;
  }
  if (match[4] === undefined) {
    return { value: date.getTime(), precision: match[3] !== undefined ? "day" : match[2] !== undefined ? "month" : "year" };
  }
  const result = Date.parse(value);
  return Number.isFinite(result) ? { value: result, precision: "time" } : undefined;
}

export function normalizeSources(value: unknown): TimelineSource[] {
  if (!Array.isArray(value)) return [];
  const result = new Map<string, TimelineSource>();
  for (const entry of value as unknown[]) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    const source = entry as { label?: unknown; href?: unknown };
    if (typeof source.label !== "string" || typeof source.href !== "string") continue;
    const href = source.href.trim();
    const label = source.label.trim();
    if (!href || !label) continue;
    try {
      const url = new URL(href, "https://timeline.invalid/");
      if (url.protocol === "https:" || url.protocol === "http:") result.set(href, { label, href });
    } catch {
      // Invalid URLs are not rendered as links.
    }
  }
  return Array.from(result.values());
}

export function createTimelineModel(
  input: TimelineInput,
  scale: TimelineScale,
  domain?: readonly [TimelineValue, TimelineValue],
): TimelineModel {
  const errors: string[] = [];
  const items: NormalizedItem[] = [];
  let values: unknown = input;
  if (typeof values === "string") {
    try {
      values = JSON.parse(values) as unknown;
    } catch {
      errors.push("The timeline JSON could not be parsed.");
    }
  }
  if (typeof values === "object" && values !== null && !Array.isArray(values) && "items" in values) {
    values = values.items;
  }
  if (!Array.isArray(values)) {
    if (!errors.length) errors.push("Items must be an array, an object with an items array, or a JSON string.");
  } else {
    values.forEach((entry: unknown, index: number) => {
      const label = `Item ${index + 1}`;
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        errors.push(`${label} must be an object.`);
        return;
      }
      const value = entry as ItemInput;
      if (typeof value.title !== "string" || !value.title.trim()) {
        errors.push(`${label} needs a title.`);
        return;
      }
      const start = parseTimelineValue(value.start, scale);
      const end = value.end === undefined ? start : parseTimelineValue(value.end, scale);
      if (start === undefined || end === undefined || end.value < start.value) {
        errors.push(`${label} needs valid ${scale === "date" ? "dates" : "numeric coordinates"} with end at or after start.`);
        return;
      }
      if (value.shape !== undefined && (typeof value.shape !== "string" || !SHAPES.includes(value.shape) || end.value !== start.value)) {
        errors.push(`${label} can only use a supported shape on a point in time.`);
        return;
      }
      const sources = normalizeSources(value.sources);
      const item: TimelineItem = { title: value.title.trim(), start: value.start as TimelineValue };
      if (value.end !== undefined) item.end = value.end as TimelineValue;
      if (typeof value.id === "string" || typeof value.id === "number") item.id = value.id;
      if (typeof value.category === "string" && value.category.trim()) item.category = value.category.trim();
      if (typeof value.description === "string") item.description = value.description;
      if (value.shape !== undefined) item.shape = value.shape as TimelineMomentShape;
      item.sources = sources;
      items.push({
        key: `${index}:${String(item.id ?? item.title)}`,
        item,
        start: start.value,
        end: end.value,
        startPrecision: start.precision,
        endPrecision: end.precision,
        category: item.category ?? "Other",
        shape: item.shape ?? "circle",
        sources,
      });
    });
  }
  items.sort((a, b) => a.start - b.start || a.end - b.end || a.item.title.localeCompare(b.item.title));
  let min = items[0]?.start ?? 0;
  let max = min;
  let rangeStart: TimelineCoordinate = { value: min, precision: items[0]?.startPrecision };
  let rangeEnd = rangeStart;
  let datePrecision = rangeStart.precision;
  for (const item of items) {
    const startRank = DATE_PRECISION_RANK[item.startPrecision ?? "time"];
    const endRank = DATE_PRECISION_RANK[item.endPrecision ?? "time"];
    if (item.start === min && startRank < DATE_PRECISION_RANK[rangeStart.precision ?? "time"]) {
      rangeStart = { value: item.start, precision: item.startPrecision };
    }
    if (item.end > max || (item.end === max && endRank < DATE_PRECISION_RANK[rangeEnd.precision ?? "time"])) {
      max = item.end;
      rangeEnd = { value: item.end, precision: item.endPrecision };
    }
    const finest = startRank >= endRank ? item.startPrecision : item.endPrecision;
    if (finest !== undefined && (datePrecision === undefined || DATE_PRECISION_RANK[finest] > DATE_PRECISION_RANK[datePrecision])) {
      datePrecision = finest;
    }
  }
  let explicit = false;
  if (domain !== undefined) {
    const start = parseTimelineValue(domain[0], scale);
    const end = parseTimelineValue(domain[1], scale);
    if (start === undefined || end === undefined || end.value <= start.value || !Number.isFinite(end.value - start.value)) {
      errors.push("The domain needs two valid, increasing coordinates.");
    } else {
      min = start.value;
      max = end.value;
      rangeStart = start;
      rangeEnd = end;
      for (const coordinate of [start, end]) {
        if (coordinate.precision !== undefined && (datePrecision === undefined || DATE_PRECISION_RANK[coordinate.precision] > DATE_PRECISION_RANK[datePrecision])) {
          datePrecision = coordinate.precision;
        }
      }
      explicit = true;
    }
  }
  if (!Number.isFinite(max - min)) {
    errors.push("The coordinate range is too large to represent. Rescale numeric coordinates.");
    return { items: [], errors, domain: [0, 1], range: [rangeStart, rangeEnd], datePrecision };
  }
  if (!explicit) {
    const padding = Math.max((max - min) * 0.04, Math.abs(min) * Number.EPSILON * 4, scale === "date" ? 1 : Number.MIN_VALUE);
    const singlePadding = scale === "date" ? DAY / 2 : Math.max(0.5, Math.abs(min) * 0.02);
    const amount = max === min ? Math.max(padding, singlePadding) : padding;
    const lower = min - amount;
    const upper = max + amount;
    if (Number.isFinite(lower)) min = lower;
    if (Number.isFinite(upper)) max = upper;
    if (scale === "date") {
      min = Math.max(-DATE_LIMIT, min);
      max = Math.min(DATE_LIMIT, max);
    }
  }
  if (!(max > min) || !Number.isFinite(max - min)) {
    errors.push("The coordinate range is too large to represent. Rescale numeric coordinates.");
    return { items: [], errors, domain: [0, 1], range: [rangeStart, rangeEnd], datePrecision };
  }
  return { items, errors, domain: [min, max], range: [rangeStart, rangeEnd], datePrecision };
}

/** Only uncovered gaps are compressed; intervals always retain their full coverage. */
export function createSegments(
  items: readonly NormalizedItem[],
  domain: readonly [number, number],
  width: number,
  gapThreshold?: number,
): ScaleSegment[] {
  const [min, max] = domain;
  const gaps: Array<readonly [number, number]> = [];
  if (gapThreshold !== undefined && Number.isFinite(gapThreshold) && gapThreshold > 0) {
    let end = min;
    const buffer = Math.min(gapThreshold / 4, (max - min) * 0.01);
    for (const item of items) {
      if (item.end < min || item.start > max) continue;
      const start = Math.max(min, item.start - buffer);
      if (start - end > gapThreshold) gaps.push([end, start]);
      end = Math.max(end, Math.min(max, item.end + buffer));
    }
    if (max - end > gapThreshold) gaps.push([end, max]);
  }
  const pieces: Array<{ start: number; end: number; compressed: boolean }> = [];
  let cursor = min;
  for (const [start, end] of gaps) {
    if (start > cursor) pieces.push({ start: cursor, end: start, compressed: false });
    pieces.push({ start, end, compressed: true });
    cursor = end;
  }
  if (cursor < max) pieces.push({ start: cursor, end: max, compressed: false });
  const activeSpan = pieces.reduce((sum, piece) => sum + (piece.compressed ? 0 : piece.end - piece.start), 0);
  const gapWidth = gaps.length ? Math.min(28, width * 0.3 / gaps.length) : 0;
  const available = width - gaps.length * gapWidth;
  let left = 0;
  return pieces.map((piece) => {
    const pieceWidth = activeSpan === 0
      ? width * ((piece.end - piece.start) / (max - min))
      : piece.compressed ? gapWidth : available * ((piece.end - piece.start) / activeSpan);
    const result = { ...piece, left, width: pieceWidth };
    left += pieceWidth;
    return result;
  });
}

export function positionAt(segments: readonly ScaleSegment[], value: number): number {
  const segment = segments.find((part) => value <= part.end) ?? segments.at(-1);
  if (!segment) return 0;
  const fraction = Math.max(0, Math.min(1, (value - segment.start) / (segment.end - segment.start)));
  return segment.left + segment.width * fraction;
}

export function valueAt(segments: readonly ScaleSegment[], position: number): number {
  const segment = segments.find((part) => position <= part.left + part.width) ?? segments.at(-1);
  if (!segment) return 0;
  const fraction = Math.max(0, Math.min(1, (position - segment.left) / segment.width));
  return segment.start + (segment.end - segment.start) * fraction;
}

function niceStep(target: number): number {
  const power = Math.max(Number.MIN_VALUE, 10 ** Math.floor(Math.log10(target)));
  const fraction = target / power;
  const result = ([1, 2, 5, 10].find((step) => step >= fraction) ?? 10) * power;
  return Number.isFinite(result) ? result : target;
}

export interface TimelineTick {
  value: number;
  position: number;
  unit: "number" | "millisecond" | "second" | "minute" | "hour" | "day" | "month" | "year";
}

/** Tick work is bounded by display density, not by the number of days in the range. */
export function createTicks(
  segments: readonly ScaleSegment[],
  scale: TimelineScale,
  width: number,
  datePrecision?: TimelineDatePrecision,
): TimelineTick[] {
  const ticks: TimelineTick[] = [];
  const budget = Math.max(2, Math.min(160, Math.floor(width / 120)));
  const activeWidth = segments.reduce((sum, part) => sum + (part.compressed ? 0 : part.width), 0);
  for (const segment of segments) {
    if (segment.compressed || segment.width < 60) continue;
    const count = Math.max(1, Math.floor(budget * segment.width / activeWidth));
    const target = (segment.end - segment.start) / count;
    let step = niceStep(target);
    let unit: TimelineTick["unit"] = "number";
    let cursor = Math.ceil(segment.start / step) * step;
    let next: (value: number) => number = (value) => value + step;
    if (scale === "date") {
      const fixedSteps = [
        1, 2, 5, 10, 20, 50, 100, 200, 500,
        1_000, 2_000, 5_000, 10_000, 15_000, 30_000,
        60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000,
        3_600_000, 7_200_000, 10_800_000, 21_600_000, 43_200_000,
        DAY, 2 * DAY, 7 * DAY, 14 * DAY,
      ];
      const fixed = datePrecision === "year" || datePrecision === "month"
        ? undefined
        : fixedSteps.find((candidate) => candidate >= target && (datePrecision !== "day" || candidate >= DAY));
      if (fixed !== undefined) {
        step = fixed;
        unit = step < 1_000 ? "millisecond" : step < 60_000 ? "second" : step < 3_600_000 ? "minute" : step < DAY ? "hour" : "day";
        cursor = Math.ceil(segment.start / step) * step;
      } else {
        const monthStep = datePrecision === "year" ? undefined : [1, 3, 6].find((candidate) => candidate * 30 * DAY >= target);
        const date = new Date(segment.start);
        date.setUTCHours(0, 0, 0, 0);
        date.setUTCDate(1);
        if (monthStep !== undefined) {
          unit = "month";
          const month = date.getUTCFullYear() * 12 + date.getUTCMonth();
          const aligned = Math.ceil(month / monthStep) * monthStep;
          date.setUTCFullYear(Math.floor(aligned / 12), ((aligned % 12) + 12) % 12, 1);
          next = (value) => {
            const following = new Date(value);
            following.setUTCMonth(following.getUTCMonth() + monthStep);
            return following.getTime();
          };
        } else {
          unit = "year";
          const years = Math.max(1, niceStep(target / (365.2425 * DAY)));
          date.setUTCFullYear(Math.ceil(date.getUTCFullYear() / years) * years, 0, 1);
          next = (value) => {
            const following = new Date(value);
            following.setUTCFullYear(following.getUTCFullYear() + years);
            return following.getTime();
          };
        }
        cursor = date.getTime();
        if (cursor < segment.start) cursor = next(cursor);
      }
    }
    for (let index = 0; index < count + 2 && ticks.length < 200 && cursor <= segment.end; index++) {
      if (cursor >= segment.start && Number.isFinite(cursor)) {
        ticks.push({ value: Object.is(cursor, -0) ? 0 : cursor, position: positionAt(segments, cursor), unit });
      }
      const following = next(cursor);
      if (!(following > cursor)) break;
      cursor = following;
    }
  }
  return ticks;
}
