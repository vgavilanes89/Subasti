// "?a=b&c=d" from an object, leaving out what is empty. Spaces are written %20,
// not +, because the server reads a + literally.
export const queryString = (params, { skip = ['', '*', 0] } = {}) => Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && !skip.includes(value))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
