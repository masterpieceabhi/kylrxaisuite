/**
 * Prepares a picture in the browser before upload: a centred crop to the size asked for, re-encoded as JPEG.
 * Re-encoding drops location and camera data, and the server checks the result (services/profile-images.js).
 * Returns a data URL under the server's 400 KB limit, or throws an Error with a plain message.
 */
async function loadPicture(file) {
  try {
    const bmp = await createImageBitmap(file);
    return { width: bmp.width, height: bmp.height, source: bmp };
  } catch (e) { /* fall through to the image element */ }
  const img = await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be read. Save it as a JPG or PNG and try again (iPhone photos are HEIC by default: export or share them as JPG).')); };
    im.src = url;
  });
  return { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, source: img };
}

export async function prepareImage(file, width, height) {
  if (!file) throw new Error('Choose a picture first');
  if (file.size > 15 * 1024 * 1024) throw new Error('That picture is too large. Choose one under 15 MB.');
  // Two ways to read the picture: a bitmap decoder first, then the image element as a fallback.
  const img = await loadPicture(file);
  const scale = Math.max(width / img.width, height / img.height);
  const sw = width / scale, sh = height / scale;
  const sx = (img.width - sw) / 2, sy = (img.height - sh) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img.source, sx, sy, sw, sh, 0, 0, width, height);
  for (const q of [0.85, 0.75, 0.65, 0.5]) {
    const dataUrl = canvas.toDataURL('image/jpeg', q);
    const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
    if (bytes <= 400 * 1024) return dataUrl;
  }
  throw new Error('That picture is still too large after shrinking. Choose a simpler picture.');
}
