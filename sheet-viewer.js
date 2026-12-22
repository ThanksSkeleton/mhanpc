(() => {
  const viewer = document.getElementById('ai-sheet-view');
  const fallback = document.getElementById('ai-sheet-fallback');
  const edit = document.getElementById('ai-sheet-edit');
  const labels = {
    front: 'Front', side: 'Side', back: 'Back', head: 'Head',
    detail_1: 'Detail 1', detail_2: 'Detail 2', detail_3: 'Detail 3',
  };

  function link(label, url, download) {
    const anchor = document.createElement('a');
    anchor.textContent = label;
    anchor.href = url;
    if (download) anchor.download = download;
    else {
      anchor.target = '_blank';
      anchor.rel = 'noopener';
    }
    return anchor;
  }

  window.showAiSheet = student => {
    viewer.replaceChildren();
    viewer.hidden = true;
    fallback.hidden = false;
    const hasSheet = student.ai_portrait && typeof student.justification !== 'string';
    edit.hidden = !hasSheet;
    if (!hasSheet) {
      edit.removeAttribute('href');
      return;
    }
    edit.href = 'sheet-editor.html?character=' + encodeURIComponent(student.slug);
    if (!Object.hasOwn(window.aiSheets, student.slug)) return;
    const sheet = window.aiSheets[student.slug];

    const actions = document.createElement('div');
    actions.className = 'sheet-actions';
    actions.append(
      link('Open full sheet', sheet.source),
      link('Download full sheet', sheet.source, student.ai_portrait),
      link('Download reconstructed PNG', sheet.reconstruction, student.slug + '-reconstructed.png'),
      link('Download sheet JSON', sheet.manifest, student.slug + '-sheet.json'),
    );

    const gallery = document.createElement('div');
    gallery.className = 'sheet-views';
    for (const [key, label] of Object.entries(labels)) {
      const {url, rect} = sheet.crops[key];
      const figure = document.createElement('figure');
      figure.className = 'artwork';
      const caption = document.createElement('figcaption');
      caption.textContent = label;
      const scroller = document.createElement('div');
      scroller.className = 'sheet-scroll';
      scroller.tabIndex = 0;
      scroller.setAttribute('aria-label', label + ' crop at native size');
      const open = link('', url);
      open.dataset.nativeSize = '';
      const image = document.createElement('img');
      image.alt = student.hero + ' · ' + label;
      image.width = rect[2];
      image.height = rect[3];
      image.addEventListener('error', () => {
        if (viewer.contains(image)) {
          viewer.replaceChildren();
          viewer.hidden = true;
          fallback.hidden = false;
        }
      }, {once: true});
      image.src = url;
      open.append(image);
      scroller.append(open);
      figure.append(caption, scroller);
      gallery.append(figure);
    }

    const heading = document.createElement('h2');
    heading.textContent = 'Artwork palette';
    const palette = document.createElement('ul');
    palette.className = 'sheet-palette';
    for (const {label, hex, oklch} of sheet.palette) {
      const item = document.createElement('li');
      const chip = document.createElement('span');
      chip.className = 'sheet-chip';
      chip.style.backgroundColor = hex;
      chip.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      const notation = document.createElement('code');
      notation.textContent = 'oklch(' + oklch.lightness + ' ' + oklch.chroma + ' ' +
        (oklch.hue_degrees ?? 'none') + ')';
      if (label) {
        const name = document.createElement('strong');
        name.textContent = label;
        text.append(name, document.createElement('br'));
      }
      text.append(hex, document.createElement('br'), notation);
      item.append(chip, text);
      palette.append(item);
    }
    viewer.append(actions, gallery, heading, palette);
    fallback.hidden = true;
    viewer.hidden = false;
  };
})();
