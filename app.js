const students = window.students;
const list = document.getElementById('students');
const base = document.querySelector('base').href;
const gm = location.pathname.includes('/gm/');
const section = gm ? 'gm/students/' : 'X1/students/';
const radios = [];
const bySlug = new Map(students.map(student => [student.slug, student]));

function select(student) {
  history.pushState(null, '', new URL(section + student.slug + '.html', base));
  show(student);
}

function show(student, updateMetadata = true) {
  const portrait = document.getElementById('portrait');
  portrait.src = new URL('portraits/' + student.portrait, base).href;
  portrait.alt = student.hero + ' portrait';
  const hero = document.getElementById('hero');
  hero.textContent = student.hero;
  if (student.alternate) {
    const alternate = document.createElement('i');
    alternate.textContent = student.alternate;
    hero.append(' [', alternate, ']');
  }
  document.getElementById('power').textContent = student.power;
  document.getElementById('real-name').textContent = student.real;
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

  if (updateMetadata) {
    document.title = student.hero + ' | MHA NPCs';
    const description = `${student.real} · ${student.playbook}\nPower: ${student.power}` +
      (gm && student.worst && student.best ? `\n${student.worst} → ${student.best}` : '');
    document.querySelector('meta[name="description"]').content = description;
    document.querySelector('meta[property="og:title"]').content = document.title;
    document.querySelector('meta[property="og:description"]').content = description;
    document.querySelector('meta[property="og:url"]').content = new URL(section + student.slug + '.html', base).href;
    const imageMeta = document.querySelector('meta[property="og:image"]');
    if (imageMeta) imageMeta.content = portrait.src;
    const imageAltMeta = document.querySelector('meta[property="og:image:alt"]');
    if (imageAltMeta) imageAltMeta.content = portrait.alt;
  }
  radios[students.indexOf(student)].checked = true;
}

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
    if (currentRating !== undefined) {
      const divider = document.createElement('hr');
      divider.style.width = '8rem';
      divider.style.marginLeft = '0';
      list.append(divider);
    }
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
  name.textContent = student.hero;
  const playbook = document.createElement('i');
  playbook.textContent = student.playbook;

  label.append(radio, ' - ', name, ' - ', playbook);
  list.append(label, document.createElement('br'));
});

function studentFromUrl() {
  const slug = location.pathname.match(/\/students\/([^/]+)\.html$/)?.[1];
  return students.find(student => student.slug === slug) || students[0];
}

function isGalleryUrl() {
  const root = new URL('.', base).pathname;
  return location.pathname === root || location.pathname === root + 'X1/';
}

window.addEventListener('popstate', () => show(studentFromUrl(), !isGalleryUrl()));
show(studentFromUrl(), !isGalleryUrl());
