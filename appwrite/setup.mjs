#!/usr/bin/env node
/**
 * Provision an Appwrite Cloud project for IDURAR:
 * database, collections, indexes, buckets, default settings, owner user, ERP function.
 *
 * Usage:
 *   cp appwrite/.env.example appwrite/.env
 *   # fill APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY
 *   npm install
 *   npm run setup
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, Databases, Storage, Users, Functions, ID, Permission, Role, IndexType, Runtime } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';
import { IDS } from './ids.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function loadEnv(filePath) {
  if (!existsSync(filePath)) return;
  const text = readFileSync(filePath, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(join(__dirname, '.env'));
loadEnv(join(ROOT, '.env'));

const ENDPOINT = process.env.APPWRITE_ENDPOINT;
const PROJECT_ID = process.env.APPWRITE_PROJECT_ID;
const API_KEY = process.env.APPWRITE_API_KEY;
const OWNER_EMAIL = process.env.OWNER_EMAIL || 'admin@admin.com';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || 'admin123';
const OWNER_NAME = process.env.OWNER_NAME || 'Admin';

if (!ENDPOINT || !PROJECT_ID || !API_KEY) {
  console.error('Missing APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, or APPWRITE_API_KEY.');
  console.error('Copy appwrite/.env.example to appwrite/.env and fill in Cloud console values.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isAlreadyExists(err) {
  const code = err?.code || err?.response?.code;
  const message = String(err?.message || '');
  return code === 409 || message.toLowerCase().includes('already exists');
}

async function ignoreExists(label, fn) {
  try {
    return await fn();
  } catch (err) {
    if (isAlreadyExists(err)) {
      console.log(`  skip ${label} (already exists)`);
      return null;
    }
    throw err;
  }
}

const userPerms = [
  Permission.read(Role.users()),
  Permission.create(Role.users()),
  Permission.update(Role.users()),
  Permission.delete(Role.users()),
];

const publicReadUserWrite = [
  Permission.read(Role.any()),
  Permission.create(Role.users()),
  Permission.update(Role.users()),
  Permission.delete(Role.users()),
];

const DB = IDS.database;

async function waitAttributes(databases, collectionId, expected) {
  for (let i = 0; i < 90; i++) {
    const result = await databases.listAttributes({ databaseId: DB, collectionId });
    const attributes = result.attributes || [];
    const failed = attributes.filter((a) => a.status === 'failed');
    if (failed.length) {
      throw new Error(`${collectionId} attributes failed: ${failed.map((a) => a.key).join(', ')}`);
    }
    const ready = attributes.filter((a) => a.status === 'available');
    if (ready.length >= expected) return;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for ${collectionId} attributes`);
}

async function waitIndexes(databases, collectionId, expected) {
  for (let i = 0; i < 90; i++) {
    const result = await databases.listIndexes({ databaseId: DB, collectionId });
    const indexes = result.indexes || [];
    const failed = indexes.filter((a) => a.status === 'failed');
    if (failed.length) {
      throw new Error(`${collectionId} indexes failed: ${failed.map((a) => a.key).join(', ')}`);
    }
    const ready = indexes.filter((a) => a.status === 'available');
    if (ready.length >= expected) return;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for ${collectionId} indexes`);
}

async function createString(databases, collectionId, key, size, required = false, array = false, xdefault) {
  await ignoreExists(`${collectionId}.${key}`, () =>
    databases.createStringAttribute({
      databaseId: DB,
      collectionId,
      key,
      size,
      required,
      array,
      ...(xdefault !== undefined && !required ? { xdefault } : {}),
    })
  );
}

async function createBool(databases, collectionId, key, required = false, xdefault) {
  await ignoreExists(`${collectionId}.${key}`, () =>
    databases.createBooleanAttribute({
      databaseId: DB,
      collectionId,
      key,
      required,
      ...(xdefault !== undefined && !required ? { xdefault } : {}),
    })
  );
}

async function createInt(databases, collectionId, key, required = false, xdefault) {
  await ignoreExists(`${collectionId}.${key}`, () =>
    databases.createIntegerAttribute({
      databaseId: DB,
      collectionId,
      key,
      required,
      ...(xdefault !== undefined && !required ? { xdefault } : {}),
    })
  );
}

async function createFloat(databases, collectionId, key, required = false, xdefault) {
  await ignoreExists(`${collectionId}.${key}`, () =>
    databases.createFloatAttribute({
      databaseId: DB,
      collectionId,
      key,
      required,
      ...(xdefault !== undefined && !required ? { xdefault } : {}),
    })
  );
}

async function createDate(databases, collectionId, key, required = false) {
  await ignoreExists(`${collectionId}.${key}`, () =>
    databases.createDatetimeAttribute({
      databaseId: DB,
      collectionId,
      key,
      required,
    })
  );
}

async function createIndex(databases, collectionId, key, type, attributes) {
  await ignoreExists(`${collectionId} index ${key}`, () =>
    databases.createIndex({
      databaseId: DB,
      collectionId,
      key,
      type,
      attributes,
    })
  );
}

function encodeSeedValue(setting) {
  const { settingValue, valueType } = setting;
  if (settingValue === null || settingValue === undefined) return '';
  if (valueType === 'array' || typeof settingValue === 'object') return JSON.stringify(settingValue);
  return String(settingValue);
}

function loadSeedSettings() {
  const dir = join(__dirname, 'seed');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const settings = [];
  for (const file of files) {
    const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    settings.push(...parsed);
  }
  return settings;
}

async function seedSettings(databases) {
  const existing = await databases.listDocuments({
    databaseId: DB,
    collectionId: IDS.collections.settings,
    queries: [],
  });
  if (existing.total > 0) {
    console.log(`  skip settings seed (${existing.total} already present)`);
    return;
  }
  const seeds = loadSeedSettings();
  for (const setting of seeds) {
    await databases.createDocument({
      databaseId: DB,
      collectionId: IDS.collections.settings,
      documentId: ID.unique(),
      data: {
        settingCategory: setting.settingCategory,
        settingKey: setting.settingKey,
        settingValue: encodeSeedValue(setting),
        valueType: setting.valueType || 'string',
        enabled: true,
        removed: false,
        isPrivate: Boolean(setting.isPrivate),
        isCoreSetting: Boolean(setting.isCoreSetting),
      },
    });
  }
  console.log(`  seeded ${seeds.length} settings`);
}

function tarFunction() {
  const source = join(__dirname, 'functions/erp');
  const dir = mkdtempSync(join(tmpdir(), 'idurar-erp-'));
  const archive = join(dir, 'erp.tar.gz');
  const result = spawnSync('tar', ['-czf', archive, '-C', source, 'package.json', 'src'], {
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error('Failed to package ERP function (tar)');
  }
  return archive;
}

async function main() {
  const client = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
  const databases = new Databases(client);
  const storage = new Storage(client);
  const users = new Users(client);
  const functions = new Functions(client);

  console.log('Creating database...');
  await ignoreExists('database', () =>
    databases.create({ databaseId: DB, name: 'Amos Tech Solutions CRM' })
  );

  console.log('Creating collections...');
  await ignoreExists('clients', () =>
    databases.createCollection({
      databaseId: DB,
      collectionId: IDS.collections.clients,
      name: 'Clients',
      permissions: userPerms,
      documentSecurity: false,
    })
  );
  await ignoreExists('invoices', () =>
    databases.createCollection({
      databaseId: DB,
      collectionId: IDS.collections.invoices,
      name: 'Invoices',
      permissions: userPerms,
      documentSecurity: false,
    })
  );
  await ignoreExists('payments', () =>
    databases.createCollection({
      databaseId: DB,
      collectionId: IDS.collections.payments,
      name: 'Payments',
      permissions: userPerms,
      documentSecurity: false,
    })
  );
  await ignoreExists('settings', () =>
    databases.createCollection({
      databaseId: DB,
      collectionId: IDS.collections.settings,
      name: 'Settings',
      permissions: userPerms,
      documentSecurity: false,
    })
  );

  console.log('Creating client attributes...');
  const C = IDS.collections.clients;
  await createBool(databases, C, 'removed', false, false);
  await createBool(databases, C, 'enabled', false, true);
  await createString(databases, C, 'name', 255, true);
  await createString(databases, C, 'phone', 64);
  await createString(databases, C, 'country', 128);
  await createString(databases, C, 'address', 512);
  await createString(databases, C, 'email', 255);
  await createString(databases, C, 'createdBy', 36);
  await createString(databases, C, 'assigned', 36);
  await waitAttributes(databases, C, 9);

  console.log('Creating invoice attributes...');
  const I = IDS.collections.invoices;
  await createBool(databases, I, 'removed', false, false);
  await createString(databases, I, 'createdBy', 36);
  await createInt(databases, I, 'number', true);
  await createInt(databases, I, 'year', true);
  await createString(databases, I, 'content', 4096);
  await createString(databases, I, 'recurring', 32);
  await createDate(databases, I, 'date', true);
  await createDate(databases, I, 'expiredDate', true);
  await createString(databases, I, 'client', 36, true);
  await createString(databases, I, 'items', 65535, false, false, '[]');
  await createFloat(databases, I, 'taxRate', false, 0);
  await createFloat(databases, I, 'subTotal', false, 0);
  await createFloat(databases, I, 'taxTotal', false, 0);
  await createFloat(databases, I, 'total', false, 0);
  await createString(databases, I, 'currency', 8, false, false, 'KES');
  await createFloat(databases, I, 'credit', false, 0);
  await createFloat(databases, I, 'discount', false, 0);
  await createString(databases, I, 'payment', 36, false, true);
  await createString(databases, I, 'paymentStatus', 32, false, false, 'unpaid');
  await createBool(databases, I, 'isOverdue', false, false);
  await createBool(databases, I, 'approved', false, false);
  await createString(databases, I, 'notes', 4096);
  await createString(databases, I, 'status', 32, false, false, 'draft');
  await createString(databases, I, 'pdf', 255);
  await createString(databases, I, 'files', 16384, false, false, '[]');
  await waitAttributes(databases, I, 25);

  console.log('Creating payment attributes...');
  const P = IDS.collections.payments;
  await createBool(databases, P, 'removed', false, false);
  await createString(databases, P, 'createdBy', 36);
  await createInt(databases, P, 'number', true);
  await createString(databases, P, 'client', 36, true);
  await createString(databases, P, 'invoice', 36, true);
  await createDate(databases, P, 'date', true);
  await createFloat(databases, P, 'amount', true);
  await createString(databases, P, 'currency', 8, false, false, 'KES');
  await createString(databases, P, 'ref', 255);
  await createString(databases, P, 'description', 2048);
  await createString(databases, P, 'pdf', 255);
  await waitAttributes(databases, P, 11);

  console.log('Creating setting attributes...');
  const S = IDS.collections.settings;
  await createBool(databases, S, 'removed', false, false);
  await createBool(databases, S, 'enabled', false, true);
  await createString(databases, S, 'settingCategory', 64, true);
  await createString(databases, S, 'settingKey', 128, true);
  await createString(databases, S, 'settingValue', 16384);
  await createString(databases, S, 'valueType', 32, false, false, 'string');
  await createBool(databases, S, 'isPrivate', false, false);
  await createBool(databases, S, 'isCoreSetting', false, false);
  await waitAttributes(databases, S, 8);

  console.log('Creating indexes...');
  await createIndex(databases, C, 'idx_name_fulltext', IndexType.Fulltext, ['name']);
  await createIndex(databases, C, 'idx_removed', IndexType.Key, ['removed']);
  await createIndex(databases, I, 'idx_number', IndexType.Key, ['number']);
  await createIndex(databases, I, 'idx_client', IndexType.Key, ['client']);
  await createIndex(databases, I, 'idx_payment_status', IndexType.Key, ['paymentStatus']);
  await createIndex(databases, I, 'idx_removed', IndexType.Key, ['removed']);
  await createIndex(databases, P, 'idx_invoice', IndexType.Key, ['invoice']);
  await createIndex(databases, P, 'idx_client', IndexType.Key, ['client']);
  await createIndex(databases, P, 'idx_number', IndexType.Key, ['number']);
  await createIndex(databases, S, 'idx_setting_key', IndexType.Unique, ['settingKey']);
  await createIndex(databases, S, 'idx_setting_category', IndexType.Key, ['settingCategory']);
  await waitIndexes(databases, C, 2);
  await waitIndexes(databases, I, 4);
  await waitIndexes(databases, P, 3);
  await waitIndexes(databases, S, 2);

  console.log('Creating storage buckets...');
  await ignoreExists('bucket avatars', () =>
    storage.createBucket({
      bucketId: IDS.buckets.avatars,
      name: 'Avatars',
      permissions: publicReadUserWrite,
      fileSecurity: false,
      maximumFileSize: 5 * 1024 * 1024,
      allowedFileExtensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    })
  );
  await ignoreExists('bucket settings', () =>
    storage.createBucket({
      bucketId: IDS.buckets.settings,
      name: 'Settings',
      permissions: publicReadUserWrite,
      fileSecurity: false,
      maximumFileSize: 5 * 1024 * 1024,
      allowedFileExtensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'],
    })
  );
  await ignoreExists('bucket pdfs', () =>
    storage.createBucket({
      bucketId: IDS.buckets.pdfs,
      name: 'PDFs',
      permissions: publicReadUserWrite,
      fileSecurity: false,
      maximumFileSize: 10 * 1024 * 1024,
      allowedFileExtensions: ['pdf'],
    })
  );

  console.log('Seeding settings...');
  await seedSettings(databases);

  console.log('Creating owner user...');
  try {
    const user = await users.create({
      userId: ID.unique(),
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      name: OWNER_NAME,
    });
    await users.updatePrefs({
      userId: user.$id,
      prefs: { surname: '', role: 'owner', photo: '' },
    });
    console.log(`  created ${OWNER_EMAIL}`);
  } catch (err) {
    if (isAlreadyExists(err)) {
      console.log(`  skip user ${OWNER_EMAIL} (already exists)`);
    } else {
      throw err;
    }
  }

  console.log('Creating ERP function...');
  await ignoreExists('function erp', () =>
    functions.create({
      functionId: IDS.functionErp,
      name: 'ERP',
      runtime: Runtime.Node200,
      execute: ['users'],
      timeout: 60,
      enabled: true,
      logging: true,
      entrypoint: 'src/main.js',
      commands: 'npm install',
      scopes: ['databases.read', 'databases.write', 'storage.read', 'storage.write'],
    })
  );

  try {
    await functions.update({
      functionId: IDS.functionErp,
      name: 'ERP',
      execute: ['users'],
      timeout: 60,
      enabled: true,
      logging: true,
      entrypoint: 'src/main.js',
      commands: 'npm install',
      scopes: ['databases.read', 'databases.write', 'storage.read', 'storage.write'],
    });
  } catch (err) {
    console.log(`  function update skipped: ${err.message}`);
  }

  console.log('Deploying ERP function...');
  try {
    const archive = tarFunction();
    await functions.createDeployment({
      functionId: IDS.functionErp,
      code: InputFile.fromPath(archive, 'erp.tar.gz'),
      activate: true,
      entrypoint: 'src/main.js',
      commands: 'npm install',
    });
    console.log('  deployment uploaded (build runs in Cloud)');
  } catch (err) {
    console.error('  deployment failed:', err.message);
    console.error('  Deploy later with the Appwrite CLI from appwrite/functions/erp');
  }

  const frontendEnv = [
    `VITE_APPWRITE_ENDPOINT=${ENDPOINT}`,
    `VITE_APPWRITE_PROJECT_ID=${PROJECT_ID}`,
    'VITE_FILE_BASE_URL=',
  ].join('\n');
  const rootEnvPath = join(ROOT, '.env');
  const existingRootEnv = existsSync(rootEnvPath) ? readFileSync(rootEnvPath, 'utf8') : '';
  if (!existingRootEnv.includes('VITE_APPWRITE_PROJECT_ID=') || existingRootEnv.includes('VITE_BACKEND_SERVER')) {
    writeFileSync(
      rootEnvPath,
      `# Generated by npm run setup — public Vite vars only (no API keys)\n${frontendEnv}\n`
    );
    console.log('Wrote .env with Appwrite endpoint and project ID');
  }

  console.log('\nDone. Next:');
  console.log('  1. In Appwrite Console, add a Web platform for http://localhost:3000');
  console.log('  2. npm run dev');
  console.log(`  3. Sign in with ${OWNER_EMAIL} / ${OWNER_PASSWORD}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
