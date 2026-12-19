const students = window.students;
const list = document.getElementById('students');
const base = document.querySelector('base').href;
const mode = document.body.dataset.mode;
const gm = mode === 'gm';
const section = document.body.dataset.section;
const placeholder = 'portraits/placeholder.svg';

function artwork(student, artworkMode) {
  if (artworkMode === 'ai') {
    return student.ai_portrait ? 'ai_portraits/' + student.ai_portrait : placeholder;
  }
  return student.portrait ? 'portraits/' + student.portrait : placeholder;
}

function displayArtwork(student, artworkMode, id) {
  const image = document.getElementById(id);
  const link = document.getElementById(id + '-link');
  const fallback = new URL(placeholder, base).href;
  const src = new URL(artwork(student, artworkMode), base).href;
  image.alt = student.hero + (artworkMode === 'ai' ? ' AI reference sheet' : ' portrait');
  image.onerror = () => {
    if (image.src !== fallback) {
      image.src = fallback;
      link.href = fallback;
    }
  };
  image.src = src;
  link.href = src;
  return image;
}
const radios = [];
const bySlug = new Map(students.map(student => [student.slug, student]));

function select(student) {
  history.pushState(null, '', new URL(section + student.slug + '.html', base));
  show(student);
}

function updateMetadata(student, portrait) {
  const restricted = typeof student.justification === 'string';
  const gallery = !gm && isGalleryUrl();
  document.title = gallery ? 'Masks MHA NPC Gallery' : (student.hero || student.playbook) + ' | MHA NPCs';
  const description = gallery ? 'Browse the Masks MHA NPC Gallery.' :
    restricted ? student.justification :
    `${[student.real, student.playbook].filter(Boolean).join(' · ')}\nQuirks: ${student.power}` +
    (gm && student.worst && student.best ? `\n${student.worst} → ${student.best}` : '');
  document.querySelector('meta[name="description"]').content = description;
  document.querySelector('meta[property="og:title"]').content = document.title;
  document.querySelector('meta[property="og:description"]').content = description;
  document.querySelector('meta[property="og:url"]').content = new URL(location.pathname, base).href;
  document.querySelector('meta[name="twitter:card"]').content = restricted ? 'summary' : 'summary_large_image';
  for (const [property, value] of [['og:image', portrait?.src], ['og:image:alt', portrait?.alt]]) {
    let tag = document.querySelector(`meta[property="${property}"]`);
    if (restricted) {
      tag?.remove();
    } else {
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('property', property);
        document.head.append(tag);
      }
      tag.content = value;
    }
  }
}

function show(student) {
  const restricted = typeof student.justification === 'string';
  const justification = document.getElementById('justification');
  document.getElementById('character-details').hidden = restricted;
  justification.hidden = !restricted;
  justification.textContent = restricted ? student.justification : '';
  radios[students.indexOf(student)].checked = true;
  if (restricted) {
    updateMetadata(student);
    return;
  }
  const portrait = displayArtwork(student, mode === 'ai' ? 'ai' : 'original', 'portrait');
  if (gm) displayArtwork(student, 'ai', 'ai-portrait');
  const hero = document.getElementById('hero');
  hero.textContent = student.hero;
  if (student.alternate) {
    const alternate = document.createElement('i');
    alternate.textContent = student.alternate;
    hero.append(' [', alternate, ']');
  }
  const quirks = document.getElementById('quirks');
  quirks.replaceChildren();
  for (const quirk of student.quirks || []) {
    const line = document.createElement('p');
    const name = document.createElement('b');
    name.textContent = quirk.name + ':';
    line.append(name, ' ' + (quirk.description || ''));
    quirks.append(line);
  }
  document.getElementById('real-name').textContent = student.real || '';
  document.getElementById('real-name-row').hidden = !student.real;
  document.getElementById('playbook').textContent = student.playbook;
  const associated = document.getElementById('associated');
  const associatedLinks = document.getElementById('associated-links');
  associatedLinks.replaceChildren();
  const related = (student.associated || []).map(slug => bySlug.get(slug)).filter(Boolean);
  associated.hidden = related.length === 0;
  for (const character of related) {
    const link = document.createElement('a');
    link.href = new URL(section + character.slug + '.html', base).href;
    link.textContent = character.hero;
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      select(character);
    });
    associatedLinks.append(link, document.createElement('br'));
  }
  if (gm) {
    document.getElementById('worst').textContent = student.worst || '';
    document.getElementById('best').textContent = student.best || '';
    document.getElementById('quotes').hidden = !(student.worst && student.best);
  }

  updateMetadata(student, portrait);
}

const tierLabels = {
  3: 'Solid as PC -OR- NPC',
  2: 'Ok as PC',
  1: 'Difficult as PC',
  0: 'Not Allowed',
};
let currentCategory;
let currentRating;
students.forEach((student, index) => {
  const category = student.category || 'students';
  if (category !== currentCategory) {
    const heading = document.createElement('h2');
    heading.textContent = category === 'other' ? 'Other NPCs' : 'Students';
    list.append(heading);
    currentCategory = category;
    currentRating = undefined;
  }
  if (category === 'students' && student.rating !== currentRating) {
    const heading = document.createElement('h3');
    heading.className = student.rating === 0 ? 'tier-heading restricted' : 'tier-heading';
    heading.textContent = tierLabels[student.rating];
    list.append(heading);
    currentRating = student.rating;
  }
  const label = document.createElement('label');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'student';
  radio.value = String(index);
  radio.addEventListener('change', () => select(student));
  radios.push(radio);

  const name = document.createElement('b');
  name.textContent = student.hero || student.playbook;
  const playbook = document.createElement('i');
  playbook.textContent = student.playbook;

  if (student.justification) {
    label.className = 'restricted';
    label.append(radio, ' - ', name);
  } else {
    label.append(radio, ' - ', name, ' - ', playbook);
  }
  list.append(label, document.createElement('br'));
});

function studentFromUrl() {
  const slug = location.pathname.match(/\/students\/([^/]+)\.html$/)?.[1];
  return students.find(student => student.slug === slug) || students[0];
}

function isGalleryUrl() {
  return !/\/students\/[^/]+\.html$/.test(location.pathname);
}

window.addEventListener('popstate', () => show(studentFromUrl()));
show(studentFromUrl());
