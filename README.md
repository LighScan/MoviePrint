![MoviePrint](resources/icons/128x128.png)

$
>[!IMPORTANT]
>This is a fork to make MoviePrint fully compatible with Apple Mac ARM/Silicon architecture. This fork is not compatible with Apple Intel Mac architecture and Windows._

A tool which lets you create screenshots of entire movies in an instant (also called 'contact sheets').
<br/>

* CUSTOMISE LOOK - Set a custom grid, adjust file and frame specific data, margins etc. to create a custom look for your MoviePrints.
* SET IN AND OUT POINTS - Define custom In and Out Points for your MoviePrint if you only want to use a section of the movie.
* INSERT AND MOVE THUMBS - Easily insert thumbs and move them around via drag and drop.
* SELECT FRAMES - Scrub through the movie with ease and select frames for every single thumb individually.
* SAVE THUMBS - Easily save individual thumbs or save all thumbs of a MoviePrint at once.
* BATCH CREATE - Automatically create MoviePrints from all your movies.
* SHOT DETECTION - Scan the movie with a simple shot detection to get more interesting MoviePrints.
* TIMELINE VIEW - Change to timeline view where every thumb is as wide as the shot is long.
* EMBED MOVIEPRINT DATA - Embed the data of the chosen thumbs to reedit your MoviePrint at a later stage.

MoviePrint is using openCV as the roadmap includes utilising computer vision algorithms.

### Privacy
MoviePrint does not collect any data. All work including detection is done in the app itself (Note: It currently connects on startup to fonts.googleapis.com due to a dependency)


---
### Download Mac Silicon/ARM releases
https://github.com/LighScan/MoviePrint/releases


</details>

### Development checks

The JavaScript renderer uses ESLint 10 with the flat configuration in `eslint.config.mjs`.

- `yarn lint` checks the source and prunes baseline entries for violations that have been fixed.
- `yarn lint-baseline` is only for creating or deliberately refreshing the initial `eslint-suppressions.json` baseline.

The suppression baseline records pre-existing violations as per-file, per-rule counts. ESLint suppresses findings up to each recorded count and reports findings beyond it. The normal lint command prunes baseline entries as violations are fixed. This is a migration aid, not a permanent replacement for a clean lint run; do not regenerate the baseline as a routine way to hide new findings.

---

## Original License:
MIT © [fakob](https://github.com/fakob)

---
## Alternative Implementations

### PyMoviePrint (Python)
A feature rich Python port of MoviePrint created by [@eldorado230](https://github.com/eldorado230), offering both CLI and GUI interfaces with additional features like shot detection and face recognition.

🔗 **Repository:** [eldorado230/PyMoviePrint](https://github.com/eldorado230/PyMoviePrint)

*Note: This is also a community-maintained project separate from the main MoviePrint codebase.*
