export type StackLanguage = 'javascript' | 'dotnet' | 'java' | 'python' | 'go' | 'rust' | 'unknown';

export interface StackFrame {
  index: number;
  fn: string;
  namespace?: string;
  className?: string;
  methodName?: string;
  params?: string;
  file: string;
  line?: number;
  column?: number;
  isAppCode: boolean;
  raw: string;
}

export interface StackFileSummary {
  file: string;
  shortName: string;
  lines: number[];
  frameCount: number;
  isAppCode: boolean;
}

export interface StackAnalysisResult {
  language: StackLanguage;
  errorType: string;
  errorMessage: string;
  frames: StackFrame[];
  appFrames: StackFrame[];
  filesSummary: StackFileSummary[];
  primarySuspect: StackFrame | null;
  innerExceptions: string[];
  checks: string[];
}

const JS_FRAME_RE = /^\s*at\s+(?:(.+?)\s+\()?((?:file:\/\/\/|[a-zA-Z]:\\|\/|node:|webpack[^:]*:|\.\.?\/)?[^():\n]+):(\d+)(?::(\d+))?\)?\s*$/;
const DOTNET_FRAME_RE = /^\s*at\s+(.+?)(?:\s+in\s+(.+?):line\s+(\d+))?\s*$/;
const JAVA_FRAME_RE = /^\s*at\s+([\w.$<>]+)\(([^():]+)(?::(\d+))?\)\s*$/;
const PY_FRAME_RE = /^\s*File\s+"([^"]+)",\s+line\s+(\d+)(?:,\s+in\s+(.+))?$/;
const GO_FILE_RE = /^\s*([^\s:]+\.go):(\d+)(?:\s+\+0x[0-9a-f]+)?\s*$/;

function isFrameworkJs(file: string): boolean {
  const lower = file.toLowerCase();
  return (
    lower.includes('node_modules') ||
    lower.startsWith('node:') ||
    lower.startsWith('internal/') ||
    lower.includes('<anonymous>')
  );
}

function isFrameworkDotnet(fn: string, file: string): boolean {
  if (file) return false;
  return (
    fn.startsWith('System.') ||
    fn.startsWith('Microsoft.') ||
    fn.startsWith('lambda_method')
  );
}

function isFrameworkJava(fn: string): boolean {
  return (
    fn.startsWith('java.') ||
    fn.startsWith('javax.') ||
    fn.startsWith('jakarta.') ||
    fn.startsWith('sun.') ||
    fn.startsWith('jdk.') ||
    fn.startsWith('org.springframework.') ||
    fn.startsWith('org.apache.')
  );
}

function isFrameworkPython(file: string): boolean {
  const lower = file.toLowerCase();
  return (
    lower.includes('site-packages') ||
    lower.includes('dist-packages') ||
    lower.includes('/lib/python') ||
    lower.includes('\\lib\\python')
  );
}

export function detectStackLanguage(raw: string): StackLanguage {
  if (/Traceback \(most recent call last\):/i.test(raw) || /^\s*File\s+"[^"]+",\s+line\s+\d+/m.test(raw)) {
    return 'python';
  }
  if (/goroutine\s+\d+\s+\[/.test(raw) || /\.go:\d+/.test(raw)) {
    return 'go';
  }
  if (/thread\s+'[^']+'\s+panicked\s+at/i.test(raw) || /\.rs:\d+:\d+/.test(raw)) {
    return 'rust';
  }
  if (/--- End of inner exception stack trace ---/i.test(raw) || /:line\s+\d+/m.test(raw)) {
    return 'dotnet';
  }
  if (/^\s*at\s+[\w.$<>]+\([\w.$]+\.(?:java|kt):\d+\)/m.test(raw) || /^Caused by:/m.test(raw)) {
    return 'java';
  }
  if (/^\s*at\s+.+:\d+(?::\d+)?\)?\s*$/m.test(raw)) {
    return 'javascript';
  }
  return 'unknown';
}

function buildChecks(
  errorType: string,
  errorMessage: string,
  suspect: StackFrame | null,
  lang: StackLanguage
): string[] {
  const combined = `${errorType} ${errorMessage}`.toLowerCase();
  const checks: string[] = [];

  if (suspect) {
    checks.push(
      `Inspect ${suspect.file}${suspect.line ? `:${suspect.line}` : ''}${suspect.fn ? ` inside \`${suspect.fn}\`` : ''} — this is the top frame in your application code.`
    );
  }

  if (
    combined.includes('nullreference') ||
    combined.includes('nullpointer') ||
    combined.includes('cannot read propert') ||
    combined.includes('is undefined') ||
    combined.includes('nonetype')
  ) {
    checks.push(
      'Null / undefined dereference: verify API/DB return values, missing optional chaining, or uninitialized dependency injection.'
    );
  }
  if (
    combined.includes('econnrefused') ||
    combined.includes('etimedout') ||
    combined.includes('enotfound') ||
    combined.includes('connection refused') ||
    combined.includes('httprequestexception')
  ) {
    checks.push(
      'Network / connection failure: confirm the target host & port are listening (try Local Port Inspector), check DNS, and verify firewall/proxy settings.'
    );
  }
  if (
    combined.includes('ssl') ||
    combined.includes('tls') ||
    combined.includes('cert') ||
    combined.includes('self_signed')
  ) {
    checks.push(
      'TLS / Certificate error: check certificate chain, hostname SAN match, or local dev CA trust.'
    );
  }
  if (
    combined.includes('sqlite_busy') ||
    combined.includes('deadlock') ||
    combined.includes('timeout')
  ) {
    checks.push(
      'Lock / timeout issue: check long-running transactions, missing DB indexes, or unawaited async operations.'
    );
  }
  if (
    combined.includes('401') ||
    combined.includes('403') ||
    combined.includes('unauthorized') ||
    combined.includes('forbidden') ||
    combined.includes('jwt')
  ) {
    checks.push(
      'Auth / permission failure: decode the token in JWT Decoder to verify expiry (`exp`), audience (`aud`), and scopes.'
    );
  }
  if (combined.includes('enoent') || combined.includes('filenotfound') || combined.includes('no such file')) {
    checks.push(
      'Missing file/path: verify `process.cwd()`, relative path resolution, and OS case sensitivity.'
    );
  }
  if (combined.includes('syntaxerror') || combined.includes('json') || combined.includes('unexpected token')) {
    checks.push(
      'Parse error: check if an HTML error page (e.g. 502/404) was returned instead of JSON, or validate payload in JSON Preview.'
    );
  }

  if (checks.length === 0) {
    checks.push(
      `Review the arguments and state passed into ${suspect?.fn || 'the failing call'} (${lang.toUpperCase()}) and check recent changes around that file.`
    );
  }

  return checks;
}

export function analyzeStackTrace(
  rawInput: string,
  languageOverride: StackLanguage | 'auto' = 'auto'
): StackAnalysisResult {
  const raw = rawInput.trim();
  if (!raw) {
    return {
      language: languageOverride === 'auto' ? 'unknown' : languageOverride,
      errorType: '',
      errorMessage: '',
      frames: [],
      appFrames: [],
      filesSummary: [],
      primarySuspect: null,
      innerExceptions: [],
      checks: [],
    };
  }

  const lines = raw.split(/\r?\n/);
  const language = languageOverride === 'auto' ? detectStackLanguage(raw) : languageOverride;
  const frames: StackFrame[] = [];
  const innerExceptions: string[] = [];

  let errorType = 'Error';
  let errorMessage = '';

  if (language === 'python') {
    const lastNonEmpty = [...lines].reverse().find((l) => l.trim().length > 0) ?? '';
    const m = lastNonEmpty.match(/^([A-Za-z_][\w.]*Error|[\w.]*Exception|[\w.]+):\s*(.*)$/);
    if (m) {
      errorType = m[1];
      errorMessage = m[2];
    } else {
      errorMessage = lastNonEmpty.trim();
    }
    for (let i = 0; i < lines.length; i++) {
      const fm = lines[i].match(PY_FRAME_RE);
      if (fm) {
        const file = fm[1];
        frames.push({
          index: frames.length + 1,
          file,
          line: Number(fm[2]),
          fn: fm[3]?.trim() || '<module>',
          isAppCode: !isFrameworkPython(file),
          raw: lines[i].trim(),
        });
      }
    }
    // Python prints oldest frame first -> reverse so top suspect is most recent call
    frames.reverse();
    frames.forEach((f, idx) => (f.index = idx + 1));
  } else if (language === 'go') {
    const first = lines[0]?.trim() ?? '';
    const pm = first.match(/^panic:\s*(.+)$/);
    errorType = 'panic';
    errorMessage = pm ? pm[1] : first;
    for (let i = 0; i < lines.length - 1; i++) {
      const nextMatch = lines[i + 1]?.match(GO_FILE_RE);
      if (nextMatch) {
        const fn = lines[i].trim();
        const file = nextMatch[1];
        frames.push({
          index: frames.length + 1,
          fn,
          file,
          line: Number(nextMatch[2]),
          isAppCode: !file.includes('/usr/local/go/') && !fn.startsWith('runtime.'),
          raw: `${fn} (${file}:${nextMatch[2]})`,
        });
        i++;
      }
    }
  } else {
    // JS, .NET, Java, Rust
    const headerLine = lines.find((l) => l.trim() && !/^\s*at\s+/.test(l)) ?? '';
    const em = headerLine.match(/^([A-Za-z0-9_.$]+(?:Error|Exception|Panic|Throwable)?)\s*:\s*(.*)$/);
    if (em) {
      errorType = em[1];
      errorMessage = em[2];
    } else {
      errorMessage = headerLine.trim();
    }

    for (const line of lines) {
      if (/^Caused by:|--->|--- End of inner/i.test(line.trim())) {
        innerExceptions.push(line.trim());
        continue;
      }
      if (language === 'java') {
        const jm = line.match(JAVA_FRAME_RE);
        if (jm) {
          frames.push({
            index: frames.length + 1,
            fn: jm[1],
            file: jm[2],
            line: jm[3] ? Number(jm[3]) : undefined,
            isAppCode: !isFrameworkJava(jm[1]),
            raw: line.trim(),
          });
        }
      } else if (language === 'dotnet') {
        const dm = line.match(DOTNET_FRAME_RE);
        if (dm) {
          const fn = dm[1].trim();
          const file = dm[2]?.trim() ?? '';
          const sigMatch = fn.match(/^(.+?)\((.*)\)$/);
          const fullPath = sigMatch ? sigMatch[1] : fn;
          const params = sigMatch ? sigMatch[2].trim() : undefined;
          const parts = fullPath.split('.');
          const methodName = parts.pop();
          const className = parts.pop();
          const namespace = parts.length > 0 ? parts.join('.') : undefined;
          frames.push({
            index: frames.length + 1,
            fn,
            namespace,
            className,
            methodName,
            params: params || undefined,
            file: file || '(metadata / framework)',
            line: dm[3] ? Number(dm[3]) : undefined,
            isAppCode: !isFrameworkDotnet(fn, file),
            raw: line.trim(),
          });
        }
      } else {
        const jsm = line.match(JS_FRAME_RE);
        if (jsm) {
          const fn = jsm[1]?.trim() || '<anonymous>';
          const file = jsm[2].trim();
          frames.push({
            index: frames.length + 1,
            fn,
            file,
            line: Number(jsm[3]),
            column: jsm[4] ? Number(jsm[4]) : undefined,
            isAppCode: !isFrameworkJs(file),
            raw: line.trim(),
          });
        }
      }
    }
  }

  const appFrames = frames.filter((f) => f.isAppCode);
  const primarySuspect = appFrames[0] ?? frames[0] ?? null;
  const checks = buildChecks(errorType, errorMessage, primarySuspect, language);

  const fileMap = new Map<string, StackFileSummary>();
  for (const f of frames) {
    if (!f.file || f.file === '(metadata / framework)') continue;
    const existing = fileMap.get(f.file);
    if (existing) {
      existing.frameCount += 1;
      if (f.line !== undefined && !existing.lines.includes(f.line)) {
        existing.lines.push(f.line);
      }
      if (f.isAppCode) existing.isAppCode = true;
    } else {
      fileMap.set(f.file, {
        file: f.file,
        shortName: f.file.split(/[\\/]/).pop() || f.file,
        lines: f.line !== undefined ? [f.line] : [],
        frameCount: 1,
        isAppCode: f.isAppCode,
      });
    }
  }

  return {
    language,
    errorType,
    errorMessage,
    frames,
    appFrames,
    filesSummary: Array.from(fileMap.values()),
    primarySuspect,
    innerExceptions,
    checks,
  };
}
