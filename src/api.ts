import type { AiStatus, AppStatus, HistoryEntry, ObjectDescription, ObjectSummary, QueryFilter, QueryResult, ReviewFinding, SalesforceRecord, UpdateResult } from './types';

let csrfToken = '';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase())) headers.set('x-csrf-token', csrfToken);
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = payload?.error;
    throw new Error(typeof error?.message === 'string' ? error.message : `Request failed with HTTP ${response.status}.`);
  }
  return payload as T;
}

export async function bootstrapSession() {
  const result = await request<{ csrfToken: string }>('/api/session');
  csrfToken = result.csrfToken;
}

export const api = {
  status: () => request<AppStatus>('/api/status'),
  saveSalesforceSettings: (input: { clientId: string; clientSecret: string; loginUrl: string; clearSecret: boolean }) => request<{ salesforce: AppStatus['salesforce'] }>('/api/settings/salesforce', { method: 'POST', body: JSON.stringify(input) }),
  aiStatus: () => request<AiStatus>('/api/ai/status'),
  selectModel: (model: string) => request<{ selectedModel: string }>('/api/ai/select-model', { method: 'POST', body: JSON.stringify({ model }) }),
  connectDemo: () => request<{ connection: AppStatus['connection'] }>('/api/demo/connect', { method: 'POST', body: '{}' }),
  disconnect: () => request<{ connection: AppStatus['connection'] }>('/api/auth/disconnect', { method: 'POST', body: '{}' }),
  apps: () => request<{ apps: { id: string; label: string; objects?: string[] }[]; supported?: boolean; message?: string }>('/api/apps'),
  objects: () => request<{ objects: ObjectSummary[] }>('/api/objects'),
  describe: (name: string) => request<{ description: ObjectDescription }>(`/api/objects/${encodeURIComponent(name)}/describe`),
  query: (input: { objectName: string; fields: string[]; filter?: QueryFilter | null; cursor?: string | null }) => request<QueryResult>('/api/records/query', { method: 'POST', body: JSON.stringify(input) }),
  review: (input: { objectName: string; recordIds: string[]; fields: string[]; provider: string; hostedConsent: boolean }) => request<{ reviewId: string; findings: ReviewFinding[]; model: string; provider: string; reviewedAt: string }>('/api/records/review', { method: 'POST', body: JSON.stringify(input) }),
  update: (input: { objectName: string; updates: { id: string; expectedLastModifiedDate?: string; fields: Record<string, unknown> }[] }) => request<{ results: UpdateResult[] }>('/api/records/update', { method: 'POST', body: JSON.stringify(input) }),
  history: () => request<{ history: HistoryEntry[] }>('/api/history'),
};

export function connectSalesforceUrl() { return '/api/auth/start'; }

export function recordFieldValue(record: SalesforceRecord, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined), record);
}
