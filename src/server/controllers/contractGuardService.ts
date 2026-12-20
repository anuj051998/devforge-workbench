export interface ContractDriftIssue {
  path: string;
  severity: 'breaking' | 'additive';
  kind: 'status_mismatch' | 'missing_field' | 'type_changed' | 'added_field';
  expected?: string;
  actual?: string;
}

export interface ContractDriftReport {
  passed: boolean;
  breakingCount: number;
  additiveCount: number;
  baselineStatus: number;
  targetStatus: number;
  issues: ContractDriftIssue[];
  targetBodyText?: string;
}

function getShapeType(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function collectShape(
  val: unknown,
  path = '$',
  out = new Map<string, string>()
): Map<string, string> {
  const t = getShapeType(val);
  out.set(path, t);

  if (t === 'array') {
    const arr = val as unknown[];
    if (arr.length > 0) {
      collectShape(arr[0], `${path}[]`, out);
    }
  } else if (t === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      collectShape(v, `${path}.${k}`, out);
    }
  }
  return out;
}

export function compareContractShapes(
  baselineVal: unknown,
  targetVal: unknown,
  baselineStatus = 200,
  targetStatus = 200
): ContractDriftReport {
  const issues: ContractDriftIssue[] = [];

  if (baselineStatus !== targetStatus) {
    issues.push({
      path: '$status',
      severity: 'breaking',
      kind: 'status_mismatch',
      expected: String(baselineStatus),
      actual: String(targetStatus),
    });
  }

  const baseMap = collectShape(baselineVal);
  const targetMap = collectShape(targetVal);

  for (const [p, expectedType] of baseMap.entries()) {
    if (!targetMap.has(p)) {
      issues.push({
        path: p,
        severity: 'breaking',
        kind: 'missing_field',
        expected: expectedType,
      });
    } else {
      const actualType = targetMap.get(p)!;
      if (actualType !== expectedType && expectedType !== 'null' && actualType !== 'null') {
        issues.push({
          path: p,
          severity: 'breaking',
          kind: 'type_changed',
          expected: expectedType,
          actual: actualType,
        });
      }
    }
  }

  for (const [p, actualType] of targetMap.entries()) {
    if (!baseMap.has(p)) {
      issues.push({
        path: p,
        severity: 'additive',
        kind: 'added_field',
        actual: actualType,
      });
    }
  }

  const breakingCount = issues.filter((i) => i.severity === 'breaking').length;
  const additiveCount = issues.filter((i) => i.severity === 'additive').length;

  return {
    passed: breakingCount === 0,
    breakingCount,
    additiveCount,
    baselineStatus,
    targetStatus,
    issues,
  };
}

export async function checkContractDrift(params: {
  baselineJson: string;
  baselineStatus?: number;
  targetJson?: string;
  targetUrl?: string;
  method?: string;
}): Promise<ContractDriftReport> {
  const baselineVal = JSON.parse(params.baselineJson);
  const baselineStatus = params.baselineStatus ?? 200;

  if (params.targetUrl?.trim()) {
    const resp = await fetch(params.targetUrl.trim(), {
      method: (params.method ?? 'GET').toUpperCase(),
    });
    const text = await resp.text();
    const targetVal = JSON.parse(text);
    const report = compareContractShapes(baselineVal, targetVal, baselineStatus, resp.status);
    report.targetBodyText = text;
    return report;
  }

  const targetVal = JSON.parse(params.targetJson ?? '{}');
  return compareContractShapes(baselineVal, targetVal, baselineStatus, baselineStatus);
}
