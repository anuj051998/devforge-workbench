export interface ToolHistoryItem<TReq = unknown, TRes = unknown> {
  id: string;
  tool: string;
  summary: string;
  request: TReq;
  response: TRes;
  createdAt: string;
  updatedAt: string;
}

export async function listToolHistory<TReq = unknown, TRes = unknown>(
  tool: string,
  limit = 200
): Promise<ToolHistoryItem<TReq, TRes>[]> {
  const res = await fetch(
    `/api/tool-history?tool=${encodeURIComponent(tool)}&limit=${limit}`
  );
  if (!res.ok) throw new Error(`Failed to load ${tool} history`);
  const data = (await res.json()) as { items?: ToolHistoryItem<TReq, TRes>[] };
  return data.items ?? [];
}

export async function recordToolHistory<TReq = unknown, TRes = unknown>(
  tool: string,
  summary: string,
  request: TReq,
  response: TRes,
  id?: string
): Promise<ToolHistoryItem<TReq, TRes>> {
  const res = await fetch('/api/tool-history', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tool, summary, request, response, id }),
  });
  if (!res.ok) throw new Error(`Failed to persist ${tool} history`);
  const data = (await res.json()) as { item: ToolHistoryItem<TReq, TRes> };
  return data.item;
}

export async function clearToolHistory(tool: string): Promise<void> {
  const res = await fetch(`/api/tool-history?tool=${encodeURIComponent(tool)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed to clear ${tool} history`);
}
