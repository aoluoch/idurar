import path from 'path';
import { existsSync, readFileSync } from 'fs';

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function applyEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  for (const raw of readFileSync(filePath, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!key.startsWith('VITE_')) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

export default ({ mode }) => {
  const root = process.cwd();
  applyEnvFile(path.join(root, '.env'));
  applyEnvFile(path.join(root, `.env.${mode}`));
  applyEnvFile(path.join(root, '.env.local'));
  applyEnvFile(path.join(root, `.env.${mode}.local`));

  return defineConfig({
    envDir: root,
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      port: 3000,
      fs: {
        deny: ['appwrite/.env'],
      },
    },
  });
};
