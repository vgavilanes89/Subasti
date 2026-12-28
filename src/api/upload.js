import { upload } from '@vercel/blob/client';
import { VIDEO_TYPES } from '../data/video';

// Uploads one (already compressed) image at a time to /api/upload/image,
// which puts it straight into Blob storage. Each file is small enough
// (~100-500KB after client-side compression) to comfortably clear Vercel's
// request-body limit even though it still goes through our own function.
export const uploadImage = async (file) => {
    const res = await fetch('/api/upload/image', {
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file,
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'UPLOAD_FAILED');
    }
    const { url } = await res.json();
    return url;
};

// A listing video goes straight from the browser to Blob storage (see
// api/upload/video.js). `onProgress` gets 0 to 100.
export const uploadVideo = async (file, userId, onProgress) => {
    const { url } = await upload(`videos/${userId}-${Date.now()}.${VIDEO_TYPES[file.type]}`, file, {
        access: 'public',
        contentType: file.type,
        handleUploadUrl: '/api/upload/video',
        onUploadProgress: ({ percentage }) => onProgress?.(Math.round(percentage)),
    });
    return url;
};
