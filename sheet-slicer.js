import {contains, makeCanvas, openSheet, views} from './sheet-tools.js';
import {makeArchive} from './sheet-archive.js';
import {defaults} from './sheet-slicer-defaults.js';

const get = name => document.getElementById('slicer-' + name);
const roster = get('roster');
const view = get('view');
const zoom = get('zoom');
const stage = get('stage');
const status = get('status');
const workspace = get('workspace');
const fields = [...get('fields').querySelectorAll('input')];
const exportSlices = get('export');
const keys = Object.keys(views);
const students = window.students.filter(student => Object.hasOwn(defaults, student.slug));
const queue = students.map(({slug}) => slug);
const drafts = Object.fromEntries(queue.map(slug => [slug, readDraft(slug)]));
for (const [index, student] of students.entries()) {
  roster.add(new Option((index + 1) + ' / ' + queue.length + ' · ' + student.hero, student.slug));
}
for (const key of keys) view.add(new Option(views[key], key));

const boxes = {};
let rectangles;
let activeSlug;
let sheet;
let request = 0;
let gesture;
let exporting = false;

function storageKey(slug) {
  return 'sheet-slicer:' + slug + ':' + defaults[slug].source.sha256;
}

function readDraft(slug) {
  const {source, crops} = defaults[slug];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(slug)));
    if (saved && keys.every(key => Array.isArray(saved[key]) &&
        saved[key].length === 4 && contains([0, 0, source.width, source.height], saved[key]))) {
      return saved;
    }
  } catch {
    // The queue still works for the current session if browser storage is unavailable.
  }
  return structuredClone(crops);
}

function saveDraft() {
  try {
    localStorage.setItem(storageKey(activeSlug), JSON.stringify(rectangles));
  } catch {
    // The in-memory draft remains available for export.
  }
}

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

function sheetCoordinates(slug) {
  return {character: slug, source: defaults[slug].source, crops: drafts[slug]};
}

function refresh() {
  const {width, height} = sheet.source;
  for (const key of keys) {
    const [x, y, w, h] = rectangles[key];
    const box = boxes[key];
    box.style.left = (100 * x / width) + '%';
    box.style.top = (100 * y / height) + '%';
    box.style.width = (100 * w / width) + '%';
    box.style.height = (100 * h / height) + '%';
    box.toggleAttribute('data-active', key === view.value);
  }
  fields.forEach((field, index) => { field.value = rectangles[view.value][index]; });
  get('coordinates').textContent = JSON.stringify(sheetCoordinates(activeSlug), null, 2);
}

function resizeStage() {
  stage.style.width = zoom.value === 'fit' ? '100%' : (sheet.source.width * Number(zoom.value)) + 'px';
}

function initializeBoxes() {
  stage.replaceChildren(sheet.canvas);
  keys.forEach(key => {
    const box = document.createElement('div');
    box.className = 'slicer-box';
    box.dataset.crop = key;
    const label = document.createElement('span');
    label.className = 'slicer-box-label';
    label.textContent = views[key];
    box.append(label);
    for (const edge of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']) {
      const handle = document.createElement('span');
      handle.className = 'slicer-handle';
      handle.dataset.edge = edge;
      box.append(handle);
    }
    boxes[key] = box;
    stage.append(box);
  });
  view.value = keys[0];
  resizeStage();
  refresh();
}

async function openRosterSheet(source) {
  const response = await fetch('ai_portraits/' + encodeURIComponent(source.file));
  if (!response.ok) throw new Error('Could not load ' + source.file + '.');
  const opened = await openSheet(new File([await response.blob()], source.file, {type: 'image/png'}));
  if (opened.source.sha256 !== source.sha256) {
    throw new Error(source.file + ' changed after its crop defaults were recorded.');
  }
  return opened;
}

async function load() {
  const slug = roster.value;
  const pending = ++request;
  gesture = undefined;
  get('previous').disabled = roster.selectedIndex === 0;
  get('next').disabled = roster.selectedIndex === queue.length - 1;
  workspace.hidden = true;
  status.textContent = 'Loading PNG…';
  try {
    const next = await openRosterSheet(defaults[slug].source);
    if (pending !== request) return;
    sheet = next;
    activeSlug = slug;
    rectangles = drafts[slug];
    initializeBoxes();
    workspace.hidden = false;
    const {file, width, height} = sheet.source;
    status.textContent = file + ' · ' + width + ' × ' + height;
  } catch (error) {
    if (pending === request) status.textContent = error.message;
  }
}

roster.addEventListener('change', load);
for (const [button, offset] of [['previous', -1], ['next', 1]]) {
  get(button).addEventListener('click', () => {
    roster.selectedIndex += offset;
    load();
  });
}
view.addEventListener('change', refresh);
zoom.addEventListener('change', resizeStage);
for (const field of fields) field.addEventListener('change', () => {
  const rect = fields.map(input => input.valueAsNumber);
  const {width, height} = sheet.source;
  if (!contains([0, 0, width, height], rect)) {
    refresh();
    status.textContent = 'Enter a non-empty crop within the source image.';
    return;
  }
  rectangles[view.value] = rect;
  saveDraft();
  refresh();
});

function point(event) {
  const bounds = stage.getBoundingClientRect();
  return [
    Math.round((event.clientX - bounds.left) * sheet.source.width / bounds.width),
    Math.round((event.clientY - bounds.top) * sheet.source.height / bounds.height),
  ];
}

stage.addEventListener('pointerdown', event => {
  const box = event.target.closest('[data-crop]');
  if (!box || gesture || event.button !== 0) return;
  const key = box.dataset.crop;
  gesture = {key, edge: event.target.dataset.edge, start: point(event), rect: rectangles[key], pointer: event.pointerId};
  view.value = key;
  stage.setPointerCapture(event.pointerId);
  refresh();
  event.preventDefault();
});

function move(event) {
  if (gesture?.pointer !== event.pointerId) return;
  const {key, edge, start, rect} = gesture;
  const [x, y, w, h] = rect;
  const [px, py] = point(event);
  const dx = px - start[0];
  const dy = py - start[1];
  const {width, height} = sheet.source;
  if (!edge) {
    rectangles[key] = [clamp(x + dx, 0, width - w), clamp(y + dy, 0, height - h), w, h];
  } else {
    const left = edge.includes('w') ? clamp(x + dx, 0, x + w - 1) : x;
    const top = edge.includes('n') ? clamp(y + dy, 0, y + h - 1) : y;
    const right = edge.includes('e') ? clamp(x + w + dx, x + 1, width) : x + w;
    const bottom = edge.includes('s') ? clamp(y + h + dy, y + 1, height) : y + h;
    rectangles[key] = [left, top, right - left, bottom - top];
  }
  refresh();
}

stage.addEventListener('pointermove', move);
stage.addEventListener('pointerup', event => {
  if (gesture?.pointer !== event.pointerId) return;
  move(event);
  gesture = undefined;
  saveDraft();
});
stage.addEventListener('lostpointercapture', event => {
  if (gesture?.pointer !== event.pointerId) return;
  gesture = undefined;
  saveDraft();
});

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const batchCoordinates = () => structuredClone({sheets: queue.map(sheetCoordinates)});
const jsonBlob = batch => new Blob([JSON.stringify(batch, null, 2) + '\n'], {type: 'application/json'});
get('json').addEventListener('click', () => download(jsonBlob(batchCoordinates()), 'sheet-coordinates.json'));

exportSlices.addEventListener('click', async () => {
  if (exporting) return;
  const batch = batchCoordinates();
  const files = [['coordinates.json', jsonBlob(batch)]];
  exporting = true;
  exportSlices.disabled = true;
  try {
    for (const [index, {character, source, crops}] of batch.sheets.entries()) {
      status.textContent = 'Slicing ' + (index + 1) + ' of ' + queue.length + ' · ' + source.file;
      const {context} = await openRosterSheet(source);
      const slices = await Promise.all(keys.map(async key => {
        const rect = crops[key];
        const crop = makeCanvas(rect[2], rect[3]);
        crop.getContext('2d').putImageData(context.getImageData(...rect), 0, 0);
        const blob = await new Promise((resolve, reject) => crop.toBlob(value => {
          if (value) resolve(value);
          else reject(new Error('Could not encode ' + character + ' ' + views[key] + '.'));
        }, 'image/png'));
        return [character + '/' + key.replace('_', '-') + '.png', blob];
      }));
      files.push(...slices);
    }
    download(await makeArchive(files), 'sheet-slices.zip');
    status.textContent = 'Downloaded coordinates and slices for ' + queue.length + ' sheets.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    exporting = false;
    exportSlices.disabled = false;
  }
});

load();
