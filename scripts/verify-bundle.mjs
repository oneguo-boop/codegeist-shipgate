import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const require = createRequire(import.meta.url);
const b = require('../node_modules/@forge/cli/node_modules/@forge/bundler');
const mf = require('@forge/manifest');

const logger = {
  debug: () => {},
  info: () => {},
  warn: (...a) => console.warn('[forge-bundler warn]', ...a),
  error: (...a) => console.error('[forge-bundler err]', ...a),
};

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-forge-bundle-'));
try {
  const parsed = await mf.validate({ filePath: 'manifest.yml' });
  const configFile = {
    readConfig: async () => parsed.manifestObject.typedContent,
  };

  // 1. Official Forge Node Lambda Bundler
  const nodeBundler = b.getNodeBundler(logger, b.getWrapperProvider({}), configFile);
  const backendRes = await nodeBundler.bundle({
    appDirectory: process.cwd(),
    entryPoints: [{ name: 'index', path: path.resolve('src/index.ts') }],
    outputDir: path.join(outDir, 'backend'),
  });
  const backendFiles = fs.readdirSync(backendRes.outputDir);
  console.log(`Forge NodeBundler PASSED (backend): ${backendFiles.join(', ')}`);

  // 2. Official Forge NativeUIBundler (UI Kit 2)
  const uiBundler = new b.NativeUIBundler(logger);
  for (const [key, rel] of [
    ['issue-panel-ui', 'src/frontend/issuePanel.tsx'],
    ['project-page-ui', 'src/frontend/projectPage.tsx'],
  ]) {
    const uiRes = await uiBundler.bundle({
      appDirectory: process.cwd(),
      entryPoints: [{ name: 'index', path: path.resolve(rel) }],
      outputDir: path.join(outDir, key),
    });
    const uiFiles = fs.readdirSync(uiRes.outputDir);
    console.log(`Forge NativeUIBundler PASSED (${key}): ${uiFiles.join(', ')}`);
  }
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
