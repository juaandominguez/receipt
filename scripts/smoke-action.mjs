import { execFileSync, spawnSync } from 'node:child_process';
import { Console } from 'node:console';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parse } from 'yaml';
import { updatePullRequestComment } from './update-comment.mjs';

const console = new Console(process.stdout, process.stderr);
const project = fileURLToPath(new URL('../', import.meta.url));
const action = parse(await readFile(path.join(project, 'action.yml'), 'utf8'));
const setup = action.runs.steps.find(
  (step) => step.name === 'Build Receipt from the pinned Action source',
);
const check = action.runs.steps.find((step) => step.id === 'check');
if (!setup?.run || !check?.run) throw new Error('Expected build and check steps in action.yml.');

const temporary = await mkdtemp(path.join(os.tmpdir(), 'receipt-action-smoke-'));
try {
  const repository = path.join(temporary, 'repository');
  const runnerTemp = path.join(temporary, 'runner-temp');
  const eventFile = path.join(temporary, 'event.json');
  const outputFile = path.join(temporary, 'output.txt');
  await cp(path.join(project, 'examples/minimal'), repository, { recursive: true });
  await mkdir(runnerTemp, { recursive: true });

  const git = (...args) => execFileSync('git', args, { cwd: repository, stdio: 'ignore' });
  git('init', '--quiet');
  git('config', 'user.name', 'Receipt Action Smoke');
  git('config', 'user.email', 'receipt-action@example.invalid');
  git('add', '.');
  git('commit', '--quiet', '-m', 'baseline');
  const base = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    encoding: 'utf8',
  }).trim();
  git('remote', 'add', 'origin', repository);
  await writeFile(
    eventFile,
    JSON.stringify({
      pull_request: {
        number: 12,
        body: 'Receipt-Agent: copilot',
        base: { sha: base, repo: { full_name: 'receipt/smoke' } },
        head: { ref: 'agent/copilot/fix', repo: { full_name: 'receipt/smoke' } },
        labels: [{ name: 'receipt-agent:copilot' }],
      },
    }),
  );
  await writeFile(
    path.join(repository, 'src/greeter.ts'),
    'export function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n// TODO violation\n',
  );
  git('add', 'src/greeter.ts');
  git('commit', '--quiet', '-m', 'pull request change');
  git(
    'commit',
    '--amend',
    '--quiet',
    '-m',
    'pull request change',
    '-m',
    'Co-authored-by: GitHub Copilot <copilot@users.noreply.github.com>',
  );

  const commonEnv = {
    ...process.env,
    GITHUB_ACTION_PATH: project,
    GITHUB_WORKSPACE: repository,
    GITHUB_EVENT_PATH: eventFile,
    GITHUB_API_URL: 'https://api.github.invalid',
    GITHUB_REPOSITORY: 'receipt/smoke',
    RUNNER_TEMP: runnerTemp,
    RECEIPT_TOKEN: 'local-smoke-token',
    RECEIPT_BASE_SHA: '',
    RECEIPT_UPLOAD_ARTIFACTS: 'false',
  };
  const run = (script, env) => {
    const result = spawnSync('bash', ['-e', '-o', 'pipefail'], {
      cwd: repository,
      env,
      input: script,
      encoding: 'utf8',
    });
    if (result.error) throw result.error;
    return result;
  };

  const build = run(setup.run, commonEnv);
  if (build.status !== 0) throw new Error(`Action build failed:\n${build.stdout}\n${build.stderr}`);

  const warned = run(check.run, {
    ...commonEnv,
    GITHUB_OUTPUT: outputFile,
    RECEIPT_COMMENT: 'false',
    RECEIPT_GATE: 'warn',
  });
  if (warned.status !== 0)
    throw new Error(`Warn-mode action failed:\n${warned.stdout}\n${warned.stderr}`);
  const outputs = Object.fromEntries(
    (await readFile(outputFile, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => line.split('=')),
  );
  if (outputs.result !== 'warning')
    throw new Error(`Expected warning output, got ${outputs.result}`);
  const receipt = JSON.parse(await readFile(outputs['receipt-json'], 'utf8'));
  if (receipt.agent.value !== 'copilot' || receipt.agent.confidence !== 'confirmed')
    throw new Error('The Action did not include corroborated attribution evidence.');
  if (!receipt.agent.evidence.includes('commit co-author: copilot'))
    throw new Error('The Action omitted commit co-author evidence.');
  if (receipt.findings.filter((finding) => finding.state === 'fail').length !== 2)
    throw new Error('Expected both example rules to detect the committed PR violation.');
  await readFile(outputs['receipt-sarif'], 'utf8');

  const failOutputFile = path.join(temporary, 'fail-output.txt');
  const failed = run(check.run, {
    ...commonEnv,
    GITHUB_OUTPUT: failOutputFile,
    RECEIPT_COMMENT: 'false',
    RECEIPT_GATE: 'fail',
  });
  if (failed.status !== 1)
    throw new Error(`Fail-mode action returned ${failed.status}, expected 1.`);
  const failOutputs = Object.fromEntries(
    (await readFile(failOutputFile, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => line.split('=')),
  );
  if (failOutputs.result !== 'fail')
    throw new Error('Fail-mode action did not report a fail result.');
  await verifyCommentLifecycle();

  await writeFile(eventFile, JSON.stringify({ push: { before: '0'.repeat(40) } }));
  const missingBase = run(check.run, {
    ...commonEnv,
    GITHUB_OUTPUT: path.join(temporary, 'missing-base-output.txt'),
    RECEIPT_GATE: 'warn',
    RECEIPT_COMMENT: 'false',
  });
  if (missingBase.status !== 2 || !missingBase.stderr.includes('needs a pull_request event'))
    throw new Error('The Action did not reject a non-PR run without an explicit base SHA.');

  console.log(
    'GitHub Action smoke check passed (PR diff, reports, gates, comment update and fork skip).',
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}

async function verifyCommentLifecycle() {
  const requests = [];
  const warnings = [];
  let comments = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, ...options });
    if (!options.method) return mockResponse(comments);
    const submitted = JSON.parse(options.body);
    const comment = {
      id: 42,
      body: submitted.body,
      user: { type: 'Bot' },
      html_url: 'https://github.invalid/comment/42',
    };
    if (options.method === 'POST') comments.push(comment);
    else comments = comments.map((current) => (current.id === 42 ? comment : current));
    return mockResponse(comment);
  };
  const context = {
    event: {
      pull_request: {
        number: 12,
        base: { repo: { full_name: 'receipt/smoke' } },
        head: { repo: { full_name: 'receipt/smoke' } },
      },
    },
    repositoryName: 'receipt/smoke',
    apiUrl: 'https://api.github.invalid',
    token: 'local-smoke-token',
    result: 'warning',
    counts: { pass: 3, fail: 1, 'cannot-verify': 0, 'not-applicable': 2 },
    fetchImpl,
    warn: (message) => warnings.push(message),
  };

  const created = await updatePullRequestComment(context);
  if (created !== 'https://github.invalid/comment/42')
    throw new Error('Comment helper did not create a report comment.');
  if (warnings.length) throw new Error(warnings.join('\n'));
  if (requests.filter((request) => request.method === 'POST').length !== 1)
    throw new Error('Comment helper created more than one report comment.');
  const postedBody = JSON.parse(requests.find((request) => request.method === 'POST').body).body;
  if (!postedBody.includes('1 failed') || postedBody.includes('TODO'))
    throw new Error('Comment contains missing counts or untrusted source text.');

  const updated = await updatePullRequestComment({ ...context, result: 'fail' });
  if (updated !== created || requests.filter((request) => request.method === 'PATCH').length !== 1)
    throw new Error('Comment helper did not update its existing report comment.');

  const paginatedRequests = [];
  let readPage = 0;
  const paginatedUrl = await updatePullRequestComment({
    ...context,
    fetchImpl: async (url, options) => {
      paginatedRequests.push({ url, ...options });
      if (options.method === 'PATCH')
        return mockResponse({ html_url: 'https://github.invalid/comment/84' });
      readPage += 1;
      if (readPage === 1)
        return mockResponse([], {
          link: '<https://api.github.invalid/repos/receipt/smoke/issues/12/comments?per_page=100&page=2>; rel="next"',
        });
      return mockResponse([
        {
          id: 84,
          body: '<!-- receipt-report:com.receipt.check -->\n### Receipt',
          user: { type: 'Bot' },
        },
      ]);
    },
  });
  if (
    paginatedUrl !== 'https://github.invalid/comment/84' ||
    readPage !== 2 ||
    paginatedRequests.filter((request) => request.method === 'PATCH').length !== 1 ||
    paginatedRequests.some(
      (request) => new URL(request.url).origin !== 'https://api.github.invalid',
    )
  )
    throw new Error('Comment helper failed to update a comment found on a safe paginated page.');

  const requestCount = requests.length;
  const skipped = await updatePullRequestComment({
    ...context,
    event: {
      pull_request: {
        ...context.event.pull_request,
        head: { repo: { full_name: 'fork/contributor' } },
      },
    },
  });
  if (skipped !== '' || requests.length !== requestCount)
    throw new Error('Comment helper made an API call for a fork pull request.');
  if (!warnings.some((message) => message.includes('skipped for a fork pull request')))
    throw new Error('Comment helper did not explain the fork comment skip.');

  const hostileRequests = [];
  const hostileWarnings = [];
  await updatePullRequestComment({
    ...context,
    fetchImpl: async (url, options) => {
      hostileRequests.push({ url, ...options });
      return mockResponse([], {
        link: '<https://attacker.invalid/collect?per_page=100&page=2>; rel="next"',
      });
    },
    warn: (message) => hostileWarnings.push(message),
  });
  if (
    hostileRequests.length !== 1 ||
    hostileRequests[0]?.url !==
      'https://api.github.invalid/repos/receipt/smoke/issues/12/comments?per_page=100' ||
    hostileRequests[0]?.headers.authorization !== 'Bearer local-smoke-token' ||
    hostileRequests[0]?.method
  )
    throw new Error('Comment helper followed an untrusted pagination URL or wrote a comment.');
  if (!hostileWarnings.some((message) => message.includes('unexpected URL')))
    throw new Error('Comment helper did not reject an untrusted pagination URL.');
}

function mockResponse(value, responseHeaders = {}) {
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => responseHeaders[name.toLowerCase()] ?? null },
    json: async () => value,
  };
}
