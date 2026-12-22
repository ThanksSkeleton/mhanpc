import {contains, openSheet, paletteSamples, prepareRevision, revisionFiles, views} from './sheet-tools.js';
import {makeArchive} from './sheet-archive.js';

const byId = id => document.getElementById(id);
const character = byId('sheet-character');
const input = byId('sheet-file');
const drop = byId('sheet-drop');
const sourceLink = byId('current-sheet');
const status = byId('editor-status');
const view = byId('mark-view');
const fields = ['x', 'y', 'width', 'height'].map(name => byId('mark-' + name));
const save = byId('save-mark');
const sourceCanvas = byId('sheet-source');
const context = sourceCanvas.getContext('2d');
const marks = byId('marks');
const preview = byId('revision-preview');
const exportButton = byId('download-revision');
const imageLink = byId('download-reconstructed');
const sampleInput = byId('palette-selections');
const prompt = byId('luna-prompt');
const copyPrompt = byId('copy-luna-prompt');

const characters = new Map(window.students.filter(student => student.ai_portrait)
  .map(student => [student.slug, student]));
for (const [slug, student] of characters) character.add(new Option(student.hero, slug));
for (const [key, label] of Object.entries(views)) view.add(new Option(label, key));

let sheet;
let rectangles = {};
let samples = [];
let revision;
let importNumber = 0;
let drag;

function invalidate() {
  revision = undefined;
  exportButton.disabled = true;
  preview.hidden = true;
  if (imageLink.href) URL.revokeObjectURL(imageLink.href);
  imageLink.removeAttribute('href');
  imageLink.hidden = true;
}

function updateSourceLink() {
  const student = characters.get(character.value);
  sourceLink.hidden = !student;
  if (student) sourceLink.href = 'ai_portraits/' + encodeURIComponent(student.ai_portrait);
  else sourceLink.removeAttribute('href');
}
character.addEventListener('change', () => {
  invalidate();
  updateSourceLink();
});

async function importFile(file) {
  if (!file) return;
  const request = ++importNumber;
  sheet = undefined;
  drag = undefined;
  invalidate();
  byId('sheet-workspace').hidden = true;
  status.textContent = 'Reading ' + file.name + '…';
  try {
    const opened = await openSheet(file);
    if (request !== importNumber) return;
    sheet = opened;
    rectangles = {};
    samples = [];
    sampleInput.value = '';
    view.value = 'front';
    sourceCanvas.width = sheet.source.width;
    sourceCanvas.height = sheet.source.height;
    selectMark();
    refreshMarks();
    refreshPrompt();
    byId('sheet-workspace').hidden = false;
    status.textContent = file.name + ' · ' + sheet.source.width + ' × ' + sheet.source.height + '. Mark the seven crops on this revision.';
  } catch (error) {
    if (request === importNumber) status.textContent = error.message;
  }
}

input.addEventListener('change', () => {
  importFile(input.files[0]);
  input.value = '';
});
drop.addEventListener('dragover', event => event.preventDefault());
drop.addEventListener('drop', event => {
  event.preventDefault();
  importFile(event.dataTransfer.files[0]);
});

function setFields(rect = []) {
  fields.forEach((field, index) => { field.value = rect[index] ?? ''; });
}

function fieldRect() {
  return fields.map(field => field.valueAsNumber);
}

function drawOverlay(pending) {
  if (!sheet) return;
  context.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
  context.drawImage(sheet.canvas, 0, 0);
  context.lineWidth = 2;
  for (const [key, rect] of Object.entries(rectangles)) {
    context.strokeStyle = key === view.value ? '#087344' : '#376bc0';
    context.strokeRect(...rect);
  }
  context.strokeStyle = '#b14600';
  for (const sample of samples) context.strokeRect(...sample.rect);
  if (pending?.every(Number.isSafeInteger)) {
    context.strokeStyle = '#087344';
    context.setLineDash([6, 4]);
    context.strokeRect(...pending);
    context.setLineDash([]);
  }
}

function selectMark() {
  setFields(rectangles[view.value]);
  drawOverlay();
}

view.addEventListener('change', selectMark);
for (const field of fields) field.addEventListener('input', () => drawOverlay(fieldRect()));

function refreshMarks() {
  marks.replaceChildren();
  const list = document.createElement('ul');
  for (const [key, label] of Object.entries(views)) {
    const item = document.createElement('li');
    item.textContent = label + ' · ' + (rectangles[key]?.join(', ') ?? 'Awaiting coordinates');
    list.append(item);
  }
  for (const {label, crop, rect} of samples) {
    const item = document.createElement('li');
    item.textContent = label + ' · ' + views[crop] + ' · center (' + (rect[0] + 1) + ', ' + (rect[1] + 1) + ')';
    list.append(item);
  }
  marks.append(list);
}

function saveMark() {
  const rect = fieldRect();
  const key = view.value;
  if (!contains([0, 0, sheet.source.width, sheet.source.height], rect)) {
    status.textContent = 'Enter a non-empty crop within the sheet.';
    return;
  }
  rectangles[key] = rect;
  const count = samples.length;
  samples = samples.filter(sample => sample.crop !== key || contains(rect, sample.rect));
  status.textContent = views[key] + ' crop saved.' +
    (count !== samples.length ? ' Update the sample JSON for the adjusted crop.' : '');
  const next = Object.keys(views).find(name => !rectangles[name]);
  if (next) {
    view.value = next;
    selectMark();
  }
  invalidate();
  refreshMarks();
  refreshPrompt();
  drawOverlay();
}

save.addEventListener('click', saveMark);

function refreshPrompt() {
  copyPrompt.disabled = Object.keys(views).some(key => !rectangles[key]);
  if (copyPrompt.disabled) {
    prompt.value = 'Save all seven crops to generate the instructions.';
    return;
  }
  const {file, width, height} = sheet.source;
  prompt.value = [
    `Use vision to inspect the attached full sheet ${file} (${width} × ${height} source pixels).`,
    'Select representative opaque 3 × 3 patches on the character artwork. Label the material or feature, for example Suit or Emblem Detail. Use the same label for multiple patches of one swatch. Keep distinct materials separate even when their colors are similar.',
    'Pick flat interior pixels away from edges, glare, deep shadows, backgrounds, and the printed palette. Keep each complete 3 × 3 patch inside its named crop. Coordinates are integer patch centers measured from the top left of the original image.',
    'The approved crop rectangles are [x, y, width, height] in source pixels:',
    JSON.stringify(rectangles, null, 2),
    'Return a JSON array only. Each entry has the form {"label":"Suit","crop":"front","x":120,"y":240}. The editor reads and averages the actual pixels.',
  ].join('\n\n');
}

copyPrompt.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(prompt.value);
    status.textContent = 'Luna instructions copied.';
  } catch {
    prompt.select();
    status.textContent = 'The Luna instructions are selected and ready to copy.';
  }
});

function readSelections() {
  try {
    return JSON.parse(sampleInput.value);
  } catch {
    throw new Error('Paste the JSON sample array from Luna.');
  }
}

function showSamples(selections) {
  samples = paletteSamples(rectangles, selections);
  refreshMarks();
  drawOverlay();
}

sampleInput.addEventListener('input', () => {
  samples = [];
  invalidate();
  refreshMarks();
  drawOverlay();
});

byId('apply-samples').addEventListener('click', () => {
  try {
    showSamples(readSelections());
    status.textContent = `${samples.length} palette samples marked for review.`;
  } catch (error) {
    status.textContent = error.message;
  }
});

function point(event) {
  const bounds = sourceCanvas.getBoundingClientRect();
  const x = Math.round((event.clientX - bounds.left) * sourceCanvas.width / bounds.width);
  const y = Math.round((event.clientY - bounds.top) * sourceCanvas.height / bounds.height);
  return [Math.max(0, Math.min(sourceCanvas.width, x)), Math.max(0, Math.min(sourceCanvas.height, y))];
}

sourceCanvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag) return;
  sourceCanvas.setPointerCapture(event.pointerId);
  drag = {id: event.pointerId, origin: point(event)};
});
function showDrag(event) {
  if (event.pointerId !== drag?.id) return;
  const [x, y] = point(event);
  const [startX, startY] = drag.origin;
  const rect = [Math.min(x, startX), Math.min(y, startY), Math.abs(x - startX), Math.abs(y - startY)];
  setFields(rect);
  drawOverlay(rect);
}
sourceCanvas.addEventListener('pointermove', showDrag);
sourceCanvas.addEventListener('pointerup', event => {
  if (event.pointerId !== drag?.id) return;
  showDrag(event);
  drag = undefined;
  if (fields[2].valueAsNumber > 0 && fields[3].valueAsNumber > 0) {
    status.textContent = 'Review the coordinates and choose Set crop.';
  }
});
sourceCanvas.addEventListener('lostpointercapture', event => {
  if (event.pointerId === drag?.id) drag = undefined;
});

function showPreview(candidate) {
  const colors = byId('preview-palette');
  colors.replaceChildren();
  for (const {label, hex, oklch} of candidate.manifest.palette) {
    const item = document.createElement('li');
    const chip = document.createElement('span');
    chip.className = 'sheet-chip';
    chip.style.backgroundColor = hex;
    chip.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = label;
    text.append(name, document.createElement('br'), hex + (oklch.hue_degrees === null ? ' · neutral' : ' · ' + oklch.hue_degrees + '°'));
    item.append(chip, text);
    colors.append(item);
  }
  const crops = byId('preview-crops');
  crops.replaceChildren();
  for (const [key, {file}] of Object.entries(candidate.manifest.crops)) {
    const figure = document.createElement('figure');
    const scroller = document.createElement('div');
    const caption = document.createElement('figcaption');
    caption.textContent = views[key];
    scroller.className = 'sheet-scroll';
    scroller.tabIndex = 0;
    scroller.setAttribute('aria-label', views[key] + ' crop');
    scroller.append(candidate.images.get(file));
    figure.append(caption, scroller);
    crops.append(figure);
  }
  const reconstructed = candidate.images.get(candidate.manifest.reconstruction.file);
  byId('preview-image').replaceChildren(reconstructed);
  reconstructed.toBlob(blob => {
    if (revision !== candidate || !blob) return;
    imageLink.href = URL.createObjectURL(blob);
    imageLink.download = candidate.manifest.character + '-reconstructed.png';
    imageLink.hidden = false;
  }, 'image/png');
  preview.hidden = false;
}

byId('preview-sheet').addEventListener('click', () => {
  invalidate();
  try {
    if (!characters.has(character.value)) throw new Error('Choose a character before previewing.');
    const selections = readSelections();
    showSamples(selections);
    revision = prepareRevision(sheet, character.value, rectangles, selections);
    showPreview(revision);
    exportButton.disabled = false;
    status.textContent = 'Revision ready to review and export.';
  } catch (error) {
    status.textContent = error.message;
  }
});

exportButton.addEventListener('click', async () => {
  const exporting = revision;
  exportButton.disabled = true;
  try {
    const archive = await makeArchive(await revisionFiles(sheet, exporting));
    if (revision !== exporting) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(archive);
    link.download = exporting.manifest.character + '-' + exporting.manifest.source.sha256.slice(0, 12) + '.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    status.textContent = 'Revision ZIP downloaded.';
  } catch (error) {
    if (revision === exporting) status.textContent = error.message;
  } finally {
    if (revision === exporting) exportButton.disabled = false;
  }
});

const selected = new URLSearchParams(location.search).get('character');
if (characters.has(selected)) {
  character.value = selected;
  updateSourceLink();
}
