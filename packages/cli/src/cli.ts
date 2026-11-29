#!/usr/bin/env node
import { Command, Option } from 'commander';
import picomatch from 'picomatch';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { configSchema, rulesFileSchema } from '@receipt/schema';
import { discover, extractCandidates } from '@receipt/extract';
import {
  researchHistoryToCsv,
  researchScanToCsv,
  scanPublicHistory,
  scanPublicRepository,
  scanRepository,
} from '@receipt/scan';
import {
  evaluateRule,
  makeReceipt,
  readChanges,
  resolveAgentFromEvent,
  resolvePullRequestFromEvent,
  resolveRepositoryFromEvent,
  toSarif,
} from '@receipt/core';

const program = new Command();
program
  .name('receipt')
  .description('Verify approved engineering rules against local code changes')
  .version('0.1.0');
const rootOption = (command: Command): Command =>
  command.option('-C, --root <path>', 'repository root', process.cwd());

async function loadYaml<T>(file: string, schema: { parse: (input: unknown) => T }): Promise<T> {
  const info = await lstat(file).catch((error: unknown) => {
    throw new Error(`Cannot read ${path.basename(file)}. Run "receipt init" first.`, {
      cause: error,
    });
  });
  if (!info.isFile()) throw new Error(`${path.basename(file)} must be a regular file.`);
  const [realRoot, realFile] = await Promise.all([realpath(path.dirname(file)), realpath(file)]);
  const relative = path.relative(realRoot, realFile);
  if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative))
    throw new Error(`${path.basename(file)} resolves outside the repository.`);
  if (info.size > 5 * 1024 * 1024)
    throw new Error(`${path.basename(file)} exceeds the 5 MiB safety limit.`);
  const raw = await readFile(file, 'utf8').catch((error: unknown) => {
    throw new Error(`Cannot read ${path.basename(file)}.`, { cause: error });
  });
  try {
    return schema.parse(parse(raw));
  } catch (error) {
    if (error instanceof Error && 'issues' in error) {
      const issues = (error as Error & { issues?: Array<{ path: unknown[]; message: string }> })
        .issues;
      throw new Error(
        `${path.basename(file)} is invalid:\n${issues?.map((issue) => `- ${issue.path.join('.') || '<root>'}: ${issue.message}`).join('\n') ?? error.message}`,
        { cause: error },
      );
    }
    throw new Error(`Could not parse ${path.basename(file)}: ${(error as Error).message}`, {
      cause: error,
    });
  }
}

async function configuredDiscovery(root: string): Promise<{
  sources: string[] | undefined;
  ignored: string[];
}> {
  const file = path.join(root, 'receipt.yaml');
  try {
    await lstat(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const defaults = configSchema.parse({ version: 1 });
      return { sources: defaults.instructionSources, ignored: defaults.ignoredPaths };
    }
    throw error;
  }
  const config = await loadYaml(file, configSchema);
  return { sources: config.instructionSources, ignored: config.ignoredPaths };
}

async function atomicWrite(file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function safeTerminalText(value: string): string {
  // Escape user-controlled control codes so repository content cannot rewrite terminal output.
  // eslint-disable-next-line no-control-regex
  const controlCharacters = /[\u0000-\u001f\u007f-\u009f]/gu;
  return value.replace(
    controlCharacters,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

program
  .command('init')
  .description('Create starter configuration and an empty approved rule lockfile')
  .option('-C, --root <path>', 'repository root', process.cwd())
  .action(async (options: { root: string }) => {
    const root = path.resolve(options.root);
    const configPath = path.join(root, 'receipt.yaml');
    const rulesPath = path.join(root, 'rules.lock.yaml');
    await writeFile(
      configPath,
      'version: 1\ngate: warn\nagentPatterns: []\nignoredPaths:\n  - .git/**\n  - node_modules/**\n  - dist/**\n  - .receipt/**\n  - receipt.json\n  - receipt.sarif\n  - rules.candidates.yaml\n',
      { flag: 'wx' },
    ).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    await writeFile(rulesPath, 'version: 1\nrules: []\n', { flag: 'wx' }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error;
      },
    );
    console.log(
      `Receipt is initialized in ${root}. Review instruction sources with "receipt discover".`,
    );
  });

rootOption(
  program.command('discover').description('Find supported repository instruction files'),
).action(async (options: { root: string }) => {
  const root = path.resolve(options.root);
  const discovery = await configuredDiscovery(root);
  const files = await discover(root, discovery.sources, discovery.ignored);
  if (!files.length) console.log('No supported instruction files found.');
  else {
    console.log(`Found ${files.length} instruction file(s):`);
    for (const file of files) console.log(`  ${file}`);
  }
});

rootOption(
  program
    .command('scan')
    .description(
      'Scan a reviewed public GitHub repository and export research-only rule candidates',
    ),
)
  .requiredOption('--source-url <url>', 'canonical public HTTPS GitHub repository URL')
  .requiredOption('--license-spdx <id>', 'reviewed SPDX license identifier for the repository')
  .option(
    '--confirm-public-license-and-policy',
    'confirm repository visibility, license terms, and project policies permit this research scan',
  )
  .option(
    '--fetch',
    'explicitly fetch public repository metadata and instruction blobs from GitHub',
  )
  .addOption(
    new Option('--format <format>', 'output format').choices(['json', 'csv']).default('json'),
  )
  .option('-o, --output <path>', 'write output to a file; defaults to stdout')
  .action(
    async (options: {
      root: string;
      sourceUrl: string;
      licenseSpdx: string;
      confirmPublicLicenseAndPolicy?: boolean;
      fetch?: boolean;
      format: 'json' | 'csv';
      output?: string;
    }) => {
      const root = path.resolve(options.root);
      const scanOptions = {
        repositoryUrl: options.sourceUrl,
        licenseSpdx: options.licenseSpdx,
        confirmPublicLicenseAndPolicy: options.confirmPublicLicenseAndPolicy === true,
      };
      const scan = options.fetch
        ? await scanPublicRepository(scanOptions)
        : await scanRepository(root, scanOptions);
      const contents =
        options.format === 'csv' ? researchScanToCsv(scan) : `${JSON.stringify(scan, null, 2)}\n`;
      if (options.output) {
        const outputPath = path.resolve(root, options.output);
        await atomicWrite(outputPath, contents);
        console.error(
          `Scanned ${scan.source.repositoryUrl}@${scan.source.revision}: ${scan.instructionFileCount} instruction file(s), ${scan.candidateCount} pending candidate(s). Output: ${outputPath}`,
        );
      } else {
        process.stdout.write(contents);
        console.error(
          `Scanned ${scan.source.repositoryUrl}@${scan.source.revision}: ${scan.instructionFileCount} instruction file(s), ${scan.candidateCount} pending candidate(s).`,
        );
      }
    },
  );

program
  .command('scan-history')
  .description('Export bounded, pinned pull request changes and cautious agent attribution')
  .requiredOption('--source-url <url>', 'canonical public HTTPS GitHub repository URL')
  .requiredOption('--license-spdx <id>', 'reviewed SPDX license identifier for the repository')
  .option(
    '--confirm-public-license-and-policy',
    'confirm repository visibility, license, and project policies permit this research scan',
  )
  .option('--page <number>', 'closed pull request page from GitHub', '1')
  .option('--limit <number>', 'maximum merged pull requests to export (1–10)', '5')
  .addOption(
    new Option('--format <format>', 'output format').choices(['json', 'csv']).default('json'),
  )
  .option('-o, --output <path>', 'write output to a file; defaults to stdout')
  .action(
    async (options: {
      sourceUrl: string;
      licenseSpdx: string;
      confirmPublicLicenseAndPolicy?: boolean;
      page: string;
      limit: string;
      format: 'json' | 'csv';
      output?: string;
    }) => {
      const scan = await scanPublicHistory({
        repositoryUrl: options.sourceUrl,
        licenseSpdx: options.licenseSpdx,
        confirmPublicLicenseAndPolicy: options.confirmPublicLicenseAndPolicy === true,
        page: Number(options.page),
        limit: Number(options.limit),
      });
      const contents =
        options.format === 'csv'
          ? researchHistoryToCsv(scan)
          : `${JSON.stringify(scan, null, 2)}\n`;
      if (options.output) {
        const outputPath = path.resolve(options.output);
        await atomicWrite(outputPath, contents);
        console.error(
          `Scanned ${scan.pullRequestCount} merged pull request(s) from ${scan.source.repositoryUrl}@${scan.source.revision}. Output: ${outputPath}`,
        );
      } else {
        process.stdout.write(contents);
        console.error(
          `Scanned ${scan.pullRequestCount} merged pull request(s) from ${scan.source.repositoryUrl}@${scan.source.revision}.`,
        );
      }
    },
  );

rootOption(
  program
    .command('extract')
    .description('Draft rule candidates for human review; candidates are never enforced'),
)
  .option('-o, --output <path>', 'draft output path', 'rules.candidates.yaml')
  .option('--force', 'replace an existing draft file')
  .action(async (options: { root: string; output: string; force?: boolean }) => {
    const root = path.resolve(options.root);
    const discovery = await configuredDiscovery(root);
    const files = await discover(root, discovery.sources, discovery.ignored);
    const candidates = await extractCandidates(root, files);
    const outputPath = path.resolve(root, options.output);
    const contents = stringify({ version: 1, reviewRequired: true, candidates });
    if (options.force) await atomicWrite(outputPath, contents);
    else await writeFile(outputPath, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    console.log(
      `Wrote ${candidates.length} draft candidate(s) to ${path.relative(root, outputPath) || options.output}. Review each one and add an explicit check to rules.lock.yaml before it can run.`,
    );
  });

rootOption(
  program.command('validate').description('Validate receipt.yaml and rules.lock.yaml'),
).action(async (options: { root: string }) => {
  const root = path.resolve(options.root);
  const [config, rules] = await Promise.all([
    loadYaml(path.join(root, 'receipt.yaml'), configSchema),
    loadYaml(path.join(root, 'rules.lock.yaml'), rulesFileSchema),
  ]);
  console.log(
    `Configuration is valid. ${rules.rules.length} approved rule(s); gate mode: ${config.gate}.`,
  );
});

rootOption(
  program
    .command('check')
    .description('Check local changes since HEAD and write JSON and SARIF receipts'),
)
  .option('--gate <mode>', 'override configured gate: warn or fail', (value: string) => {
    if (value !== 'warn' && value !== 'fail') throw new Error('Gate must be "warn" or "fail".');
    return value;
  })
  .option('--base <sha>', 'include committed changes since a full base commit SHA')
  .option(
    '--github-event <path>',
    'use pull request labels, branch, and note for cautious attribution',
  )
  .option('--commit-messages <path>', 'include bounded commit co-author metadata in attribution')
  .option('--json <path>', 'JSON receipt output', 'receipt.json')
  .option('--sarif <path>', 'SARIF receipt output', 'receipt.sarif')
  .action(
    async (options: {
      root: string;
      json: string;
      sarif: string;
      gate?: 'warn' | 'fail';
      base?: string;
      githubEvent?: string;
      commitMessages?: string;
    }) => {
      const root = path.resolve(options.root);
      const [config, lock] = await Promise.all([
        loadYaml(path.join(root, 'receipt.yaml'), configSchema),
        loadYaml(path.join(root, 'rules.lock.yaml'), rulesFileSchema),
      ]);
      if (lock.rules.length === 0)
        throw new Error(
          'No approved rules are configured; add a reviewed rule to rules.lock.yaml before checking changes.',
        );
      const changes = await readChanges(root, options.base);
      const ignored = config.ignoredPaths.map((pattern) => picomatch(pattern));
      const isIgnored = (file: string): boolean => ignored.some((matcher) => matcher(file));
      const filteredChanges = {
        ...changes,
        files: changes.files.filter((file) => !isIgnored(file)),
        additions: changes.additions.filter((item) => !isIgnored(item.file)),
        unreadable: changes.unreadable.filter((file) => !isIgnored(file)),
      };
      const findings = await Promise.all(
        lock.rules.map((rule) => evaluateRule(root, rule, filteredChanges)),
      );
      const gate = options.gate ?? config.gate;
      let githubEvent: unknown = null;
      if (options.githubEvent) {
        const eventInfo = await lstat(options.githubEvent);
        if (!eventInfo.isFile()) throw new Error('GitHub event input must be a regular file.');
        if (eventInfo.size > 5 * 1024 * 1024)
          throw new Error('GitHub event input exceeds the 5 MiB safety limit.');
        try {
          githubEvent = JSON.parse(await readFile(options.githubEvent, 'utf8'));
        } catch (error) {
          throw new Error('GitHub event input is not valid JSON.', { cause: error });
        }
      }
      let commitMessages = '';
      if (options.commitMessages) {
        const messageInfo = await lstat(options.commitMessages);
        if (!messageInfo.isFile()) throw new Error('Commit message input must be a regular file.');
        if (messageInfo.size > 2 * 1024 * 1024)
          throw new Error('Commit message input exceeds the 2 MiB safety limit.');
        commitMessages = await readFile(options.commitMessages, 'utf8');
      }
      const agent = resolveAgentFromEvent(githubEvent, commitMessages, config.agentPatterns);
      const receipt = makeReceipt(
        resolveRepositoryFromEvent(githubEvent, path.basename(root)),
        changes.commit,
        findings,
        gate,
        agent,
        resolvePullRequestFromEvent(githubEvent),
      );
      await atomicWrite(path.resolve(root, options.json), `${JSON.stringify(receipt, null, 2)}\n`);
      await atomicWrite(
        path.resolve(root, options.sarif),
        `${JSON.stringify(toSarif(receipt), null, 2)}\n`,
      );
      for (const item of findings) {
        const marker = {
          pass: 'PASS',
          fail: 'FAIL',
          'not-applicable': 'N/A',
          'cannot-verify': 'UNKNOWN',
        }[item.state];
        console.log(
          `${marker} ${safeTerminalText(item.ruleId)}: ${safeTerminalText(item.message)}`,
        );
        for (const evidence of item.evidence.slice(0, 3))
          console.log(
            `  ${safeTerminalText(evidence.file)}${evidence.line ? `:${evidence.line}` : ''} ${safeTerminalText(evidence.text)}`,
          );
      }
      console.log(
        `\nReceipt: ${findings.length} rule(s), ${receipt.counts.fail} failure(s), ${receipt.counts['cannot-verify']} cannot verify. JSON: ${options.json}; SARIF: ${options.sarif}`,
      );
      if (
        gate === 'fail' &&
        findings.some(
          (item) =>
            (item.state === 'fail' || item.state === 'cannot-verify') && item.severity === 'error',
        )
      )
        process.exitCode = 1;
    },
  );

program.parseAsync().catch((error: unknown) => {
  console.error(`receipt: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
});
