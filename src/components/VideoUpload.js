import React, { useRef, useState } from 'react';
import { uploadVideo } from '../api/upload';
import { prepareVideo } from '../lib/prepareVideo';
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, VIDEO_TYPES } from '../data/video';

const MB = MAX_VIDEO_BYTES / (1024 * 1024);

// The optional video on the Sell form. `onBusy` lets the form wait for an upload.
const VideoUpload = ({ value, userId, loc, onChange, onBusy }) => {
    const en = loc === 'en';
    const inputRef = useRef(null);
    const [progress, setProgress] = useState(null); // null = not uploading
    const [error, setError] = useState('');

    const L = en ? {
        add: 'Add a video',
        hint: `Optional. One video, up to ${MAX_VIDEO_SECONDS} seconds and ${MB} MB. It has sound, so check what can be heard.`,
        uploading: 'Uploading video…',
        remove: 'Remove video',
        VIDEO_TYPE: 'Use an MP4, MOV or WebM video.',
        VIDEO_TOO_BIG: `That video is over ${MB} MB. Record it at 1080p or lower.`,
        VIDEO_TOO_LONG: `That video is longer than ${MAX_VIDEO_SECONDS} seconds. Trim it and try again.`,
        VIDEO_UNREADABLE: 'We couldn\'t read that video. Try saving it as an MP4.',
        failed: 'The video didn\'t upload. Check your connection and try again.',
    } : {
        add: 'Agregar un video',
        hint: `Opcional. Un video de máximo ${MAX_VIDEO_SECONDS} segundos y ${MB} MB. Se oye el sonido, así que revisa lo que se escucha.`,
        uploading: 'Subiendo video…',
        remove: 'Quitar video',
        VIDEO_TYPE: 'Usa un video MP4, MOV o WebM.',
        VIDEO_TOO_BIG: `Ese video pesa más de ${MB} MB. Grábalo en 1080p o menos.`,
        VIDEO_TOO_LONG: `Ese video dura más de ${MAX_VIDEO_SECONDS} segundos. Recórtalo e intenta de nuevo.`,
        VIDEO_UNREADABLE: 'No pudimos leer ese video. Intenta guardarlo como MP4.',
        failed: 'El video no se subió. Revisa tu conexión e intenta de nuevo.',
    };

    const choose = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // so the same file can be chosen again
        if (!file) return;
        setError('');
        setProgress(0);
        onBusy(true);
        try {
            const ready = await prepareVideo(file);
            onChange(await uploadVideo(ready, userId, setProgress));
        } catch (err) {
            setError(L[err.message] || L.failed);
        } finally {
            setProgress(null);
            onBusy(false);
        }
    };

    return (
        <div>
            <p className="text-sm text-gray-500 mb-3">{L.hint}</p>
            <input ref={inputRef} type="file" accept={Object.keys(VIDEO_TYPES).join(',')} className="hidden" onChange={choose} />
            {value ? (
                <div>
                    <video src={value} controls playsInline preload="metadata" className="w-full max-w-sm rounded-lg border bg-black" />
                    <button type="button" onClick={() => onChange('')} className="tap-target mt-2 text-sm font-semibold text-red-600 hover:underline">{L.remove}</button>
                </div>
            ) : (
                <button type="button" disabled={progress !== null} onClick={() => inputRef.current.click()} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-gray-700 hover:border-purple-400 disabled:opacity-60">
                    {progress !== null ? `${L.uploading} ${progress}%` : L.add}
                </button>
            )}
            {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
        </div>
    );
};

export default VideoUpload;
