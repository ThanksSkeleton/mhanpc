"""Generate static browser pages and mode-specific Discord previews."""

import json
from hashlib import sha256
from html import escape
from pathlib import Path
from urllib.parse import quote

from ai_sheets import accepted_revision

ROOT = Path(__file__).parent
BASE_URL = "https://thanksskeleton.github.io/mhanpc/"
RECORDS = json.loads((ROOT / "students.json").read_text(encoding="utf-8"))


def gallery_record(record):
    """Project typed source data to the existing gallery contract.

    The old power field is generated, never authored. Premade choices and
    draft NPCs are not yet exposed in the gallery.
    """
    projected = {key: value for key, value in record.items() if key != "premade"}
    if "quirks" in record:
        projected["power"] = " + ".join(quirk["name"] for quirk in record["quirks"])
    return projected


STUDENTS = [gallery_record(record) for record in RECORDS if not record.get("draft")]
PLACEHOLDER = "portraits/placeholder.svg"


def versioned_asset(path):
    """Use a new URL whenever the referenced file's contents change."""
    digest = sha256((ROOT / path).read_bytes()).hexdigest()[:12]
    return f"{path}?v={digest}"


def artwork(student, mode):
    field, directory = ("ai_portrait", "ai_portraits/") if mode == "ai" else ("portrait", "portraits/")
    filename = student.get(field)
    path = directory + filename if filename else PLACEHOLDER
    return path if (ROOT / path).is_file() else PLACEHOLDER


def preview_artwork(student, mode):
    # GM shows both artworks in the browser; its embed uses the original.
    return artwork(student, "ai" if mode == "ai" else "original")


def page(student, url, relative_base, mode="original", section="X1/students/", gallery=False):
    gm = mode == "gm"
    has_ai = mode in ("ai", "gm")
    data_script = "gm/students.js" if gm else "students.js"
    restricted = "justification" in student
    name = student.get("hero") or student["playbook"]
    title = "Masks MHA NPC Gallery" if gallery else f"{name} | MHA NPCs"
    subtitle = " · ".join(filter(None, (student.get("real"), student.get("playbook"))))
    powers = f"Quirks: {student['power']}" if student.get("power") else ""
    description = (
        "Browse the Masks MHA NPC Gallery."
        if gallery else student["justification"] if restricted
        else "\n".join(filter(None, (subtitle, powers))) or name
    )
    if gm and not gallery and student.get('worst') and student.get('best'):
        description += f"\n{student['worst']} → {student['best']}"
    image = BASE_URL + quote(preview_artwork(student, mode), safe="/")
    image_alt = student.get("hero", "") + (" AI reference sheet" if mode == "ai" else " portrait")
    attr = lambda value: escape(value, quote=True)
    quotes = (
        '<p id="quotes"><span id="worst" style="color: red"></span> ===&gt; '
        '<span id="best" style="color: blue"></span></p>'
        if gm else ""
    )
    image_tags = "" if restricted else (
        f'  <meta property="og:image" content="{attr(image)}">\n'
        f'  <meta property="og:image:alt" content="{attr(image_alt)}">\n'
    )
    related = [next((item for item in STUDENTS if item['slug'] == slug), None)
               for slug in student.get('associated', [])]
    related_links = ''.join(
        f'<a href="{section}{attr(item["slug"])}.html">{escape(item["hero"])}</a><br>'
        for item in related if item
    )
    associated_hidden = '' if related_links else ' hidden'
    quirk_lines = "".join(
        f'<p><b>{escape(quirk["name"])}:</b> {escape(quirk.get("description") or "")}</p>'
        for quirk in student.get("quirks", [])
    )

    def figure(image_id, artwork_mode, caption=""):
        src = artwork(student, artwork_mode)
        alt = student.get("hero", "") + (" AI reference sheet" if artwork_mode == "ai" else " portrait")
        style = "reference-sheet" if artwork_mode == "ai" else "original-portrait"
        label = f"<figcaption>{caption}</figcaption>" if caption else ""
        href_attr = "" if restricted else f' href="{attr(quote(src, safe="/"))}"'
        src_attr = "" if restricted else f' src="{attr(quote(src, safe="/"))}"'
        return (f'<figure class="artwork {style}">'
                f'<a id="{image_id}-link"{href_attr} target="_blank" rel="noopener">'
                f'<img id="{image_id}"{src_attr} alt="{attr(alt)}"></a>'
                f'{label}</figure>')

    if has_ai:
        ai_figure = figure("ai-portrait" if gm else "portrait", "ai", "AI reference sheet" if gm else "")
        sheet_slot = (f'<div class="sheet-slot"><div id="ai-sheet-fallback">{ai_figure}</div>'
                      '<section id="ai-sheet-view" aria-label="AI sheet views" hidden></section>'
                      '<a id="ai-sheet-edit" hidden>Edit AI sheet</a></div>')
        sheet_style = f'  <link rel="stylesheet" href="{versioned_asset("sheet.css")}">\n'
        sheet_scripts = ''.join(f'  <script src="{versioned_asset(script)}"></script>\n'
                                for script in ('ai-sheets.js', 'sheet-viewer.js'))
        profile_start = '      <div id="character-profile">\n'
        profile_end = '      </div>\n'
        real_name_label = '<span class="real-name-label">Name: </span>'
    else:
        sheet_style = sheet_scripts = ''
        profile_start = profile_end = ''
        real_name_label = 'Name: '
    if mode == "ai":
        figures = sheet_slot
    else:
        portrait = figure("portrait", "original", "Non-AI artwork" if gm else "")
        figures = f'<div class="original-artworks">{portrait}<div id="visual-aids"></div></div>'
        if gm:
            figures += sheet_slot
    select_link = (
        '      <a class="hero-navigation-link" href="ai/character-select.html">Character Select</a>\n'
        if mode == "ai" else ""
    )

    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <base href="{relative_base}">
  <title>{escape(title)}</title>
  <meta name="description" content="{attr(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="{attr(url)}">
  <meta property="og:title" content="{attr(title)}">
  <meta property="og:description" content="{attr(description)}">
{image_tags.rstrip()}
  <meta name="twitter:card" content="{'summary' if restricted else 'summary_large_image'}">
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="{versioned_asset('artwork.css')}">
{sheet_style}</head>
<body data-mode="{mode}" data-section="{section}">
  <main class="browser">
    <div class="sidebar">
{select_link}      <form id="students"></form>
    </div>
    <div class="character">
      <p id="justification" class="restricted"{'' if restricted else ' hidden'}>{escape(student.get("justification", ""))}</p>
      <div id="character-details"{' hidden' if restricted else ''}>
      <div class="artworks{' dual' if gm else ''}">{figures}</div>
{profile_start}      <h1 id="hero"></h1>
      <div id="quirks" class="quirks">{quirk_lines}</div>
      <p id="real-name-row"{'' if student.get('real') else ' hidden'}>{real_name_label}<span id="real-name"></span></p>
      <p id="playbook-row"{'' if student.get('playbook') else ' hidden'}><i id="playbook"></i></p>
{('      ' + quotes) if quotes else ''}
      <section id="associated"{associated_hidden}><h2>Associated Characters</h2><div id="associated-links">{related_links}</div></section>
{profile_end}      </div>
    </div>
  </main>
  <dialog id="artwork-lightbox" aria-label="Enlarged artwork">
    <form method="dialog">
      <button type="submit" aria-label="Close enlarged artwork" autofocus>×</button>
    </form>
    <img alt="">
  </dialog>
  <script src="{versioned_asset(data_script)}"></script>
{sheet_scripts}  <script src="{versioned_asset('app.js')}"></script>
</body>
</html>
'''


def write_page(path, url, base, mode, section, student, gallery=False):
    target = ROOT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(page(student, url, base, mode, section, gallery), encoding="utf-8")


def character_select(sheets):
    def grid(tiles, indent="      "):
        items = "\n".join(f"{indent}  {tile}" for tile in tiles)
        return f'{indent}<ul class="hero-tile-grid">\n{items}\n{indent}</ul>'

    def playbook_tile(name, student):
        if "justification" in student:
            portrait = '<span class="playbook-portrait banned" role="img" aria-label="Banned">×</span>'
        else:
            portrait = '<span class="playbook-portrait" aria-hidden="true">?</span>'
        return f'<li><div class="hero-tile">{portrait}<strong>{escape(name)}</strong></div></li>'

    def character_tile(student):
        slug = student["slug"]
        portrait = (sheets[slug]["crops"]["head"]["url"] if slug in sheets
                    else quote(artwork(student, "original"), safe="/"))
        name = escape(student["hero"])
        playbook = student.get("playbook")
        label = f"<span>{escape(playbook)}</span>" if playbook else ""
        return (
            f'<li><a class="hero-tile" href="ai/students/{quote(slug)}.html">'
            f'<img src="{escape(portrait)}" alt=""><strong>{name}</strong>{label}</a></li>'
        )

    roster = [student for student in RECORDS
              if not student.get("draft") and student.get("category", "students") == "students"]
    # Core Book, Halcyon City Herald Collection, Secrets of A.E.G.I.S., and Unbound.
    release_books = (
        {"Beacon", "Bull", "Delinquent", "Doomed", "Janus", "Legacy", "Nova", "Outsider", "Protege", "Transformed"},
        {"Innocent", "Joined", "Newborn", "Reformed", "Star"},
        {"Brain", "Soldier"},
        {"Harbinger", "Nomad", "Scion"},
    )
    playbook_rows = [[] for _ in release_books]
    other_playbooks = []
    for student in roster:
        if name := student.get("playbook"):
            name = name.partition(" (")[0]
            for book, row in zip(release_books, playbook_rows):
                if name in book:
                    row.append(playbook_tile(name, student))
                    break
            else:
                other_playbooks.append(playbook_tile(name, student))
    core, *supplements = playbook_rows
    playbooks = "\n".join(grid(row) for row in (core[:5], core[5:], *supplements, other_playbooks) if row)
    characters = [student for student in roster if student.get("hero")]
    premades = grid(character_tile(student) for student in characters if student.get("premade"))
    solid, difficult = [], []
    for student in characters:
        group = solid if student.get("rating") == 3 else difficult
        group.append(character_tile(student))

    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <base href="../">
  <title>Character Select | MHA NPCs</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="{versioned_asset('sheet.css')}">
  <link rel="stylesheet" href="{versioned_asset('ai/character-select.css')}">
  <script src="{versioned_asset('ai/character-select.js')}" defer></script>
</head>
<body class="character-select">
  <main>
    <header>
      <h1>Character Select</h1>
      <a class="hero-navigation-link" href="ai/">Back to AI gallery</a>
    </header>
    <div class="selection-controls" role="group" aria-label="Character select view">
      <button type="button" aria-controls="playbooks" aria-pressed="true">Playbook Selection</button>
      <button type="button" aria-controls="premades" aria-pressed="false">Premade Selection</button>
      <button type="button" aria-controls="npcs" aria-pressed="false">NPC Selection</button>
    </div>
    <div id="playbooks">
{playbooks}
    </div>
    <div id="premades" hidden>
{premades}
    </div>
    <div id="npcs" hidden>
      <section aria-labelledby="solid-npcs">
        <h2 id="solid-npcs">Solid NPCs</h2>
{grid(solid, "        ")}
      </section>
      <section aria-labelledby="difficult-npcs">
        <h2 id="difficult-npcs">Difficult NPCs</h2>
{grid(difficult, "        ")}
      </section>
    </div>
  </main>
</body>
</html>
'''


def generate():
    # Ensure browser data and pre-rendered previews agree even if a mapped file is removed.
    records = [
        student if "justification" in student else
        {**student,
         "portrait": artwork(student, "original").removeprefix("portraits/"),
         "ai_portrait": student.get("ai_portrait") if artwork(student, "ai") != PLACEHOLDER else None}
        for student in STUDENTS
    ]
    (ROOT / "students.js").write_text(
        "window.students = " + json.dumps(
            [{key: value for key, value in student.items() if key not in ("worst", "best")}
             for student in records], ensure_ascii=False
        ) + ";\n", encoding="utf-8"
    )
    (ROOT / "gm").mkdir(exist_ok=True)
    (ROOT / "gm/students.js").write_text(
        "window.students = " + json.dumps(records, ensure_ascii=False) + ";\n", encoding="utf-8"
    )
    sheets = {student['slug']: sheet for student in records
              if "justification" not in student and (sheet := accepted_revision(ROOT, student))}
    (ROOT / "ai-sheets.js").write_text(
        "window.aiSheets = " + json.dumps(sheets, ensure_ascii=False) + ";\n", encoding="utf-8"
    )

    # Preserve the existing root and X1 player URLs, and add a separate AI route.
    for prefix, mode, section in (
        ("", "original", "X1/students/"),
        ("X1/", "original", "X1/students/"),
        ("ai/", "ai", "ai/students/"),
        ("gm/", "gm", "gm/students/"),
    ):
        base = "../" if prefix else "./"
        write_page(prefix + "index.html", BASE_URL + prefix, base, mode, section,
                   STUDENTS[0], gallery=mode != "gm")
        for student in STUDENTS:
            path = prefix + "students/" + student["slug"] + ".html"
            write_page(path, BASE_URL + path, "../" + base if prefix else "../",
                       mode, section, student)
    (ROOT / "ai/character-select.html").write_text(character_select(sheets), encoding="utf-8")


if __name__ == "__main__":
    generate()
