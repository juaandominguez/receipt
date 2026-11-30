import { Console } from 'node:console';
import process from 'node:process';
import { URL } from 'node:url';

const marker = '<!-- receipt-report:com.receipt.check -->';
const logger = new Console(process.stdout, process.stderr);
const maxCommentPages = 100;

export async function updatePullRequestComment({
  event,
  repositoryName,
  apiUrl,
  token,
  result,
  counts,
  fetchImpl,
  warn = (message) => logger.warn(message),
}) {
  const pull = event.pull_request;
  if (!pull) {
    warn('Receipt comment skipped: this event is not a pull request.');
    return '';
  }
  const baseRepository = pull.base?.repo?.full_name?.toLowerCase();
  const headRepository = pull.head?.repo?.full_name?.toLowerCase();
  if (
    !baseRepository ||
    baseRepository !== headRepository ||
    baseRepository !== repositoryName.toLowerCase()
  ) {
    warn('Receipt comment skipped for a fork pull request; its token is read-only.');
    return '';
  }
  if (!Number.isSafeInteger(pull.number) || pull.number < 1 || !token) {
    warn('Receipt comment skipped because its pull request number or token is unavailable.');
    return '';
  }

  const [owner, repository] = repositoryName.split('/');
  if (!owner || !repository) {
    warn('Receipt comment skipped because GITHUB_REPOSITORY is invalid.');
    return '';
  }
  let apiBase;
  try {
    apiBase = new URL(apiUrl);
  } catch {
    warn('Receipt comment skipped because the GitHub API URL is invalid.');
    return '';
  }
  if (
    apiBase.protocol !== 'https:' ||
    apiBase.username ||
    apiBase.password ||
    apiBase.search ||
    apiBase.hash
  ) {
    warn('Receipt comment skipped because the GitHub API URL is not a trusted HTTPS base.');
    return '';
  }
  const api = apiBase.origin + apiBase.pathname.replace(/\/+$/u, '');
  const repositoryPath =
    '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repository);
  const endpointUrl = new URL(api + repositoryPath + '/issues/' + pull.number + '/comments');
  const endpoint = endpointUrl.href;
  const headers = {
    accept: 'application/vnd.github+json',
    authorization: 'Bearer ' + token,
    'x-github-api-version': '2022-11-28',
    'content-type': 'application/json',
  };

  try {
    let existing;
    const firstPage = new URL(endpoint);
    firstPage.searchParams.set('per_page', '100');
    let next = firstPage.href;
    let pages = 0;
    while (next) {
      if (pages >= maxCommentPages) throw new Error('comment pagination exceeded the safety limit');
      pages += 1;
      const response = await fetchImpl(next, {
        headers,
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const comments = await response.json();
      if (!Array.isArray(comments)) throw new Error('GitHub returned malformed comments');
      existing = comments.find((item) => item?.user?.type === 'Bot' && item.body?.includes(marker));
      if (existing) break;
      const link = response.headers.get('link') ?? '';
      const linkTarget = link
        .split(',')
        .find((part) => part.includes('rel="next"'))
        ?.match(/<([^>]+)>/)?.[1];
      if (!linkTarget) {
        next = '';
        continue;
      }
      const nextUrl = new URL(linkTarget, apiBase);
      if (
        nextUrl.origin !== apiBase.origin ||
        nextUrl.pathname !== endpointUrl.pathname ||
        nextUrl.username ||
        nextUrl.password ||
        nextUrl.hash
      )
        throw new Error('GitHub comments pagination returned an unexpected URL');
      next = nextUrl.href;
    }
    if (existing && (!Number.isSafeInteger(existing.id) || existing.id < 1))
      throw new Error('GitHub returned an invalid comment ID');
    const body = [
      marker,
      '### Receipt',
      '**Result:** ' + result,
      '**Findings:** ' +
        counts.fail +
        ' failed, ' +
        counts['cannot-verify'] +
        ' could not be verified, ' +
        counts.pass +
        ' passed, ' +
        counts['not-applicable'] +
        ' not applicable.',
      '',
      'Detailed JSON and SARIF receipts are available from the workflow outputs.',
    ].join('\n');
    const commentEndpoint = existing
      ? api + repositoryPath + '/issues/comments/' + existing.id
      : endpoint;
    const response = await fetchImpl(commentEndpoint, {
      method: existing ? 'PATCH' : 'POST',
      headers,
      body: JSON.stringify({ body }),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return (await response.json()).html_url ?? '';
  } catch (error) {
    warn(
      'Receipt comment could not be updated (' +
        error.message +
        '); the check result is unchanged.',
    );
    return '';
  }
}
