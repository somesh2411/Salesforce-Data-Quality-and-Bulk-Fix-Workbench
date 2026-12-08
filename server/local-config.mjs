import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AppError } from './errors.mjs';

const settingsPath = fileURLToPath(new URL('../.local-config.json', import.meta.url));
let savedSettings = null;
let runtimeClientSecret = '';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeLoginUrl(raw, status = 400) {
  let url;
  try { url = new URL(raw); } catch { throw new AppError('Enter a valid Salesforce login URL.', status, 'INVALID_SALESFORCE_SETTINGS'); }
  const hostname = url.hostname.toLowerCase();
  const allowed = hostname === 'login.salesforce.com' || hostname === 'test.salesforce.com' || hostname.endsWith('.salesforce.com');
  if (url.protocol !== 'https:' || !allowed || url.username || url.password || url.port || (url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) {
    throw new AppError('Use https://login.salesforce.com, https://test.salesforce.com, or your Salesforce My Domain URL.', status, 'INVALID_SALESFORCE_SETTINGS');
  }
  return url.origin;
}

function normalizeCallbackUrl(raw, status = 400) {
  let url;
  try { url = new URL(raw); } catch { throw new AppError('Enter a valid HTTPS callback URL, or a loopback HTTP URL for an OAuth client that permits it.', status, 'INVALID_SALESFORCE_SETTINGS'); }
  const loopbackHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase());
  if ((url.protocol !== 'https:' && !loopbackHttp) || !url.hostname || url.username || url.password || url.search || url.hash || url.pathname !== '/api/auth/callback') {
    throw new AppError('Use an HTTPS URL, or a loopback HTTP URL if your OAuth client permits it, ending exactly in /api/auth/callback.', status, 'INVALID_SALESFORCE_SETTINGS');
  }
  return url.origin + url.pathname;
}

function defaultCallbackUrl() {
  const origin = (process.env.APP_ORIGIN || 'http://127.0.0.1:5173').replace(/\/$/, '');
  return `${origin}/api/auth/callback`;
}

function cleanStoredSettings(input) {
  if (!input || typeof input !== 'object' || !input.salesforce) return null;
  const clientId = text(input.salesforce.clientId);
  const loginUrl = normalizeLoginUrl(text(input.salesforce.loginUrl) || 'https://login.salesforce.com', 500);
  const callbackUrl = normalizeCallbackUrl(text(input.salesforce.callbackUrl) || defaultCallbackUrl(), 500);
  if (clientId.length > 512) throw new AppError('The saved Salesforce OAuth settings are invalid. Re-enter them in Connections & settings.', 500, 'LOCAL_SETTINGS_INVALID');
  return { salesforce: { clientId, loginUrl, callbackUrl } };
}

export async function initializeLocalSettings() {
  try {
    const raw = await readFile(settingsPath, 'utf8');
    savedSettings = cleanStoredSettings(JSON.parse(raw));
    runtimeClientSecret = '';
  } catch (error) {
    if (error.code === 'ENOENT') {
      savedSettings = null;
      runtimeClientSecret = text(process.env.SF_CLIENT_SECRET);
      return;
    }
    if (error instanceof SyntaxError) throw new AppError('The local settings file is invalid. Remove .local-config.json and configure Salesforce again.', 500, 'LOCAL_SETTINGS_INVALID');
    throw error;
  }
}

export function salesforceOAuthConfig() {
  const saved = savedSettings?.salesforce;
  if (saved) return { clientId: saved.clientId, clientSecret: runtimeClientSecret, loginUrl: saved.loginUrl, callbackUrl: saved.callbackUrl };
  return {
    clientId: text(process.env.SF_CLIENT_ID),
    clientSecret: text(process.env.SF_CLIENT_SECRET),
    loginUrl: normalizeLoginUrl(text(process.env.SF_LOGIN_URL) || 'https://login.salesforce.com', 500),
    callbackUrl: process.env.SF_CALLBACK_URL ? normalizeCallbackUrl(text(process.env.SF_CALLBACK_URL), 500) : defaultCallbackUrl(),
  };
}

export function isConfiguredCallbackHost(hostHeader) {
  try {
    const callback = new URL(salesforceOAuthConfig().callbackUrl);
    const requestHost = new URL(`https://${hostHeader || ''}`).host.toLowerCase();
    return callback.protocol === 'https:' && callback.host.toLowerCase() === requestHost;
  } catch { return false; }
}

export function publicSalesforceSettings() {
  const config = salesforceOAuthConfig();
  return {
    configured: Boolean(config.clientId),
    loginUrl: config.loginUrl,
    callbackUrl: config.callbackUrl,
    clientIdHint: config.clientId ? 'Saved key ending ' + config.clientId.slice(-6) : '',
    hasClientSecret: Boolean(config.clientSecret),
  };
}

export async function saveSalesforceOAuthSettings(input) {
  if (!input || typeof input !== 'object') throw new AppError('Enter your Salesforce OAuth settings.', 400, 'INVALID_SALESFORCE_SETTINGS');
  const current = salesforceOAuthConfig();
  const clientId = text(input.clientId) || current.clientId;
  const loginUrl = normalizeLoginUrl(text(input.loginUrl) || current.loginUrl);
  const callbackUrl = normalizeCallbackUrl(text(input.callbackUrl) || current.callbackUrl);
  const enteredSecret = text(input.clientSecret);
  if (clientId.length < 8 || clientId.length > 512 || /[\r\n]/.test(clientId)) {
    throw new AppError('Enter a valid Salesforce Consumer Key.', 400, 'INVALID_SALESFORCE_SETTINGS');
  }
  if (enteredSecret.length > 2048 || /[\r\n]/.test(enteredSecret)) throw new AppError('The Consumer Secret is too long or contains an invalid line break.', 400, 'INVALID_SALESFORCE_SETTINGS');
  runtimeClientSecret = input.clearSecret === true ? '' : enteredSecret || current.clientSecret;
  const next = { salesforce: { clientId, loginUrl, callbackUrl } };
  const tempPath = settingsPath + '.' + process.pid + '.' + randomBytes(6).toString('hex') + '.tmp';
  await writeFile(tempPath, JSON.stringify(next, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  await rename(tempPath, settingsPath);
  savedSettings = next;
  return publicSalesforceSettings();
}

