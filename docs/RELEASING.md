# Releasing a new SnapShelf version

This tutorial walks through publishing the next version (for example
`1.0.2`) using the automated GitHub Actions release workflow.

- **Source and version numbers** live in Git.
- **Installers** are built by GitHub Actions and attached to a GitHub Release.
- `release/` stays local/ignored and is never committed.

Current version at the time of writing: **1.0.1**.

---

## 1. Before you start

Make sure:

1. Your changes are committed and pushed to `main`.
2. Your working tree is clean (`git status` shows nothing to commit).
3. Your SSH key can push to GitHub (`git push` works without a password prompt).
4. You know the next version number. SnapShelf follows `MAJOR.MINOR.PATCH`:
   - bug fix / docs / CI change → `1.0.2`
   - new backwards-compatible feature → `1.1.0`
   - breaking change → `2.0.0`

If you have uncommitted work, commit it first:

```bash
cd /root/screenshot
git add -A
git commit -m "Describe your change"
git push origin main
```

---

## 2. One-command release

From `/root/screenshot`:

```bash
./scripts/publish-release.sh 1.0.2
```

That single command runs the full flow:

```text
git switch main
git pull --ff-only
npm run release -- 1.0.2 --dry-run
npm run release -- 1.0.2 --push
```

What happens step by step:

1. Switches to `main` and fast-forwards from `origin/main`.
2. **Dry run** checks that:
   - `1.0.2` looks like `x.y.z` and is greater than the current version;
   - you are on `main` with a clean working tree;
   - tag `v1.0.2` does not already exist.
3. **Release helper**:
   - bumps `package.json` and `package-lock.json` to `1.0.2`;
   - runs `npm run typecheck` and `npm run test:unit`;
   - commits `Release v1.0.2`;
   - creates annotated tag `v1.0.2`;
   - pushes `main` and the tag to `origin`.

> Want the full E2E suite to run locally before the commit? Use:
>
> ```bash
> ./scripts/publish-release.sh 1.0.2 --full
> ```
>
> The GitHub Actions workflow runs the E2E suite anyway, so this is optional.

If anything fails during the local checks, `package.json` and
`package-lock.json` are restored automatically and nothing is committed or
pushed.

---

## 3. Watch GitHub Actions

Pushing the `v1.0.2` tag starts the **Release** workflow:

https://github.com/viethungchu/SnapShelf/actions

The pipeline has four jobs:

| Job | Runner | What it does |
| --- | --- | --- |
| **Typecheck and tests** | Ubuntu 24.04 | `npm ci`, typecheck, unit tests, full E2E suite under Xvfb |
| **Build Linux packages** | Ubuntu 24.04 | Builds `SnapShelf-1.0.2-x86_64.AppImage` and `SnapShelf-1.0.2-amd64.deb` |
| **Build Windows packages** | Windows | Builds `SnapShelf-Setup-1.0.2.exe`, portable exe and blockmap |
| **Publish GitHub Release** | Ubuntu 24.04 | Downloads both artifact sets and creates the GitHub Release |

Order: **verify → build Linux + build Windows (parallel) → publish**.

Expected duration: about 5–7 minutes.

---

## 4. Verify the release

When all jobs are green, open:

https://github.com/viethungchu/SnapShelf/releases

You should see a release titled **SnapShelf v1.0.2** with these assets:

- `SnapShelf-1.0.2-x86_64.AppImage`
- `SnapShelf-1.0.2-amd64.deb`
- `SnapShelf-Setup-1.0.2.exe`
- `SnapShelf-1.0.2-portable.exe`
- `SnapShelf-Setup-1.0.2.exe.blockmap`

Quick checks:

```bash
cd /root/screenshot
git fetch origin --tags
git log --oneline --decorate -3      # main and tag v1.0.2 on the release commit
git status -sb                       # main...origin/main, clean
```

Optionally download and smoke-test one asset from the release page.

---

## 5. Manual alternative (without the wrapper)

If you prefer running the steps yourself:

```bash
cd /root/screenshot
git switch main
git pull --ff-only
npm run release -- 1.0.2 --dry-run
npm run release -- 1.0.2 --push
```

Run the helper without `--push` to inspect the commit and tag locally before
pushing:

```bash
npm run release -- 1.0.2
git push origin main --follow-tags
```

---

## 6. Troubleshooting

### A local test fails before pushing

The wrapper stops before creating a commit/tag and restores the version files.
Fix the problem, commit the fix to `main`, then run the wrapper again.

To debug an E2E failure locally with the temporary state kept:

```bash
npm run test:e2e
# or keep the temp directory for inspection:
E2E_KEEP=1 npm run test:e2e
```

### A GitHub Actions job fails after the tag was pushed

A workflow run uses the workflow file and source at the tagged commit. If the
release **has not been published yet**:

1. Fix the problem in a new commit on `main` and push `main`.
2. Move the tag to the fixed commit and force-push the tag:

   ```bash
   git tag -fa v1.0.2 -m "SnapShelf v1.0.2" HEAD
   git push --force origin refs/tags/v1.0.2
   ```

3. A fresh Release workflow run starts for the updated tag.

If the release **has already been published**, do **not** move the tag. Bump a
new patch version instead (e.g. `1.0.3`) and release that.

### `GH_TOKEN is not set` / electron-builder tries to publish

The `dist:linux`, `dist:win` and `dist` scripts pass `--publish never` to
electron-builder. CI build jobs must never publish; the `publish` job creates
the release using the built-in `GITHUB_TOKEN`. If you add a new build script,
include `--publish never`.

### `failed to run git: fatal: not a git repository` in the publish job

The publish job does not check out the repository, so `gh` must be told where
the repo is. The workflow already passes:

```bash
gh release create "$GITHUB_REF_NAME" \
  --repo "$GITHUB_REPOSITORY" \
  --verify-tag \
  ...
```

Keep those flags if you edit the workflow.

### `release already exists` in the publish job

The GitHub Release for that tag already exists. Either delete the existing
release in the GitHub UI (and, if it was bad, delete/move the tag while no
release is published) or release a new patch version.

### `Resource not accessible by integration` (403)

Check **Settings → Actions → General → Workflow permissions** and allow
**Read and write permissions**. The `publish` job also explicitly requests
`permissions: contents: write`.

### Re-running a failed workflow

In **Actions → Release → failed run**, use **Re-run failed jobs** if the
workflow file itself does not need changes (for example, a transient network
failure). If you changed `.github/workflows/release.yml`, commit it to `main`,
move the tag as described above (only while no release is published), and let
a new run start.

### Delete a bad tag/release before it is public

Delete the release in the GitHub UI first, then:

```bash
git tag -d v1.0.2
git push origin :refs/tags/v1.0.2
```

---

## 7. Local builds (fallback / testing only)

You normally do not need these commands because GitHub Actions builds and
publishes the packages. They are useful for local testing or if Actions is
unavailable.

```bash
cd /root/screenshot
rm -rf release
npm run dist:linux

# Windows cross-build from Linux (needs Wine + an X display):
DISPLAY=:99 WINEDEBUG=-all ELECTRON_BUILDER_COMPRESSION_LEVEL=5 npm run dist:win
```

Both scripts use `--publish never`. To publish locally built files manually,
attach them to a GitHub Release in the web UI or use `gh release create`
from a clone of the repository (so `gh` has git context).

---

## 7.5 Optional: sign Windows builds (remove SmartScreen warnings)

Unsigned Windows builds trigger Microsoft Defender SmartScreen's "unrecognized
app" warning. Code signing requires a certificate or signing service; it cannot
be fixed by application code alone.

The release workflow already signs automatically when these GitHub Actions
repository secrets are configured:

- `WINDOWS_CSC_LINK` — base64 `.pfx` certificate or URL
- `WINDOWS_CSC_KEY_PASSWORD` — certificate password

When present, the workflow signs the app, NSIS installer and portable exe, then
verifies them with `Get-AuthenticodeSignature` and fails if a signature is not
`Valid`. Without them it publishes unsigned builds and logs a workflow warning.
See [`docs/CODE_SIGNING.md`](CODE_SIGNING.md) for the certificate options
(SignPath Foundation free OSS signing, Azure Artifact Signing, or an OV/EV
certificate), setup commands and the code-signing policy.

---

## 8. Release checklist

- [ ] Feature/fix commits are on `main` and pushed.
- [ ] Local `npm run typecheck` and `npm run test:unit` pass (and `npm run test:e2e` if desired).
- [ ] Working tree is clean and `main` is up to date.
- [ ] Ran `./scripts/publish-release.sh <next-version>`.
- [ ] GitHub Actions **Release** run is green for all four jobs.
- [ ] Windows builds are signed if the signing secrets are configured; otherwise the unsigned warning is expected.
- [ ] GitHub Release page lists all five expected assets.
- [ ] `main` is in sync with `origin/main` and tag `v<next-version>` points to the release commit.