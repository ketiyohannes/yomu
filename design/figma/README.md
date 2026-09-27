# Yomu design · Figma import

Import **Yomu-design.sketch** into Figma. This is a Sketch-format design file containing native text and vector layers, not a native `.fig` file or flattened screenshots.

## Import

1. In Figma's file browser, choose **Create → Import → From your computer**, or drag `Yomu-design.sketch` into the file browser.
2. Figma converts the file to a Figma Design document. Artboards become frames, and pages stay separate.
3. If Figma reports missing fonts, install the fonts from `Yomu-Figma-import-kit.zip`, then reopen the document. Browser users may need Figma's font installer. Font families: **DM Sans** (Medium, SemiBold, Bold) and **Noto Serif JP** (Bold).
4. Save a local `.fig` copy from Figma if you need the native Figma format.

[Figma's official Sketch import instructions](https://help.figma.com/hc/en-us/articles/360040514273-Import-Sketch-files).

## Contents

- Light / Screens: 12 screen states.
- Dark / Screens: the same 12 screen states.
- Foundations: two boards with source color tokens, typography, and button treatments.

Screens: Library series, Library lists, Ungrouped, empty Library, Search browse, Downloads, comic details, local series, source series, ordered reading list, Settings, and reader controls.

Mobile width is 412 px. Most boards are 892 px tall; detail boards extend to show scroll content. Preview PNGs are provided for visual reference.

## Scope and verification

This is a source-based reconstruction of the existing app design. Colors come directly from `src/theme/theme.ts`; typography uses the app's bundled fonts. Layouts and copy are based on the current routes and components. Covers and reader artwork use explicit placeholders, with illustrative library data. Some icons and arrangements are simplified. These are representative states, not exhaustive UI coverage or device screenshots.

Text, rectangles, and icon paths are editable layers. This file does not include Auto Layout, component variants, interactive prototypes, or bindings to live data. The Foundations page documents tokens visually; it does not create Figma variables.

All six JSON entries in the Sketch ZIP pass `@sketch-hq/sketch-file-format` 6.5.0's published schema. Light and dark previews were visually reviewed. The actual Figma import has not been tested; the PNG previews are locally rendered references rather than renders from Figma.

## Regenerate

Requires Python with Pillow, the fonts already present in the repository, Node.js, and temporary npm dependencies:

```sh
npm install --prefix /tmp/yomu-design-tools @sketch-hq/sketch-file-format@6.5.0 ajv
python3 design/figma/build_design.py
node design/figma/validate.cjs /tmp/yomu-design-tools/node_modules
```

The generator reads source colors each run. Layout changes should be reflected manually in `build_design.py`.
