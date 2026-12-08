import http from 'node:http';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError, normalizeError } from './errors.mjs';
import { aiStatus, runSemanticReview } from './ai.mjs';
import { createDemoData, getDemoApps, getDemoObjects, getDemoDescription } from './demo-data.mjs';
import {
  createAuthorizationUrl, describeObject, exchangeAuthorizationCode, getApiRoot,
  listApps, listObjects, loadIdentity, queryRecords, salesforceSetup, updateRecords,
} from './salesforce.mjs';
import { initializeLocalSettings, isConfiguredCallbackHost, saveSalesforceOAuthSettings } from './local-config.mjs';

try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
await initializeLocalSettings();

const devApi = process.argv.includes('--dev-api');
const port = Number(process.env.PORT || (devApi ? 4174 : 5173));
const defaultOrigin = `http://127.0.0.1:${devApi ? 5173 : port}`;
const appOrigin = (process.env.APP_ORIGIN || defaultOrigin).replace(/\/$/, '');
const appUrl = new URL(appOrigin);
const allowedLoopbackHosts = new Set(['127.0.0.1', 'localhost', '::1']);
if (appUrl.protocol !== 'http:' || !allowedLoopbackHosts.has(appUrl.hostname.replace(/^\[|\]$/g, ''))) throw new Error('APP_ORIGIN must be an HTTP loopback URL such as http://127.0.0.1:5173.');

const sessions = new Map();
const pendingOAuthStates = new Map();
const appRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const staticRoot = resolve(appRoot, 'dist');
const maxBodyBytes = 1_500_000;
const sessionMaxAge = 8 * 60 * 60;

function randomToken(bytes = 32) { return randomBytes(bytes).toString('base64url'); }
function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((item) => item.trim()).filter(Boolean).map((item) => {
    const index = item.indexOf('=');
    return index < 0 ? [item, ''] : [item.slice(0, index), decodeURIComponent(item.slice(index + 1))];
  }));
}
function setSessionCookie(res, id, expired = false) {
  const value = expired ? 'sfdq.sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' : `sfdq.sid=${encodeURIComponent(id)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionMaxAge}`;
  res.setHeader('set-cookie', value);
}
function makeSession(id) {
  return {
    id,
    csrf: randomToken(24),
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    demo: false,
    demoData: null,
    sf: null,
    describes: new Map(),
    seenRecords: new Map(),
    queryCursors: new Map(),
    pendingOAuth: null,
    aiModel: '',
    history: [],
  };
}
function getSession(req, res) {
  const cookieId = parseCookies(req.headers.cookie)['sfdq.sid'];
  if (cookieId && sessions.has(cookieId)) {
    const existing = sessions.get(cookieId);
    if (Date.now() - existing.lastSeenAt <= sessionMaxAge * 1000) {
      existing.lastSeenAt = Date.now();
      return existing;
    }
    sessions.delete(cookieId);
  }
  const id = randomToken(32);
  const session = makeSession(id);
  sessions.set(id, session);
  setSessionCookie(res, id);
  return session;
}
function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
function assertLocalHost(req, path) {
  let host;
  try { host = new URL(`http://${req.headers.host || ''}`).hostname; } catch { throw new AppError('Use the local app address shown when the server starts.', 403, 'INVALID_HOST'); }
  if (allowedLoopbackHosts.has(host.replace(/^\[|\]$/g, ''))) return;
  if (req.method === 'GET' && path === '/api/auth/callback' && isConfiguredCallbackHost(req.headers.host)) return;
  throw new AppError('This local server only accepts loopback requests, except for the configured OAuth callback.', 403, 'INVALID_HOST');
}
function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || origin !== appOrigin) throw new AppError('The request origin did not match this local session. Reload the app and retry.', 403, 'INVALID_ORIGIN');
}
function assertCsrf(req, session) {
  assertSameOrigin(req);
  if (!safeEqual(req.headers['x-csrf-token'], session.csrf)) throw new AppError('The local request token expired. Reload the page and retry.', 403, 'CSRF_INVALID');
}
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBodyBytes) throw new AppError('The request is larger than the local safety limit.', 413, 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError('The request body must be valid JSON.', 400, 'INVALID_JSON'); }
}
function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}
function redirect(res, location) {
  res.writeHead(303, { location, 'cache-control': 'no-store' });
  res.end();
}
function sanitizeIdentity(identity) {
  return identity ? { orgName: identity.orgName, userName: identity.userName, organizationId: identity.organizationId || null } : null;
}
function publicConnection(session) {
  if (session.demo) return { connected: true, mode: 'demo', orgName: 'Synthetic demo org', userName: 'Local demo user' };
  if (session.sf) return { connected: true, mode: 'salesforce', ...sanitizeIdentity(session.sf.identity) };
  return { connected: false, mode: 'none' };
}
function contentType(path) {
  return ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon', '.png': 'image/png', '.woff2': 'font/woff2' })[extname(path)] || 'application/octet-stream';
}
function securityHeaders(res) {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
}
function isApiRequest(path) { return path.startsWith('/api/'); }

async function serveStatic(pathname, res) {
  if (devApi) return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'The UI is served by the Vite development server.' } });
  const requested = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  const fullPath = resolve(staticRoot, requested);
  if (fullPath !== staticRoot && !fullPath.startsWith(`${staticRoot}${sep}`)) return sendJson(res, 403, { error: { code: 'INVALID_PATH', message: 'That file is not available.' } });
  try {
    const fileStat = await stat(fullPath);
    if (!fileStat.isFile()) throw Object.assign(new Error('Not a file'), { code: 'ENOENT' });
    const body = await readFile(fullPath);
    res.writeHead(200, { 'content-type': contentType(fullPath), 'cache-control': extname(fullPath) === '.html' ? 'no-store' : 'public, max-age=3600' });
    res.end(body);
  } catch (error) {
    if (error.code === 'ENOENT') {
      const body = await readFile(resolve(staticRoot, 'index.html')).catch(() => null);
      if (!body) return sendJson(res, 404, { error: { code: 'UI_NOT_BUILT', message: 'Build the UI with npm run build before starting the production server.' } });
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(body);
      return;
    }
    throw error;
  }
}

function fieldForReviewPath(session, objectDescription, name) {
  const direct = objectDescription.fields.find((field) => field.name === name);
  if (direct) return direct;
  const parts = String(name).split('.');
  if (parts.length !== 2) throw new AppError(`Field ${name} is not part of the selected object.`, 400, 'AI_FIELD_SCOPE');
  const reference = objectDescription.fields.find((field) => field.type === 'reference' && field.relationshipName === parts[0]);
  const targetName = reference?.referenceTo?.[0];
  const target = targetName && (session.demo ? getDemoDescription(targetName) : session.describes.get(targetName));
  const related = target?.fields.find((field) => field.name === parts[1]);
  if (!related) throw new AppError(`Related field ${name} is not available in the selected schema.`, 400, 'AI_FIELD_SCOPE');
  return { ...related, name, label: `${parts[0]} · ${related.label}` };
}

async function route(req, res, url) {
  const path = url.pathname;
  assertLocalHost(req, path);
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (isMutation) assertSameOrigin(req);
  const oauthState = path === '/api/auth/callback' ? url.searchParams.get('state') || '' : '';
  const pendingOAuthEntry = oauthState ? pendingOAuthStates.get(oauthState) : null;
  const session = req.method === 'GET' && path === '/api/auth/callback' && pendingOAuthEntry?.session
    ? pendingOAuthEntry.session
    : getSession(req, res);
  if (isApiRequest(path) && !path.startsWith('/api/auth/callback')) res.setHeader('cache-control', 'no-store');

  if (req.method === 'GET' && path === '/api/session') return sendJson(res, 200, { csrfToken: session.csrf, connection: publicConnection(session) });
  if (req.method === 'GET' && path === '/api/status') {
    const [ai] = await Promise.all([aiStatus(session)]);
    return sendJson(res, 200, { connection: publicConnection(session), salesforce: salesforceSetup(), ai, appOrigin });
  }
  if (req.method === 'POST' && path === '/api/settings/salesforce') {
    assertCsrf(req, session);
    if (session.sf) throw new AppError('Disconnect the current Salesforce org before changing its OAuth client settings.', 409, 'DISCONNECT_FIRST');
    const body = await readJson(req);
    await saveSalesforceOAuthSettings(body);
    return sendJson(res, 200, { salesforce: salesforceSetup() });
  }
  if (req.method === 'GET' && path === '/api/ai/status') return sendJson(res, 200, await aiStatus(session));
  if (req.method === 'POST' && path === '/api/ai/select-model') {
    assertCsrf(req, session);
    const body = await readJson(req);
    const status = await aiStatus(session);
    if (status.provider !== 'ollama' || !status.models.includes(body.model)) throw new AppError('Choose a model returned by the local Ollama service.', 400, 'INVALID_AI_MODEL');
    session.aiModel = body.model;
    return sendJson(res, 200, { selectedModel: session.aiModel });
  }
  if (req.method === 'POST' && path === '/api/demo/connect') {
    assertCsrf(req, session);
    session.sf = null;
    session.demo = true;
    session.demoData = createDemoData();
    session.seenRecords.clear();
    session.queryCursors.clear();
    return sendJson(res, 200, { connection: publicConnection(session) });
  }
  if (req.method === 'GET' && path === '/api/auth/start') {
    const now = Date.now();
    for (const [state, entry] of pendingOAuthStates) if (now - entry.createdAt > 5 * 60 * 1000) pendingOAuthStates.delete(state);
    if (session.pendingOAuth?.state) pendingOAuthStates.delete(session.pendingOAuth.state);
    const state = randomToken(24);
    const verifier = randomToken(48);
    const codeChallenge = createHash('sha256').update(verifier).digest('base64url');
    session.pendingOAuth = { state, verifier, createdAt: now };
    pendingOAuthStates.set(state, { session, createdAt: now });
    return redirect(res, createAuthorizationUrl({ state, codeChallenge }));
  }
  if (req.method === 'GET' && path === '/api/auth/callback') {
    const queryState = url.searchParams.get('state') || '';
    const pending = session.pendingOAuth;
    pendingOAuthStates.delete(queryState);
    session.pendingOAuth = null;
    if (!pending || Date.now() - pending.createdAt > 5 * 60 * 1000 || !safeEqual(pending.state, queryState)) {
      return redirect(res, `${appOrigin}/?authError=${encodeURIComponent('Salesforce sign-in expired. Start the connection again.')}`);
    }
    const authError = url.searchParams.get('error_description') || url.searchParams.get('error');
    const code = url.searchParams.get('code');
    if (authError || !code) return redirect(res, `${appOrigin}/?authError=${encodeURIComponent(authError || 'Salesforce did not return an authorization code.')}`);
    try {
      const sf = await exchangeAuthorizationCode(code, pending.verifier);
      sf.identity = await loadIdentity(sf);
      session.sf = sf;
      session.demo = false;
      session.demoData = null;
      session.describes.clear();
      session.seenRecords.clear();
      session.queryCursors.clear();
      return redirect(res, `${appOrigin}/?connected=1`);
    } catch (error) {
      const safeMessage = error instanceof AppError ? error.message : 'Salesforce authorization could not be completed.';
      return redirect(res, `${appOrigin}/?authError=${encodeURIComponent(safeMessage)}`);
    }
  }
  if (req.method === 'POST' && path === '/api/auth/disconnect') {
    assertCsrf(req, session);
    session.sf = null;
    session.demo = false;
    session.demoData = null;
    session.describes.clear();
    session.seenRecords.clear();
    session.queryCursors.clear();
    session.history = [];
    return sendJson(res, 200, { connection: publicConnection(session) });
  }
  if (req.method === 'GET' && path === '/api/apps') {
    if (session.demo) return sendJson(res, 200, { apps: getDemoApps(), supported: true });
    if (!session.sf) throw new AppError('Connect Salesforce or choose the synthetic demo first.', 401, 'NOT_CONNECTED');
    try { return sendJson(res, 200, { apps: await listApps(session), supported: true }); }
    catch (error) {
      if (error.status === 401 || error.status === 403) throw error;
      return sendJson(res, 200, { apps: [], supported: false, message: 'This org did not expose app navigation. Choose an object directly.' });
    }
  }
  if (req.method === 'GET' && path === '/api/objects') {
    if (session.demo) return sendJson(res, 200, { objects: getDemoObjects() });
    if (!session.sf) throw new AppError('Connect Salesforce or choose the synthetic demo first.', 401, 'NOT_CONNECTED');
    return sendJson(res, 200, { objects: await listObjects(session) });
  }
  const describeMatch = /^\/api\/objects\/([^/]+)\/describe$/.exec(path);
  if (req.method === 'GET' && describeMatch) {
    const name = decodeURIComponent(describeMatch[1]);
    if (!session.demo && !session.sf) throw new AppError('Connect Salesforce or choose the synthetic demo first.', 401, 'NOT_CONNECTED');
    const description = session.demo ? getDemoDescription(name) : await describeObject(session, name);
    if (!description) throw new AppError('This object is not available in the synthetic demo.', 404, 'OBJECT_NOT_FOUND');
    return sendJson(res, 200, { description });
  }
  if (req.method === 'POST' && path === '/api/records/query') {
    assertCsrf(req, session);
    if (!session.demo && !session.sf) throw new AppError('Connect Salesforce or choose the synthetic demo first.', 401, 'NOT_CONNECTED');
    const body = await readJson(req);
    const result = await queryRecords(session, body);
    return sendJson(res, 200, result);
  }
  if (req.method === 'POST' && path === '/api/records/review') {
    assertCsrf(req, session);
    if (!session.demo && !session.sf) throw new AppError('Connect Salesforce or choose the synthetic demo first.', 401, 'NOT_CONNECTED');
    const body = await readJson(req);
    if (body.provider === 'openai-compatible' && body.hostedConsent !== true) throw new AppError('Confirm the hosted AI data-transfer notice before sending selected values.', 403, 'HOSTED_CONSENT_REQUIRED');
    if (!Array.isArray(body.recordIds) || body.recordIds.length < 1 || body.recordIds.length > 25) throw new AppError('Choose between 1 and 25 records for one AI review batch.', 400, 'AI_BATCH_SIZE');
    if (!Array.isArray(body.fields) || body.fields.length < 1 || body.fields.length > 40) throw new AppError('Select between 1 and 40 fields to analyze.', 400, 'AI_FIELD_COUNT');
    const description = session.demo ? getDemoDescription(body.objectName) : await describeObject(session, body.objectName);
    if (!description) throw new AppError('Choose an available object.', 404, 'OBJECT_NOT_FOUND');
    const fields = [...new Set(body.fields.map((name) => String(name)))];
    const aiDescription = structuredClone(description);
    for (const name of fields) {
      const field = fieldForReviewPath(session, description, name);
      if (!aiDescription.fields.some((item) => item.name === name)) aiDescription.fields.push(field);
    }
    const records = body.recordIds.map((id) => {
      const scanned = session.seenRecords.get(id);
      if (!scanned || scanned.objectName !== body.objectName) throw new AppError('Refresh the selected records before analyzing them.', 409, 'RECORD_NOT_SCANNED');
      return scanned.record;
    });
    const review = await runSemanticReview({ session, objectDescription: aiDescription, fields, records, guidance: body.guidance || '' });
    const reviewId = randomToken(12);
    session.history.unshift({ id: reviewId, objectName: body.objectName, recordCount: records.length, findingCount: review.findings.length, model: review.model, reviewedAt: review.reviewedAt, findings: review.findings });
    session.history = session.history.slice(0, 25);
    return sendJson(res, 200, { reviewId, ...review });
  }
  if (req.method === 'POST' && path === '/api/records/update') {
    assertCsrf(req, session);
    if (!session.demo && !session.sf) throw new AppError('Connect Salesforce or choose the synthetic demo first.', 401, 'NOT_CONNECTED');
    const body = await readJson(req);
    const results = await updateRecords(session, body);
    session.history.unshift({ id: randomToken(12), kind: 'update', objectName: body.objectName, results: results.map(({ id, status, message }) => ({ id, status, message })), updatedAt: new Date().toISOString() });
    session.history = session.history.slice(0, 25);
    return sendJson(res, 200, { results });
  }
  if (req.method === 'GET' && path === '/api/history') return sendJson(res, 200, { history: session.history });
  if (path.startsWith('/api/')) throw new AppError('That local API route was not found.', 404, 'NOT_FOUND');
  if (req.method === 'GET' && !devApi) return serveStatic(path, res);
  return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'The requested route was not found.' } });
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  try {
    const url = new URL(req.url || '/', appOrigin);
    await route(req, res, url);
  } catch (error) {
    const normalized = normalizeError(error);
    if (!res.headersSent) sendJson(res, normalized.status, { error: { code: normalized.code, message: normalized.message } });
    else res.end();
    if (normalized.status >= 500) process.stderr.write(`[workbench] ${new Date().toISOString()} ${normalized.code}\n`);
  }
});

const sessionJanitor = setInterval(() => {
  const cutoff = Date.now() - sessionMaxAge * 1000;
  for (const [id, session] of sessions) if (session.lastSeenAt < cutoff) sessions.delete(id);
}, 15 * 60 * 1000);
sessionJanitor.unref();

server.requestTimeout = 135000;
server.headersTimeout = 15000;
server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`Clearfield local server listening at http://127.0.0.1:${port}${devApi ? ' (API for Vite)' : ''}\n`);
  if (!devApi) process.stdout.write('Keep this terminal open while using the workbench. Press Ctrl+C to stop.\n');
});

function shutdown() { clearInterval(sessionJanitor); server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 3000).unref(); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
