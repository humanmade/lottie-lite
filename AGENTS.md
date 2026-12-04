# AGENTS.md

Instructions for coding agents working on Lottie Lite. `CLAUDE.md` has the architecture and commands.

## Show the animation working with video

This plugin is about motion, so a screenshot rarely proves a change works. One frame can't show that an animation plays, loops, bounces, reacts to a click or hover, switches at a breakpoint, or stays still under reduced motion. When you show that a change works, record a video. Use a screenshot only for something that doesn't move, such as a settings panel or the layout of a still frame.

Record any change that affects playback: triggers, loop and bounce, breakpoints, fit and placement, reduced motion, lazy loading, and the editor previews.

### Recording

Playwright records a video of each test when `LOTTIE_VIDEO` is set:

```bash
LOTTIE_VIDEO=1 npx wp-scripts test-playwright --reporter=list tests/e2e/interactions.spec.js
```

Each test's video is saved as `test-results/<test name>/video.webm`. Keep the run to the tests that show the change, so the videos are short.

For a walkthrough that no test covers, write a short Playwright script that opens a browser context with `recordVideo: { dir, size }`, does the steps, and closes the context to save the file.

Tips for a useful recording:

- Wait for the player to load (`element.lottie.isLoaded`) and let the animation run at least one full loop before the test ends.
- For a trigger, show the state before and after the click or hover.
- For a breakpoint, resize the viewport across the breakpoint while recording.
- For reduced motion, record one run with `page.emulateMedia( { reducedMotion: 'reduce' } )` and one without.

### Sharing

Attach the videos to the pull request description. GitHub accepts `.webm`, `.mp4` and `.mov` up to 10 MB. Convert or trim with `ffmpeg` if a file is too large, for example `ffmpeg -i video.webm -vf scale=960:-2 video.mp4`. Say in one line what each video shows.

## Test against the right WordPress versions

CI runs the e2e suite on every WordPress and PHP version in the matrix in `.github/workflows/playwright-tests.yml`. `blueprint.json` must not set `preferredVersions`, because a version there overrides the `--wp` and `--php` flags. To test a version locally, pass the same flags as CI:

```bash
npx @wp-playground/cli server --blueprint=blueprint.json --wp=6.9 --php=8.3 --port=9400 --auto-mount
```

Check which version is running before you trust a result. The RSS feed shows it in its generator tag: `curl -sL -b /dev/null 'http://127.0.0.1:9400/?feed=rss2' | grep generator`.
