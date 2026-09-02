import { Client, Account, Databases, Storage, Functions } from 'appwrite';

const SESSION_STORAGE_KEY = 'appwrite_session';
const BLOCKED_STORAGE_KEYS = new Set(['auth', 'isLogout']);

function blockLegacyAuthStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    BLOCKED_STORAGE_KEYS.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Private mode or disabled storage
  }

  const storage = window.localStorage;
  const nativeGet = storage.getItem.bind(storage);
  const nativeSet = storage.setItem.bind(storage);

  storage.getItem = (key) => {
    if (BLOCKED_STORAGE_KEYS.has(key)) return null;
    return nativeGet(key);
  };
  storage.setItem = (key, value) => {
    if (BLOCKED_STORAGE_KEYS.has(key)) return;
    return nativeSet(key, value);
  };
}

blockLegacyAuthStorage();

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT;
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID;

if (!endpoint || !projectId) {
  throw new Error(
    'Incomplete Appwrite env: set VITE_APPWRITE_ENDPOINT and VITE_APPWRITE_PROJECT_ID in .env, then restart Vite.'
  );
}

if (/^https:\/\/cloud\.appwrite\.io\/v1\/?$/i.test(endpoint)) {
  throw new Error(
    'VITE_APPWRITE_ENDPOINT must be the regional URL from the Appwrite Console (e.g. https://fra.cloud.appwrite.io/v1), not https://cloud.appwrite.io/v1.'
  );
}

export const client = new Client().setEndpoint(endpoint).setProject(projectId);
export const account = new Account(client);
export const databases = new Databases(client);
export const storage = new Storage(client);
export const functions = new Functions(client);

function storedSecret() {
  if (typeof window === 'undefined') return '';
  return (
    window.localStorage.getItem(SESSION_STORAGE_KEY) ||
    window.sessionStorage.getItem(SESSION_STORAGE_KEY) ||
    ''
  );
}

export function applySession(secret, { persist = true } = {}) {
  const value = String(secret || '');
  if (value) {
    client.setSession(value);
  } else {
    delete client.headers['X-Appwrite-Session'];
    client.config.session = '';
  }
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
  if (!value) return;
  const store = persist ? window.localStorage : window.sessionStorage;
  store.setItem(SESSION_STORAGE_KEY, value);
}

export function restoreSessionSecret() {
  const secret = storedSecret();
  if (secret) client.setSession(secret);
  return secret;
}

export function clearSession() {
  applySession('', { persist: false });
}

export function getEndpoint() {
  return endpoint;
}

export function getProjectId() {
  return projectId;
}

restoreSessionSecret();

export { ID, Query } from 'appwrite';
