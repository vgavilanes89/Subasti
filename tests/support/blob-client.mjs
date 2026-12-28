// Stands in for Vercel Blob's permission hand-out: runs the app's own checks and
// returns what it would have allowed.
export const handleUpload = async ({ body, onBeforeGenerateToken }) => ({
  type: body.type,
  allowed: await onBeforeGenerateToken(body.payload.pathname),
});
