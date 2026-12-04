# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project Overview

Lottie Lite is a WordPress plugin that extends core image blocks (Image, Cover, Media & Text) with support for Lottie animations. The plugin allows overlaying or replacing images with Lottie animations, with responsive breakpoints and interactive triggers.

## Build Commands

```bash
# Build production assets
npm run build

# Development watch mode
npm run start

# Linting
npm run lint:js        # Check JavaScript
npm run lint:css       # Check CSS
npm run lint:js:fix    # Fix JavaScript issues
npm run lint:css:fix   # Fix CSS issues

# Format code
npm run format
```

The build process uses `@wordpress/scripts` to compile JavaScript and CSS from `src/*.js` into the `build/` directory. Three entry points are compiled:
- `src/editor.js` → `build/editor.js` (Block editor interface)
- `src/lottie.js` → `build/lottie.js` (Frontend runtime)
- `src/media-view.js` → `build/media-view.js` (WordPress media library integration)

## Testing

The plugin uses Playwright for end-to-end testing with WordPress Playground.

```bash
# Start WordPress Playground server (local development)
npm run playground:start

# Run e2e tests (in another terminal)
npm run test:e2e

# Run tests in debug mode
npm run test:e2e:debug

# Run tests in watch mode
npm run test:e2e:watch
```

WordPress Playground runs on `http://localhost:9400` with:
- WordPress 7.1 and PHP 8.3 (set by `--wp` and `--php` in `npm run playground:start`; CI passes each matrix version the same way)
- Auto-login as admin/password
- Debug mode enabled

The environment is configured via `blueprint.json` which defines:
- Auto-login credentials
- Theme installation (twentytwentyfive)
- Plugin activation
- Debug constants

Test files are in `tests/e2e/` and use Playwright Test with `@wordpress/e2e-test-utils-playwright`.

### Blueprint Configuration

The `blueprint.json` file defines the WordPress Playground environment:
- `steps`: Array of setup actions (login, install plugins/themes, set config)
- `landingPage`: Default page to load

The WordPress and PHP versions come from the `--wp` and `--php` CLI flags. Do not set `preferredVersions` in `blueprint.json`: it overrides those flags, so every matrix version would run the same WordPress.

Modify the blueprint to change the test environment configuration.

## CI/CD Pipeline

GitHub Actions workflows automate testing, linting, and releases:

### Lint (`.github/workflows/lint.yml`)
- Triggers on push/PR to main, master, or develop branches
- Runs JavaScript and CSS linters
- Ensures code quality and style consistency
- Fails the build if linting issues are found

### Playwright Tests (`.github/workflows/playwright-tests.yml`)
- Triggers on push/PR to main, master, or develop branches
- Builds the plugin and runs Playwright e2e tests
- Uses WordPress Playground CLI on port 9400
- Tests run in a matrix across multiple versions:
  - PHP: 8.3, 8.4
  - WordPress: 6.9, 7.0, 7.1
- Configured via `blueprint.json`, with the versions set by CLI flags (`--php`, `--wp`)
- Checks the running WordPress version against the matrix before the tests run
- Uploads test results and failure artifacts (named per matrix combination)
- Posts test summaries as PR comments

### PR Preview (`.github/workflows/pr-playground-preview.yml`)
- Triggers when PRs are opened or updated
- Replaces `__VERSION__` with "Pull Request #XXX - PR Title" for easy identification
- Builds the plugin with all assets
- Pushes built files to a branch named `pr-{number}-built`
- Generates a Playground blueprint that installs the plugin from GitHub
- Adds an interactive "Try it in Playground" button to PR descriptions
- Allows reviewers to test changes directly in their browser
- No local setup required
- Uses WordPress 6.8 with PHP 8.3

The workflow uses the same approach as the build-and-release workflow, pushing built assets to dedicated PR branches. The Playground blueprint installs the plugin directly from the GitHub branch ZIP. The plugin version in WordPress will show the PR number and title, making it clear which preview is being tested.

### PR Cleanup (`.github/workflows/pr-cleanup.yml`)
- Triggers when PRs are closed (merged or not)
- Automatically deletes the `pr-{number}-built` branch
- Keeps the repository clean by removing temporary preview branches
- No manual intervention required

### Build & Release (`.github/workflows/build-and-release.yml`)
- Triggers on push to main branch
- Builds production assets via `npm run build`
- Merges compiled assets to `release` branch
- The `release` branch contains only production-ready files (excludes src, tests, node_modules)

Files excluded from release builds are defined in `.gitattributes`.

### Release (`.github/workflows/release.yml`)
- Runs by hand from the Actions tab (`workflow_dispatch`) with a version such as `1.3.2`
- Replaces the `__VERSION__` placeholder in `lottie-lite.php` on a commit off `main`, adds `build/`, and tags that commit once
- Never moves, deletes or force-pushes a tag, because Packagist rejects changed tags
- Publishes a GitHub release with generated notes and the plugin ZIP attached

## Release Process

The plugin uses `__VERSION__` as a placeholder in `lottie-lite.php` that gets replaced during releases:

```php
/**
 * Version: __VERSION__
 */
```

To create a new release:

1. Ensure all changes are merged to `main` and its tests pass
2. Run the Release workflow with the version, without a `v` prefix: `gh workflow run release.yml -f version=1.3.2`
3. The release workflow:
   - Replaces `__VERSION__` with `1.3.2` in the plugin file on a release commit off `main`
   - Commits that file and `build/`, and tags the commit `1.3.2`
   - Creates a distributable ZIP file
   - Publishes a GitHub release with the ZIP attached

See `RELEASE.md` for details.

The versioned ZIP file will contain only production files (build artifacts, PHP files) without development files (src, tests, node_modules, etc.).

## Architecture

### Lottie Animation Block

`lottie-lite/animation` is a dynamic block for an animation without an image. Its metadata is `src/animation/block.json`, which wp-scripts copies to `build/animation/block.json`; PHP registers the block from there with `render_animation_block()` as the render callback.

- Attributes: the same `lottie` object as the image blocks (no `overlay`) and `alt`
- Renders an empty `<div class="wp-block-lottie-lite-animation">`; the `render_block` filter adds `data-lottie` and `src/lottie.js` appends the canvas
- The wrapper's `--lottie-lite-aspect-ratio` comes from the smallest breakpoint's attachment metadata, then from the player's `animationSize()` when that is missing
- `alt` renders as `role="img"` with `aria-label`; empty alt renders `aria-hidden="true"`
- `reducedMotionFallback` defaults to `show-first-frame` for this block, because there is no image to fall back to; `hide` hides the block
- Editor code is in `src/animation/` and the shared settings panel is `src/animation/settings.js`

### Lottie-only Media Picker

Lottie pickers pass `LOTTIE_ALLOWED_TYPES` from `src/utils/media.js` as `allowedTypes`. It includes `video/lottie+json`, which no stored file has. The `ajax_query_attachments_args` filter in `lottie-lite.php` sees that type, queries `application/json` and `application/zip`, and keeps attachments whose metadata has `isLottie` or whose file ends in `.lottie`. The marker stays inside `post_mime_type` because any other query arg stops the media modal showing files uploaded in it.

### Three-Part System

1. **Editor (`src/editor.js`)**: Block editor integration using WordPress Hooks API
   - Extends core blocks by filtering `editor.BlockEdit` and `blocks.registerBlockType`
   - Adds `lottie` attribute object to supported blocks (core/image, core/cover, core/media-text)
   - Registers the `lottie-lite/animation` block (`src/animation/`)
   - Provides Inspector Controls panel for configuring animations with breakpoints
   - Uses `@lottiefiles/dotlottie-web` for preview rendering in editor

2. **Frontend Runtime (`src/lottie.js`)**: Client-side animation handler
   - Scans for `[data-lottie]` elements on page load
   - Implements responsive breakpoint switching based on viewport width
   - Uses IntersectionObserver for lazy loading and performance optimization
   - Manages DotLottie player lifecycle (freeze/unfreeze when out of view)
   - Handles user interaction triggers (click, hover) and reduced motion accessibility

3. **Media Library Integration (`src/media-view.js`)**: WordPress media modal enhancements
   - Extends `wp.media.view.Attachment.Library` and `wp.media.view.Attachment.Details`
   - Renders Lottie previews in media grid and detail views
   - Manages DotLottie instance lifecycle in Backbone views

### PHP Backend (`lottie-lite.php`)

- Enqueues scripts and styles via WordPress hooks
- Filters `render_block` to inject `data-lottie` attribute with configuration JSON
- Extends WordPress mime type support for `.lottie` (zip) and `.json` files
- Processes attachment metadata to detect Lottie files and extract dimensions
- Manages conditional script loading (only enqueues when blocks use Lottie)

### Block Attributes Schema

The `lottie` attribute added to supported blocks contains:
```javascript
{
  breakpoints: [
    {
      file: number,      // WordPress attachment ID
      src: string,       // Animation URL
      minWidth: number,  // Viewport width threshold
      width: number,     // Intrinsic width (populated server-side)
      height: number     // Intrinsic height (populated server-side)
    }
  ],
  trigger: '' | 'click' | 'hover',  // Interaction mode
  overlay: boolean,                  // Overlay vs replace image
  loop: boolean,                     // Animation looping
  bounce: boolean,                   // Reverse playback mode
  reducedMotionFallback: 'no-change' | 'show-first-frame' | 'show-last-frame' | 'show-frame' | 'hide'
  reducedMotionFrame: number         // frame shown when reducedMotionFallback is 'show-frame'
  fit?: 'contain' | 'cover'          // Unset: cover for Cover blocks, contain otherwise
}
```

### Responsive Breakpoint System

Breakpoints are sorted by `minWidth` (ascending) and evaluated on viewport resize. The largest breakpoint where `minWidth < window.innerWidth` wins. This allows art direction: different animations at different screen sizes.

### Animation Lifecycle

Frontend runtime (`src/lottie.js`):
1. Parse `data-lottie` JSON from block wrapper
2. Create canvas element, append to image parent
3. Use IntersectionObserver to defer initialization until in-viewport
4. Handle lazy-loaded images (wait for visibility before creating player)
5. Responsive: Listen to window resize, destroy/recreate player when breakpoint changes
6. Accessibility: Check `prefers-reduced-motion` and apply configured fallback

### Cover Block Special Handling

Cover blocks (`core/cover`) require special treatment:
- Default to `layout: { fit: 'cover', align: [0.5, 0.5] }` for DotLottie config; other blocks default to contain. The block's `fit` setting overrides either default
- Don't set `aspectRatio` on canvas (let it fill container)
- Manually set canvas dimensions from getBoundingClientRect
- Apply z-index layering (canvas z-index: 0, inner-container z-index: 1)

### File Type Support

The plugin accepts two Lottie formats:
- `.lottie` files (DotLottie format, ZIP-based)
- `.json` files (original Lottie JSON format)

Detection logic in PHP:
- `.lottie` extension → set `isLottie: true` in attachment metadata
- `.json` files → inspect content for Lottie signature properties (`v`, `w`, `h`, `fr`)

### WordPress Integration Points

- **Block Registration**: `blocks.registerBlockType` filter adds attributes
- **Block Rendering**: `render_block` filter injects configuration
- **Asset Loading**: Scripts/styles registered per block, enqueued conditionally
- **Media Upload**: `upload_mimes`, `mime_types`, `ext2type` filters enable file types
- **Attachment Metadata**: `wp_prepare_attachment_for_js`, `wp_generate_attachment_metadata` filters

## Working with This Codebase

### Adding a New Supported Block

1. Add block name to `SUPPORTED_BLOCKS` array in `src/editor.js`
2. Test that Inspector Controls appear and attributes save correctly
3. Consider if block needs special CSS handling (like Cover block)

### Modifying Animation Behavior

Frontend behavior is in `src/lottie.js`. Key areas:
- Line 5-237: Main initialization loop for all `[data-lottie]` elements
- Line 16-64: Reduced motion accessibility handling
- Line 100-133: IntersectionObserver for lazy loading
- Line 146-228: `setAnimation()` function handles breakpoint switching
- Line 204-219: Interaction trigger handlers (click, hover)

### Changing Editor UI

- `src/editor.js`: `LottieAnimationPanel` higher-order component that adds the panel to the image blocks, and the `lottie` attribute schema
- `src/animation/settings.js`: `LottieSettings`, the controls shared by the image blocks and the animation block (interaction, reduced motion, overlay, fit, loop, bounce, breakpoints)
- `src/animation/edit.js`: the animation block's placeholder, preview, replace button and alternative text

### Version Bumping

Version number is in `lottie-lite.php` header comment (line 5). WordPress uses this for update detection.
