# Lottie Lite Release Process

This document describes the automated release process for the Lottie Lite plugin.

## Overview

The plugin uses GitHub Actions to automate version management, testing, and release asset creation:

- **PR Preview**: Every pull request gets an interactive "Try it in Playground" button for easy testing
- **Automated Testing**: Playwright tests run on every push using WordPress Playground
- **Continuous Build**: Built assets are pushed to the `release` branch on every main branch update
- **Release Automation**: A manually run workflow versions the plugin, tags it once and publishes a GitHub release with the plugin ZIP

## PR Preview Workflow

The plugin uses a simple branch-based PR preview system:

### How It Works

1. **Build to Branch**:
   - When a PR is opened or updated, the workflow runs
   - Replaces `__VERSION__` with "Pull Request #123 - PR Title" (example)
   - Installs dependencies and builds the plugin
   - Pushes built files to a branch named `pr-{number}-built`
   - Similar to how the main `build-and-release` workflow works

2. **Generate Preview**:
   - Creates a Playground blueprint that installs the plugin from GitHub
   - Uses the branch ZIP URL: `github.com/{owner}/{repo}/archive/refs/heads/pr-{number}-built.zip`
   - Adds a "Try it in Playground" button to the PR description

3. **Testing**:
   - Reviewers click the button to test changes in their browser
   - No local setup required
   - Uses WordPress 6.8 with PHP 8.3
   - Plugin is installed directly from the built branch

### Branch Cleanup

PR branches (`pr-{number}-built`) are automatically updated with each push to the PR. When the PR is closed (merged or not), the cleanup workflow automatically deletes the preview branch to keep the repository clean.

This approach is simpler than artifact-based previews and leverages GitHub's native branch archive feature.

## Release Workflow

Releases come from the `release.yml` workflow, which you run by hand from the Actions tab. Given a version such as `1.3.2`, it:

1. Checks the version format, and stops if that version is already released.
2. Checks out `main` and writes the version into the `Version:` line of `lottie-lite.php`.
3. Builds the plugin and creates `lottie-lite-1.3.2.zip`.
4. Commits the versioned plugin file and the `build/` directory on a commit off `main`, and tags that commit as `1.3.2`.
5. Publishes a GitHub release for the tag, with generated release notes and the ZIP attached.

`main` keeps the `__VERSION__` placeholder. The release commit is only reachable from its tag.

Tags are never moved, deleted or force-pushed. Packagist rejects a tag that changes after it is published, so each version is tagged exactly once.

## Prerequisites

Before creating a release:

1. **Ensure `main` branch is ready**
   - All changes merged and reviewed
   - Tests passing on `main` (Playwright tests run automatically on every PR and push)
   - PR preview button tested by reviewers

2. **Check the release branch**
   - The `build-and-release.yml` workflow pushes built assets to the `release` branch on every push to `main`
   - This is separate from tagged releases, which carry their own `build/` directory

## Creating a Release

1. **Decide on version number** following semantic versioning:
   - **Major** (X.0.0): Breaking changes
   - **Minor** (x.Y.0): New features, backwards compatible
   - **Patch** (x.y.Z): Bug fixes, backwards compatible

   Tags have no `v` prefix, for example `1.3.2`. A pre-release such as `1.4.0-beta.1` (alpha, beta or RC) is published as a GitHub pre-release.

2. **Run the Release workflow**
   - Go to [Actions → Release](https://github.com/humanmade/lottie-lite/actions/workflows/release.yml)
   - Click "Run workflow" and enter the version without a leading `v`
   - Or from the command line: `gh workflow run release.yml -f version=1.3.2`

   The workflow builds from `main`, or from the existing tag when it resumes a failed release. Run it from `main` in the form, because the workflow file itself comes from the branch you pick.

3. **Verify the release**
   - Check the release page to confirm the ZIP file is attached
   - Download and inspect the ZIP to ensure:
     - Version in plugin header is correct
     - Build assets are included
     - Development files are excluded

## What Gets Included in the ZIP

The ZIP comes from `npm run plugin-zip`, which uses the default WordPress plugin file list. It includes:
- `lottie-lite.php` (with the version filled in)
- `build/` directory (compiled JavaScript and CSS, images and the dotLottie WASM file)
- `README.md`

Everything else is left out, including `src/`, `tests/`, `node_modules/`, `.github/` and configuration files.

Composer installs from the tag instead. The tag holds the repository at the release commit, including `build/`. Files marked `export-ignore` in `.gitattributes` are left out of Composer's dist archives.

## Versioning Strategy

The plugin uses `__VERSION__` as a placeholder in the main plugin file:

```php
/**
 * Plugin Name: Lottie Lite
 * Version: __VERSION__
 */
```

The release workflow replaces this placeholder on the release commit only. This ensures:
- Single source of truth (the version entered when running the workflow, recorded once in the tag)
- No manual version updates required
- Consistent versioning across releases

## Troubleshooting

**The workflow says the version "is already released"**
- That version already has a tag and a release. Tags are never moved, so pick a new version.

**The workflow failed after it pushed the tag**
- Run it again with the same version. It finds the tag without a release, and publishes the release from the tag's own files.

**The workflow says "A draft release … exists"**
- A run that stopped while publishing can leave a draft release. Check it, then publish it or delete it and run the workflow again. The workflow never deletes a draft itself, because someone may have prepared it by hand.

**The workflow failed before it pushed the tag**
- Nothing was published. Fix the problem on `main` and run it again.

**"Plugin header on main has no Version: __VERSION__ placeholder"**
- The header line in `lottie-lite.php` on `main` must be exactly ` * Version: __VERSION__`.
