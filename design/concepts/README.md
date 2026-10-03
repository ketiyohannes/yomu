# Yomu — three UI directions

Open `index.html` in a browser. No installation, server, or internet connection is needed. Font files and original SVG artwork are bundled.

1. **Reading instrument** — Teenage Engineering-inspired tactile controls and compact, explicit status.
2. **The living archive** — Dune-inspired optical diagrams, illuminated metadata, and archival typography.
3. **Field archive** — combines the instrument's clarity with the archive's atmosphere.

Four coordinated screen sets: Library, Search, Downloads, Reader. Comic details and basic list states are also explorable.

See `references.html` for primary reference links, design decisions, tradeoffs, and prototype limitations. The artwork and example comics are fictional. No live app code has been changed.

## Interactions

- Top screen selector changes all three phones together.
- Bottom navigation changes one phone independently.
- Library filters switch between series, lists, and ungrouped items.
- Search submits explicitly; try `Orbital`, `Night`, or an unmatched query.
- Comic cards open details; Resume opens the reader.
- Transfer controls simulate pause, resume, cancellation, and retry.
- Reader slider/arrows change the page indicator; tap the art to hide/show controls.
- Settings, import, and list creation explain intended behavior via prototype feedback.

## Delivery

`previews/` contains browser-rendered comparison boards. `yomu-concepts.zip` (in the parent `design` folder) contains this offline prototype and its preview boards.

The concept includes visual experiments such as pause controls and the orbital reading index. These are not claims that the current Android app implements those interactions. Before implementation: approve a direction, validate at real Android dimensions/text scaling, replace fictional content, and map every action to supported app behavior.

## Verification

Browser-checked all three concepts: matching and empty searches, pause/resume, cancel/retry, Wi-Fi toggle, list view, comic details, page jumps, next-page controls, and hiding/showing reader controls (39 interaction assertions passed). Inspected desktop comparison boards and the 390 px mobile layout; checked for horizontal overflow and missing images. Corrected reader icon contrast and full-page fitting. JavaScript syntax validation passed. Android accessibility scaling and real-device behavior remain implementation-stage checks.

## Refined Instrument × Archive

Open `refined.html` for the selected direction in light and dark modes. Uses DM Sans, Instrument circular tools and segmented meters, Archive outline bottom navigation, and the hybrid paper/olive/copper colors. Compact scale: 24 px titles, 14 px gutters, three-column covers; primary controls retain 44 px touch areas. Settings switches each preview’s theme. The reader uses a draggable segmented page scrubber.

Checked 20 interaction assertions across both themes, plus overflow at 390 px for Library, Search, Downloads, and Reader. Preview boards 05–08 show the refined design. All content and transfers remain simulated.

## Signal orange and desktop studies

- `orange.html`: separate orange mobile variant, with light and dark previews; the copper concept is preserved in `refined.html`.
- `desktop.html`: desktop adaptation with sidebar navigation, fixed search, a cover grid, selected-issue inspector, lists, downloads, and a reader. Switch themes using the round header key or sidebar control.

Desktop interaction checks passed for selection, save feedback, lists, matching/empty searches, pause/cancel/retry, page scrubbing, next page, page fitting, and theme switching (13 assertions). No horizontal overflow at 1024 px across the four main screens. Desktop previews were inspected at 1440 × 960; orange mobile preview includes both themes. These studies use fictional comics and simulated actions; page artwork is a shared sample and no real downloads or persistent library changes occur. Preview boards 09–13 cover these additions.

## Reading instrument / device concept

Open `device.html` for the separate tactile desktop direction. The original desktop is preserved. The display sits within an inset frame with persistent mode keys, a selection/page rocker, a light/dark appearance dial, and an orange Read key that becomes Mark in the reader. Arrow keys select/turn pages, Enter opens the selected comic, and Escape returns to Library. Double-click a cover to read it. Reading positions are retained per sample comic while the page remains open.

Verified 16 interaction assertions covering device keys, keyboard navigation, per-comic page restoration, search, transfer controls, theme switching, bookmarking, and reader fitting. Inspected desktop and compact laptop layouts; no horizontal overflow across the four screens at 1024 px. All page numbers share one sample illustration; transfers and bookmarks are prototype state, not production functionality. Preview boards 14–16 show dark library, reader, and light library.

## Native desktop study

Open `native.html` for the latest desktop direction. Replaces hardware styling with a quiet, collapsible sidebar, compact toolbar, selected cover states, optional details, cover/list views, and a focused reader. Retains the olive/paper palette, orange actions, DM Sans typography, and segmented progress. Earlier concepts remain unchanged.

Interactions: double-click a cover or press Enter to read; Escape returns; right-click a cover for actions; Cmd/Ctrl+K opens quick search; Cmd/Ctrl+B toggles the sidebar. The Lists plus button creates a temporary sample list. Appearance switches at the sidebar bottom.

Reference pages consulted: https://learn.chatgpt.com/docs/app (the former Codex app documentation URL redirects here) and https://code.claude.com/docs/en/desktop. The study translates desktop conventions such as sidebar navigation, compact toolbars, optional panels, and keyboard access; it does not reproduce either app.

Verified real browser double-click, selection, details, grid/list views, sidebar toggle, quick search, list creation, submitted search, download state feedback, retry, themes, and context menu actions. Checked horizontal overflow at 1024 px. Browser-rendered previews 17–20 cover dark library, light library, details, and focused reader. This remains an HTML design prototype; downloads, imports, sample metadata, and page artwork are illustrative, and state is not persistent.
