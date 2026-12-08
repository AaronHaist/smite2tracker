/**
 * Prepares a ban-screen screenshot for the text reader, in the window itself:
 * grayscale, light text on dark turned into dark text on light, a contrast
 * stretch and a 2x upscale for small captures. Returns a PNG data URL.
 */
export async function prepareShot(source) {
  const img = await loadImage(source);
  const long = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = long < 1800 ? 2 : long > 3000 ? 3000 / long : 1;
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const gray = new Uint8ClampedArray(w * h);
  let sum = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    // Max channel keeps coloured UI text (gold, teal names) as bright as white text.
    const v = Math.max(px[i], px[i + 1], px[i + 2]);
    gray[j] = v;
    sum += v;
  }
  const dark = sum / gray.length < 128;
  // Contrast stretch between the 5th and 95th percentile.
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  const pick = (q) => {
    let n = 0;
    for (let v = 0; v < 256; v++) {
      n += hist[v];
      if (n >= gray.length * q) return v;
    }
    return 255;
  };
  const lo = pick(0.05);
  const hi = Math.max(lo + 1, pick(0.995));
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    let v = ((gray[j] - lo) * 255) / (hi - lo);
    v = Math.max(0, Math.min(255, v));
    if (dark) v = 255 - v;
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return { image: canvas.toDataURL("image/png"), width: w, height: h };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The image did not load."));
    img.src = src;
  });
}
