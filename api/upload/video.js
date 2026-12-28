import { handleUpload } from '@vercel/blob/client';
import { getActiveUserId } from '../_lib/session.js';
import { getSql } from '../_lib/db.js';
import { countHit } from '../_lib/dbRateLimit.js';
import { MAX_VIDEO_BYTES, VIDEO_TYPES } from '../../src/data/video.js';

// Videos are too big to pass through a function, so the browser sends them
// straight to Blob storage. This only hands out a short-lived permission for one
// file, and storage itself holds it to the size and type allowed here.
const UPLOADS_PER_HOUR = 10;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userId = await getActiveUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  // Only the request for a permission: there is no upload-finished callback.
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  if (body.type !== 'blob.generate-client-token') {
    return res.status(400).json({ error: 'INVALID_REQUEST' });
  }
  if ((await countHit(getSql(), `video-upload:${userId}`, 3600)) > UPLOADS_PER_HOUR) {
    return res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
  }

  const ownFile = new RegExp(`^videos/${userId}-\\d+\\.(${Object.values(VIDEO_TYPES).join('|')})$`);
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!ownFile.test(pathname)) throw new Error('INVALID_PATH');
        return {
          allowedContentTypes: Object.keys(VIDEO_TYPES),
          maximumSizeInBytes: MAX_VIDEO_BYTES,
          addRandomSuffix: true,
        };
      },
    });
    return res.status(200).json(result);
  } catch (err) {
    if (err.message === 'INVALID_PATH') return res.status(400).json({ error: 'INVALID_REQUEST' });
    console.error('Video upload permission failed:', err.message);
    return res.status(500).json({ error: 'UPLOAD_FAILED' });
  }
}
