# AI character sheet slicing and palette procedure

Run this procedure for each new AI-generated character sheet or ImageGen revision. The accepted full PNG is the source of truth. The crops, palette, and reconstructed PNG are derived from that exact file.

## Agent model

Use GPT 6.2 SOL Light for every agent involved in this procedure, including the coordinator, sheet inspectors, and agents reviewing crop or palette corrections. This model requirement reflects the available model naming as of 2026-12-22.

## Open the editor

The coordinator identifies the sheets to process. For a roster backfill, use the current full PNG for each `ai_portrait` entry whose revision is missing, stale, or incomplete. The gallery's `accepted_revision` check in `ai_sheets.py` determines whether a revision is valid for that PNG.

Run the preview server from the repository root if one is needed.

```sh
python3 -m http.server 18765 --bind 127.0.0.1
```

Open the [character sheet editor](http://127.0.0.1:18765/sheet-editor.html), select the character, and import the full PNG under **New reference sheet**. Record the dimensions shown by the editor. The character picker uses the `ai_portrait` entries in `students.json` via the generated `students.js`. For a new roster entry, add the AI sheet and its `ai_portrait` mapping, then run `python3 -B generate_pages.py` before opening the editor.

## Ask Luna for crops and palette samples

The coordinator gives a multimodal GPT 6.2 SOL Light agent the exact full PNG imported into the editor, its filename and source dimensions, and the prompt below. Dispatch independent sheets in parallel when possible. Ask the agent to find fresh coordinates for every revision, since panel boundaries can move even when the dimensions match. Use the editor's **Luna sampling instructions** for follow-up sampling against rectangles that are already saved.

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

## Review GPT 6.2 SOL Light's coordinates in the editor

1. Resolve any notes with GPT 6.2 SOL Light and check that all seven rectangles fit the imported PNG. Select each view, enter the proposed `X`, `Y`, `Width`, and `Height`, and choose **Set crop**.
2. Paste the `samples` array into **Luna sample JSON** and choose **Mark palette samples**. Check every crop overlay and edge against the source artwork. Confirm that each crop contains the full subject and excludes printed panel-border lines. If a crop clips the subject, contains a panel-border line, or includes unwanted sheet graphics, send that specific issue back to GPT 6.2 SOL Light. If a patch crosses a material edge or lands on an outlier, correct it with GPT 6.2 SOL Light and recheck affected samples after any crop change.
3. Choose **Preview revision**. Inspect all seven native-size crop previews and the reconstructed PNG. Confirm no printed panel-border lines appear along crop edges and the swatches match their named materials before exporting.

The editor averages the red, green, and blue channels separately across all nine pixels per patch. It groups patches by their trimmed, case-sensitive labels and rounds each channel average to the nearest integer. The first appearance of each label determines swatch order. The manifest stores the resulting sRGB hex, derived OKLCH values, and the contributing source rectangles as `[x - 1, y - 1, 3, 3]`. Near-neutral colors with OKLCH chroma below `0.025` have a null hue. In the example, 18 pixels produce the `Suit` swatch `#038F8F`.

## Export and install the revision

Each crop keeps the source pixels at native size. The reconstruction places the seven crops at their original positions on a source-sized `#FEFEFE` canvas. The palette lives in the JSON and HTML viewer.

1. Choose **Download revision ZIP** after the preview passes review. The archive contains the full input as `source.png`, seven PNG crops, `reconstructed.png`, and `manifest.json`.
2. Install the reviewed archive and rebuild the static pages from the repository root in WSL or Linux. For a batch, install each reviewed archive and rebuild after the last install.

   ```sh
   python3 -B ai_sheets.py "/path/to/revision.zip"
   python3 -B generate_pages.py
   ```

The installer names the collection in `ai_slices/<slug>/<source-png-sha256>/` using the SHA-256 hash of the full source PNG. It updates `ai_slices/<slug>/current.json` to that hash and writes the accepted full PNG to the roster’s `ai_portraits/` path. Reprocessing the same PNG replaces that hash’s collection. A changed PNG gets its own collection. The gallery build checks the accepted set against the current source file and falls back to the full sheet when that set is missing, stale, or incomplete.

## Verify the character page

- Open `ai/students/<slug>.html` and `gm/students/<slug>.html`. Check the head and info box, the Front/Side/Back carousel, the three stacked details, and any linked characters.
- Open all seven crops at native size. Check that each includes the full intended artwork and excludes printed panel-border lines. Download the full sheet, sheet JSON, and reconstructed PNG. Confirm that the PNG has the source dimensions and that its exposed background is `#FEFEFE`.
- Confirm that the viewer’s swatch labels and colors match the JSON and that each JSON swatch records its 3 × 3 source samples. Check the layout at a narrow width and switch characters using both the roster and browser Back.

For the next ImageGen iteration, take the full source or artwork-only reconstruction into ImageGen, import the resulting full PNG as a new revision, and repeat the crop and palette review.
