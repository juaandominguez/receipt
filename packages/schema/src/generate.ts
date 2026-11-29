import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  configSchema,
  receiptSchema,
  researchHistorySchema,
  researchScanSchema,
  rulesFileSchema,
} from './index.js';

const packageDirectory = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(packageDirectory, '../../..');
const outputDirectory = path.join(workspaceRoot, 'schemas');

const schemas = [
  ['rules-lock.v1.schema.json', 'Receipt Rules Lockfile v1', rulesFileSchema],
  ['config.v1.schema.json', 'Receipt Configuration v1', configSchema],
  ['receipt.v1.schema.json', 'Receipt Verification Record v1', receiptSchema],
  ['research-scan.v1.schema.json', 'Receipt Public Research Scan v1', researchScanSchema],
  [
    'research-history.v1.schema.json',
    'Receipt Public Pull Request Research Export v1',
    researchHistorySchema,
  ],
] as const;

await mkdir(outputDirectory, { recursive: true });
const checkMode = process.argv.includes('--check');
let stale = false;
for (const [filename, title, schema] of schemas) {
  const jsonSchema = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io: 'input',
    unrepresentable: () => 'any',
  });
  if (filename === 'rules-lock.v1.schema.json') {
    Object.assign(jsonSchema, {
      'x-receipt-validation': ['Rule ids must be unique within the rules array.'],
    });
  }
  const outputPath = path.join(outputDirectory, filename);
  const contents = `${JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title, ...jsonSchema }, null, 2)}\n`;
  if (checkMode) {
    const existing = await readFile(outputPath, 'utf8').catch(() => null);
    if (existing !== contents) {
      console.error(`${filename} is stale. Run "pnpm schema:generate" and commit the result.`);
      stale = true;
    }
  } else {
    await writeFile(outputPath, contents, 'utf8');
  }
}
if (stale) process.exitCode = 1;
