export type Connection = {
  connected: boolean;
  mode: 'none' | 'demo' | 'salesforce';
  orgName?: string;
  userName?: string;
  organizationId?: string | null;
};

export type FieldDescription = {
  name: string;
  label: string;
  type: string;
  updateable: boolean;
  queryable: boolean;
  filterable?: boolean;
  calculated?: boolean;
  nillable?: boolean;
  length?: number;
  precision?: number;
  scale?: number;
  helpText?: string;
  relationshipName?: string | null;
  referenceTo?: string[];
  picklistValues?: string[];
};

export type ObjectSummary = {
  name: string;
  label: string;
  keyPrefix?: string;
  queryable: boolean;
  updateable: boolean;
  custom?: boolean;
};

export type ObjectDescription = {
  name: string;
  label: string;
  queryable: boolean;
  updateable: boolean;
  fields: FieldDescription[];
};

export type SalesforceRecord = Record<string, unknown> & {
  Id: string;
  LastModifiedDate?: string;
};

export type ReviewFinding = {
  recordId: string;
  fieldName: string;
  category: 'placeholder' | 'fragment' | 'format' | 'inconsistent' | 'duplicate' | 'needs_context' | 'other';
  rationale: string;
  evidence: string;
  confidence: number;
  suggestedValue: string | null;
};

export type AiStatus = {
  provider: string;
  label: string;
  local: boolean;
  ready: boolean;
  selectedModel: string;
  models: string[];
  message: string;
};

export type AppStatus = {
  connection: Connection;
  salesforce: {
    configured: boolean;
    loginUrl: string;
    callbackUrl: string;
    clientIdHint: string;
    hasClientSecret: boolean;
    apiVersion: string;
  };
  ai: AiStatus;
  appOrigin: string;
};

export type QueryFilter = {
  field: string;
  operator: string;
  value: string;
};

export type QueryResult = {
  totalSize: number;
  records: SalesforceRecord[];
  done: boolean;
  nextCursor: string | null;
};

export type UpdateResult = {
  id: string;
  status: 'success' | 'conflict' | 'error';
  message?: string;
  record?: SalesforceRecord;
};

export type HistoryEntry = {
  id: string;
  kind?: 'update';
  objectName: string;
  recordCount?: number;
  findingCount?: number;
  model?: string;
  reviewedAt?: string;
  updatedAt?: string;
  results?: { id: string; status: string; message?: string }[];
};
