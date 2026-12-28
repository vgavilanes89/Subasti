-- A short video for a listing (optional). Only the address is kept here; the file
-- itself lives in Blob storage with the photos.
ALTER TABLE items ADD COLUMN IF NOT EXISTS video_url TEXT;
