import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { Console } from 'node:console';
import { promisify } from 'node:util';
import path from 'node:path';
import process from 'node:process';

const execFileAsync = promisify(execFile);
const console = new Console(process.stdout, process.stderr);
const root = path.resolve(import.meta.dirname, '..');
const tag = process.env.GITHUB_REF_NAME;
if (process.env.GITHUB_REF_TYPE !== 'tag' || !tag)
  throw new Error('Release preparation must run from a Git tag.');
if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(tag))
  throw new Error('Release tag must use vMAJOR.MINOR.PATCH format.');

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
if (tag !== `v${packageJson.version}`)
  throw new Error(`Release tag ${tag} does not match package version ${packageJson.version}.`);

const { stdout: status } = await execFileAsync('git', ['status', '--porcelain'], { cwd: root });
if (status.trim()) throw new Error('Release preparation requires a clean Git worktree.');
const { stdout: head } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: root });
const { stdout: taggedCommit } = await execFileAsync('git', ['rev-parse', `${tag}^{commit}`], {
  cwd: root,
});
if (head.trim() !== taggedCommit.trim())
  throw new Error('Checked out commit does not match the release tag.');
const { stdout: tagType } = await execFileAsync('git', ['cat-file', '-t', `refs/tags/${tag}`], {
  cwd: root,
});
if (tagType.trim() !== 'tag') throw new Error('Release tag must be annotated.');

const version = packageJson.version;
const filename = `receipt-v${version}`;
const releaseDir = path.join(root, 'release');
await mkdir(releaseDir, { recursive: true });
const archive = path.join(releaseDir, `${filename}.tar.gz`);
const sbom = path.join(releaseDir, `${filename}.cdx.json`);
const checksums = path.join(releaseDir, `${filename}.SHA256SUMS`);

await execFileAsync(
  'git',
  ['archive', '--format=tar.gz', `--prefix=${filename}/`, `--output=${archive}`, head.trim()],
  { cwd: root },
);
await execFileAsync(
  'pnpm',
  ['sbom', '--sbom-format', 'cyclonedx', '--lockfile-only', '--out', sbom],
  { cwd: root },
);

for (const file of [archive, sbom]) {
  const info = await lstat(file);
  if (!info.isFile() || info.size === 0)
    throw new Error(`Release asset is empty or unsafe: ${file}`);
}
const entries = [];
for (const file of [archive, sbom]) {
  const digest = createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
  entries.push(`${digest}  ${path.basename(file)}`);
}
await writeFile(checksums, `${entries.join('\n')}\n`, {
  encoding: 'utf8',
  mode: 0o644,
  flag: 'wx',
});
console.log(`Prepared release assets in ${path.relative(root, releaseDir)}.`);
