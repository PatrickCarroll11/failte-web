import { Octokit } from '@octokit/rest';
import dotenv from 'dotenv';
dotenv.config();

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
const OWNER = process.env.GITHUB_USERNAME;

export async function createRepo(repoName, description = '') {
  // Sanitise description — GitHub rejects newlines and very long strings
  const safeDescription = description.replace(/[\r\n]+/g, ' ').trim().slice(0, 255);
  try {
    const res = await octokit.repos.createForAuthenticatedUser({
      name: repoName,
      description: safeDescription,
      private: false,
      auto_init: true,
    });
    // Wait for GitHub to finish initialising the repo before we start uploading
    await sleep(3000);
    return res.data;
  } catch (err) {
    if (err.status === 422) {
      // 422 means either name conflict OR validation error — check if repo actually exists
      try {
        const res = await octokit.repos.get({ owner: OWNER, repo: repoName });
        console.log(`Repo ${repoName} already exists, using it.`);
        return res.data;
      } catch (getErr) {
        // Repo doesn't exist — 422 was a validation error, re-throw original
        throw err;
      }
    }
    throw err;
  }
}

export async function enablePages(repoName) {
  try {
    await octokit.request('POST /repos/{owner}/{repo}/pages', {
      owner: OWNER,
      repo: repoName,
      build_type: 'workflow',
      headers: { 'X-GitHub-Api-Version': '2022-11-28' },
    });
    console.log('GitHub Pages enabled (Actions-based deployment).');
  } catch (err) {
    if (err.status === 409 || err.status === 422) {
      console.log('GitHub Pages already enabled.');
    } else {
      throw err;
    }
  }
}

export async function getPagesUrl(repoName) {
  try {
    const res = await octokit.repos.getPages({ owner: OWNER, repo: repoName });
    return res.data.html_url;
  } catch {
    return `https://${OWNER}.github.io/${repoName}/`;
  }
}

export async function pollDeployment(repoName, maxWaitMs = 180000) {
  const start = Date.now();
  console.log('Waiting for GitHub Pages deployment...');
  while (Date.now() - start < maxWaitMs) {
    await sleep(10000);
    try {
      const res = await octokit.repos.getPages({ owner: OWNER, repo: repoName });
      if (res.data.status === 'built') {
        console.log('GitHub Pages deployed:', res.data.html_url);
        return res.data.html_url;
      }
    } catch {}
    process.stdout.write('.');
  }
  console.log('\nDeployment polling timed out — site may still be building.');
  return `https://${OWNER}.github.io/${repoName}/`;
}

export async function uploadFile(repoName, filePath, content, message, branch = 'main') {
  const encoded = Buffer.isBuffer(content)
    ? content.toString('base64')
    : Buffer.from(content).toString('base64');

  let sha;
  try {
    const existing = await octokit.repos.getContent({ owner: OWNER, repo: repoName, path: filePath, ref: branch });
    sha = existing.data.sha;
  } catch {}

  await octokit.repos.createOrUpdateFileContents({
    owner: OWNER,
    repo: repoName,
    path: filePath,
    message,
    content: encoded,
    sha,
    branch,
  });
}

export async function getFile(repoName, filePath, branch = 'main') {
  const res = await octokit.repos.getContent({ owner: OWNER, repo: repoName, path: filePath, ref: branch });
  return Buffer.from(res.data.content, 'base64').toString('utf8');
}

export async function repoExists(repoName) {
  try {
    await octokit.repos.get({ owner: OWNER, repo: repoName });
    return true;
  } catch {
    return false;
  }
}

export { OWNER };

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
