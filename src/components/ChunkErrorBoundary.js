import React from 'react';
import { reportBrowserError } from '../lib/monitor';

// Pages load on demand. After a new version goes live, a tab that was opened
// before it still points at files that no longer exist, so a page fails to
// load. Reload once to pick up the new version; if it still fails (offline,
// say), say so instead of showing a blank page.
const KEY = 'subasti_chunk_reload_at';

const isLoadFailure = (error) => /Loading (CSS )?chunk|ChunkLoadError|dynamically imported module|Unexpected token '<'/i.test(`${error && error.name} ${error && error.message}`);

export default class ChunkErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error) {
        if (!isLoadFailure(error)) {
            reportBrowserError(error, 'render');
            return;
        }
        try {
            const last = Number(window.sessionStorage.getItem(KEY) || 0);
            if (Date.now() - last > 60 * 1000) {
                window.sessionStorage.setItem(KEY, String(Date.now()));
                window.location.reload();
            }
        } catch {
            // storage unavailable: show the message below instead of looping
        }
    }

    render() {
        if (!this.state.error) return this.props.children;
        const en = this.props.loc === 'en';
        return (
            <div className="py-16 text-center">
                <h2 className="text-xl font-bold text-gray-800 mb-2">
                    {en ? 'This page could not be loaded' : 'No se pudo cargar esta página'}
                </h2>
                <p className="text-gray-600 mb-4">
                    {en ? 'Check your connection and try again.' : 'Revisa tu conexión e intenta de nuevo.'}
                </p>
                <button type="button" onClick={() => window.location.reload()} className="bg-purple-600 text-white px-5 py-2 rounded-lg font-semibold hover:bg-purple-700">
                    {en ? 'Reload' : 'Recargar'}
                </button>
            </div>
        );
    }
}
