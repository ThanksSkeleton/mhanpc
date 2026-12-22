"""Install reviewed sheet-editor revisions and project them into gallery data."""

import argparse
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import re
import shutil
import struct
from tempfile import NamedTemporaryFile, TemporaryDirectory
from urllib.parse import quote
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).parent
VIEWS = ("front", "side", "back", "head", "detail_1", "detail_2", "detail_3")
CROP_FILES = {view: view.replace("_", "-") + ".png" for view in VIEWS}
FILES = ("manifest.json", "source.png", *CROP_FILES.values(), "reconstructed.png")
PNG_HEADER = b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR"


def digest(data):
    return sha256(data).hexdigest()


def png_dimensions(data):
    if len(data) < 33 or not data.startswith(PNG_HEADER):
        raise ValueError("Revision contains an invalid PNG header.")
    width, height = struct.unpack_from(">II", data, 16)
    if not width or not height:
        raise ValueError("PNG dimensions must be positive.")
    return width, height


def require(condition, message):
    if not condition:
        raise ValueError(message)


def inside(outer, inner):
    if not isinstance(inner, list) or len(inner) != 4 or any(type(n) is not int for n in inner):
        return False
    ox, oy, ow, oh = outer
    x, y, width, height = inner
    return (ox <= x < x + width <= ox + ow and
            oy <= y < y + height <= oy + oh)


def validate(files, slug):
    manifest = json.loads(files["manifest.json"])
    version = manifest["version"]
    require(version in (1, 2, 3) and manifest["character"] == slug,
            "The manifest does not match this character or format.")
    source = manifest["source"]
    width, height = png_dimensions(files["source.png"])
    require((source["width"], source["height"]) == (width, height) and
            source["sha256"] == digest(files["source.png"]),
            "The source PNG does not match the approved revision.")
    require(source["file"] and isinstance(source["file"], str), "Source filename is missing.")
    crops = manifest["crops"]
    require(set(crops) == set(VIEWS), "A revision needs all seven named crops.")
    for key, filename in CROP_FILES.items():
        crop = crops[key]
        rect = crop["rect"]
        require(crop["file"] == filename and inside((0, 0, width, height), rect),
                f"Invalid {key} crop coordinates or filename.")
        require(png_dimensions(files[filename]) == tuple(rect[2:]),
                f"The {key} image dimensions differ from its crop.")

    require(isinstance(manifest["palette"], list) and manifest["palette"],
            "An artwork palette is required.")
    labels = set()
    for color in manifest["palette"]:
        if version >= 2:
            label = color.get("label")
            require(isinstance(label, str) and label.strip() == label and label and label not in labels,
                    "Each named palette swatch needs a unique label.")
            labels.add(label)
        require(re.fullmatch(r"#[0-9A-Fa-f]{6}", color["hex"]), "Invalid palette hex value.")
        values = color["oklch"]
        lightness, chroma, hue = (values[field] for field in ("lightness", "chroma", "hue_degrees"))
        require(all(type(value) in (int, float) and math.isfinite(value) for value in (lightness, chroma))
                and 0 <= lightness <= 1 and 0 <= chroma <= 1,
                "Invalid OKLCH lightness or chroma.")
        require(hue is None or type(hue) in (int, float) and 0 <= hue < 360,
                "Invalid OKLCH hue.")
        require(color["samples"], "Palette colors require artwork sample coordinates.")
        for sample in color["samples"]:
            require(sample["crop"] in crops and inside(crops[sample["crop"]]["rect"], sample["rect"]),
                    "A palette sample falls outside its crop.")
            if version >= 2:
                require(sample["rect"][2:] == [3, 3], "Named palette samples must be 3 × 3 pixels.")

    reconstruction = manifest["reconstruction"]
    size = png_dimensions(files["reconstructed.png"])
    # Older revisions included a swatch strip below the source-sized artwork.
    correct_height = size[1] == height if version == 3 else size[1] > height
    require(reconstruction["file"] == "reconstructed.png" and
            size == (reconstruction["width"], reconstruction["height"]) and
            size[0] == width and correct_height,
            "The reconstructed PNG dimensions do not match the source and revision format.")
    if "background" in reconstruction:
        require(re.fullmatch(r"#[0-9A-Fa-f]{6}", reconstruction["background"]),
                "Invalid reconstructed background color.")
    return manifest


def accepted_revision(root, student):
    slug = student["slug"]
    folder = root / "ai_slices" / slug
    current = folder / "current.json"
    if not current.is_file() or not student.get("ai_portrait"):
        return None
    try:
        revision = json.loads(current.read_text(encoding="utf-8"))["revision"]
        require(re.fullmatch(r"[0-9a-f]{64}", revision), "Invalid revision identifier.")
        directory = folder / revision
        files = {file: (directory / file).read_bytes() for file in FILES}
        manifest = validate(files, slug)
        source = (root / "ai_portraits" / student["ai_portrait"]).read_bytes()
        require(source == files["source.png"], "The current full sheet changed and needs a fresh review.")
        require(digest(files["source.png"]) == revision, "The revision source hash changed.")
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        print(f"AI sheet {slug}: {error} Showing the full sheet.")
        return None

    def asset(filename):
        path = (directory / filename).relative_to(root).as_posix()
        return f"{quote(path, safe='/')}?v={digest(files[filename])[:12]}"

    return {
        "source": f"ai_portraits/{quote(student['ai_portrait'])}?v={manifest['source']['sha256'][:12]}",
        "crops": {key: {"url": asset(crop["file"]), "rect": crop["rect"]}
                  for key, crop in manifest["crops"].items()},
        "palette": manifest["palette"],
        "manifest": asset("manifest.json"),
        "reconstruction": asset("reconstructed.png"),
    }


def write_atomically(path, data):
    with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        draft = Path(temporary.name)
        try:
            temporary.write(data)
            temporary.close()
            draft.chmod(0o644)
            draft.replace(path)
        finally:
            draft.unlink(missing_ok=True)


def install_revision(archive, root=ROOT):
    from fcntl import flock, LOCK_EX

    with ZipFile(archive) as incoming:
        require(sorted(incoming.namelist()) == sorted(FILES),
                "The archive must contain exactly one complete sheet revision.")
        files = {file: incoming.read(file) for file in FILES}

    slug = json.loads(files["manifest.json"])["character"]
    roster = json.loads((root / "students.json").read_text(encoding="utf-8"))
    student = next((item for item in roster if item.get("slug") == slug and item.get("ai_portrait")
                    and not item.get("draft") and "justification" not in item), None)
    require(student is not None, "Choose a published character with an AI sheet.")
    validate(files, slug)

    revision = digest(files["source.png"])
    folder = root / "ai_slices" / slug
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / revision

    lock = os.open(folder, os.O_RDONLY)
    try:
        flock(lock, LOCK_EX)
        with TemporaryDirectory(dir=folder) as staging:
            staged = Path(staging) / "revision"
            staged.mkdir()
            for name, content in files.items():
                (staged / name).write_bytes(content)
            backup = Path(staging) / "previous"
            if target.exists():
                target.rename(backup)
            try:
                staged.rename(target)
            except OSError:
                if backup.exists():
                    backup.rename(target)
                raise
            if backup.exists():
                shutil.rmtree(backup)

        source = root / "ai_portraits" / student["ai_portrait"]
        previous = source.read_bytes() if source.is_file() else None
        changed = previous != files["source.png"]
        if changed:
            write_atomically(source, files["source.png"])
        pointer = (json.dumps({"revision": revision}, indent=2) + "\n").encode()
        try:
            write_atomically(folder / "current.json", pointer)
        except OSError:
            if changed and previous is None:
                source.unlink(missing_ok=True)
            elif changed:
                write_atomically(source, previous)
            raise
    finally:
        os.close(lock)
    return slug, revision


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Revision ZIP exported by the sheet editor")
    args = parser.parse_args()
    try:
        installed_slug, installed_revision = install_revision(args.archive)
    except (BadZipFile, OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        parser.exit(1, f"Revision was not installed: {error}\n")
    print(f"Installed {installed_slug} revision {installed_revision[:12]}.")
