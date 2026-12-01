import React, { useEffect, useRef, useState } from 'react';
import { itemUrl, shareMessage, shareTargets, INSTAGRAM_URL } from '../data/shareLinks';

const copyText = async (text, field) => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // No clipboard permission: copy from the visible box the old way.
        field?.select();
        try { return document.execCommand('copy'); } catch { return false; }
    }
};

const ShareDialog = ({ item, loc, onClose }) => {
    const url = itemUrl(window.location.origin, item.id);
    const [status, setStatus] = useState(''); // '' | 'copied' | 'instagram' | 'failed'
    const closeRef = useRef(null);
    const fieldRef = useRef(null);

    useEffect(() => {
        const opener = document.activeElement;
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
            if (opener?.isConnected) opener.focus();
        };
    }, [onClose]);

    const L = loc === 'en' ? {
        title: 'Share this item',
        close: 'Close',
        copy: 'Copy link',
        copied: 'Link copied.',
        failed: 'Could not copy. Select the link above and copy it.',
        instagram: 'Link copied. Instagram does not let websites fill in a post, so paste it into a message or story.',
        openInstagram: 'Open Instagram',
        more: 'More apps…',
        linkLabel: 'Link to this item',
    } : {
        title: 'Compartir este artículo',
        close: 'Cerrar',
        copy: 'Copiar enlace',
        copied: 'Enlace copiado.',
        failed: 'No se pudo copiar. Selecciona el enlace de arriba y cópialo.',
        instagram: 'Enlace copiado. Instagram no permite que un sitio web llene una publicación: pégalo en un mensaje o historia.',
        openInstagram: 'Abrir Instagram',
        more: 'Más aplicaciones…',
        linkLabel: 'Enlace a este artículo',
    };

    const copy = async (then) => {
        setStatus(await copyText(url, fieldRef.current) ? then : 'failed');
    };

    // The phone's own share list, which has every app installed on it.
    const shareNative = async () => {
        try {
            await navigator.share({ title: item.title, text: shareMessage(item.title, loc), url });
            onClose();
        } catch {
            // Closed without choosing: leave this window open.
        }
    };

    return (
        <div className="share-overlay" onClick={onClose}>
            <div className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={(e) => e.stopPropagation()}>
                <div className="share-header">
                    <h3 id="share-title" className="text-lg font-bold text-gray-800">{L.title}</h3>
                    <button ref={closeRef} type="button" onClick={onClose} className="share-close" aria-label={L.close}>×</button>
                </div>
                <p className="text-sm text-gray-600 mb-3 break-words">{item.title}</p>

                <div className="share-options">
                    {shareTargets({ url, title: item.title, loc }).map((t) => (
                        <a key={t.id} className="share-option" href={t.href} {...(t.web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                            {t.label}
                        </a>
                    ))}
                    <button type="button" className="share-option" onClick={() => copy('instagram')}>Instagram</button>
                    {typeof navigator.share === 'function' && (
                        <button type="button" className="share-option" onClick={shareNative}>{L.more}</button>
                    )}
                </div>

                <div className="share-link-row">
                    <input ref={fieldRef} className="share-link" readOnly value={url} aria-label={L.linkLabel} onFocus={(e) => e.target.select()} />
                    <button type="button" className="share-copy" onClick={() => copy('copied')}>{L.copy}</button>
                </div>

                <p className="share-status" role="status">
                    {status === 'copied' && L.copied}
                    {status === 'failed' && L.failed}
                    {status === 'instagram' && (
                        <>
                            {L.instagram}{' '}
                            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="text-purple-600 font-semibold underline">{L.openInstagram}</a>
                        </>
                    )}
                </p>
            </div>
        </div>
    );
};

export default ShareDialog;
