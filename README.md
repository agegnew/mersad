# Cafe template

A one-page website for a cafe:
- **3D cup hero:** the lid lifts on scroll and the camera rises over the cup to look down at the latte art.
  The latte is live liquid: a wave simulation makes it slosh when the lid comes off and the page moves. Drips from the lid ripple it, and a tap (or click) sends a ripple out from your finger. The art bends through the waves.
- **Hero ending:** the camera ends looking down at the whole cup, with a line of text leading into the story.
- **Bean-to-cup story:** pinned, one step per screen. Between steps 1 and 2:
  1. The camera pushes in on one cherry of the branch photo, which comes off the branch as a 3D cherry.
  2. The cherry splits, and one green seed spins and roasts into the bean photo.
  3. In step 2 that bean lobs onto the pile and settles on top of one of its beans, becoming part of it.

  The cherry and the bean are wrapped in real photos (`images/b01`, `b11`–`b15`). The cherry is that branch cherry: what you see of it is cut from the branch photo (or, sharper, from `images/b16-coffee-cherry-front.png` if it exists), and it keeps the photo's pose while it comes off the branch, so it never looks painted on.
  Captions run alongside it in the text spot ("Two seeds inside", "Green to brown").
- **House favourites:** a sideways slider.
- **Menu with WhatsApp ordering:** customers add items, and their order arrives on the shop's WhatsApp as a written list with the total.
- **The place:** photos and Google reviews.
- **Visit:** opening hours with "open now", a map, and a QR code that shows on desktop.

## Preview

```
cd clients/_shared/cafe/template
python -m http.server 8080
```
Then open http://127.0.0.1:8080. It needs a local server because it uses JavaScript modules, so double-clicking `index.html` won't work.
After changing files, hard-refresh (Ctrl+Shift+R): browsers keep old copies of `js/config.js` and the 3D bundle.
Check it in a phone-sized window: Chrome DevTools has a device toolbar (Ctrl+Shift+M).

## Make a shop's site

1. Copy this folder to `clients/NN-shop/site/`.
2. Edit **`js/config.js`**. Everything comes from it: name, colours, WhatsApp number, menu and prices, story text, reviews, hours, address and map.
   `rating`, `reviews` and `instagram` are optional: set them to `null` (or `[]`) and that part is simply left out.
3. Put a transparent logo in `assets/` and set `sleeveLogo` to print it on the cup sleeve. Leave it `null` and the shop name is printed instead.
4. Use extra or replacement images by adding a `.webp` to `assets/img/` and referring to it by file name, without the extension.
   Menu thumbnails use a small copy named `<name>-s.webp`, 240px.

Story options in the config:
- `storyIntro` is the line shown at the end of the hero.
- `storyMorph` controls the 3D cherry-to-bean moment. Set it to `null` for a shop whose story isn't coffee beans.
  - `fromCherry` is where the cherry that comes off the branch sits in that step's cutout.
  - `landOn` is the pile bean it lands on in the next step.

  Both are fractions of the image. Change them only if you swap `b06` or `b05`.
  - `captions` are the lines shown in the text spot while the 3D plays (`at` is how far through it, 0–1).
- `cutout: null` on a story step shows just its photo, with nothing floating over it.
- `place: "corner"` on a story step moves its cutout into the bottom-right corner.

Only run `npm install` and then `npm run build:scenes` if you change anything in `src/`, the 3D code. The build writes `js/scenes.js`.
If you replace any of the cherry/bean photos, run `python tools/make-textures.py` first. It needs numpy, opencv-python and Pillow. It lines the photos up into `assets/3d/textures/` and `src/outlines.json`.

## Files

| Path | What it is |
|---|---|
| `js/config.js` | Per-shop content and colours |
| `js/main.js` | Builds the page, the WhatsApp order and the scroll animations |
| `src/cup.js`, `src/liquid.js`, `src/bean.js` → `js/scenes.js` | Three.js hero cup with the latte wave simulation, and the story's cherry-to-bean moment. All are bundled into one file with esbuild |
| `src/outlines.json`, `assets/3d/textures/` | Bean and cherry outlines and aligned photo textures, made by `tools/make-textures.py` |
| `css/style.css` | All styles. Colours are CSS variables set from the config |
| `assets/3d/cafe-cup.glb` | The cup exported from Blender (`../3d/cafe-cup.blend`) |
| `assets/img/` | WebP versions of `../images/` |
| `vendor/` | GSAP + ScrollTrigger + SplitText, Lenis, QR code generator |

On touch phones the scroll story is paced (`touchGlide()` in `js/main.js`):
- The finger drags the page 1:1.
- On release, the page glides to the next complete scene at a steady speed: the cup seen from above, each story step and caption, then each favourite. A slow release settles on the nearest scene.
- The favourites also follow sideways swipes.
- Below the favourites, a release flings like a normal phone, but a fling back up stops on the last favourite.
- The menu tabs and reviews strip keep their own native sideways swipe (`data-lenis-prevent-touch`).
- Mouse and trackpad scrolling is not affected.

If the visitor's system asks for reduced motion, the page skips the pinned scenes and shows everything as normal sections.
If the phone has no WebGL, a photo replaces the 3D cup. If it can't run the wave simulation, the latte stays still.
