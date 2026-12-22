#!/usr/bin/env node
/**
 * Prepare a SnapShelf release commit and annotated tag.
 *
 *   npm run release -- 1.0.1            bump, test, commit, tag
 *   npm run release -- 1.0.1 --full     also run the E2E suite
 *   npm run release -- 1.0.1 --push     push the commit and tag to origin
 *   npm run release -- 1.0.1 --dry-run  validate without changing anything
 *
 * Pushing the tag triggers .github/workflows/release.yml, which runs the tests,
 * builds the Linux and Windows artifacts and publishes a GitHub Release.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = `Usage: npm run release -- <version> [options]

Bumps package.json and package-lock.json, runs the checks, creates a
"Release v<version>" commit and an annotated tag v<version>.

Options:
  --full      also run the E2E suite (npm run test:e2e)
  --push      push the release commit and tag to origin (runs the CI release)
  --dry-run   validate the version, branch and working tree without changes
  --help      show this help
`;

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function run(cmd, args) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} exited with code ${result.status}`);
  }
}

function git(args) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8' });
}

function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
  return match ? match.slice(1).map(Number) : null;
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

const rawArgs = process.argv.slice(2);
const flags = new Set(rawArgs.filter((arg) => arg.startsWith('--')));
const knownFlags = new Set(['--full', '--push', '--dry-run', '--help']);
const positional = rawArgs.filter((arg) => !arg.startsWith('--'));

if (flags.has('--help') || rawArgs.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
for (const flag of flags) {
  if (!knownFlags.has(flag)) fail(`Unknown option: ${flag}\n\n${USAGE}`);
}
if (positional.length !== 1) fail(`Expected exactly one version argument.\n\n${USAGE}`);

const version = positional[0];
if (!parseVersion(version)) fail(`Version "${version}" must look like 1.2.3 (no leading "v", no prerelease suffix).`);

const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const current = pkg.version;
if (compareVersions(version, current) <= 0) {
  fail(`Version ${version} must be greater than the current version ${current}.`);
}

const branch = git(['symbolic-ref', '--short', 'HEAD']);
if (branch.status !== 0) fail('The repository is in a detached HEAD state; check out main first.');
if (branch.stdout.trim() !== 'main') {
  fail(`Releases must be prepared on "main" (currently on "${branch.stdout.trim()}").`);
}

const status = git(['status', '--porcelain']);
if (status.status !== 0) fail(`git status failed: ${status.stderr.trim()}`);
if (status.stdout.trim()) {
  fail(
    'The working tree is not clean. Commit or stash your changes first:\n\n' +
      status.stdout.trimEnd(),
  );
}

const tagName = `v${version}`;
const existingTag = git(['rev-parse', '--quiet', '--verify', `refs/tags/${tagName}`]);
if (existingTag.status === 0) fail(`Tag ${tagName} already exists.`);

if (flags.has('--push')) {
  const remote = git(['remote', 'get-url', 'origin']);
  if (remote.status !== 0) fail('No "origin" remote is configured, so --push is not possible.');
}

if (flags.has('--dry-run')) {
  console.log(`✓ Ready to release v${version} (current version ${current}).`);
  console.log(`  Would bump package.json and package-lock.json to ${version}.`);
  console.log(`  Would run: typecheck, unit tests${flags.has('--full') ? ', E2E tests' : ''}.`);
  console.log(`  Would commit "Release v${version}" and create annotated tag ${tagName}.`);
  console.log(`  ${flags.has('--push') ? 'Would push main and the tag to origin.' : 'Would leave pushing to you.'}`);
  process.exit(0);
}

console.log(`\n▸ Releasing SnapShelf ${current} → ${version}\n`);
let bumped = false;
let committed = false;
try {
  run('npm', ['version', version, '--no-git-tag-version']);
  bumped = true;
  run('npm', ['run', 'typecheck']);
  run('npm', ['run', 'test:unit']);
  if (flags.has('--full')) run('npm', ['run', 'test:e2e']);

  run('git', ['add', 'package.json', 'package-lock.json']);
  run('git', ['commit', '-m', `Release v${version}`]);
  committed = true;
  run('git', ['tag', '-a', tagName, '-m', `SnapShelf ${tagName}`]);
} catch (error) {
  if (bumped && !committed) {
    git(['checkout', '--', 'package.json', 'package-lock.json']);
    console.error('\nRestored package.json and package-lock.json after the failed checks.');
  }
  if (committed) {
    console.error(`\nThe release commit exists, but tagging failed. Create the tag manually:\n  git tag -a ${tagName} -m "SnapShelf ${tagName}"`);
  }
  fail(error.message);
}

console.log(`\n✓ Committed "Release v${version}" and created tag ${tagName}.`);

if (flags.has('--push')) {
  try {
    run('git', ['push', 'origin', 'main', '--follow-tags']);
  } catch (error) {
    fail(
      `${error.message}\nThe release commit and tag are local; push them with:\n  git push origin main --follow-tags`,
    );
  }
  console.log('\n✓ Pushed. The Release workflow will test, build Linux + Windows packages');
  console.log('  and publish the GitHub Release. Track it with:');
  console.log('  https://github.com/viethungchu/SnapShelf/actions');
} else {
  console.log('\nNext steps:');
  console.log('  git push origin main --follow-tags');
  console.log('\nPushing the tag starts .github/workflows/release.yml, which runs the tests,');
  console.log('builds all four installers and publishes the GitHub Release.');
}
