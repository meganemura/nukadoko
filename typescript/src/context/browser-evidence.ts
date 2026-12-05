import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  ConsoleMessage,
  LaunchOptions,
  Page,
  Request as PlaywrightRequest,
  WebError,
} from "playwright";
import type { PageView } from "../record/run-result.js";
import type { ScreenshotEntry } from "../record/types.js";
import { redactString } from "../secrets/redact.js";
import type { SecretSet } from "../secrets/types.js";
import type { HttpLogFailedCollector } from "./http-log-failed.js";
import type { HttpOmittedCollector } from "./http-omitted.js";
import { instrumentApiRequestContext } from "./http-log.js";
import { type PageStamp, stampPageRequests } from "./browser-trace.js";
import type { TraceOrigin } from "./trace-context.js";
import { contextFileName } from "./context-name.js";
import { JUDGED_VIEW_TRACE_GROUP } from "./trace-actions.js";
import { loadPlaywright } from "./load-playwright.js";
import type { PageEventsCollector } from "./page-events.js";
import { subscribePageHttpLogging } from "./page-http-log.js";
import { type ContextPageAtReading, type PageBoundary, subscribePageOrder } from "./page-order.js";
import { secretMasks } from "./secret-masks.js";

// Responsibility: the Playwright side of evidence collection when a step
// calls `ctx.page()` or `pageAs()`: launch the configured browser engine (chromium by
// default), trace each browser context, and capture a screenshot of each at
// the end — kept separate from
// context/create-context.ts so that module isn't also responsible for
// Playwright's specific launch/newContext/tracing/newPage lifecycle and its
// mirrored teardown. `finalize` is never reachable from a step's `run`: only
// create-context.ts's `dispose` (executor-only) calls it, after `run` has
// already returned or thrown.
//
// `finalize` takes no `status` argument — it used to write the same
// screenshot buffer a second time, under a
// second name, whenever `status === "failed"`. That second file carried no
// information `record.status` didn't already carry, and because `finalize`
// only ever runs after `run` has returned or thrown, it could be seconds
// stale relative to the failure it was named for — a real run once measured
// an ~8s gap, leaving `status: "failed"` sitting next to a screenshot that
// showed the target present, and that pairing was read as "state is
// flickering" when it was actually "these two facts are 8 seconds apart and
// nothing said so". One screenshot, always named `final.png`, with its own
// `at` (see `ScreenshotEntry`, src/record/types.ts) is what replaces it:
// the timestamp is the information a second file was standing in for
// without ever stating it.
//
// The context's `request` event does not see `page.request` or
// `context.request`. Those are one APIRequestContext Playwright hangs on
// the browser context, and its calls never emit `request`.
// `instrumentApiRequestContext` (http-log.ts) logs that object in place,
// once, when the context opens, so a step that destructures `page` or
// `context` and calls `.request.post` / `.request.delete` still lands on
// http.jsonl. A later page copies the same reference, so it is already
// covered.
//
// A separate subscription — `subscribePageHttpLogging`
// (page-http-log.ts), wired in below — is what now also appends page-issued
// traffic to http.jsonl itself: document/xhr/fetch responses only, each
// entry marked `via: "page"` so it reads apart
// from `ctx.request()`'s own `via: "request"` entries on the same file.
// Everything else (image/stylesheet/script/...) is tallied into
// `httpOmitted` instead of landing on the file at all, so a step's own
// dropped count is never silent (create-context.ts's own
// `httpOmittedSnapshot`). Kept in its own module rather than folded into
// this one: it owns its own resourceType allowlist and its own start-time
// bookkeeping, neither of which this file's other event subscriptions need.
//
// `console`/`weberror`/`requestfailed` are subscribed the same way, into
// `pageEvents` — a green step can still be sitting on top of a broken
// page, and cucumber-js has no browser context of its own to have ever
// recorded that from. Subscribed on `context`, not
// `page`, for the same "outlives a future page-fixture override" reason
// the http.jsonl subscription is (src/context/page-events.ts's
// own header). `console` is filtered to `msg.type() === "error"` right here
// — a warning is routine SPA noise, not evidence — the other two categories
// have no such filter: every `weberror`/`requestfailed` is worth recording.
//
// `beginStepChunk`/`endStepChunk` replace the former "one trace.zip per
// context" shape: `tracing.start()` below still opens one tracing session
// for this handle's whole lifetime (a chunk needs a started session to
// begin from), but nothing is ever written from it directly any more.
// create-context.ts opens and closes a chunk at each step boundary
// instead, so `evidence.trace` on a step record is that step's own window, not
// the whole scenario's — a step that failed can be opened directly instead
// of scrubbed for out of one long recording (measured directly:
// `tracing.stop()` throws once a chunk has been used at all, so the two
// shapes cannot coexist; the single scenario-long trace is retired, not
// merely supplemented). `startChunk({ title })`'s own
// `title` lands on the trace's `context-options` entry (also measured), so
// each chunk names the step it came from without create-context.ts writing
// that anywhere else.
//
// `LaunchBrowserOptions.browserType` is what lets a
// project pick firefox or webkit instead of chromium: `chromium`/`firefox`/
// `webkit` are three separate namespaces
// Playwright exports, each with its own `launch`, so "which engine" is
// answered by which namespace's `launch` gets called here, not by an option
// passed to it (`LaunchOptions` itself has no such key; see config/
// schema.ts's own `browserType` doc comment). `browserInfo`, read off the
// real `Browser` object right after `launch` resolves
// (`Browser#browserType().name()` / `Browser#version()`), is the measured
// counterpart create-context.ts's `dispose()` hands to `ScenarioRecord.
// browser` — never `options.browserType` itself, since a step can override
// the `page` fixture with a browser this handle never launched, and only
// what actually ran is trustworthy enough to record: a declared browser and
// the one that launched can differ. An engine
// whose binary was never installed (`npx playwright install firefox`/
// `webkit`) fails right here, at `launch` — Playwright's own error, neither
// caught nor reworded, since it already names the missing engine as part of
// the executable path it looked for.
//
// Playwright writes its own files while a step drives the page: trace
// chunks, network logs, resources, and downloads go to the launch's
// `artifactsDir` and `tracesDir` (a video goes to the context's
// `recordVideo.dir`, a HAR to its `recordHar.path`). The `node:fs` patch
// leaves out every write Playwright's server-side code makes, whichever
// code launched the browser (write-origin.ts). The launch still names both
// directories, so `runCommand`'s walk and the scratch comparison can skip
// them too: the config's own when it sets them, otherwise one nukadoko
// creates inside the execution's evidence directory and removes when the
// browser closes. Inside the evidence directory, it is under the run's
// state directory, so retention and `nuka clean` remove what an exit that
// skipped `close` left behind. `outputDirs` names them, and
// create-context.ts leaves them out of the step's files.
//
// One browser, several contexts. `launchBrowser` starts the engine once per
// `ctx`, and `openTracedContext` gives each browser context its own
// instrumentation: the default context `page` belongs to, and one per
// `pageAs(name)` (docs/spec.md "Context API"). Every subscription above is
// per context, because Playwright emits `request`, `console`, and the rest
// on the context that owns the page, and tracing is per context too. Each
// context therefore records into the same collectors, its own trace chunks,
// and its own final screenshot. `as` is the context's name on every entry
// it writes, absent for the default context.
//
// `viewPages` is what `nuka run --step` shows at a pause: a screenshot and
// an ARIA snapshot of each page the context has open, taken while the run
// waits, outside any trace chunk. Both calls leave the page as they found
// it. Playwright's default screenshot hides the caret by setting the
// focused element's style, and leaves `style=""` behind on it, so the
// screenshot asks for `caret: "initial"`. A pause gives no other way in:
// a CDP port would let any local process drive the page the next step
// reads, with the fixtures' sign-in and no authentication.
export type BrowserEngineName = "chromium" | "firefox" | "webkit";

// How long a pause waits for one page's views, all three together. A page
// whose main thread is stuck answers none of them, and `title()` takes no
// timeout of its own: without a deadline the pause would never reach the
// person, though the walk is exactly how they would see that page.
const VIEW_DEADLINE_MS = 5_000;

// Opaque, so a masked secret leaves no trace of its glyphs.
const MASK_COLOR = "#000000";

// `capture` with what is left of `deadline`, or `null` once it passed or
// the capture failed. The capture is raced, not awaited, since a stuck page
// may never settle the promise; a Playwright call that takes a timeout gets
// the same time, so it gives up on its own too.
async function beforeDeadline<T>(deadline: number, capture: (timeoutMs: number) => Promise<T>): Promise<T | null> {
  const left = deadline - Date.now();
  if (left <= 0) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), left);
  });
  try {
    return await Promise.race([capture(left).catch(() => null), expired]);
  } finally {
    clearTimeout(timer);
  }
}

export interface LaunchBrowserOptions {
  /** `config.browserType` (config/schema.ts), naming which of `chromium`/
   * `firefox`/`webkit` to launch. `undefined` behaves exactly like
   * `"chromium"`, the default. */
  browserType?: BrowserEngineName;
  /** What asked for the browser (a step's text, or `ctx.page()` when no step
   * is named), for the one-line error a project without `playwright`
   * installed sees (load-playwright.ts). */
  neededBy: string;
  /** Where the artifacts directory nukadoko creates goes when
   * `config.browser` names none: the execution's evidence directory, which
   * must exist. */
  artifactsParent: string;
  /** `config.browser` (config/schema.ts) as a config author wrote it,
   * passed straight through to the selected engine's own `launch`.
   * `undefined` when a project sets no `browser` at all; passing `undefined`
   * to `launch` is the same as omitting the argument, so Playwright's own
   * default (`headless: true`) applies exactly as it would without nukadoko
   * in between. */
  browser?: LaunchOptions;
}

export interface BrowserHandle {
  /** The engine and version this handle actually launched — read once,
   * from the real `Browser` object, right after `launch` resolved (this
   * file's own header). Never derived from `options.browserType`, which
   * only says what was *asked* for. */
  readonly browserInfo: { readonly type: string; readonly version: string };
  /** The directories Playwright writes its own files to while the browser
   * runs (this file's own header). */
  readonly outputDirs: readonly string[];
  /** Opens one instrumented browser context in this browser. */
  openTracedContext(options: TracedContextOptions): Promise<TracedContextHandle>;
  /** Opens a context with none of the above: no tracing, no logging, no
   * screenshot. For nukadoko's own pages (request-stage.ts), which the
   * step never reaches. */
  openPlainContext(options: BrowserContextOptions): Promise<BrowserContext>;
  /** Closes the browser and removes the output directory nukadoko created
   * for it. Swallows its own failure, the same as
   * `TracedContextHandle.finalize`: a browser already gone is not a reason
   * to lose a record. */
  close(): Promise<void>;
}

export interface TracedContextOptions {
  /** The `pageAs(name)` name, or `undefined` for the default context. Copied
   * onto every page event and http.jsonl entry this context records, and
   * into its file names (context-name.ts's `contextFileName`). */
  as?: string;
  /** Passed straight to `browser.newContext`. The caller merges
   * `config.browserContext`, `baseURL`, and a `pageAs`
   * call's own options into it; this module adds nothing of its own. */
  contextOptions: BrowserContextOptions;
  /** Where the final screenshot is written. Must already exist. */
  evidenceDir: string;
  /** Records console errors, uncaught page errors, and failed requests this
   * context's page(s) produce (this file's own header). */
  pageEvents: PageEventsCollector;
  /** Where this ctx's http.jsonl currently lives. A getter, not a fixed
   * path, for the same reason http-log.ts's own `logPath` is one: create-
   * context.ts's `beginStep` redirects it at each step boundary.
   * page-http-log.ts reads it when a page request starts, so a response
   * that lands after the next boundary still appends to the step that
   * sent the request. */
  logPath: () => string;
  /** Values page-issued http.jsonl entries must redact, and screenshots
   * cover, the same `SecretSet` http-log.ts's own `ctx.request()` wrapper
   * receives. */
  secrets: SecretSet;
  /** Tallies every page-issued request left out of http.jsonl, by
   * `request.resourceType()` (http-omitted.ts). */
  httpOmitted: HttpOmittedCollector;
  /** Tallies every page-issued http.jsonl line whose append failed
   * (http-log-failed.ts). */
  httpLogFailed: HttpLogFailedCollector;
  /** Puts a `traceparent` on the page requests to the system
   * (browser-trace.ts). Absent without a system URL. */
  stamp?: PageStamp;
  /** The step boundary current now, for the order each page received its
   * responses to the system in (page-order.ts). Read only with `stamp`,
   * whose origin is the system's. */
  pageBoundary?: () => PageBoundary;
  /** Every service of the system with a URL, stamped or not, so a page's
   * http.jsonl line names the service that answered it. Empty for a run
   * with no system. */
  serviceOrigins?: readonly TraceOrigin[];
}

export interface TracedContextHandle {
  readonly page: Page;
  /** Opens a new trace chunk (`tracing.startChunk({ title })`); `title`
   * lands on the chunk's own `context-options` entry. Must not be called
   * while a chunk is already open. A failure here is not swallowed: it
   * propagates out of the `ctx.page()`/`pageAs()` call that triggered it,
   * since a chunk that failed to open leaves that caller nothing to
   * continue on. */
  beginStepChunk(title: string): Promise<void>;
  /** Closes the open trace chunk (`tracing.stopChunk({ path })`), writing it
   * to `path`. Swallows its own failure: losing one step's trace chunk must
   * not cost that step's step record. */
  endStepChunk(path: string): Promise<void>;
  /** Waits for every page-issued http.jsonl append this context has kicked
   * off *so far* to settle (page-http-log.ts's `PageHttpLogHandle.flush`). */
  flushPageHttpLog(): Promise<void>;
  /** Opens a reading on every page this context has open, and returns
   * what closes it with what each page had received (page-order.ts);
   * `undefined` without a system. */
  beginPageReading(): { end(): ContextPageAtReading[] } | undefined;
  /** Writes a screenshot and an ARIA snapshot of each page this context
   * has open into `dir` (`page.png` and `page.aria.yml` for the first page,
   * `page-<n>.*` for the others, with the context's name before the
   * extension as `final.png` has it), and returns each page's view with
   * those names under `recordedAs`. A capture that fails, or does not
   * finish within the page's deadline, is `null` in its view, and so is
   * a title: a page that closed, crashed, or froze is no reason to lose
   * the pause. The URL, the title, and the snapshot are redacted with
   * `secrets`, and the screenshot covers what shows one (secret-masks.ts). */
  viewPages(dir: string, recordedAs: string): Promise<PageView[]>;
  /** The first pass of a view of a claim step's judged reading: a
   * screenshot of each open page, named as `viewPages` names it, with when
   * the browser gave it. Screenshots of every page come before any ARIA
   * snapshot, because a screenshot is what a person opens first, and each
   * capture moves it further from the reading. */
  screenshotPages(dir: string, recordedAs: string): Promise<PageShot[]>;
  /** The second pass: an ARIA snapshot of each open page, as `viewPages`
   * takes it, with when the browser gave it. */
  ariaPages(dir: string, recordedAs: string): Promise<PageAria[]>;
  /** Captures the final screenshot as `fileName` in `evidenceDir` and
   * closes the context. Returns the screenshot actually written, at most
   * one (best effort: a screenshot failure here must never mask the step's
   * real outcome, so it is swallowed rather than thrown). It covers what
   * shows a secret, and is not taken when that is not found in time.
   * Whatever chunk is
   * still open is the caller's to have closed via `endStepChunk` first. */
  finalize(fileName: string): Promise<ScreenshotEntry[]>;
}

export async function launchBrowser(options: LaunchBrowserOptions): Promise<BrowserHandle> {
  // Loaded here, not at module load: `playwright` is an optional peer
  // (load-playwright.ts), and a project that never builds a browser fixture
  // never reaches this line.
  const playwright = await loadPlaywright(options.neededBy);
  const engine = playwright[options.browserType ?? "chromium"];
  const created =
    options.browser?.artifactsDir === undefined ? await mkdtemp(path.join(options.artifactsParent, "playwright-artifacts-")) : undefined;
  const artifactsDir = options.browser?.artifactsDir ?? (created as string);
  const tracesDir = options.browser?.tracesDir ?? artifactsDir;
  // Retried: on Windows a file the browser process has just closed can
  // still refuse removal for a moment.
  const removeCreated = async (): Promise<void> => {
    if (created !== undefined) await rm(created, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  };
  let browser: Browser;
  try {
    browser = await engine.launch({ ...options.browser, artifactsDir, tracesDir });
  } catch (error) {
    await removeCreated();
    throw error;
  }
  return {
    browserInfo: { type: browser.browserType().name(), version: browser.version() },
    outputDirs: [...new Set([artifactsDir, tracesDir])],
    openTracedContext: (contextOptions) => openTracedContext(browser, contextOptions),
    openPlainContext: (contextOptions) => browser.newContext(contextOptions),
    async close(): Promise<void> {
      try {
        await browser.close();
      } catch {
        // See the interface's own doc comment above.
      }
      await removeCreated();
    },
  };
}

async function openTracedContext(browser: Browser, options: TracedContextOptions): Promise<TracedContextHandle> {
  const { as } = options;
  const context: BrowserContext = await browser.newContext(options.contextOptions);
  // `tracing.start` and `newPage` can throw after the context exists (an
  // invalid viewport is rejected by `newPage`, not by `newContext`). Close
  // the context before the error propagates, or it stays open in a browser
  // that later contexts of this scenario share.
  try {
    if (options.stamp !== undefined) {
      // A page the step opens itself is stamped from its first request:
      // `newPage` returns once the page's session is attached, where the
      // context's `page` event alone would race the step's first
      // navigation.
      const stamping = stampPageRequests(context, browser.browserType().name(), options.stamp);
      const newPage = context.newPage.bind(context);
      context.newPage = async (): Promise<Page> => {
        const page = await newPage();
        await stamping.attach(page);
        return page;
      };
    }
    // `page.request` / `context.request` do not emit the context's
    // `request` event (this file's own header). One call covers every page, because
    // they share this object.
    instrumentApiRequestContext(
      context.request,
      options.logPath,
      options.secrets,
      options.httpLogFailed,
      as,
      options.contextOptions.baseURL,
      options.contextOptions.extraHTTPHeaders,
    );
    context.on("console", (msg) => {
      if (msg.type() !== "error") {
        return;
      }
      const location = msg.location();
      options.pageEvents.recordConsoleError({
        text: msg.text(),
        location: {
          url: location.url,
          lineNumber: location.lineNumber,
          columnNumber: location.columnNumber,
        },
        ...(as !== undefined ? { as } : {}),
      });
    });
    context.on("weberror", (webError) => {
      // Playwright hands back the thrown value itself when it is not an
      // Error, so a thrown string has no name and its text is the message.
      const thrown: unknown = webError.error();
      const error = thrown instanceof Error ? thrown : undefined;
      options.pageEvents.recordPageError({
        ...(error !== undefined && error.name !== "" ? { name: error.name } : {}),
        message: error === undefined ? String(thrown) : error.message,
        ...(as !== undefined ? { as } : {}),
      });
    });
    context.on("requestfailed", (request) => {
      const failure = request.failure();
      options.pageEvents.recordFailedRequest({
        method: request.method(),
        url: request.url(),
        ...(failure ? { failure: failure.errorText } : {}),
        ...(as !== undefined ? { as } : {}),
      });
    });
    // A second, separate subscription (this file's own header) — appends
    // page-issued document/xhr/fetch traffic to http.jsonl itself, and tallies
    // everything else into `httpOmitted` instead.
    const pageHttpLog = subscribePageHttpLogging(
      context,
      options.logPath,
      options.secrets,
      options.httpOmitted,
      options.httpLogFailed,
      as,
      options.serviceOrigins ?? [],
    );
    const pageOrder =
      options.stamp === undefined || options.pageBoundary === undefined ? undefined : subscribePageOrder(context, options.stamp.origins, options.pageBoundary);
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    const capture = pageCaptures(as, options.secrets);

    return {
      page,
      async beginStepChunk(title: string): Promise<void> {
        // Not swallowed: see the interface's own doc comment above.
        await context.tracing.startChunk({ title });
      },
      async endStepChunk(filePath: string): Promise<void> {
        try {
          await context.tracing.stopChunk({ path: filePath });
        } catch {
          // See the interface's own doc comment above.
        }
      },
      async flushPageHttpLog(): Promise<void> {
        await pageHttpLog.flush();
      },
      beginPageReading: () => pageOrder?.begin(),
      async viewPages(dir: string, recordedAs: string): Promise<PageView[]> {
        const views: PageView[] = [];
        for (const [index, open] of context.pages().entries()) {
          const deadline = Date.now() + VIEW_DEADLINE_MS;
          const shot = await capture.screenshot(open, index, dir, recordedAs, deadline);
          const aria = await capture.aria(open, index, dir, recordedAs, deadline);
          const title = await capture.title(open, deadline);
          views.push({ as: as ?? null, page: index + 1, url: capture.url(open), title, screenshot: shot?.file ?? null, aria: aria?.file ?? null });
        }
        return views;
      },
      screenshotPages: (dir: string, recordedAs: string): Promise<PageShot[]> =>
        inViewGroup(context, async () => {
          const shots: PageShot[] = [];
          for (const [index, open] of context.pages().entries()) {
            const deadline = Date.now() + VIEW_DEADLINE_MS;
            const shot = await capture.screenshot(open, index, dir, recordedAs, deadline);
            const title = await capture.title(open, deadline);
            shots.push({ index, url: capture.url(open), title, screenshot: shot });
          }
          return shots;
        }),
      ariaPages: (dir: string, recordedAs: string): Promise<PageAria[]> =>
        inViewGroup(context, async () => {
          const trees: PageAria[] = [];
          for (const [index, open] of context.pages().entries()) {
            trees.push({ index, url: capture.url(open), aria: await capture.aria(open, index, dir, recordedAs, Date.now() + VIEW_DEADLINE_MS) });
          }
          return trees;
        }),
      async finalize(fileName: string): Promise<ScreenshotEntry[]> {
        const screenshots: ScreenshotEntry[] = [];
        try {
          const masks = await beforeDeadline(Date.now() + VIEW_DEADLINE_MS, () => secretMasks(page, options.secrets));
          if (masks === null) throw new Error("the parts of the page that show a secret were not found in time");
          const buffer = await page.screenshot({ mask: masks, maskColor: MASK_COLOR });
          // Taken right when the screenshot itself resolved (this file's own
          // header), not after the write below, which measures disk I/O
          // rather than the moment the page was captured.
          const at = new Date().toISOString();
          await writeFile(path.join(options.evidenceDir, fileName), buffer);
          screenshots.push({ file: fileName, at, ...(as !== undefined ? { as } : {}) });
        } catch {
          // The page may already be closed or otherwise unusable after a
          // failed run; losing a screenshot is not a reason to also lose the
          // step record.
        }
        // A step can close (or crash) the context before throwing, so this
        // can fail on a context already gone. That is not a reason to lose
        // the step record either.
        try {
          await context.close();
        } catch {
          // See comment above.
        }
        return screenshots;
      },
    };
  } catch (error) {
    try {
      await context.close();
    } catch {
      // A close that itself fails must not replace the error that aborted
      // the setup. The caller needs the reason `tracing.start` or `newPage`
      // failed.
    }
    throw error;
  }
}

/** One capture a view wrote, and when the browser gave it (epoch ms), so a
 * reader can tell how far it is from the moment it stands beside. */
export interface CapturedFile {
  readonly file: string;
  readonly at: number;
}

/** One page's screenshot, in the first pass of a view of the judged
 * reading (`screenshotPages`). `index` counts the context's pages from 0. */
export interface PageShot {
  readonly index: number;
  readonly url: string;
  readonly title: string | null;
  readonly screenshot: CapturedFile | null;
}

/** One page's ARIA snapshot, in the second pass (`ariaPages`). */
export interface PageAria {
  readonly index: number;
  readonly url: string;
  readonly aria: CapturedFile | null;
}

// The captures a view takes of one page, shared by a pause's view and the
// view of a claim step's judged reading, so both name, mask, and redact
// their files the same way: `page.png` and `page.aria.yml` for the first
// page, `page-<n>.*` for the others, with the context's name before the
// extension as `final.png` has it. A capture that fails or does not finish
// before `deadline` is `null`: a page that closed, crashed, or froze is
// no reason to lose the rest of the view.
function pageCaptures(as: string | undefined, secrets: SecretSet) {
  const redacted = (text: string): string => redactString(text, secrets);
  const stem = (index: number): string => contextFileName(index === 0 ? "page" : `page-${index + 1}`, as);
  const written = async (dir: string, recordedAs: string, name: string, data: string | Buffer, at: number): Promise<CapturedFile | null> =>
    writeFile(path.join(dir, name), data).then(
      () => ({ file: path.posix.join(recordedAs, name), at }),
      () => null,
    );
  return {
    url: (open: Page): string => redacted(open.url()),
    async title(open: Page, deadline: number): Promise<string | null> {
      const title = await beforeDeadline(deadline, () => open.title());
      return title === null ? null : redacted(title);
    },
    // Taken as a buffer and written only once it arrived in time, so a
    // capture that finishes after the view moved on writes nothing. No
    // screenshot rather than one that shows a secret: masks that were not
    // found in time give none.
    async screenshot(open: Page, index: number, dir: string, recordedAs: string, deadline: number): Promise<CapturedFile | null> {
      const masks = await beforeDeadline(deadline, () => secretMasks(open, secrets));
      if (masks === null) return null;
      const shot = await beforeDeadline(deadline, (timeout) => open.screenshot({ caret: "initial", timeout, mask: masks, maskColor: MASK_COLOR }));
      // When the browser gave the image, not after the write, which
      // measures the disk rather than the page.
      const at = Date.now();
      return shot === null ? null : written(dir, recordedAs, `${stem(index)}.png`, shot, at);
    },
    // The snapshot holds what fields hold, passwords included, so a
    // loaded secret a step typed is redacted like in any record.
    async aria(open: Page, index: number, dir: string, recordedAs: string, deadline: number): Promise<CapturedFile | null> {
      const tree = await beforeDeadline(deadline, (timeout) => open.ariaSnapshot({ mode: "ai", timeout }));
      const at = Date.now();
      return tree === null ? null : written(dir, recordedAs, `${stem(index)}.aria.yml`, redacted(tree.endsWith("\n") ? tree : `${tree}\n`), at);
    },
  };
}

// The view runs inside the step's trace chunk, so its calls go in a group
// of their own: the trace viewer shows them under that name, and the step
// record's `actions` leave the group out (trace-actions.ts), since they are
// nukadoko's calls, not the step's.
// A group that cannot open (a context already closed) costs the grouping,
// never the view: the captures fail on their own if the context is gone.
async function inViewGroup<T>(context: BrowserContext, take: () => Promise<T>): Promise<T> {
  const opened = await context.tracing.group(JUDGED_VIEW_TRACE_GROUP).then(
    () => true,
    () => false,
  );
  try {
    return await take();
  } finally {
    if (opened) await context.tracing.groupEnd().catch(() => undefined);
  }
}
