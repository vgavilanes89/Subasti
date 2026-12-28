// Phones write where a video was filmed into the file (MP4 and MOV). Listing
// videos are public, so those parts are blanked before upload: each metadata box
// becomes an empty "free" box of the same size, so nothing else in the file moves.
const PRIVATE = new Set(['udta', 'meta', 'uuid']);
const CONTAINERS = new Set(['moov', 'trak', 'mdia']);

const typeAt = (bytes, at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

// Blanks in place. False if this doesn't read as an MP4/MOV file.
export function stripVideoMetadata(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let hasMovie = false;

    const walk = (from, to) => {
        let at = from;
        while (at + 8 <= to) {
            let size = view.getUint32(at);
            let header = 8;
            if (size === 1) {
                if (at + 16 > to) return false;
                size = view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12);
                header = 16;
            } else if (size === 0) {
                size = to - at; // runs to the end
            }
            if (size < header || at + size > to) return false;

            const type = typeAt(bytes, at + 4);
            if (type === 'moov') hasMovie = true;
            if (PRIVATE.has(type)) {
                bytes.set([0x66, 0x72, 0x65, 0x65], at + 4); // "free"
                bytes.fill(0, at + header, at + size);
            } else if (CONTAINERS.has(type)) {
                if (!walk(at + header, at + size)) return false;
            }
            at += size;
        }
        return true;
    };

    return walk(0, bytes.length) && hasMovie;
}
