// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// What .github/workflows/release-roms.yml decides, and what it does with gh, GitHub's command-line tool (ADR-1001):
//
//   node tools/release-publish.mjs find
//     Prints which version tag the run publishes, and adds tag=<tag> to the file GITHUB_OUTPUT names; with no tag to
//     publish it adds nothing. The environment gives EVENT, INPUT_TAG, DRY_RUN, RUN_ID, HEAD_SHA and REPO. A tag named
//     by hand is published only when its commit is on the default branch. DRY_RUN=true, for a run started by hand
//     that builds and tests its tag and publishes nothing, names the tag also when its release is published.
//   node tools/release-publish.mjs publish <folder> <notes file>
//     Drafts the release of the tag TAG names in the repository REPO names, attaches the folder's files and
//     publishes it. The folder must hold exactly a release's files, and its SHA256SUMS must match them.
//
// Every list is read whole, page by page, and only GitHub's answer 404 means that something isn't there: any other
// failure of gh stops the run.

import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CHECKSUMS, checksums, RELEASE_FILES } from './roms-release.mjs';

/** The job of tag-release.yml that tags a merge. */
export const TAG_JOB = 'Tag and publish';

const VERSION_TAG = /^v\d+\.\d+\.\d+$/;

/** How long one call of gh may take, in milliseconds. */
export const GH_TIMEOUT = 120000;

/**
 * Runs gh with `args` and returns what it printed. A failure throws an error whose `stderr` is gh's message. A call
 * that takes longer than `timeout` milliseconds is stopped, and throws an error whose `code` is ETIMEDOUT.
 */
export function runGh(args, timeout = GH_TIMEOUT) {
  return execFileSync(
    'gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout },
  );
}

// Every page of a list: gh's --paginate --slurp prints an array of the pages.
function pages(gh, path) {
  return JSON.parse(gh(['api', '--paginate', '--slurp', path]));
}

// What a GET of `path` answers, or null when GitHub answers 404.
function getOrNull(gh, path) {
  try {
    return JSON.parse(gh(['api', path]));
  } catch (error) {
    if (/\(HTTP 404\)/.test(String(error.stderr ?? ''))) return null;
    throw error;
  }
}

/**
 * The version tag a run of the workflow publishes, as { tag, message }; `tag` is '' when there is nothing to
 * publish, and `message` says why. `dryRun` is true for a run started by hand that builds and tests its tag and
 * publishes nothing. `gh` runs gh with an array of arguments and returns what it printed.
 */
export function findTag({ event, inputTag, dryRun = false, runId, headSha, repo }, gh = runGh) {
  let tag;
  if (event === 'workflow_dispatch') {
    if (!VERSION_TAG.test(inputTag ?? '')) throw new Error(`'${inputTag}' isn't a version tag.`);
    if (!getOrNull(gh, `repos/${repo}/git/ref/tags/${inputTag}`)) {
      throw new Error(`The repository has no tag ${inputTag}.`);
    }
    // tag-release.yml tags only a commit a pull request merged. A tag made by hand must be on the default branch
    // too: the comparison counts the commits the tag has and the branch lacks, those of git log <branch>..<tag>,
    // and there must be none.
    const branch = JSON.parse(gh(['api', `repos/${repo}`])).default_branch;
    const compared = JSON.parse(gh(['api', `repos/${repo}/compare/${branch}...${inputTag}?per_page=1`]));
    if (compared.total_commits !== 0) {
      throw new Error(`The tag ${inputTag} isn't on ${branch}: ${compared.total_commits} of its commits aren't.`);
    }
    tag = inputTag;
    // A dry run publishes nothing, so a release that is published already doesn't stop it.
    if (dryRun) return { tag, message: `Dry run of ${tag}: the run builds and tests it and publishes nothing.` };
  } else {
    const jobs = pages(gh, `repos/${repo}/actions/runs/${runId}/jobs?per_page=100`).flatMap((page) => page.jobs);
    const conclusion = jobs.find((job) => job.name === TAG_JOB)?.conclusion ?? 'no such job';
    if (conclusion !== 'success') {
      return { tag: '', message: `The run tagged nothing (${TAG_JOB}: '${conclusion}').` };
    }
    const tags = pages(gh, `repos/${repo}/tags?per_page=100`).flat()
      .filter((entry) => entry.commit.sha === headSha && VERSION_TAG.test(entry.name))
      .map((entry) => entry.name);
    if (tags.length === 0) {
      // A merge with no Release: line, such as a docs-only one, tags nothing.
      return { tag: '', message: `No version tag points at ${headSha}: the run released nothing.` };
    }
    if (tags.length > 1) {
      throw new Error(`${tags.join(' and ')} point at ${headSha}: run the workflow by hand with the tag to publish.`);
    }
    [tag] = tags;
  }
  if (getOrNull(gh, `repos/${repo}/releases/tags/${tag}`)?.draft === false) {
    return { tag: '', message: `The release ${tag} is published, and takes no more files.` };
  }
  return { tag, message: `Release ${tag}` };
}

/** The names of a release's files, sorted: those tools/roms-release.mjs writes. */
export function releaseFileNames() {
  return [...RELEASE_FILES.map(([name]) => name), CHECKSUMS].sort();
}

/**
 * Drafts the release of `tag`, attaches the files of the folder `dir`, and publishes it with the notes in the file
 * `notes`. A draft an earlier run left for the tag is deleted first. Returns the names of the files it attached.
 */
export function publish({ repo, tag, dir, notes }, gh = runGh) {
  if (!VERSION_TAG.test(tag ?? '')) throw new Error(`'${tag}' isn't a version tag.`);
  const names = releaseFileNames();
  const found = readdirSync(dir).sort();
  if (found.join('\n') !== names.join('\n')) {
    throw new Error(`${dir} holds ${found.join(', ') || 'no file'}, not ${names.join(', ')}.`);
  }
  const sums = checksums(RELEASE_FILES.map(([name]) => [name, readFileSync(join(dir, name))]));
  if (readFileSync(join(dir, CHECKSUMS), 'utf8') !== sums) {
    throw new Error(`${join(dir, CHECKSUMS)} doesn't hold the SHA-256 of the files beside it.`);
  }
  if (readFileSync(notes, 'utf8').trim() === '') throw new Error(`${notes} is empty: the release has no notes.`);
  const drafts = pages(gh, `repos/${repo}/releases?per_page=100`).flat()
    .filter((release) => release.draft === true && release.tag_name === tag);
  for (const draft of drafts) gh(['api', '-X', 'DELETE', `repos/${repo}/releases/${draft.id}`]);
  gh([
    'release', 'create', tag, ...names.map((name) => join(dir, name)),
    '--repo', repo, '--draft', '--verify-tag', '--title', tag, '--notes-file', notes,
  ]);
  gh(['release', 'edit', tag, '--repo', repo, '--draft=false']);
  return names;
}

function main(argv, env) {
  const [command, ...rest] = argv;
  if (command === 'find' && rest.length === 0) {
    const { tag, message } = findTag({
      event: env.EVENT, inputTag: env.INPUT_TAG, dryRun: env.DRY_RUN === 'true', runId: env.RUN_ID,
      headSha: env.HEAD_SHA, repo: env.REPO,
    });
    console.log(message);
    if (tag && env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `tag=${tag}\n`);
    return 0;
  }
  if (command === 'publish' && rest.length === 2) {
    const names = publish({ repo: env.REPO, tag: env.TAG, dir: rest[0], notes: rest[1] });
    for (const name of names) console.log(`Attached ${name}`);
    console.log(`Published ${env.TAG}`);
    return 0;
  }
  console.error('Usage: node tools/release-publish.mjs find | publish <folder> <notes file>');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2), process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
