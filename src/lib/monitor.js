// Reports errors that happen in someone's browser, so a broken page doesn't go
// unnoticed. They go to our own /api/monitor (never straight to a third party),
// at most a few per visit, without anything the visitor typed.
const MAX_PER_VISIT = 5;
let sent = 0;
const recent = new Set();

// Things that say nothing about our code: browser extensions, ad blockers,
// harmless layout notices, and pages that failed to load while offline
// (ChunkErrorBoundary already deals with those by reloading).
const IGNORED = /ResizeObserver loop|Script error|Loading (CSS )?chunk|ChunkLoadError|dynamically imported module|Failed to fetch|NetworkError|Load failed|AbortError|extension:\/\//i;

export function reportBrowserError(error, kind = 'error') {
    try {
        const message = String((error && error.message) || error || '').slice(0, 500);
        if (!message || IGNORED.test(`${error && error.name} ${message}`) || sent >= MAX_PER_VISIT || recent.has(message)) return;
        recent.add(message);
        sent += 1;
        fetch('/api/monitor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({
                name: (error && error.name) || kind,
                message,
                stack: String((error && error.stack) || '').slice(0, 4000),
                page: window.location.pathname,
            }),
        }).catch(() => {});
    } catch {
        // reporting must never cause an error of its own
    }
}

export function startBrowserMonitoring() {
    window.addEventListener('error', (event) => {
        // Failed images and scripts bubble up as plain events with no error.
        if (event.error) reportBrowserError(event.error);
    });
    window.addEventListener('unhandledrejection', (event) => {
        const reason = event.reason;
        reportBrowserError(reason instanceof Error ? reason : new Error(String(reason)), 'unhandledrejection');
    });
}
