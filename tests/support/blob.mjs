// Stands in for Vercel Blob storage.
export const deleted = [];
export const del = async (urls) => { deleted.push(...[].concat(urls)); };
export const put = async (name) => ({ url: `https://test.blob.vercel-storage.com/${name}` });
