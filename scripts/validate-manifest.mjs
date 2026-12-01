import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const mf = require('@forge/manifest');

const proc = new mf.FullValidationProcessor({
  deprecatedRuntimes: [],
  isFeatureEnabled: () => true,
});

const out = await proc.process('manifest.yml');
if (!out.success || (out.errors && out.errors.length > 0)) {
  console.error('Forge manifest validation FAILED:');
  console.error(JSON.stringify(out.errors, null, 2));
  process.exit(1);
}

console.log('Forge manifest FullValidationProcessor PASSED (0 errors).');
if (out.warnings && out.warnings.length > 0) {
  console.warn('Warnings:', JSON.stringify(out.warnings, null, 2));
}
