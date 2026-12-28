// Checks a chosen video against the limits and blanks its location data.
// Resolves to the file to upload, or throws one of the codes in VIDEO_ERRORS.
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, VIDEO_TYPES } from '../data/video';
import { stripVideoMetadata } from './videoMetadata';

const LOAD_TIMEOUT_MS = 15000;

const durationOf = (file) => new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (settle, value) => {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        settle(value);
    };
    const timer = setTimeout(() => done(reject, new Error('VIDEO_UNREADABLE')), LOAD_TIMEOUT_MS);
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(resolve, video.duration);
    video.onerror = () => done(reject, new Error('VIDEO_UNREADABLE'));
    video.src = url;
});

export async function prepareVideo(file) {
    if (!VIDEO_TYPES[file.type]) throw new Error('VIDEO_TYPE');
    if (file.size > MAX_VIDEO_BYTES) throw new Error('VIDEO_TOO_BIG');
    const seconds = await durationOf(file);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('VIDEO_UNREADABLE');
    // A "20 second" recording often runs a few frames over.
    if (seconds > MAX_VIDEO_SECONDS + 0.5) throw new Error('VIDEO_TOO_LONG');
    if (file.type === 'video/webm') return file;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!stripVideoMetadata(bytes)) throw new Error('VIDEO_UNREADABLE');
    return new File([bytes], file.name, { type: file.type });
}
