# Performance checks

Run `pnpm test:perf` with Playwright Chromium installed. For repeated measurements use `pnpm test:perf --repeat-each=3`. Run on an idle host. The suite builds the React fixture in production mode and uses one worker, a 1280 × 900 viewport and the browser's real clock.

- **Streaming** sends 500 synthetic single-token deltas over five seconds after the initial Markdown renderer loads. The test verifies 25 rendered paragraphs, their text, and incremental DOM changes on at least 90% of sampled frames. The input rate must round to 100 tokens/s and animation frame cadence must round to at least 60 fps. At least 295 frame samples are required.
- **Frame budget** measures elapsed time from the animation callback to a queued message task after the rendering step. Every sample must be below 16.6 ms. The report includes the 95th percentile and maximum. This estimates browser main-thread work and queueing delay. It does not measure GPU presentation time.
- **Virtualization** checks the mounted article count against the actual visible row bounds at six scroll positions in a 500-message conversation. At most eight extra rows may be mounted in total.
- **Session retention** loads 40 sessions and performs 80 switches. Each session contains 20 messages with 4 KiB of ASCII text each. The test checks the identities and contents of the five most recent sessions and verifies eviction, cache hits and cold reloads. The 400 KiB bound covers retained message text. Session metadata and the overall JavaScript heap are outside that measurement.
