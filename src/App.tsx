import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, bootstrapSession, connectSalesforceUrl, recordFieldValue } from './api';
import { Icon } from './icons';
import type { AiStatus, AppStatus, FieldDescription, HistoryEntry, ObjectDescription, ObjectSummary, QueryFilter, ReviewFinding, SalesforceRecord, UpdateResult } from './types';

type View = 'review' | 'history' | 'settings';
type Modal = 'single' | 'bulk' | 'preview' | null;
type StagedRow = { expectedLastModifiedDate?: string; fields: Record<string, unknown>; before: Record<string, unknown> };
type OAuthSettingsInput = { clientId: string; clientSecret: string; loginUrl: string; callbackUrl: string; clearSecret: boolean };

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return new Intl.NumberFormat('en-US').format(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return String(value);
}

function editInputValue(field: FieldDescription, value: unknown) {
  if (value === null || value === undefined) return '';
  if (field.type === 'date') return String(value).slice(0, 10);
  return String(value);
}

function recordTitle(record: SalesforceRecord) {
  const named = record.Name || record.Company || [record.FirstName, record.LastName].filter(Boolean).join(' ');
  return typeof named === 'string' && named.trim() ? named : record.Id;
}

function filterOperators(field?: FieldDescription) {
  if (field?.type === 'picklist' || field?.type === 'combobox') return [{ value: 'eq', label: 'equals' }, { value: 'isNull', label: 'is empty' }];
  if (!field) return [{ value: 'contains', label: 'contains' }, { value: 'eq', label: 'equals' }, { value: 'isNull', label: 'is empty' }];
  if (['int', 'double', 'currency', 'percent', 'long', 'date', 'datetime'].includes(field.type)) return [
    { value: 'eq', label: 'equals' }, { value: 'gt', label: 'greater than' }, { value: 'gte', label: 'at least' }, { value: 'lt', label: 'less than' }, { value: 'lte', label: 'at most' }, { value: 'isNull', label: 'is empty' },
  ];
  if (field.type === 'boolean') return [{ value: 'eq', label: 'equals' }, { value: 'isNull', label: 'is empty' }];
  return [{ value: 'contains', label: 'contains' }, { value: 'startsWith', label: 'starts with' }, { value: 'eq', label: 'equals' }, { value: 'isNull', label: 'is empty' }];
}

function fieldEditor(field: FieldDescription, value: string, onChange: (value: string) => void, id: string) {
  const common = { id, value, onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange(event.target.value), 'aria-label': field.label };
  if (field.type === 'picklist' && field.picklistValues?.length) return <select {...common}><option value="">Clear value</option>{field.picklistValues.map((option) => <option value={option} key={option}>{option}</option>)}</select>;
  if (field.type === 'boolean') return <select {...common}><option value="">Clear value</option><option value="true">True</option><option value="false">False</option></select>;
  if (field.type === 'textarea') return <textarea {...common} rows={3} />;
  if (field.type === 'multipicklist') return <input {...common} type="text" placeholder="Separate selected values with semicolons" maxLength={field.length || undefined} />;
  const inputType = ['int', 'double', 'currency', 'percent', 'long'].includes(field.type) ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : 'text';
  return <input {...common} type={inputType} maxLength={field.length || undefined} step={inputType === 'number' ? 'any' : undefined} placeholder={field.type === 'reference' ? '15- or 18-character Salesforce record ID' : undefined} />;
}

function App() {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [view, setView] = useState<View>('review');
  const objectLoadSequence = useRef(0);
  const [apps, setApps] = useState<{ id: string; label: string; objects?: string[] }[]>([]);
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [appScope, setAppScope] = useState('all');
  const [objectSearch, setObjectSearch] = useState('');
  const [fieldSearch, setFieldSearch] = useState('');
  const [objectName, setObjectName] = useState('');
  const [description, setDescription] = useState<ObjectDescription | null>(null);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [records, setRecords] = useState<SalesforceRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalSize, setTotalSize] = useState(0);
  const [filterDraft, setFilterDraft] = useState<QueryFilter | null>(null);
  const [appliedFilter, setAppliedFilter] = useState<QueryFilter | null>(null);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [findings, setFindings] = useState<ReviewFinding[]>([]);
  const [reviewModel, setReviewModel] = useState('');
  const [hostedConsent, setHostedConsent] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [staged, setStaged] = useState<Record<string, StagedRow>>({});
  const [updateResults, setUpdateResults] = useState<UpdateResult[]>([]);
  const [modal, setModal] = useState<Modal>(null);
  const [editRecord, setEditRecord] = useState<SalesforceRecord | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [bulkFieldName, setBulkFieldName] = useState('');
  const [bulkValue, setBulkValue] = useState('');
  const [relatedObject, setRelatedObject] = useState('');
  const [relatedDescription, setRelatedDescription] = useState<ObjectDescription | null>(null);
  const [relatedFieldName, setRelatedFieldName] = useState('');
  const [isBooting, setIsBooting] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const aiStatus: AiStatus | null = status?.ai || null;
  const connection = status?.connection;
  const stagedRows = Object.entries(staged);
  const editableFields = useMemo(() => (description?.fields || []).filter((field) => field.updateable && field.queryable && !field.calculated && !['Id', 'LastModifiedDate'].includes(field.name)), [description]);
  const directSelectedFields = useMemo(() => selectedFields.filter((name) => !name.includes('.')), [selectedFields]);
  const filterFields = useMemo(() => (description?.fields || []).filter((field) => field.queryable && field.filterable !== false && !['id', 'reference', 'base64', 'address', 'location', 'multipicklist'].includes(field.type)), [description]);
  const displayFields = useMemo(() => selectedFields.filter((name) => name !== 'Name' && name !== 'Company' && name !== 'FirstName' && name !== 'LastName' && name !== 'LastModifiedDate').slice(0, 3), [selectedFields]);
  const visibleRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return records;
    return records.filter((record) => [recordTitle(record), ...selectedFields.map((field) => recordFieldValue(record, field))].some((value) => String(value ?? '').toLowerCase().includes(query)));
  }, [records, search, selectedFields]);
  const currentApp = apps.find((item) => item.id === appScope);
  const filteredObjects = useMemo(() => {
    const scoped = currentApp?.objects?.length ? objects.filter((item) => currentApp.objects?.includes(item.name)) : objects;
    const needle = objectSearch.trim().toLowerCase();
    return needle ? scoped.filter((item) => `${item.label} ${item.name}`.toLowerCase().includes(needle)) : scoped;
  }, [objects, currentApp, objectSearch]);
  const scopeFields = useMemo(() => {
    const available = (description?.fields || []).filter((field) => field.queryable && !['Id', 'LastModifiedDate'].includes(field.name));
    const needle = fieldSearch.trim().toLowerCase();
    return (needle ? available.filter((field) => `${field.label} ${field.name} ${field.type}`.toLowerCase().includes(needle)) : available).slice(0, 80);
  }, [description, fieldSearch]);
  const allVisibleSelected = visibleRecords.length > 0 && visibleRecords.every((record) => selectedIds.includes(record.Id));
  const findingsByRecord = useMemo(() => {
    const result = new Map<string, ReviewFinding[]>();
    for (const finding of findings) result.set(finding.recordId, [...(result.get(finding.recordId) || []), finding]);
    return result;
  }, [findings]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(''), 4200);
  }

  async function refreshStatus() {
    const next = await api.status();
    setStatus(next);
    return next;
  }

  async function saveOAuthSettings(input: OAuthSettingsInput) {
    await api.saveSalesforceSettings(input);
    await refreshStatus();
    notify('Salesforce OAuth settings saved on this computer.');
  }

  async function loadCatalog() {
    const [appResult, objectResult] = await Promise.all([api.apps().catch(() => ({ apps: [] })), api.objects()]);
    setApps((appResult.apps || []).filter((app) => Array.isArray(app.objects) && app.objects.length > 0));
    setObjects(objectResult.objects || []);
    return objectResult.objects || [];
  }

  function defaultFieldSet(schema: ObjectDescription) {
    const priority = ['Name', 'FirstName', 'LastName', 'Company', 'Title', 'Email', 'Phone', 'Industry', 'Status', 'BillingStreet', 'MailingStreet', 'Street', 'BillingCity', 'City'];
    const available = schema.fields.filter((field) => field.queryable && field.name !== 'Id' && field.name !== 'LastModifiedDate');
    const preferred = priority.map((name) => available.find((field) => field.name === name)).filter((field): field is FieldDescription => Boolean(field));
    return [...new Set(preferred.concat(available).map((field) => field.name))].slice(0, 8);
  }

  async function queryObject(name: string, schema: ObjectDescription, fields: string[], filter: QueryFilter | null = null, append = false, cursor: string | null = null) {
    const requestSequence = objectLoadSequence.current;
    if (!fields.length) { setError('Select at least one queryable field before loading records.'); return; }
    setError('');
    if (append) setIsLoadingMore(true); else setIsLoading(true);
    try {
      const result = await api.query({ objectName: name, fields, filter, cursor });
      if (requestSequence !== objectLoadSequence.current) return;
      setRecords((current) => append ? [...current, ...result.records] : result.records);
      setNextCursor(result.nextCursor);
      setTotalSize(result.totalSize || 0);
      if (!append) setSelectedIds([]);
      if (!append) {
        setFindings([]);
        setReviewModel('');
        setUpdateResults([]);
      }
      setDescription(schema);
    } catch (cause) {
      if (requestSequence === objectLoadSequence.current) setError(cause instanceof Error ? cause.message : 'Records could not be loaded.');
    } finally {
      if (requestSequence === objectLoadSequence.current) {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    }
  }

  async function openObject(name: string, autoLoad = true) {
    const requestSequence = ++objectLoadSequence.current;
    setObjectName(name);
    setDescription(null);
    setSelectedFields([]);
    setRecords([]);
    setFindings([]);
    setSelectedIds([]);
    setNextCursor(null);
    setTotalSize(0);
    setAppliedFilter(null);
    setFilterDraft(null);
    setSearch('');
    setRelatedDescription(null);
    setRelatedObject('');
    setRelatedFieldName('');
    setError('');
    setIsLoading(true);
    try {
      const { description: schema } = await api.describe(name);
      if (requestSequence !== objectLoadSequence.current) return;
      setDescription(schema);
      const defaults = defaultFieldSet(schema);
      setSelectedFields(defaults);
      const firstFilterField = schema.fields.find((field) => ['Name', 'Company', 'LastName', 'Email'].includes(field.name) && field.queryable);
      if (firstFilterField) setFilterDraft({ field: firstFilterField.name, operator: 'contains', value: '' });
      if (autoLoad) await queryObject(name, schema, defaults);
      else setIsLoading(false);
    } catch (cause) {
      if (requestSequence === objectLoadSequence.current) setError(cause instanceof Error ? cause.message : 'Object details could not be loaded.');
    } finally {
      if (requestSequence === objectLoadSequence.current) setIsLoading(false);
    }
  }

  async function initializeWorkspace(preferredObject?: string) {
    const availableObjects = await loadCatalog();
    const target = preferredObject && availableObjects.some((item) => item.name === preferredObject)
      ? preferredObject
      : (availableObjects.find((item) => item.name === 'Account') || availableObjects[0])?.name;
    if (target) await openObject(target);
  }

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const authError = query.get('authError');
    if (authError) setError(authError);
    if (query.get('connected')) notify('Salesforce is connected. Choose an object to begin your review.');
    if (authError || query.has('connected')) window.history.replaceState({}, '', window.location.pathname);
    let alive = true;
    void (async () => {
      try {
        await bootstrapSession();
        const current = await refreshStatus();
        if (alive && current.connection.connected) await initializeWorkspace();
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : 'The local workbench could not start.');
      } finally { if (alive) setIsBooting(false); }
    })();
    return () => { alive = false; };
  }, []);

  async function connectDemo() {
    setError('');
    setIsBooting(true);
    try {
      await api.connectDemo();
      await refreshStatus();
      setView('review');
      await initializeWorkspace('Account');
      notify('Synthetic Salesforce data is ready. No Salesforce org was changed.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The demo could not be started.'); }
    finally { setIsBooting(false); }
  }

  async function disconnect() {
    objectLoadSequence.current += 1;
    setError('');
    try {
      await api.disconnect();
      setStatus((current) => current ? { ...current, connection: { connected: false, mode: 'none' } } : current);
      setObjects([]); setApps([]); setDescription(null); setRecords([]); setFindings([]); setSelectedIds([]); setStaged({}); setHistory([]); setView('review');
      notify('Disconnected. Salesforce tokens were cleared from this app session.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Disconnect failed.'); }
  }

  async function reloadRecords() {
    if (!description || !objectName) return;
    await queryObject(objectName, description, selectedFields, appliedFilter);
  }

  async function loadNextPage() {
    if (!description || !objectName || !nextCursor) return;
    if (records.length >= 10000) { setError('This local scan reached the 10,000-record session limit. Narrow the scope with a filter and start another scan.'); return; }
    await queryObject(objectName, description, selectedFields, appliedFilter, true, nextCursor);
  }

  async function applyFilter() {
    if (!description || !objectName) return;
    const next = filterDraft?.field && (filterDraft.operator === 'isNull' || filterDraft.value.trim()) ? filterDraft : null;
    setAppliedFilter(next);
    await queryObject(objectName, description, selectedFields, next);
  }

  function toggleField(name: string) {
    setSelectedFields((current) => {
      if (current.includes(name)) return current.filter((item) => item !== name);
      if (current.length >= 120) { setError('Select no more than 120 queryable fields in one request.'); return current; }
      return [...current, name];
    });
  }

  async function chooseRelatedObject(name: string) {
    setRelatedObject(name);
    setRelatedDescription(null);
    setRelatedFieldName('');
    if (!name) return;
    try {
      const { description: schema } = await api.describe(name);
      setRelatedDescription(schema);
      const preferred = schema.fields.find((field) => field.name === 'Name' && field.queryable) || schema.fields.find((field) => field.queryable && field.name !== 'Id');
      if (preferred) setRelatedFieldName(preferred.name);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Related object details could not be loaded.'); }
  }

  function addRelatedField() {
    const reference = description?.fields.find((field) => field.relationshipName && field.referenceTo?.[0] === relatedObject);
    if (!reference || !relatedFieldName) return;
    const path = `${reference.relationshipName}.${relatedFieldName}`;
    setSelectedFields((current) => {
      if (current.includes(path)) return current;
      if (current.length >= 120) { setError('Select no more than 120 queryable fields in one request.'); return current; }
      return [...current, path];
    });
    notify(`${reference.relationshipName} context added to the scan.`);
  }

  function toggleRecord(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function toggleCurrentPage() {
    if (allVisibleSelected) setSelectedIds((current) => current.filter((id) => !visibleRecords.some((record) => record.Id === id)));
    else setSelectedIds((current) => [...new Set([...current, ...visibleRecords.map((record) => record.Id)])]);
  }

  async function runReview() {
    if (!description || !objectName || !selectedIds.length) return;
    if (selectedIds.length > 25) { setError('AI review supports up to 25 selected records at a time.'); return; }
    const reviewFields = selectedFields.filter((name) => name !== 'Id' && name !== 'LastModifiedDate');
    if (reviewFields.length > 40) { setError('Choose up to 40 fields for one AI review. You can run another review with a different field selection.'); return; }
    setError(''); setIsAnalyzing(true);
    try {
      const result = await api.review({ objectName, recordIds: selectedIds, fields: reviewFields, provider: aiStatus?.provider || 'ollama', hostedConsent });
      setFindings(result.findings); setReviewModel(`${result.model} · ${result.provider}`);
      setView('review');
      notify(`AI review completed for ${selectedIds.length} selected record${selectedIds.length === 1 ? '' : 's'}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'AI review did not complete.'); }
    finally { setIsAnalyzing(false); if (aiStatus && !aiStatus.local) setHostedConsent(false); }
  }

  async function openEditor(record: SalesforceRecord) {
    setIsEditing(true); setError('');
    try {
      const editableNames = editableFields.filter((field) => selectedFields.includes(field.name)).map((field) => field.name);
      const fullFields = editableNames.length ? editableNames : directSelectedFields;
      const detail = await api.query({ objectName, fields: fullFields, filter: { field: 'Id', operator: 'eq', value: record.Id } });
      const expanded = { ...record, ...(detail.records[0] || {}) };
      setEditRecord(expanded);
      setEditValues(Object.fromEntries(editableFields.filter((field) => fullFields.includes(field.name)).map((field) => [field.name, editInputValue(field, expanded[field.name])] )));
      setModal('single');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The record could not be opened for editing.'); }
    finally { setIsEditing(false); }
  }

  function parseEditValue(field: FieldDescription, value: string): unknown {
    if (value === '') return null;
    if (['int', 'double', 'currency', 'percent', 'long'].includes(field.type)) return Number(value);
    if (field.type === 'boolean') return value === 'true';
    return value;
  }

  function stageSingleChanges() {
    if (!editRecord || !description) return;
    const changes: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    for (const field of editableFields) {
      if (!(field.name in editValues)) continue;
      const nextValue = parseEditValue(field, editValues[field.name]);
      const originalValue = editRecord[field.name] ?? null;
      if (String(nextValue ?? '') !== String(originalValue ?? '')) { changes[field.name] = nextValue; before[field.name] = originalValue; }
    }
    if (!Object.keys(changes).length) { setError('No field values changed.'); return; }
    const id = editRecord.Id;
    setStaged((current) => ({ ...current, [id]: { expectedLastModifiedDate: editRecord.LastModifiedDate, fields: { ...current[id]?.fields, ...changes }, before: { ...current[id]?.before, ...before } } }));
    setModal(null); setEditRecord(null); notify('Changes staged. Review the full before-and-after preview before saving.');
  }

  function openBulkEditor() {
    if (!selectedIds.length) return;
    const options = editableFields.filter((field) => directSelectedFields.includes(field.name));
    setBulkFieldName(options[0]?.name || '');
    setBulkValue('');
    setModal('bulk');
  }

  function stageBulkChange() {
    if (!bulkFieldName) { setError('Select a loaded, editable field.'); return; }
    const field = editableFields.find((item) => item.name === bulkFieldName);
    if (!field) return;
    const nextValue = parseEditValue(field, bulkValue);
    const changes = selectedIds.map((id) => records.find((record) => record.Id === id)).filter((record): record is SalesforceRecord => Boolean(record));
    setStaged((current) => {
      const next = { ...current };
      for (const record of changes) {
        const previousValue = record[bulkFieldName] ?? null;
        if (String(previousValue ?? '') === String(nextValue ?? '')) continue;
        next[record.Id] = {
          expectedLastModifiedDate: record.LastModifiedDate,
          fields: { ...next[record.Id]?.fields, [bulkFieldName]: nextValue },
          before: { ...next[record.Id]?.before, [bulkFieldName]: previousValue },
        };
      }
      return next;
    });
    setModal(null); setError(''); notify(`Bulk edit staged for ${changes.length} selected records.`);
  }

  function stageSuggestion(finding: ReviewFinding) {
    const field = editableFields.find((item) => item.name === finding.fieldName);
    const record = records.find((item) => item.Id === finding.recordId);
    if (!field || !record || finding.suggestedValue === null) { setError('This suggestion is not a direct editable field. Choose the record and edit it manually.'); return; }
    setStaged((current) => ({ ...current, [record.Id]: {
      expectedLastModifiedDate: record.LastModifiedDate,
      fields: { ...current[record.Id]?.fields, [field.name]: parseEditValue(field, finding.suggestedValue || '') },
      before: { ...current[record.Id]?.before, [field.name]: record[field.name] ?? null },
    } }));
    notify('Suggestion added to the change preview. Salesforce has not been updated.');
  }

  async function confirmUpdates() {
    if (!objectName || !stagedRows.length) return;
    setIsSaving(true); setError('');
    try {
      const results: UpdateResult[] = [];
      for (let offset = 0; offset < stagedRows.length; offset += 200) {
        const batch = stagedRows.slice(offset, offset + 200);
        try {
          const response = await api.update({ objectName, updates: batch.map(([id, update]) => ({ id, expectedLastModifiedDate: update.expectedLastModifiedDate, fields: update.fields })) });
          results.push(...response.results);
        } catch (cause) {
          const detail = cause instanceof Error ? cause.message : 'The server did not return a confirmed result.';
          results.push(...batch.map(([id]) => ({ id, status: 'error' as const, message: 'The outcome could not be confirmed. Refresh this record in Salesforce before retrying. ' + detail })));
          const notSent = stagedRows.slice(offset + 200);
          results.push(...notSent.map(([id]) => ({ id, status: 'error' as const, message: 'This record was not sent because an earlier update batch failed.' })));
          break;
        }
      }
      setUpdateResults(results);
      setRecords((current) => current.map((record) => {
        const result = results.find((item) => item.id === record.Id);
        return result?.record ? { ...record, ...result.record } : record;
      }));
      const successes = new Set(results.filter((item) => item.status === 'success').map((item) => item.id));
      setStaged((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !successes.has(id))));
      setModal(null);
      const successCount = results.filter((item) => item.status === 'success').length;
      notify(successCount + ' of ' + results.length + ' record updates succeeded. Check per-record results below.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The update was not applied.'); }
    finally { setIsSaving(false); }
  }

  async function showHistory() {
    setView('history');
    try { setHistory((await api.history()).history); } catch (cause) { setError(cause instanceof Error ? cause.message : 'History could not be loaded.'); }
  }

  async function refreshAiStatus() {
    try { const ai = await api.aiStatus(); setStatus((current) => current ? { ...current, ai } : current); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'AI status could not be checked.'); }
  }

  if (isBooting) return <div className="boot-screen"><div className="boot-mark"><Icon name="database" size={23} /></div><div><strong>Opening your local workspace</strong><span>Checking connections and preparing the review desk…</span></div></div>;

  const reviewCount = findings.length;
  const scopeName = description?.label || objectName || 'Choose an object';
  const fieldForValue = (name: string) => description?.fields.find((field) => field.name === name) || (name.includes('.') ? { name, label: name.replace('.', ' · '), type: 'string', updateable: false, queryable: true } as FieldDescription : undefined);
  const relationFields = (description?.fields || []).filter((field) => field.type === 'reference' && field.relationshipName && field.referenceTo?.length === 1);
  const filterField = filterFields.find((field) => field.name === filterDraft?.field) || filterFields[0];
  const availableFilterOperators = filterOperators(filterField);

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand-lockup"><div className="brand-mark"><Icon name="database" size={21} /></div><div><strong>Clearfield</strong><span>DATA WORKBENCH</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        <button className={view === 'review' ? 'nav-item active' : 'nav-item'} onClick={() => setView('review')}><Icon name="grid" /><span>Review desk</span>{reviewCount > 0 && <em>{reviewCount}</em>}</button>
        <button className={view === 'history' ? 'nav-item active' : 'nav-item'} onClick={() => void showHistory()}><Icon name="history" /><span>Review history</span></button>
        <button className={view === 'settings' ? 'nav-item active' : 'nav-item'} onClick={() => setView('settings')}><Icon name="sliders" /><span>Connections & settings</span></button>
      </nav>
      <div className="sidebar-divider" />
      <div className="sidebar-bottom">
        <div className="local-note"><span className="local-note-icon"><Icon name="lock" size={15} /></span><div><strong>Runs on this computer</strong><span>Org tokens stay on the local server.</span></div></div>
        <div className="sidebar-user"><div className="avatar">{connection?.mode === 'salesforce' ? (connection.userName?.[0] || 'S').toUpperCase() : 'S'}</div><div className="sidebar-user-copy"><strong>{connection?.userName || 'Local reviewer'}</strong><span>{connection?.mode === 'salesforce' ? connection.orgName : connection?.mode === 'demo' ? 'Synthetic demo org' : 'Not connected'}</span></div><button className="icon-button small" aria-label="Open settings" onClick={() => setView('settings')}><Icon name="more" /></button></div>
      </div>
    </aside>

    <main className="main-shell">
      <header className="topbar">
        <div className="breadcrumb"><span>Data quality</span><Icon name="chevron" size={13} /><strong>{view === 'review' ? 'Review desk' : view === 'history' ? 'Review history' : 'Connections & settings'}</strong></div>
        <div className="topbar-actions">
          <div className={connection?.connected ? `connection-chip ${connection.mode}` : 'connection-chip disconnected'}><span className="status-dot" />{connection?.mode === 'salesforce' ? 'SALESFORCE CONNECTED' : connection?.mode === 'demo' ? 'DEMO · SYNTHETIC DATA' : 'ORG NOT CONNECTED'}</div>
          {connection?.connected ? <button className="avatar avatar-button" title="Disconnect" onClick={() => void disconnect()}>{connection.mode === 'salesforce' ? (connection.userName?.[0] || 'S').toUpperCase() : 'D'}</button> : <button className="button button-primary button-small" onClick={() => setView('settings')}>Connect org <Icon name="arrow" size={15} /></button>}
        </div>
      </header>

      <div className="page-content">
        {error && <div className="alert alert-error" role="alert"><Icon name="alert" size={17} /><span>{error}</span><button className="icon-button small" aria-label="Dismiss error" onClick={() => setError('')}><Icon name="x" size={15} /></button></div>}
        {toast && <div className="toast" role="status"><span className="toast-check"><Icon name="check" size={15} /></span>{toast}<button className="icon-button small" aria-label="Dismiss message" onClick={() => setToast('')}><Icon name="x" size={14} /></button></div>}

        {view === 'settings' ? <SettingsView status={status} onSaveOAuthSettings={(input) => saveOAuthSettings(input)} onConnectDemo={() => void connectDemo()} onRefreshAi={() => void refreshAiStatus()} onDisconnect={() => void disconnect()} onSelectModel={async (model) => { await api.selectModel(model); await refreshAiStatus(); notify('Local AI model selected.'); }} /> : !connection?.connected ? <section className="welcome-layout">
          <div className="welcome-main">
            <div className="eyebrow"><span className="eyebrow-line" />SALESFORCE DATA QUALITY</div>
            <h1>Review data with<br /><span>context and care.</span></h1>
            <p className="welcome-copy">Find values that deserve a second look, understand why, and make careful corrections from one local workspace.</p>
            <div className="welcome-actions">{status?.salesforce.configured ? <a className="button button-primary" href={connectSalesforceUrl()}><Icon name="cloud" />Connect Salesforce<Icon name="arrow" size={16} /></a> : <button className="button button-primary" onClick={() => setView('settings')}><Icon name="cloud" />Set up Salesforce<Icon name="arrow" size={16} /></button>}<button className="button button-secondary" onClick={() => void connectDemo()}>Explore synthetic demo<Icon name="arrow" size={16} /></button></div>
            <div className="welcome-assurance"><Icon name="shield" size={16} /><span>Human approval before every write</span><span className="assurance-dot">·</span><span>Runs on 127.0.0.1</span></div>
          </div>
          <div className="welcome-visual">
            <div className="visual-topline"><span>REVIEW OVERVIEW</span><span className="visual-live"><span /> PRIVATE SESSION</span></div>
            <div className="visual-card-head"><div><span className="visual-caption">APPLICATION DATA</span><strong>Account records</strong></div><span className="visual-record-count">12 records</span></div>
            <div className="visual-chart">
              <div className="chart-lines"><span /><span /><span /><span /></div>
              <div className="chart-bars"><i style={{ height: '44%' }} /><i style={{ height: '68%' }} /><i style={{ height: '52%' }} /><i style={{ height: '84%' }} /><i style={{ height: '63%' }} /><i style={{ height: '93%' }} /><i style={{ height: '73%' }} /><i style={{ height: '100%' }} /><i style={{ height: '70%' }} /><i style={{ height: '87%' }} /><i style={{ height: '56%' }} /><i style={{ height: '78%' }} /></div>
            </div>
            <div className="visual-finding"><span className="finding-indicator"><Icon name="sparkle" size={17} /></span><div><strong>Review context, not just rules</strong><span>AI explains why a value may need attention.</span></div><span className="visual-arrow"><Icon name="arrow" size={16} /></span></div>
            <div className="visual-records"><div className="visual-record-row"><span className="record-mark mark-blue">NC</span><div><strong>Northstar Components</strong><span>Account · 2 fields selected</span></div><span className="record-tag tag-good">Ready</span></div><div className="visual-record-row"><span className="record-mark mark-orange">VM</span><div><strong>Vertex Motion Labs</strong><span>Billing street · “we”</span></div><span className="record-tag tag-review">Review</span></div></div>
            <div className="visual-footer"><span>AI findings are recommendations</span><span className="footer-shield"><Icon name="lock" size={13} /> Local session</span></div>
          </div>
          <div className="welcome-steps"><div className="step-item"><span>01</span><div><strong>Connect your own org</strong><p>Use OAuth and the permissions you already have.</p></div></div><div className="step-item"><span>02</span><div><strong>Choose what to inspect</strong><p>Select accessible objects, fields and records.</p></div></div><div className="step-item"><span>03</span><div><strong>Review before you save</strong><p>See the exact changes and confirm each update.</p></div></div></div>
        </section> : view === 'history' ? <HistoryView history={history} connectionMode={connection.mode} onRefresh={() => void showHistory()} /> : <>
          <section className="page-heading">
            <div><div className="eyebrow"><span className="eyebrow-line" />OPERATIONS · DATA QUALITY</div><h1>Review workspace</h1><p>Spot questionable values. Keep every correction with a person.</p></div>
            <div className="heading-actions">
              {connection.mode === 'demo' && <span className="synthetic-note"><Icon name="shield" size={14} /> Synthetic data · never sent to Salesforce</span>}
              {connection.mode === 'salesforce' && <span className="org-name"><Icon name="cloud" size={15} />{connection.orgName || 'Connected org'}</span>}
              <button className="icon-button refresh-button" title="Refresh records" onClick={() => void reloadRecords()} disabled={isLoading || !description}><Icon name="refresh" size={17} /></button>
            </div>
          </section>

          {aiStatus && !aiStatus.ready && <div className="ai-notice"><span className="ai-notice-icon"><Icon name="sparkle" size={18} /></span><div><strong>AI review is not ready yet</strong><span>{aiStatus.message}</span></div><button className="button button-quiet button-small" onClick={() => setView('settings')}>Configure AI <Icon name="arrow" size={14} /></button></div>}

          <section className="metric-grid" aria-label="Review summary">
            <Metric label="Records in scope" value={totalSize || records.length} hint={records.length ? `${records.length.toLocaleString()} loaded so far` : 'Load a selected scope'} icon="database" tone="blue" />
            <Metric label="Selected records" value={selectedIds.length} hint={selectedIds.length > 25 ? 'Review in batches of up to 25' : 'Ready for analysis or edits'} icon="check" tone="violet" />
            <Metric label="AI findings" value={reviewCount} hint={reviewCount ? 'Human review recommended' : findings.length === 0 ? 'No completed scan yet' : 'No concerns returned'} icon="sparkle" tone="amber" />
            <Metric label="Changes staged" value={stagedRows.length} hint="Preview before writing to Salesforce" icon="edit" tone="green" />
          </section>

          <section className="workbench-grid">
            <aside className="scope-panel panel">
              <div className="panel-heading"><div><span className="section-kicker">DATA SCOPE</span><h2>Choose what to review</h2></div><span className="step-number">01</span></div>
              <label className="field-label" htmlFor="app-scope">Salesforce app</label>
              <div className="select-wrap"><select id="app-scope" value={appScope} onChange={(event) => setAppScope(event.target.value)}><option value="all">All accessible objects</option>{apps.map((app) => <option key={app.id} value={app.id}>{app.label}</option>)}</select><Icon name="chevron" size={14} /></div>
              <div className="scope-subheading"><span>OBJECTS</span><span>{filteredObjects.length}</span></div>
              <label className="scope-search"><Icon name="search" size={14} /><input value={objectSearch} onChange={(event) => setObjectSearch(event.target.value)} placeholder="Find an object" aria-label="Find a Salesforce object" /></label>
              <div className="object-list">
                {filteredObjects.slice(0, 80).map((item) => <button key={item.name} className={objectName === item.name ? 'object-option selected' : 'object-option'} onClick={() => void openObject(item.name)}><span className="object-glyph"><Icon name={item.name === 'Contact' ? 'users' : item.name === 'Lead' ? 'sparkle' : 'database'} size={15} /></span><span>{item.label}<small>{item.name}</small></span><span className="object-arrow">›</span></button>)}
                {!filteredObjects.length && <div className="empty-inline">{objects.length ? 'No accessible object matches that search.' : 'Connect an org to discover your objects.'}</div>}
                {filteredObjects.length > 80 && <div className="scope-footnote">Showing the first 80 matches. Refine your object search to narrow the list.</div>}
              </div>
              {isLoading && !description && <div className="object-loading" role="status"><Icon name="refresh" size={14} />Loading {objectName} details…</div>}

              {description && <>
                <div className="scope-section-divider" />
                <div className="scope-subheading"><span>FIELDS IN THIS SCAN</span><span>{selectedFields.length}</span></div>
                <p className="scope-helper">Choose fields for this scan. Swipe or scroll this list to browse more; Salesforce still controls visibility.</p>
                <label className="scope-search field-search"><Icon name="search" size={14} /><input value={fieldSearch} onChange={(event) => setFieldSearch(event.target.value)} placeholder="Search accessible fields" aria-label="Search accessible fields" /></label>
                <div className="field-list">
                  {scopeFields.map((field) => <label className="field-toggle" key={field.name}><input type="checkbox" checked={selectedFields.includes(field.name)} onChange={() => toggleField(field.name)} /><span className="custom-check"><Icon name="check" size={12} /></span><span className="field-toggle-copy"><strong>{field.label}</strong><small>{field.name} · {field.type}{field.updateable ? ' · editable' : ' · read only'}</small></span></label>)}
                  {!scopeFields.length && <span className="scope-footnote">No queryable fields match this search.</span>}
                  {description.fields.filter((field) => field.queryable && !['Id', 'LastModifiedDate'].includes(field.name)).length > scopeFields.length && <span className="scope-footnote">Refine search to browse additional fields. Select up to 120 per query.</span>}
                  {selectedFields.filter((name) => name.includes('.')).map((name) => <label className="field-toggle related-toggle" key={name}><input type="checkbox" checked onChange={() => toggleField(name)} /><span className="custom-check"><Icon name="check" size={12} /></span><span className="field-toggle-copy"><strong>{name.replace('.', ' · ')}</strong><small>related context · read only</small></span></label>)}
                </div>
                {relationFields.length > 0 && <div className="related-picker"><div className="related-picker-title"><Icon name="users" size={14} />Add parent context</div><div className="related-selects"><select aria-label="Parent relationship" value={relatedObject} onChange={(event) => void chooseRelatedObject(event.target.value)}><option value="">Choose relationship</option>{relationFields.map((field) => <option key={field.name} value={field.referenceTo?.[0]}>{field.relationshipName} · {field.referenceTo?.[0]}</option>)}</select><select aria-label="Parent field" value={relatedFieldName} onChange={(event) => setRelatedFieldName(event.target.value)} disabled={!relatedDescription}><option value="">Choose field</option>{relatedDescription?.fields.filter((field) => field.queryable && field.name !== 'Id').slice(0, 100).map((field) => <option key={field.name} value={field.name}>{field.label}</option>)}</select><button className="icon-button add-context" aria-label="Add related field" disabled={!relatedObject || !relatedFieldName} onClick={addRelatedField}><Icon name="plus" size={15} /></button></div><small>One parent relationship at a time. Related values are review context only.</small></div>}
                <button className="button button-secondary button-full load-button" onClick={() => void reloadRecords()} disabled={isLoading || !selectedFields.length}><Icon name="refresh" size={15} />{isLoading ? 'Loading records…' : 'Load selected fields'}</button>
              </>}
            </aside>

            <section className="records-panel panel">
              <div className="records-panel-header"><div><span className="section-kicker">RECORD EXPLORER</span><h2>{scopeName}</h2><span className="records-count">{isLoading ? `Loading ${scopeName}…` : totalSize ? `${totalSize.toLocaleString()} matching records` : description ? 'No records loaded' : objectName ? 'Object details unavailable' : 'Choose a scope to begin'}</span></div><div className="records-header-actions"><button className="button button-quiet button-small" onClick={() => void reloadRecords()} disabled={!description || isLoading}><Icon name="refresh" size={14} />Refresh</button></div></div>
              <div className="record-toolbar">
                <label className="search-box"><Icon name="search" size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search loaded records" aria-label="Search loaded records" /><kbd>/</kbd></label>
              <div className="filter-toolbar"><Icon name="filter" size={15} /><select aria-label="Filter field" value={filterDraft?.field || ''} onChange={(event) => { const nextField = filterFields.find((field) => field.name === event.target.value); setFilterDraft({ field: event.target.value, operator: filterOperators(nextField)[0].value, value: '' }); }}><option value="">Filter field</option>{filterFields.slice(0, 120).map((field) => <option key={field.name} value={field.name}>{field.label}</option>)}</select><select aria-label="Filter operator" value={availableFilterOperators.some((item) => item.value === filterDraft?.operator) ? filterDraft?.operator : availableFilterOperators[0].value} onChange={(event) => setFilterDraft((current) => ({ field: current?.field || filterField?.name || '', operator: event.target.value, value: current?.value || '' }))}>{availableFilterOperators.map((operator) => <option key={operator.value} value={operator.value}>{operator.label}</option>)}</select><input aria-label="Filter value" value={filterDraft?.value || ''} disabled={filterDraft?.operator === 'isNull'} onChange={(event) => setFilterDraft((current) => ({ field: current?.field || filterField?.name || '', operator: current?.operator || 'contains', value: event.target.value }))} placeholder="Value" onKeyDown={(event) => { if (event.key === 'Enter') void applyFilter(); }} /><button className="filter-apply" onClick={() => void applyFilter()} title="Apply filter"><Icon name="arrow" size={15} /></button><button className="filter-clear" onClick={() => { setAppliedFilter(null); setFilterDraft((current) => current ? { ...current, value: '' } : null); if (description) void queryObject(objectName, description, selectedFields, null); }} title="Clear filter">Clear</button></div>
              </div>
              <div className="table-actionbar"><div className="selection-caption"><label className="selection-check"><input type="checkbox" checked={allVisibleSelected} onChange={toggleCurrentPage} aria-label="Select visible records" /><span className="custom-check"><Icon name="check" size={12} /></span></label><span>{selectedIds.length ? <><strong>{selectedIds.length}</strong> selected</> : `${visibleRecords.length} shown`}</span></div><div className="table-actions"><button className="button button-quiet button-small" onClick={openBulkEditor} disabled={!selectedIds.length || selectedIds.length > 200} title={selectedIds.length > 200 ? 'Select at most 200 records for one bulk edit.' : 'Stage one field value for selected records'}><Icon name="edit" size={14} />Bulk edit</button><button className="button button-primary button-small" onClick={() => void runReview()} disabled={!selectedIds.length || !aiStatus?.ready || isAnalyzing || selectedIds.length > 25 || selectedFields.length > 40} title={selectedIds.length > 25 ? 'Select up to 25 records for AI review.' : selectedFields.length > 40 ? 'Select up to 40 fields for AI review.' : undefined}><Icon name="sparkle" size={14} />{isAnalyzing ? 'Reviewing…' : 'Run AI review'}{selectedIds.length > 0 && <span className="button-count">{selectedIds.length}</span>}</button></div></div>
              <div className="record-table-wrap">
                <table className="record-table"><thead><tr><th className="check-column"><span className="visually-hidden">Select</span></th><th>RECORD</th>{displayFields.map((name) => <th key={name}>{fieldForValue(name)?.label || name}</th>)}<th>REVIEW</th><th className="actions-column"></th></tr></thead><tbody>
                  {visibleRecords.map((record) => {
                    const recordFindings = findingsByRecord.get(record.Id) || [];
                    const hasStaged = Boolean(staged[record.Id]);
                    return <tr key={record.Id} className={selectedIds.includes(record.Id) ? 'row-selected' : ''}>
                      <td className="check-column"><label className="selection-check"><input type="checkbox" checked={selectedIds.includes(record.Id)} onChange={() => toggleRecord(record.Id)} aria-label={`Select ${recordTitle(record)}`} /><span className="custom-check"><Icon name="check" size={12} /></span></label></td>
                      <td><button className="record-title-button" onClick={() => void openEditor(record)}>{recordTitle(record)}</button><span className="record-id">{record.Id.slice(-8)}</span></td>
                      {displayFields.map((name) => <td key={name} title={String(recordFieldValue(record, name) ?? '')}>{displayValue(recordFieldValue(record, name))}</td>)}
                      <td>{recordFindings.length ? <span className="review-pill attention"><span />{recordFindings.length} to review</span> : hasStaged ? <span className="review-pill staged"><span />Change staged</span> : findings.length ? <span className="review-pill clear"><span />No finding</span> : <span className="review-pill quiet"><span />Not reviewed</span>}</td>
                      <td className="actions-column"><button className="icon-button row-edit" aria-label={`Edit ${recordTitle(record)}`} title="Edit record" onClick={() => void openEditor(record)} disabled={isEditing}><Icon name="edit" size={15} /></button></td>
                    </tr>;
                  })}
                  {!visibleRecords.length && <tr><td colSpan={4 + displayFields.length}><div className="table-empty"><div className="empty-mark"><Icon name={records.length ? 'search' : 'database'} size={20} /></div><strong>{isLoading ? 'Loading records…' : records.length ? 'No records match that search' : 'No records loaded yet'}</strong><span>{records.length ? 'Try another search term.' : 'Choose your fields, then load a record scope.'}</span></div></td></tr>}
                </tbody></table>
              </div>
              <div className="table-footer"><span>{records.length ? `Showing ${records.length.toLocaleString()} of ${totalSize.toLocaleString()} matching records` : 'Records are retrieved only after you select a scope.'}</span>{nextCursor && <button className="button button-secondary button-small" onClick={() => void loadNextPage()} disabled={isLoadingMore || records.length >= 10000} title={records.length >= 10000 ? 'Filter the scope to scan more than 10,000 records safely.' : undefined}>{isLoadingMore ? 'Loading next page…' : records.length >= 10000 ? 'Session scan limit reached' : 'Load next Salesforce page'}<Icon name="arrow" size={14} /></button>}</div>
              {updateResults.length > 0 && <div className="update-results"><div className="update-results-head"><strong>Update results</strong><span>{updateResults.filter((result) => result.status === 'success').length} succeeded · {updateResults.filter((result) => result.status !== 'success').length} need attention</span></div>{updateResults.map((result) => <div className="update-result" key={result.id}><span className={`result-dot ${result.status}`} /><span>{recordTitle(records.find((record) => record.Id === result.id) || ({ Id: result.id } as SalesforceRecord))}</span><strong>{result.status === 'success' ? (result.message ? 'Updated ? verify in Salesforce' : 'Updated and verified') : result.status === 'conflict' ? 'Conflict' : 'Failed / confirm status'}</strong>{result.message && <small>{result.message}</small>}</div>)}</div>}
            </section>

            <aside className="review-panel panel">
              <div className="panel-heading review-panel-heading"><div><span className="section-kicker">AI ASSISTED REVIEW</span><h2>Review findings</h2></div><span className={aiStatus?.ready ? 'ai-ready-dot ready' : 'ai-ready-dot'} title={aiStatus?.ready ? 'AI is ready' : 'AI is not ready'} /></div>
              <div className="review-summary"><div className="review-summary-number">{findings.length}</div><div><strong>{findings.length ? 'Finding' + (findings.length === 1 ? '' : 's') + ' to inspect' : 'No active findings'}</strong><span>{reviewModel ? `Last analyzed with ${reviewModel}` : 'Run a review on selected records'}</span></div></div>
              {aiStatus?.provider === 'openai-compatible' && <label className="hosted-consent"><input type="checkbox" checked={hostedConsent} onChange={(event) => setHostedConsent(event.target.checked)} /><span>I understand selected Salesforce values will be sent to a hosted AI provider.</span></label>}
              {findings.length > 0 ? <div className="finding-list">{findings.slice(0, 16).map((finding, index) => {
                const record = records.find((item) => item.Id === finding.recordId);
                const meta = fieldForValue(finding.fieldName);
                return <article className="finding-card" key={`${finding.recordId}-${finding.fieldName}-${index}`}><div className="finding-card-top"><span className={`finding-category category-${finding.category}`}>{finding.category.replace('_', ' ')}</span><span className="confidence">AI estimate {Math.round(finding.confidence * 100)}%</span></div><strong className="finding-field">{meta?.label || finding.fieldName}</strong><span className="finding-record">{record ? recordTitle(record) : finding.recordId}</span><div className="finding-evidence">“{finding.evidence || 'No excerpt provided'}”</div><p>{finding.rationale}</p>{finding.suggestedValue !== null && <div className="suggestion-box"><span>Suggested value</span><strong>{finding.suggestedValue || '(clear field)'}</strong><button onClick={() => stageSuggestion(finding)}>Stage suggestion</button></div>}</article>;
              })}{findings.length > 16 && <div className="scope-footnote">Showing the first 16 findings. Export support is planned for a later version.</div>}</div> : <div className="review-empty"><div className="review-empty-icon"><Icon name="sparkle" size={21} /></div><strong>{reviewCount === 0 && reviewModel ? 'No concerns returned' : 'Start with a focused review'}</strong><p>{reviewModel ? 'The model returned no field-level concerns for this selection. That does not certify the data as correct.' : aiStatus?.ready ? 'Select up to 25 records, choose the fields to analyze, then run an AI review.' : 'Configure a local model before asking AI to judge whether values make sense.'}</p><div className="review-empty-scope"><span><Icon name="file" size={14} />{selectedFields.length} fields selected</span><span><Icon name="users" size={14} />{selectedIds.length} records selected</span></div>{!aiStatus?.ready && <button className="button button-secondary button-full" onClick={() => setView('settings')}>Set up local AI <Icon name="arrow" size={14} /></button>}</div>}
              <div className="review-panel-footer"><Icon name="shield" size={14} /><span>AI findings are recommendations. A person decides what to change.</span></div>
            </aside>
          </section>
        </>}
      </div>
      <footer className="app-footer"><span><span className="footer-indicator" />Local workspace</span><span>Salesforce permissions apply · Review every change</span><span>Clearfield v0.1 · Project prototype</span></footer>
    </main>

    {modal === 'single' && editRecord && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="single-edit-title"><div className="modal-head"><div><span className="section-kicker">RECORD EDITOR</span><h2 id="single-edit-title">Edit {recordTitle(editRecord)}</h2><span>{objectName} · {editRecord.Id}</span></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close editor"><Icon name="x" /></button></div><div className="modal-info"><Icon name="shield" size={16} />Only fields accessible and editable to your Salesforce user can be changed.</div><div className="edit-form">{editableFields.filter((field) => field.name in editValues).map((field) => <label className="edit-field" key={field.name}><span><strong>{field.label}</strong><small>{field.type}{field.length ? ` · max ${field.length}` : ''}</small></span>{fieldEditor(field, editValues[field.name] ?? '', (value) => setEditValues((current) => ({ ...current, [field.name]: value })), `edit-${field.name}`)}</label>)}{!Object.keys(editValues).length && <div className="empty-inline">Select editable fields in the data scope and reload records to edit them.</div>}</div><div className="modal-foot"><span>Changes are staged first. Salesforce is not updated yet.</span><button className="button button-primary" onClick={stageSingleChanges} disabled={!Object.keys(editValues).length}>Stage changes<Icon name="arrow" size={15} /></button></div></section></div>}

    {modal === 'bulk' && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card modal-compact" role="dialog" aria-modal="true" aria-labelledby="bulk-edit-title"><div className="modal-head"><div><span className="section-kicker">BULK EDIT</span><h2 id="bulk-edit-title">Apply one value to {selectedIds.length} records</h2><span>Only loaded, editable fields can be changed from this scope.</span></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close bulk edit"><Icon name="x" /></button></div>{editableFields.filter((field) => directSelectedFields.includes(field.name)).length > 0 ? <div className="edit-form"><label className="edit-field"><span><strong>Field to update</strong><small>One shared value for selected records</small></span><select value={bulkFieldName} onChange={(event) => { setBulkFieldName(event.target.value); setBulkValue(''); }}><option value="">Choose a field</option>{editableFields.filter((field) => directSelectedFields.includes(field.name)).map((field) => <option value={field.name} key={field.name}>{field.label}</option>)}</select></label>{bulkFieldName && fieldEditor(editableFields.find((field) => field.name === bulkFieldName)!, bulkValue, setBulkValue, 'bulk-value')}</div> : <div className="empty-inline">Select editable fields in the scope panel and reload the records before using bulk edit.</div>}<div className="modal-info"><Icon name="alert" size={16} />Every row will show its original and proposed value before confirmation.</div><div className="modal-foot"><span>No change is sent until you confirm the preview.</span><button className="button button-primary" onClick={stageBulkChange} disabled={!bulkFieldName}>Preview bulk edit<Icon name="arrow" size={15} /></button></div></section></div>}

    {modal === 'preview' && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSaving) setModal(null); }}><section className="modal-card preview-modal" role="dialog" aria-modal="true" aria-labelledby="preview-title"><div className="modal-head"><div><span className="section-kicker">FINAL REVIEW · {connection?.mode === 'demo' ? 'SYNTHETIC DATA' : 'SALESFORCE WRITE'}</span><h2 id="preview-title">Review every change</h2><span>{stagedRows.length} records · {stagedRows.reduce((sum, [, row]) => sum + Object.keys(row.fields).length, 0)} field changes</span></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close preview" disabled={isSaving}><Icon name="x" /></button></div><div className="preview-warning"><Icon name="shield" size={17} /><span>Only confirm if each before-and-after value is correct. Salesforce validation, flows and triggers still run on save.</span></div><div className="preview-table-wrap"><table className="preview-table"><thead><tr><th>RECORD</th><th>FIELD</th><th>BEFORE</th><th>AFTER</th></tr></thead><tbody>{stagedRows.flatMap(([id, row]) => Object.entries(row.fields).map(([fieldName, after]) => <tr key={`${id}-${fieldName}`}><td>{recordTitle(records.find((record) => record.Id === id) || ({ Id: id } as SalesforceRecord))}<small>{id}</small></td><td>{fieldForValue(fieldName)?.label || fieldName}</td><td>{displayValue(row.before[fieldName])}</td><td><strong>{displayValue(after)}</strong></td></tr>))}</tbody></table></div><div className="modal-foot"><span>Salesforce writes use your connected user's permissions.</span><div className="modal-foot-actions"><button className="button button-secondary" onClick={() => setModal(null)} disabled={isSaving}>Keep editing</button><button className="button button-danger" onClick={() => void confirmUpdates()} disabled={isSaving}>{isSaving ? 'Saving…' : connection?.mode === 'demo' ? 'Confirm demo updates' : 'Confirm Salesforce updates'}<Icon name="check" size={15} /></button></div></div></section></div>}

    {stagedRows.length > 0 && !modal && <button className="floating-review-button" onClick={() => setModal('preview')}><span><Icon name="edit" size={16} /></span>Review {stagedRows.length} staged change{stagedRows.length === 1 ? '' : 's'}<Icon name="arrow" size={15} /></button>}
  </div>;
}

function Metric({ label, value, hint, icon, tone }: { label: string; value: string | number; hint: string; icon: 'database' | 'check' | 'sparkle' | 'edit'; tone: string }) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}><Icon name={icon} size={17} /></div><div className="metric-content"><span>{label}</span><strong>{value}</strong><small>{hint}</small></div></div>;
}

function SettingsView({ status, onSaveOAuthSettings, onConnectDemo, onRefreshAi, onDisconnect, onSelectModel }: {
  status: AppStatus | null;
  onSaveOAuthSettings: (input: OAuthSettingsInput) => Promise<void>;
  onConnectDemo: () => void;
  onRefreshAi: () => void;
  onDisconnect: () => void;
  onSelectModel: (model: string) => void;
}) {
  const ai = status?.ai;
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [loginUrl, setLoginUrl] = useState(status?.salesforce.loginUrl || 'https://login.salesforce.com');
  const [callbackUrl, setCallbackUrl] = useState(status?.salesforce.callbackUrl || 'http://127.0.0.1:5173/api/auth/callback');
  const [clearSecret, setClearSecret] = useState(false);
  const [savingOAuth, setSavingOAuth] = useState(false);
  const [oauthError, setOauthError] = useState('');
  useEffect(() => {
    setLoginUrl(status?.salesforce.loginUrl || 'https://login.salesforce.com');
  }, [status?.salesforce.loginUrl]);
  useEffect(() => {
    setCallbackUrl(status?.salesforce.callbackUrl || 'http://127.0.0.1:5173/api/auth/callback');
  }, [status?.salesforce.callbackUrl]);

  async function saveOAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingOAuth(true);
    setOauthError('');
    try {
      await onSaveOAuthSettings({ clientId, clientSecret, loginUrl, callbackUrl, clearSecret });
      setClientId('');
      setClientSecret('');
      setClearSecret(false);
    } catch (cause) {
      setOauthError(cause instanceof Error ? cause.message : 'Salesforce settings could not be saved.');
    } finally {
      setSavingOAuth(false);
    }
  }

  return <section className="settings-page">
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />LOCAL CONFIGURATION</div><h1>Connections & settings</h1><p>Connect Salesforce and choose how local AI reviews selected data.</p></div></div>
    <div className="settings-grid">
      <article className="settings-card panel">
        <div className="settings-card-icon blue"><Icon name="cloud" size={19} /></div>
        <div className="settings-card-title"><div><span className="section-kicker">SALESFORCE CONNECTION</span><h2>{status?.connection.connected ? status.connection.orgName || 'Connected org' : 'Connect your org'}</h2></div><span className={status?.connection.connected ? 'setting-status ready' : 'setting-status'}><span />{status?.connection.connected ? 'Connected' : status?.salesforce.configured ? 'OAuth ready' : 'Setup needed'}</span></div>
        <p>Connect as your Salesforce user. Object, record, and field permissions continue to apply.</p>
        <div className="setup-checklist">
          <div><span>1</span><p>In Salesforce Setup, create or approve an OAuth client using Authorization Code with PKCE and API access.</p></div>
          <div><span>2</span><p>Register the HTTPS callback URL below in that OAuth client. Salesforce External Client Apps reject HTTP callback URLs.</p></div>
          <code>{callbackUrl}</code>
          <div><span>3</span><p>Copy its Consumer Key into the form below. A Consumer Secret is optional when the Salesforce client allows PKCE without one.</p></div>
          <div><span>4</span><p>Start with a sandbox. The signed-in Salesforce user needs API access and permission to the data being reviewed.</p></div>
        </div>
        <form className="oauth-form" onSubmit={(event) => void saveOAuth(event)}>
          <label className="oauth-field"><span>Salesforce login URL</span><input type="url" value={loginUrl} onChange={(event) => setLoginUrl(event.target.value)} placeholder="https://login.salesforce.com" required /><small>Production or Developer Edition: login.salesforce.com. Sandbox: test.salesforce.com.</small></label>
          <label className="oauth-field"><span>Salesforce OAuth callback URL</span><input type="url" value={callbackUrl} onChange={(event) => setCallbackUrl(event.target.value)} placeholder="https://your-tunnel.example/api/auth/callback" required /><small>For a Salesforce External Client App, start a callback tunnel with <code>cloudflared tunnel --url http://127.0.0.1:4174</code>. Add <code>/api/auth/callback</code> to its HTTPS address, save it here, and use the same URL in Salesforce.</small></label>
          <label className="oauth-field"><span>OAuth Consumer Key</span><input type="text" value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder={status?.salesforce.clientIdHint || 'Paste the Consumer Key from Salesforce'} autoComplete="off" required={!status?.salesforce.configured} /><small>{status?.salesforce.configured ? status.salesforce.clientIdHint + '. Leave blank to keep the saved key.' : 'This identifies your Salesforce OAuth client.'}</small></label>
          <label className="oauth-field"><span>Consumer Secret <em>Optional for PKCE</em></span><input type="password" value={clientSecret} onChange={(event) => { setClientSecret(event.target.value); setClearSecret(false); }} placeholder={status?.salesforce.hasClientSecret ? 'Set for this run; blank keeps it until restart' : 'Enter only if your Salesforce client requires it'} autoComplete="new-password" /></label>
          {status?.salesforce.hasClientSecret && <label className="oauth-clear-secret"><input type="checkbox" checked={clearSecret} onChange={(event) => setClearSecret(event.target.checked)} disabled={Boolean(clientSecret)} /><span>Forget the in-memory Consumer Secret</span></label>}
          {status?.connection.connected && <div className="oauth-inline-note">Disconnect the current org before changing OAuth settings.</div>}
          {oauthError && <div className="oauth-inline-error" role="alert">{oauthError}</div>}
          <div className="oauth-form-actions"><button className="button button-secondary" type="submit" disabled={savingOAuth || Boolean(status?.connection.connected)}>{savingOAuth ? 'Saving...' : status?.salesforce.configured ? 'Save connection settings' : 'Save settings on this computer'}<Icon name="check" size={15} /></button>{status?.salesforce.configured && <a className="button button-primary" href={connectSalesforceUrl()}><Icon name="cloud" size={15} />{status.connection.connected ? 'Connect another org' : 'Authorize Salesforce'}<Icon name="arrow" size={14} /></a>}</div>
        </form>
        <div className="oauth-saved-note"><Icon name="lock" size={14} /><span>The Consumer Key, login URL, and callback URL are stored in a Git-ignored local file. An optional Consumer Secret stays in server memory for this run only; it is never saved to disk or logs and must be entered again after a restart.</span></div>
        <div className="settings-actions"><button className="button button-quiet" onClick={onConnectDemo}>Use synthetic demo</button>{status?.connection.connected && <button className="button button-quiet" onClick={onDisconnect}>Disconnect</button>}</div>
        <div className="settings-footnote"><Icon name="shield" size={14} />Salesforce tokens stay in server memory and are cleared when you disconnect or restart the app.</div>
      </article>

      <article className="settings-card panel">
        <div className="settings-card-icon violet"><Icon name="sparkle" size={19} /></div>
        <div className="settings-card-title"><div><span className="section-kicker">SEMANTIC REVIEW</span><h2>{ai?.label || 'Local AI model'}</h2></div><span className={ai?.ready ? 'setting-status ready' : 'setting-status'}><span />{ai?.ready ? 'Ready' : 'Not ready'}</span></div>
        <p>AI judges whether selected values look meaningful in their field and record context. It returns review suggestions; it never writes by itself.</p>
        <div className={ai?.local ? 'privacy-callout' : 'privacy-callout hosted'}><Icon name={ai?.local ? 'lock' : 'upload'} size={16} /><div><strong>{ai?.local ? 'Local privacy mode' : 'Hosted provider mode'}</strong><span>{ai?.message || 'Check model availability.'}</span></div></div>
        {ai?.provider === 'ollama' && <div className="model-control"><label htmlFor="ai-model">Installed Ollama model</label><div className="model-select-row"><select id="ai-model" value={ai.selectedModel} onChange={(event) => onSelectModel(event.target.value)} disabled={!ai.models.length}><option value="">Choose a model</option>{ai.models.map((model) => <option key={model} value={model}>{model}</option>)}</select><button className="icon-button" onClick={onRefreshAi} aria-label="Refresh AI models"><Icon name="refresh" size={16} /></button></div></div>}
        <div className="ollama-instructions"><strong>Local setup</strong><p>Install Ollama and start its local service. Pull a model, then select it here.</p><div className="code-command">ollama pull qwen2.5:3b</div><small>Without a ready model, semantic review reports that it did not run. It never falls back to rules.</small></div>
        {!ai?.local && <div className="hosted-callout"><Icon name="alert" size={15} /><span>Hosted review sends the selected Salesforce values to the configured provider. Hosted-provider credentials remain an advanced local configuration.</span></div>}
      </article>

      <article className="settings-card panel settings-security">
        <div className="settings-card-icon green"><Icon name="shield" size={19} /></div>
        <div className="settings-card-title"><div><span className="section-kicker">PRIVACY & PORTABILITY</span><h2>Designed for each user's org</h2></div></div>
        <div className="security-points"><div><Icon name="check" size={15} /><span>Forks contain code only. Each user authorizes their own org.</span></div><div><Icon name="check" size={15} /><span>Read and write operations run as the signed-in Salesforce user.</span></div><div><Icon name="check" size={15} /><span>Record data, OAuth tokens, and AI prompts are not written to the app logs.</span></div><div><Icon name="check" size={15} /><span>Use the synthetic dataset to learn without connecting an org.</span></div></div>
      </article>
    </div>
  </section>;
}

function HistoryView({ history, connectionMode, onRefresh }: { history: HistoryEntry[]; connectionMode?: string; onRefresh: () => void }) {
  return <section className="history-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />SESSION LOG · {connectionMode === 'demo' ? 'SYNTHETIC DATA' : 'LOCAL ONLY'}</div><h1>Review history</h1><p>In-memory activity for this local session. It clears when you disconnect.</p></div><button className="button button-secondary button-small" onClick={onRefresh}><Icon name="refresh" size={15} />Refresh history</button></div><div className="history-card panel">{history.length ? history.map((entry) => <article className="history-item" key={entry.id}><div className={`history-icon ${entry.kind === 'update' ? 'update' : ''}`}><Icon name={entry.kind === 'update' ? 'edit' : 'sparkle'} size={16} /></div><div className="history-copy"><strong>{entry.kind === 'update' ? 'Record update' : 'AI semantic review'} · {entry.objectName}</strong><span>{entry.kind === 'update' ? `${entry.results?.filter((row) => row.status === 'success').length || 0} succeeded, ${entry.results?.filter((row) => row.status !== 'success').length || 0} need attention` : `${entry.recordCount || 0} records · ${entry.findingCount || 0} findings · ${entry.model || 'AI model'}`}</span></div><time>{new Date(entry.updatedAt || entry.reviewedAt || '').toLocaleString()}</time></article>) : <div className="table-empty history-empty"><div className="empty-mark"><Icon name="history" size={20} /></div><strong>No activity in this session yet</strong><span>Completed reviews and updates will appear here until disconnect.</span></div>}</div><div className="history-retention"><Icon name="lock" size={15} /><span>History is held in memory by the local server. It is not a durable audit log or Salesforce record.</span></div></section>;
}

export default App;
