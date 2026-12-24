# AI character sheet slicing and palette procedure

Run this procedure for each new AI-generated character sheet or ImageGen revision. The accepted full PNG is the source of truth. The crops, palette, and reconstructed PNG are derived from that exact file.

## Agent model

Use GPT 6.2 SOL Light for every agent involved in this procedure, including the coordinator, sheet inspectors, and agents reviewing crop or palette corrections. This model requirement reflects the available model naming as of 2026-12-22.

## Identify the source PNGs

The coordinator identifies the sheets to process. For a roster backfill, use the current full PNG for each `ai_portrait` entry whose revision is missing, stale, or incomplete. The gallery's `accepted_revision` check in `ai_sheets.py` determines whether a revision is valid for that PNG. For a new roster entry, add the AI sheet and its `ai_portrait` mapping to `students.json`.

Read the dimensions directly from each PNG. Use local image tools for inspection, cropping, sampling, reconstruction, and export. Open the gallery only after the reviewed batch is installed and rebuilt.

## Ask Luna for crops and palette samples

The coordinator gives a multimodal GPT 6.2 SOL Light agent the exact full PNG, its filename and source dimensions, and the prompt below. Dispatch independent sheets in parallel when possible. Ask the agent to find fresh coordinates for every revision, since panel boundaries can move even when the dimensions match.

```text
Inspect this full character sheet and return the seven crop rectangles and the labeled palette sample points in one pass. Use integer coordinates in native source pixels, with the origin at the top-left of the full PNG.

Find front, side, and back by pose. Find the head portrait and number the three details in sheet reading order. Use [x, y, width, height] for each crop. Keep the entire subject shown in each panel and exclude panel borders, gutters, printed headings, captions, and printed swatches. Leave a white margin where the panel layout allows. The crop must not include printed panel-border pixels on any edge. Subject artwork may reach a crop edge when needed to preserve the complete intended artwork. Flag any ambiguity or overlap between text and artwork.

Choose representative points on the artwork for the palette. Each point is the center of a 3 × 3 patch of opaque pixels wholly inside its named crop. Favor flat material interiors clear of outlines, highlights, deep shadows, background, and the printed palette. Use semantic labels such as Suit, Emblem Detail, or Blonde Hair. Reuse the label for multiple patches of one material and give distinct materials different labels even when their hues are close.

Return one JSON object with "crops", "samples", and "notes". The "crops" object has the keys front, side, back, head, detail_1, detail_2, and detail_3. The "samples" array contains objects with label, crop, x, and y. The "notes" array contains any observations the coordinator needs to resolve. Use null for any unresolved crop and flag it in notes.
```

This example uses Diving Belle's seven rectangles and two of its accepted palette points.

```json
{
  "crops": {
    "front": [64, 127, 295, 723],
    "side": [462, 127, 220, 723],
    "back": [844, 127, 289, 723],
    "head": [1184, 127, 317, 246],
    "detail_1": [1184, 389, 317, 146],
    "detail_2": [1184, 550, 317, 121],
    "detail_3": [1184, 687, 317, 175]
  },
  "samples": [
    {"label":"Suit","crop":"front","x":231,"y":369},
    {"label":"Suit","crop":"front","x":273,"y":675}
  ],
  "notes": []
}
```

## Review the crops and palette locally

1. Check that all seven rectangles fit the PNG. Use a local image tool to extract each crop at native size. Compare each crop and its edges against the full source PNG. Confirm that it contains the full intended artwork and excludes printed panel lines, text, and swatches. If a rectangular crop cannot satisfy both requirements, flag the blocking panel and hold that revision for resolution.
2. Inspect each 3 × 3 sample patch on the source image. Confirm all nine pixels are opaque, entirely inside the named crop, and representative of the named material. Correct outliers and recheck affected patches after changing any crop.
3. Average the sRGB red, green, and blue channels separately across all pixels in each group of patches. Group by trimmed, case-sensitive label, keep labels in first-appearance order, and round each channel to the nearest integer. Record the uppercase sRGB hex, derived OKLCH values, and each contributing source rectangle as `[x - 1, y - 1, 3, 3]` with its crop key. Follow the OKLCH conversion and precision in `sheet-tools.js`, including a null hue when chroma is below `0.025`. In the example, 18 pixels produce the `Suit` swatch `#038F8F`.
4. Place the seven crops at their original coordinates on a source-sized `#FEFEFE` canvas. Inspect the seven crop PNGs and the reconstructed PNG directly at native size. Confirm the artwork and palette match the source.

## Package and install the revision

Build the ZIP locally from the reviewed files. Put these files at the archive root:

- `source.png`, a byte-for-byte copy of the full source PNG.
- `front.png`, `side.png`, `back.png`, `head.png`, `detail-1.png`, `detail-2.png`, and `detail-3.png`, each preserving the source pixels at native size.
- `reconstructed.png`, the source-sized artwork reconstruction.
- `manifest.json` using version 3. Set `character` to the roster slug. Include `source` with the original filename in `file`, `width`, `height`, and `sha256` of the full PNG bytes. Include `crops` keyed by the seven crop keys with `file` and `rect` for each. Include `palette` as an ordered array with `label`, `hex`, `oklch` (`lightness`, `chroma`, `hue_degrees`), and `samples` (each with `crop` and `rect`). Include `reconstruction` with `file`, `width`, `height`, and `background`.

Install each reviewed archive from the repository root in WSL or Linux. Rebuild the static pages once after the last install.

```sh
python3 -B ai_sheets.py "/path/to/revision.zip"
python3 -B generate_pages.py
```

The installer names the collection in `ai_slices/<slug>/<source-png-sha256>/` using the SHA-256 hash of the full source PNG. It updates `ai_slices/<slug>/current.json` to that hash and writes the accepted full PNG to the roster’s `ai_portraits/` path. Reprocessing the same PNG replaces that hash’s collection. A changed PNG gets its own collection. The gallery build checks the accepted set against the current source file and falls back to the full sheet when that set is missing, stale, or incomplete.

## Verify the rebuilt galleries

Run the preview server from the repository root for the final browser checks.

```sh
python3 -m http.server 18765 --bind 127.0.0.1
```

- Open `ai/students/<slug>.html` and `gm/students/<slug>.html`. Check the head and info box, the Front/Side/Back carousel, the three stacked details, and any linked characters.
- Check that the native-size links open all seven reviewed crops. Download the full sheet, sheet JSON, and reconstructed PNG. Confirm that the PNG has the source dimensions and that its exposed background is `#FEFEFE`.
- Confirm that the viewer’s swatch labels and colors match the JSON and that each JSON swatch records its 3 × 3 source samples. Check the layout at a narrow width and switch characters using both the roster and browser Back.

For the next ImageGen iteration, take the full source or artwork-only reconstruction into ImageGen, use the resulting full PNG as the source for the next revision, and repeat the crop and palette review.
