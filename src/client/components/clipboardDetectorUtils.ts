import type { WorkbenchTabId } from '../../shared/workbenchTypes';

export interface DetectedClipboardItem {
  kind: 'jwt' | 'svg' | 'curl' | 'json' | 'timestamp' | 'color' | 'stack';
  label: string;
  previewText?: string;
  actionLabel: string;
  tab: WorkbenchTabId;
  value: string;
  svgDataUri?: string;
  colorHex?: string;
}

const JWT_RE = /^(?:Bearer\s+)?(eyJ[A-Za-z0-9_-]{4,}\.eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*)$/i;
const SVG_RE = /^\s*(?:<\?xml[^>]*>\s*)?(<svg\b[\s\S]*<\/svg>)\s*$/i;
const CURL_RE = /^\s*curl\s+(?:-|https?:\/\/)/i;
const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const EPOCH_RE = /^(\d{10}|\d{13})$/;
const STACK_RE =
  /(?:Traceback \(most recent call last\):|^\s*at\s+.+?(?::\d+|:line\s+\d+|\([^)]+\.(?:java|kt):\d+\)))/m;

export function detectClipboardPayload(raw: string): DetectedClipboardItem | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 4 || trimmed.length > 250_000) return null;

  if (HEX_COLOR_RE.test(trimmed)) {
    return {
      kind: 'color',
      label: 'HEX Color in clipboard',
      previewText: trimmed.toUpperCase(),
      actionLabel: 'Check Contrast',
      tab: 'svg-color-studio',
      value: trimmed,
      colorHex: trimmed,
    };
  }

  if (EPOCH_RE.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length === 10 ? num * 1000 : num;
    if (ms >= 631152000000 && ms <= 4102444800000) {
      const iso = new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
      return {
        kind: 'timestamp',
        label: 'Unix timestamp in clipboard',
        previewText: iso,
        actionLabel: 'Convert',
        tab: 'toolbox-conv',
        value: trimmed,
      };
    }
  }

  const jwtMatch = trimmed.match(JWT_RE);
  if (jwtMatch) {
    return {
      kind: 'jwt',
      label: 'JWT token in clipboard',
      actionLabel: 'Decode JWT',
      tab: 'toolbox-jwt',
      value: jwtMatch[1],
    };
  }

  const svgMatch = trimmed.match(SVG_RE);
  if (svgMatch) {
    const svg = svgMatch[1];
    return {
      kind: 'svg',
      label: 'SVG icon in clipboard',
      actionLabel: 'Open SVG Studio',
      tab: 'svg-color-studio',
      value: svg,
      svgDataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    };
  }

  if (CURL_RE.test(trimmed)) {
    return {
      kind: 'curl',
      label: 'cURL command in clipboard',
      actionLabel: 'Analyze cURL',
      tab: 'har-curl-analyzer',
      value: trimmed,
    };
  }

  if (trimmed.includes('\n') && STACK_RE.test(trimmed)) {
    return {
      kind: 'stack',
      label: 'Stack trace in clipboard',
      actionLabel: 'Analyze Trace',
      tab: 'stack-trace-analyzer',
      value: trimmed,
    };
  }

  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return {
        kind: 'json',
        label: 'JSON payload in clipboard',
        actionLabel: 'Open JSON Tool',
        tab: 'json',
        value: trimmed,
      };
    } catch {
      // not valid JSON
    }
  }

  return null;
}
