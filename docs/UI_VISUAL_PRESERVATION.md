# MoviePrint UI preservation requirements

The existing MoviePrint interface is the reference design. The native migration is a platform/runtime change, not a redesign.

## Preserve as-is unless a platform bug requires a change

- Existing React component hierarchy and application layout.
- Existing CSS, spacing, dimensions, typography, font assets and colour values.
- Existing icons, image assets, logos and controls.
- Header, footer, file list, video player, scrubber, thumbnail grid, scene grid, timeline and settings panel.
- Existing labels, help text, tooltips, progress messages, error messages and dialogs.
- Existing selection states, hover/focus states, disabled states and context menus.
- Drag-and-drop, mouse interactions, keyboard shortcuts, undo/redo and scrolling.
- MoviePrint image output, including canvas dimensions, thumbnail arrangement, text, margins, colours and embedded metadata.

The initial native host should display the existing React UI inside WKWebView. Do not recreate the screen in SwiftUI as part of the first migration stage. Native controls may replace platform-owned functions such as file panels and menus, but their labels, sequence and visible result should remain consistent with the current workflow.

## Baseline to capture before UI-related refactoring

Use the owner-supplied `Archief.zip` screenshots as the initial visual reference; see [REFERENCE_SCREENSHOTS.md](./REFERENCE_SCREENSHOTS.md) for the full inventory and state descriptions.

The supplied screenshots show a window aspect ratio of approximately 1.35, but their PNG dimensions include a screenshot/display scale and do not reliably establish the logical macOS point size. Do not assume 1366 × 768. On the machine used for baseline capture, record the actual native window frame, display scale and macOS version, then use those same conditions for every native-build comparison. Retain the source video, project settings and generated output alongside the baseline metadata.

Required reference states:

1. First launch / empty movie list.
2. One imported movie with its metadata and poster frame.
3. Default interval thumbnail grid.
4. Thumbnail selected, hovered, hidden and being moved.
5. Video player and scrubber visible.
6. In/Out point editing.
7. Settings panel, including grid, output and thumbnail settings.
8. Scene detection results in scene-grid mode.
9. Timeline mode with proportional shot widths.
10. Movie list and sheet sidebar open, including interval- and shot-based sheet types.
11. Output settings: directory, output size/format, background, overwrite, individual thumbs and metadata embedding.
12. Naming templates, token insertion, experimental controls, detection method and cached-frame controls.
13. Face-based sheet, face boxes, detected people and face-group controls (not present in the supplied archive; capture from the original app).
14. Completed scene-detection result screen (not present in the supplied archive; capture from the original app).
15. Batch MoviePrint export and progress / completion feedback.
16. Transform editor (crop, rotate and aspect ratio).
17. Error and empty-state messages.
18. Native file-open and export-folder workflows.

Use the same sample videos and settings for reference and native builds. Screenshots should be captured at the same display scale and window dimensions.

## Visual regression acceptance

- Compare the native build with the baseline using screenshot diffs.
- Ignore only unavoidable platform-owned chrome (for example the macOS title bar and native open/save panels).
- Do not broadly mask application content to make diffs pass.
- Investigate differences in font metrics, WebKit form controls, scrollbars, drag previews, canvas text and image scaling.
- Maintain the original dark canvas (#1e1e1e), medium-dark section headers (#3b3b3b), orange accent (#FF5006), condensed display typography and application layout.
- Compare exported MoviePrint image output separately from editor-window screenshots; preserve image dimensions, frame order, crop/scale, margins, header, metadata, timecodes and embedded PNG chunks.
- Any intentional visual difference must be documented and approved before merging.

## Interaction parity acceptance

For every reference state, repeat the same user actions in the native build. Check the resulting UI state, saved data and generated files, not just whether a control can be clicked.

A successful native launch is not a visual-parity test. UI parity is accepted only when the main screens and core interactions pass the screenshot and end-to-end checks above.
