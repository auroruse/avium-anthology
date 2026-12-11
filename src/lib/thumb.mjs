// A face is shown about forty pixels across, and the pictures are three to six hundred: left to the browser, that is a fifteen-fold
// shrink and the faces come out hard-edged (Kirin, 11 December 2026: "make the faces' pixelatedness look smooth"). So each of the
// site's own pictures (/cast/…) has a small copy, made once with a proper filter (scripts/face-thumbs.mjs), and a face is shown from that.
/** The small copy of a picture under /cast/; any other address as it is. */
export const thumb = (src) => (typeof src === 'string' && /^\/cast\/.+\.webp$/.test(src) && !/-s\.webp$/.test(src) && !/\/portrait\.webp$/.test(src) ? src.replace(/\.webp$/, '-s.webp') : src);
