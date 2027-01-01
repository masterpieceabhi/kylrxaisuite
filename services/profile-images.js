/**
 * Profile pictures and banners. Stored as a small image in Firestore (no image library or bucket is set up yet).
 *
 *   The browser resizes and re-encodes the picture first (a canvas strips location and camera data).
 *   The server checks what it really is (the first bytes, not the file name), its size, and that it is JPEG, PNG or WebP.
 *
 *   person photo     256 x 256 (square), kind 'photo'
 *   person banner    1200 x 400, kind 'banner'
 *   company banner   1200 x 400 and logo 256 x 256, owners with org.settings
 *   self-employed    the same two, for the business, by its owner
 */
const MAX_BYTES = 400 * 1024;
const KINDS = ['photo', 'banner', 'logo'];

function sniff(buf) {
    if (!buf || buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

/** Takes a data URL from the browser. Returns { ok, mime, dataUrl } or { ok: false, error }. */
function checkImage(dataUrl, kind) {
    if (!KINDS.includes(kind)) return { ok: false, error: 'Unknown picture type' };
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) return { ok: false, error: 'Send a JPEG, PNG or WebP picture' };
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length === 0 || buf.length > MAX_BYTES) return { ok: false, error: 'The picture is too large. Use one under 400 KB.' };
    const real = sniff(buf);
    if (!real || real !== m[1]) return { ok: false, error: 'That file is not a real JPEG, PNG or WebP picture' };
    return { ok: true, mime: real, dataUrl: `data:${real};base64,${m[2]}` };
}

/** Document id for a picture: the owner's scope and id, then the kind. */
const docId = (scope, id, kind) => `${scope}_${String(id)}_${kind}`;

module.exports = { checkImage, sniff, docId, MAX_BYTES, KINDS };
