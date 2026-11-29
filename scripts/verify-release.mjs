import { createHash } from 'node:crypto';
import { Console } from 'node:console';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const console = new Console(process.stdout, process.stderr);

export async function verifyReleaseAssets(directory) {
  const checksumFiles = (await readdir(directory)).filter((name) => name.endsWith('.SHA256SUMS'));
  if (checksumFiles.length !== 1) throw new Error('Expected exactly one SHA256SUMS file.');
  const checksumName = checksumFiles[0];
  const checksumPath = path.join(directory, checksumName);
  const checksumInfo = await lstat(checksumPath);
  if (!checksumInfo.isFile()) throw new Error('SHA256SUMS must be a regular file.');
  const lines = (await readFile(checksumPath, 'utf8')).trimEnd().split('\n');
  if (lines.length !== 2) throw new Error('SHA256SUMS must list exactly the archive and SBOM.');
  const verified = new Set();
  for (const line of lines) {
    const match = /^([a-f0-9]{64})\x20{2}(receipt-[A-Za-z0-9.+-]+\.(?:tar\.gz|cdx\.json))$/i.exec(
      line,
    );
    if (!match) throw new Error('Invalid SHA256SUMS entry.');
    const [, expected, name] = match;
    if (verified.has(name)) throw new Error(`Duplicate checksum entry: ${name}`);
    verified.add(name);
    const assetPath = path.join(directory, name);
    const assetInfo = await lstat(assetPath);
    if (!assetInfo.isFile() || assetInfo.size === 0)
      throw new Error(`Release asset is empty or unsafe: ${name}`);
    const actual = createHash('sha256')
      .update(await readFile(assetPath))
      .digest('hex');
    if (actual !== expected) throw new Error(`Checksum mismatch: ${name}`);
  }
  if (![...verified].some((name) => name.endsWith('.tar.gz')))
    throw new Error('SHA256SUMS is missing the source archive.');
  if (![...verified].some((name) => name.endsWith('.cdx.json')))
    throw new Error('SHA256SUMS is missing the SBOM.');
  return [...verified].sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Usage: node scripts/verify-release.mjs <release-directory>');
  const assets = await verifyReleaseAssets(path.resolve(directory));
  console.log(`Verified SHA-256 for ${assets.length} release assets.`);
}
