# DigitalAssetInstructor
Landing page for Digital Asset Instructor

Matrix design with liquid gold: `rain.js` draws the 3D digital rain, and `metal.js` ray-marches a gold form on its own fixed WebGL2 canvas. The page opens on the rain alone, then the top of the page zooms in and the headline decodes. The gold floats in the hero, then flies to a sticky stage beside the courses and changes shape for each one (coins, gold bar, crystal, rising bars, linked rings). Its studio lighting includes green rain streaks, so it reflects the Matrix. Without WebGL2 a still gold disc is shown. `main.js` handles the opening, headline decode, panel tilt and sticky nav.

Shader note: Apple GPUs (Metal) return NaN for `pow()` of a negative number and 0 for `smoothstep()` with reversed edges, so `metal.js` uses its own `sq()` and `ss()` helpers.

The CSS and JS links in `index.html` carry a `?v=` version. Bump it whenever those files change, so visitors never get a cached mix of old and new files.
