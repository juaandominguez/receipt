import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { verifyReleaseAssets } from '../scripts/verify-release.mjs';

const directories: string[] = [];
afterEach(async () =>
  Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  ),
);

describe('release asset verification', () => {
  it('verifies the source archive and SBOM checksums', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'receipt-release-test-'));
    directories.push(directory);
    const assets = {
      'receipt-v0.1.0.tar.gz': 'source archive',
      'receipt-v0.1.0.cdx.json': '{"bomFormat":"CycloneDX"}',
    };
    const entries = [];
    for (const [name, contents] of Object.entries(assets)) {
      await writeFile(path.join(directory, name), contents);
      const digest = createHash('sha256').update(contents).digest('hex');
      entries.push(`${digest}  ${name}`);
    }
    await writeFile(path.join(directory, 'receipt-v0.1.0.SHA256SUMS'), `${entries.join('\n')}\n`);
    await expect(verifyReleaseAssets(directory)).resolves.toEqual(Object.keys(assets).sort());
    await writeFile(path.join(directory, 'receipt-v0.1.0.tar.gz'), 'tampered archive');
    await expect(verifyReleaseAssets(directory)).rejects.toThrow('Checksum mismatch');
  });
});
