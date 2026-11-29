import { Console } from 'node:console';
import process from 'node:process';

const marker = '<!-- receipt-report:com.receipt.check -->';
const logger = new Console(process.stdout, process.stderr);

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
  const api = apiUrl.replace(/\/$/u, '');
  const repositoryPath =
    '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repository);
  const endpoint = api + repositoryPath + '/issues/' + pull.number + '/comments';
  const headers = {
    accept: 'application/vnd.github+json',
    authorization: 'Bearer ' + token,
    'x-github-api-version': '2022-11-28',
    'content-type': 'application/json',
  };

  try {
    const comments = [];
    let next = endpoint + '?per_page=100';
    for (let page = 0; next && page < 100; page += 1) {
      const response = await fetchImpl(next, {
        headers,
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      comments.push(...(await response.json()));
      const link = response.headers.get('link') ?? '';
      next =
        link
          .split(',')
          .find((part) => part.includes('rel="next"'))
          ?.match(/<([^>]+)>/)?.[1] ?? '';
    }

    const existing = comments.find(
      (item) => item.user?.type === 'Bot' && item.body?.includes(marker),
    );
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
