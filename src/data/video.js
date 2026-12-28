// Limits for the optional listing video, shared by the Sell form and the server.
export const MAX_VIDEO_SECONDS = 20;
// Enough for 20 seconds of 1080p from a phone. Storage enforces it.
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
