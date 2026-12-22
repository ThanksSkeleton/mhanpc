export const views = {
  front: 'Front', side: 'Side', back: 'Back', head: 'Head',
  detail_1: 'Detail 1', detail_2: 'Detail 2', detail_3: 'Detail 3',
};

export function contains(outer, inner) {
  const [ox, oy, ow, oh] = outer;
  const [x, y, w, h] = inner;
  return inner.every(Number.isSafeInteger) && w > 0 && h > 0 &&
    x >= ox && y >= oy && x + w <= ox + ow && y + h <= oy + oh;
}

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function openSheet(file) {
  const bytes = await file.arrayBuffer();
  const header = new DataView(bytes);
  if (header.byteLength < 33 || header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(12) !== 0x49484452) {
    throw new Error('Choose a PNG reference sheet.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = makeCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const sha256 = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return {file, canvas, context, source: {file: file.name, width: bitmap.width, height: bitmap.height, sha256}};
  } finally {
    bitmap.close();
  }
}

function toOklch(rgb) {
  const [r, g, b] = rgb.map(byte => {
    const value = byte / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const yellowBlue = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const chroma = Math.hypot(a, yellowBlue);
  const hue = (Math.atan2(yellowBlue, a) * 180 / Math.PI + 360) % 360;
  return {lightness, chroma, hue_degrees: chroma < 0.025 ? null : hue};
}

export function paletteSamples(rectangles, selections) {
  if (!Array.isArray(selections) || !selections.length) {
    throw new Error('Provide a JSON array with at least one named sample.');
  }
  return selections.map((selection, index) => {
    const {label, crop, x, y} = selection || {};
    if (typeof label !== 'string' || !label.trim() || !Object.hasOwn(views, crop) ||
        !Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
      throw new Error(`Sample ${index + 1} needs a label, a named crop, and integer x and y coordinates.`);
    }
    const rect = [x - 1, y - 1, 3, 3];
    if (!rectangles[crop] || !contains(rectangles[crop], rect)) {
      throw new Error(`${label.trim()} at (${x}, ${y}) needs its entire 3 × 3 patch inside the ${views[crop].toLowerCase()} crop.`);
    }
    return {label: label.trim(), crop, rect};
  });
}

function buildPalette(context, samples) {
  const groups = new Map();
  for (const {label, crop, rect} of samples) {
    if (!groups.has(label)) groups.set(label, {sum: [0, 0, 0], samples: []});
    const group = groups.get(label);
    const {data} = context.getImageData(...rect);
    for (let offset = 0; offset < data.length; offset += 4) {
      if (data[offset + 3] !== 255) {
        throw new Error(`${label} has a sample containing transparent pixels. Choose a patch on opaque artwork.`);
      }
      group.sum[0] += data[offset];
      group.sum[1] += data[offset + 1];
      group.sum[2] += data[offset + 2];
    }
    group.samples.push({crop, rect});
  }
  return [...groups].map(([label, group]) => {
    const rgb = group.sum.map(channel => Math.round(channel / (9 * group.samples.length)));
    const {lightness, chroma, hue_degrees} = toOklch(rgb);
    return {
      label,
      hex: '#' + rgb.map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase(),
      oklch: {
        lightness: Number(lightness.toFixed(5)), chroma: Number(chroma.toFixed(5)),
        hue_degrees: hue_degrees === null ? null : Number(hue_degrees.toFixed(2)) % 360,
      },
      samples: group.samples,
    };
  });
}

export function prepareRevision(sheet, character, rectangles, selections) {
  const {source, context} = sheet;
  const bounds = [0, 0, source.width, source.height];
  const crops = {};
  for (const [name, label] of Object.entries(views)) {
    const rect = rectangles[name];
    if (!rect || !contains(bounds, rect)) throw new Error(`Set a valid ${label.toLowerCase()} crop.`);
    crops[name] = {file: `${name.replace('_', '-')}.png`, rect};
  }
  const palette = buildPalette(context, paletteSamples(rectangles, selections));
  const {width, height} = source;
  const reconstruction = {file: 'reconstructed.png', width, height, background: '#FEFEFE'};
  const reconstructed = makeCanvas(width, height);
  const output = reconstructed.getContext('2d');
  output.fillStyle = reconstruction.background;
  output.fillRect(0, 0, width, height);
  const images = new Map();
  for (const {file, rect} of Object.values(crops)) {
    const [x, y, w, h] = rect;
    const pixels = context.getImageData(x, y, w, h);
    const crop = makeCanvas(w, h);
    crop.getContext('2d').putImageData(pixels, 0, 0);
    output.putImageData(pixels, x, y);
    images.set(file, crop);
  }
  images.set(reconstruction.file, reconstructed);
  return {manifest: {version: 3, character, source, crops, palette, reconstruction}, images};
}

function encodePng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Unable to encode PNG.')), 'image/png');
  });
}

export async function revisionFiles(sheet, revision) {
  const manifest = new Blob([JSON.stringify(revision.manifest, null, 2) + '\n'], {type: 'application/json'});
  const files = [['manifest.json', manifest], ['source.png', sheet.file]];
  for (const [name, canvas] of revision.images) files.push([name, await encodePng(canvas)]);
  return files;
}
