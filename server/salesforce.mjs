import { AppError } from './errors.mjs';
import { publicSalesforceSettings, salesforceOAuthConfig } from './local-config.mjs';

const apiVersion = () => process.env.SF_API_VERSION || 'v66.0';
const apiRoot = () => `/services/data/${apiVersion()}`;
const validApiName = (value) => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_]*$/.test(value);
const validId = (value) => typeof value === 'string' && /^[A-Za-z0-9]{15,18}$/.test(value);

function loginBase() {
  const raw = salesforceOAuthConfig().loginUrl;
  let url;
  try { url = new URL(raw); } catch { throw new AppError('Salesforce login URL must be a valid HTTPS URL.', 500, 'OAUTH_CONFIG'); }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.salesforce.com')) throw new AppError('Salesforce login URL must use a Salesforce HTTPS domain.', 500, 'OAUTH_CONFIG');
  return url.origin;
}

export function salesforceSetup() {
  return { ...publicSalesforceSettings(), apiVersion: apiVersion() };
}

export function createAuthorizationUrl({ state, codeChallenge }) {
  const clientId = salesforceOAuthConfig().clientId;
  if (!clientId) throw new AppError('Enter your Salesforce Consumer Key in Connections & settings before authorizing.', 409, 'OAUTH_NOT_CONFIGURED');
  const url = new URL('/services/oauth2/authorize', loginBase());
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: salesforceOAuthConfig().callbackUrl,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    scope: 'api refresh_token id',
  }).toString();
  return url.toString();
}

async function parseResponse(response) {
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  if (!response.ok) {
    const detail = Array.isArray(body) ? body.map((item) => item.message).filter(Boolean).join(' ') : body.error_description || body.message;
    throw new AppError(detail || `Salesforce returned HTTP ${response.status}.`, response.status === 401 ? 401 : 502, 'SALESFORCE_ERROR');
  }
  return body;
}

export async function exchangeAuthorizationCode(code, verifier) {
  const config = salesforceOAuthConfig();
  if (!config.clientId) throw new AppError('Salesforce OAuth is not configured. Add the Consumer Key in Connections & settings.', 409, 'OAUTH_NOT_CONFIGURED');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: config.clientId,
    redirect_uri: config.callbackUrl,
    code_verifier: verifier,
  });
  if (config.clientSecret) body.set('client_secret', config.clientSecret);
  const response = await fetch(new URL('/services/oauth2/token', loginBase()), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  });
  const token = await parseResponse(response);
  if (!token.access_token || !token.instance_url) throw new AppError('Salesforce authorization did not return a usable session.', 502, 'OAUTH_RESPONSE');
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token || null,
    instanceUrl: validateInstanceUrl(token.instance_url),
    identityUrl: token.id || null,
    issuedAt: token.issued_at || null,
    identity: null,
  };
}

function validateInstanceUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new AppError('Salesforce returned an invalid instance URL.', 502, 'OAUTH_RESPONSE'); }
  if (url.protocol !== 'https:' || !/\.(salesforce\.com|force\.com|salesforce\.mil)$/.test(url.hostname)) {
    throw new AppError('Salesforce returned an unexpected instance domain.', 502, 'OAUTH_RESPONSE');
  }
  return url.origin;
}

export async function loadIdentity(sf) {
  if (!sf.identityUrl) return { orgName: 'Connected Salesforce org', userName: 'Salesforce user' };
  let url;
  try { url = new URL(sf.identityUrl); } catch { return { orgName: 'Connected Salesforce org', userName: 'Salesforce user' }; }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.salesforce.com')) return { orgName: 'Connected Salesforce org', userName: 'Salesforce user' };
  try {
    const response = await fetch(url, { headers: { authorization: `Bearer ${sf.accessToken}` }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) return { orgName: 'Connected Salesforce org', userName: 'Salesforce user' };
    const identity = await response.json();
    return {
      orgName: identity.organization_name || identity.organization_id || 'Connected Salesforce org',
      userName: identity.display_name || identity.username || 'Salesforce user',
      organizationId: identity.organization_id || null,
      userId: identity.user_id || null,
    };
  } catch { return { orgName: 'Connected Salesforce org', userName: 'Salesforce user' }; }
}

async function refreshAccessToken(session) {
  const refreshToken = session.sf?.refreshToken;
  if (!refreshToken) throw new AppError('Salesforce session expired. Reconnect the org and try again.', 401, 'SALESFORCE_SESSION_EXPIRED');
  const config = salesforceOAuthConfig();
  if (!config.clientId) throw new AppError('Salesforce OAuth settings are missing. Re-enter them in Connections & settings.', 409, 'OAUTH_NOT_CONFIGURED');
  const body = new URLSearchParams({ grant_type: 'refresh_token', client_id: config.clientId, refresh_token: refreshToken });
  if (config.clientSecret) body.set('client_secret', config.clientSecret);
  const response = await fetch(new URL('/services/oauth2/token', loginBase()), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20000) });
  const token = await parseResponse(response);
  session.sf.accessToken = token.access_token;
  session.sf.instanceUrl = validateInstanceUrl(token.instance_url || session.sf.instanceUrl);
  if (token.refresh_token) session.sf.refreshToken = token.refresh_token;
}

export async function salesforceJson(session, path, options = {}, retried = false) {
  if (!session.sf?.accessToken) throw new AppError('Connect a Salesforce org before loading CRM data.', 401, 'NOT_CONNECTED');
  if (typeof path !== 'string' || !path.startsWith('/services/data/') || path.includes('..') || path.startsWith('//')) throw new AppError('The Salesforce request path is invalid.', 400, 'INVALID_PATH');
  const response = await fetch(new URL(path, session.sf.instanceUrl), {
    method: options.method || 'GET',
    headers: { authorization: `Bearer ${session.sf.accessToken}`, accept: 'application/json', ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(options.timeout || 30000),
  });
  if (response.status === 401 && !retried && session.sf.refreshToken) {
    await refreshAccessToken(session);
    return salesforceJson(session, path, options, true);
  }
  if (response.status === 204) return null;
  return parseResponse(response);
}

export async function listApps(session) {
  const result = await salesforceJson(session, `${apiRoot()}/ui-api/apps`);
  const apps = result?.apps || result?.records || result || [];
  return Array.isArray(apps) ? apps.map((app) => ({
    id: app.id || app.developerName || app.name,
    label: app.label || app.name,
    url: app.url || null,
    objects: (app.navItems || app.navigationItems || []).map((item) => item.objectApiName || item.apiName).filter((name) => validApiName(name)),
  })) : [];
}

export async function listObjects(session) {
  const result = await salesforceJson(session, `${apiRoot()}/sobjects`);
  return (result?.sobjects || []).filter((item) => item.queryable).map((item) => ({ name: item.name, label: item.labelPlural || item.label || item.name, keyPrefix: item.keyPrefix, queryable: item.queryable, updateable: item.updateable, custom: item.custom })).sort((a, b) => a.label.localeCompare(b.label));
}

export async function describeObject(session, objectName) {
  if (!validApiName(objectName)) throw new AppError('Choose a valid Salesforce object.', 400, 'INVALID_OBJECT');
  if (session.demo) {
    const { getDemoDescription } = await import('./demo-data.mjs');
    const result = getDemoDescription(objectName);
    if (!result) throw new AppError('This object is not available in the synthetic demo.', 404, 'OBJECT_NOT_FOUND');
    return result;
  }
  session.describes ||= new Map();
  if (session.describes.has(objectName)) return session.describes.get(objectName);
  const result = await salesforceJson(session, `${apiRoot()}/sobjects/${encodeURIComponent(objectName)}/describe`);
  const sanitized = {
    name: result.name, label: result.label, updateable: result.updateable, queryable: result.queryable,
    fields: (result.fields || []).map((item) => ({
      name: item.name, label: item.label, type: item.type, updateable: item.updateable, queryable: !['base64', 'location'].includes(item.type), filterable: item.filterable !== false,
      calculated: item.calculated, nillable: item.nillable, length: item.length, precision: item.precision, scale: item.scale,
      helpText: item.inlineHelpText || '', relationshipName: item.relationshipName || null, referenceTo: item.referenceTo || [],
      picklistValues: (item.picklistValues || []).filter((option) => option.active).map((option) => option.value),
    })),
  };
  session.describes.set(objectName, sanitized);
  return sanitized;
}

export function escapeSoql(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('%', '\\%').replaceAll('_', '\\_');
}

async function queryFieldMetadata(session, objectName, fieldPath) {
  if (typeof fieldPath !== 'string' || fieldPath.length > 160) throw new AppError('A selected field name is invalid.', 400, 'INVALID_FIELD');
  const parts = fieldPath.split('.');
  const objectDescription = await describeObject(session, objectName);
  if (parts.length === 1) {
    const match = objectDescription.fields.find((field) => field.name === parts[0]);
    if (!match?.queryable) throw new AppError(`Field ${fieldPath} is not queryable for this user.`, 403, 'FIELD_NOT_QUERYABLE');
    return match;
  }
  if (parts.length !== 2) throw new AppError('Related context supports one parent relationship at a time.', 400, 'INVALID_RELATIONSHIP');
  const reference = objectDescription.fields.find((field) => field.type === 'reference' && field.relationshipName === parts[0] && field.queryable);
  if (!reference?.referenceTo?.length) throw new AppError(`Relationship ${parts[0]} is not available on this object.`, 403, 'INVALID_RELATIONSHIP');
  const parentDescription = await describeObject(session, reference.referenceTo[0]);
  const match = parentDescription.fields.find((field) => field.name === parts[1]);
  if (!match?.queryable) throw new AppError(`Related field ${fieldPath} is not queryable for this user.`, 403, 'FIELD_NOT_QUERYABLE');
  return { ...match, name: fieldPath, relationshipName: parts[0], objectName: reference.referenceTo[0] };
}

function buildFilterClause(filter, fieldInfo) {
  if (!filter || !filter.field || !filter.operator) return '';
  const operators = new Set(['eq', 'contains', 'startsWith', 'gt', 'gte', 'lt', 'lte', 'isNull']);
  if (!operators.has(filter.operator)) throw new AppError('That filter operator is not supported.', 400, 'INVALID_FILTER');
  const fieldName = filter.field;
  if (!/^[A-Za-z][A-Za-z0-9_.]*$/.test(fieldName)) throw new AppError('That filter field is invalid.', 400, 'INVALID_FILTER');
  if (fieldInfo.filterable === false) throw new AppError(`${fieldInfo.label} cannot be used as a Salesforce filter.`, 400, 'INVALID_FILTER');
  if (filter.operator === 'isNull') return `${fieldName} = null`;
  const type = fieldInfo.type;
  const value = filter.value;
  if (value == null || String(value).length > 255) throw new AppError('Enter a filter value of 255 characters or fewer.', 400, 'INVALID_FILTER');
  if (['gt', 'gte', 'lt', 'lte'].includes(filter.operator)) {
    const op = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[filter.operator];
    if (['int', 'double', 'currency', 'percent', 'long'].includes(type)) {
      if (!/^-?\d+(?:\.\d+)?$/.test(String(value))) throw new AppError('Enter a valid number for this filter.', 400, 'INVALID_FILTER');
      return `${fieldName} ${op} ${value}`;
    }
    if (['date', 'datetime'].includes(type) && /^\d{4}-\d{2}-\d{2}(?:T[0-9:.+-]+Z?)?$/.test(String(value))) return `${fieldName} ${op} ${String(value)}`;
    throw new AppError('That field does not support numeric or date comparisons.', 400, 'INVALID_FILTER');
  }
  if (['contains', 'startsWith'].includes(filter.operator)) {
    if (!['string', 'textarea', 'email', 'phone', 'url'].includes(type)) throw new AppError('Text matching is only available for searchable text fields.', 400, 'INVALID_FILTER');
    const pattern = filter.operator === 'startsWith' ? `${escapeSoql(value)}%` : `%${escapeSoql(value)}%`;
    return `${fieldName} LIKE '${pattern}'`;
  }
  if (type === 'boolean') {
    if (!['true', 'false'].includes(String(value).toLowerCase())) throw new AppError('Choose true or false for this filter.', 400, 'INVALID_FILTER');
    return `${fieldName} = ${String(value).toLowerCase()}`;
  }
  if (['int', 'double', 'currency', 'percent', 'long'].includes(type)) {
    if (!/^-?\d+(?:\.\d+)?$/.test(String(value))) throw new AppError('Enter a valid number for this filter.', 400, 'INVALID_FILTER');
    return `${fieldName} = ${value}`;
  }
  return `${fieldName} = '${escapeSoql(value)}'`;
}

export async function queryRecords(session, { objectName, fields, filter, cursor, pageSize = 100 }) {
  if (!Array.isArray(fields) || fields.length < 1 || fields.length > 120) throw new AppError('Select between 1 and 120 fields for this scan.', 400, 'INVALID_FIELDS');
  const safePageSize = Math.max(10, Math.min(200, Number(pageSize) || 100));
  const description = await describeObject(session, objectName);
  if (!description.queryable) throw new AppError('This object cannot be queried by the connected user.', 403, 'OBJECT_NOT_QUERYABLE');
  for (const name of fields) await queryFieldMetadata(session, objectName, name);
  const filterField = filter?.field ? await queryFieldMetadata(session, objectName, filter.field) : null;
  if (filterField) buildFilterClause(filter, filterField);
  if (session.demo) {
    const { queryDemoRecords } = await import('./demo-data.mjs');
    let offset = 0;
    if (cursor) {
      const match = /^demo:([A-Za-z][A-Za-z0-9_]*):(\d+)$/.exec(cursor);
      if (!match || match[1] !== objectName) throw new AppError('This demo page cursor is invalid. Refresh the scan.', 400, 'INVALID_CURSOR');
      offset = Number(match[2]);
    }
    const result = queryDemoRecords({ data: session.demoData, objectName, fields, filter, offset, pageSize: safePageSize });
    rememberRecords(session, objectName, result.records);
    return result;
  }
  let result;
  if (cursor) {
    const context = session.queryCursors?.get(cursor);
    if (!context || context.objectName !== objectName) throw new AppError('This Salesforce page cursor is no longer available. Restart the scan.', 400, 'INVALID_CURSOR');
    session.queryCursors.delete(cursor);
    result = await salesforceJson(session, cursor);
  } else {
    const selected = [...new Set([...fields, 'Id', 'LastModifiedDate'])];
    const where = filterField ? buildFilterClause(filter, filterField) : '';
    const soql = `SELECT ${selected.join(', ')} FROM ${objectName}${where ? ` WHERE ${where}` : ''} ORDER BY Id`;
    result = await salesforceJson(session, `${apiRoot()}/query?q=${encodeURIComponent(soql)}`, { headers: { 'Sforce-Query-Options': 'batchSize=200' } });
  }
  rememberRecords(session, objectName, result.records || []);
  const nextCursor = result.nextRecordsUrl || null;
  if (nextCursor) {
    const cursorPrefix = `${apiRoot()}/query/`;
    if (!nextCursor.startsWith(cursorPrefix) || !/^[A-Za-z0-9._-]+\/?$/.test(nextCursor.slice(cursorPrefix.length))) throw new AppError('Salesforce returned an unexpected page cursor.', 502, 'INVALID_CURSOR');
    session.queryCursors ||= new Map();
    session.queryCursors.set(nextCursor, { objectName });
  }
  return { totalSize: result.totalSize, records: result.records || [], done: Boolean(result.done), nextCursor };
}

function rememberRecords(session, objectName, records) {
  session.seenRecords ||= new Map();
  for (const record of records) {
    const existing = session.seenRecords.get(record.Id);
    const merged = existing?.objectName === objectName ? { ...existing.record, ...record } : record;
    if (existing?.objectName === objectName) {
      for (const [key, value] of Object.entries(record)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) merged[key] = { ...(existing.record[key] || {}), ...value };
      }
    }
    session.seenRecords.set(record.Id, { objectName, record: structuredClone(merged) });
  }
  while (session.seenRecords.size > 10000) session.seenRecords.delete(session.seenRecords.keys().next().value);
}

function validateValue(field, value) {
  if (value === null) {
    if (!field.nillable) throw new AppError(`${field.label} cannot be cleared.`, 400, 'INVALID_VALUE');
    return;
  }
  if (typeof value === 'string' && field.length && value.length > field.length) throw new AppError(`${field.label} exceeds the ${field.length}-character field limit.`, 400, 'INVALID_VALUE');
  if (field.type === 'picklist' && field.picklistValues?.length && !field.picklistValues.includes(value)) throw new AppError(`Choose an available value for ${field.label}.`, 400, 'INVALID_VALUE');
  if (field.type === 'multipicklist' && field.picklistValues?.length) {
    const selected = String(value).split(';').map((item) => item.trim()).filter(Boolean);
    if (selected.some((item) => !field.picklistValues.includes(item))) throw new AppError(`Choose available values for ${field.label}, separated by semicolons.`, 400, 'INVALID_VALUE');
  }
  if (field.type === 'boolean' && typeof value !== 'boolean') throw new AppError(`${field.label} must be true or false.`, 400, 'INVALID_VALUE');
  if (['int', 'double', 'currency', 'percent', 'long'].includes(field.type) && (typeof value !== 'number' || !Number.isFinite(value))) throw new AppError(`${field.label} must be a valid number.`, 400, 'INVALID_VALUE');
  if (['date', 'datetime'].includes(field.type) && typeof value === 'string' && Number.isNaN(Date.parse(value))) throw new AppError(`${field.label} must be a valid date.`, 400, 'INVALID_VALUE');
  if (field.type === 'reference' && (typeof value !== 'string' || !validId(value))) throw new AppError(`${field.label} must contain a valid Salesforce record ID.`, 400, 'INVALID_VALUE');
}

export async function updateRecords(session, { objectName, updates }) {
  if (!Array.isArray(updates) || updates.length < 1 || updates.length > 200) throw new AppError('Choose between 1 and 200 records for one update batch.', 400, 'INVALID_BATCH_SIZE');
  const description = await describeObject(session, objectName);
  if (!description.updateable) throw new AppError('This object is not updateable for the connected user.', 403, 'OBJECT_NOT_UPDATEABLE');
  const validated = updates.map((update) => {
    if (!validId(update.id) || !update.fields || typeof update.fields !== 'object' || Array.isArray(update.fields)) throw new AppError('An update row is malformed.', 400, 'INVALID_UPDATE');
    const scanned = session.seenRecords?.get(update.id);
    if (!scanned || scanned.objectName !== objectName) throw new AppError('Refresh the selected records before changing them.', 409, 'RECORD_NOT_SCANNED');
    if (scanned.record.LastModifiedDate !== update.expectedLastModifiedDate) return { ...update, conflict: true, message: 'The loaded record version changed. Refresh it before applying this edit.' };
    const fields = Object.entries(update.fields);
    if (!fields.length || fields.length > 80) throw new AppError('Each update must contain between 1 and 80 fields.', 400, 'INVALID_UPDATE');
    for (const [name, value] of fields) {
      if (!validApiName(name)) throw new AppError('An update field name is invalid.', 400, 'INVALID_FIELD');
      const metadata = description.fields.find((field) => field.name === name);
      if (!metadata?.updateable || metadata.calculated || name === 'Id' || name === 'LastModifiedDate') throw new AppError(`${name} is not editable for the connected user.`, 403, 'FIELD_NOT_UPDATEABLE');
      validateValue(metadata, value);
    }
    return { ...update, conflict: false };
  });
  if (session.demo) {
    const { applyDemoUpdates } = await import('./demo-data.mjs');
    const results = applyDemoUpdates({ data: session.demoData, objectName, updates: validated.filter((item) => !item.conflict) });
    const byId = new Map(results.map((result) => [result.id, result]));
    const combined = validated.map((item) => item.conflict ? { id: item.id, status: 'conflict', message: item.message } : byId.get(item.id));
    for (const result of combined) if (result?.status === 'success') session.seenRecords.set(result.id, { objectName, record: structuredClone(result.record) });
    return combined;
  }

  const ids = validated.filter((item) => !item.conflict).map((item) => item.id);
  const conflicts = new Set(validated.filter((item) => item.conflict).map((item) => item.id));
  if (ids.length) {
    const whereIds = ids.map((id) => `'${id}'`).join(', ');
    const current = await salesforceJson(session, `${apiRoot()}/query?q=${encodeURIComponent(`SELECT Id, LastModifiedDate FROM ${objectName} WHERE Id IN (${whereIds})`)}`);
    const versions = new Map((current.records || []).map((record) => [record.Id, record.LastModifiedDate]));
    for (const update of validated) if (!update.conflict && versions.get(update.id) !== update.expectedLastModifiedDate) conflicts.add(update.id);
  }
  const ready = validated.filter((item) => !conflicts.has(item.id));
  const compositeResults = ready.length ? await salesforceJson(session, `${apiRoot()}/composite/sobjects`, {
    method: 'PATCH', body: { allOrNone: false, records: ready.map((item) => ({ attributes: { type: objectName }, Id: item.id, ...item.fields })) },
  }) : [];
  const resultById = new Map();
  ready.forEach((item, index) => {
    const result = compositeResults?.[index];
    if (result?.success) resultById.set(item.id, { id: item.id, status: 'success' });
    else resultById.set(item.id, { id: item.id, status: 'error', message: (result?.errors || []).map((error) => error.message).filter(Boolean).join(' ') || 'Salesforce rejected this record update.' });
  });
  const successfulIds = [...resultById].filter(([, result]) => result.status === 'success').map(([id]) => id);
  if (successfulIds.length) {
    const idClause = successfulIds.map((id) => `'${id}'`).join(', ');
    try {
      const verify = await salesforceJson(session, `${apiRoot()}/query?q=${encodeURIComponent(`SELECT Id, LastModifiedDate, ${[...new Set(validated.filter((item) => successfulIds.includes(item.id)).flatMap((item) => Object.keys(item.fields)))].join(', ')} FROM ${objectName} WHERE Id IN (${idClause})`)}`);
      const recordsById = new Map((verify.records || []).map((record) => [record.Id, record]));
      for (const id of successfulIds) {
        const record = recordsById.get(id);
        if (record) {
          resultById.set(id, { id, status: 'success', record });
          const previous = session.seenRecords.get(id)?.record || {};
          session.seenRecords.set(id, { objectName, record: structuredClone({ ...previous, ...record }) });
        } else resultById.set(id, { id, status: 'success', message: 'Salesforce accepted the change, but the verification query returned no row. Refresh before making another change.' });
      }
    } catch {
      for (const id of successfulIds) resultById.set(id, { id, status: 'success', message: 'Salesforce accepted the change, but read-back verification failed. Refresh Salesforce before retrying.' });
    }
  }
  return validated.map((item) => conflicts.has(item.id)
    ? { id: item.id, status: 'conflict', message: 'This record changed after it was loaded. Refresh it before applying your edit.' }
    : resultById.get(item.id));
}

export function getApiRoot() { return apiRoot(); }
