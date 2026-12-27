# Reference screenshots supplied for the native macOS migration

**Source:** `Archief.zip`, supplied by the project owner on 2026-12-27.  
**Purpose:** Visual and workflow reference for preserving the existing MoviePrint application while replacing Electron with a native macOS host.

The archive contains ten full application screenshots (`1.png` through `10.png`) and one exported MoviePrint image (`output.jpg`). The screen captures are retained as source material in the owner's archive and are not copied into this repository; they contain frames from a copyrighted movie. The descriptions below record the visual states needed for implementation and regression testing.

## Archive inventory

| File | Source image dimensions | Observed screen / state | Parity requirements |
|---|---:|---|---|
| `1.png` | 2840 × 2256 | Main editing screen with one movie loaded, a 4-column × 10-row grid (40 thumbs), top toolbar, right-side grid/export settings and Save MoviePrint action. | Preserve main window layout, toolbar, thumbnail grid, frame/timecode labels, panel width/scrolling, controls, orange accents and save action. |
| `2.png` | 2956 × 2242 | Same grid with a thumbnail hover overlay and tooltip. The overlay exposes expand, hide, save, in/out and add-before/add-after controls. Tooltip describes drag-to-adjust plus Shift/Alt/Ctrl modifiers. | Preserve hover/keyboard states, overlay positioning and opacity, button hit areas, tooltip text and modifier-key behaviour. |
| `3.png` | 2956 × 2242 | Frame-selection overlay labelled “ADD BEFORE”, with a large selected frame, neighbouring frames, timecode labels, orange position/range bar and Cancel action. | Preserve modal dimming, selected-frame scale, adjacent-frame previews, timecode presentation, range selection, keyboard help and cancel behaviour. |
| `4.png` | 2956 × 2242 | HTML5 Player mode with a large preview area, timeline/position bars, previous/next thumb navigation and “ADD BEFORE” controls. | Preserve player-mode proportions, preview rendering, timeline, transport/navigation affordances and relationship to selected thumbnails. |
| `5.png` | 2956 × 2242 | Timeline view: horizontal scene-duration tracks with thumbnail strips aligned to their relative positions and In/Out handles. | Preserve duration-proportional scene layout, row spacing, central alignment, In/Out editing and mode-specific toolbar state. |
| `6.png` | 2956 × 2242 | Shot-detection progress notification with Cancel; the content area currently displays a 4-column set of coloured rounded tiles. | Preserve the progress/cancellation state and the rendered intermediate content shown by the original app. Do not treat this capture as proof of completed scene results. |
| `7.png` | 2956 × 2242 | Shot-detection progress notification remains visible while the interval-based MoviePrint toolbar action is highlighted. Same coloured-tile content. | Preserve toolbar hover/selection appearance during processing and the still-responsive Cancel control. |
| `8.png` | 2956 × 2242 | Right settings panel scrolled to output controls: output directory, same-as-movie option, output dimensions, JPG format, background colour, overwrite/individual-thumb/metadata options and naming templates. | Preserve all export controls, labels, defaults, scroll position, file naming tokens and PNG/JPG-specific options. |
| `9.png` | 2956 × 2242 | Settings panel further down: naming attributes, experimental detection chart, automatic In/Out detection, expert slider/input option, shot-detection method and cached-frame size/update controls. | Preserve advanced/experimental settings and all visible controls; do not omit less frequently used settings. |
| `10.png` | 2956 × 2242 | Movie-list sidebar open, with movie metadata and several MoviePrint sheets (interval- and shot-based) at left, reduced central grid, and advanced settings at right. | Preserve side-panel transitions, movie metadata, sheet list and type badges, selected sheet, central grid resizing and simultaneous sidebar/settings layout. |
| `output.jpg` | 4096 × 4093 | Actual exported MoviePrint: square 4-column × 10-row contact sheet, title/header, movie filename/metadata, frame timecodes, rounded image corners and margins. | Preserve exported pixel dimensions, thumbnail selection/order, frame extraction, aspect ratio, crop/scale, header/metadata, timecode text, margins, rounded corners and image encoding. |

## Visual characteristics to preserve

The screenshots show a dark, dense desktop editor rather than a redesigned macOS-native control surface:

- Dark charcoal application canvas (`#1e1e1e`), darker translucent/black side panels, and medium-dark section headers (`#3b3b3b`).
- Bright orange accent (`#FF5006`) for primary actions, selected controls, timeline/playhead indicators, progress accents and navigation handles.
- White/light-gray labels, black/dark controls, orange highlights and compact tooltips.
- A centred top toolbar with icon-only controls; separate left Add Movies / overflow area; right-side Check for updates and Contact us actions.
- A large central work area with thumbnail grids; optional left movie/sheet sidebar and right settings panel; orange semicircular edge handles for opening/closing side panels.
- Rounded thumbnail corners, compact white frame/timecode labels over images, dark hover dimming and over-image action controls.
- A strong condensed display typeface for large action labels (Franchise), with Open Sans, Roboto Condensed and Ubuntu also bundled by the current project.
- A bright orange Save MoviePrint action anchored at the lower right.
- The output is a separate image layout, not a screenshot of the editor. It has a dark header and image canvas with the movie name/metadata and timecode labels on the thumbnails.

These values are corroborated by the existing source styles: `app/app.global.css`, `app/containers/App.css`, `app/components/ThumbGrid.css`, `app/components/Timeline.css`, `app/components/VideoPlayer.css` and `app/components/Menu.css`.

## Capture and regression guidance

1. Use the same sample movie, sheet selection, 4 × 10 grid, settings, and export format as the supplied reference when capturing a new baseline.
2. Keep the original application window aspect ratio and relative layout from the reference capture. The actual logical point size / display scale is not encoded reliably by the supplied PNG dimensions, so do not equate image pixels with macOS points. Record the native window frame and display scale on the machine used for baseline capture.
3. Re-capture the same states on the native build and compare at the same window frame and display scale.
4. Ignore only unavoidable macOS-owned chrome differences. Do not mask application content, controls, image output or typography to make screenshot comparisons pass.
5. For `output.jpg`, compare actual exported pixels and metadata independently from the editor-window screenshot comparison.
6. The supplied set does not visibly include a face-detection results screen or a completed scene-detection result screen. Those features remain mandatory parity items based on the source code and application feature inventory; capture those states from the original application before migrating the corresponding feature.

## Feature coverage represented by this archive

- Main interval-based MoviePrint grid and output controls.
- Thumbnail hover actions and In/Out / add-before/add-after frame editing.
- Frame selection overlay and player view.
- Timeline view.
- Shot-detection progress and cancellation state.
- Output path/format/size and filename-template controls.
- Experimental settings and cache management.
- Movie list with multiple sheets, including interval and shot-based sheet types.
- Exported MoviePrint image output.

The screenshot archive is a visual reference, not a substitute for behavioural tests. All features listed in `APPLE_SILICON_NATIVE_MIGRATION.md` still require end-to-end verification.
