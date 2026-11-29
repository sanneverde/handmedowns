# handmedowns

**Hand me downs** is a recipe archive that looks like an open recipe book. The site's text is in Dutch.

- On desktop and in landscape on a tablet you see a two-page spread. The left page has the title, intro and ingredients; the right page has the method, tips and a handwritten note. Pages turn with an animation. The book keeps the same size on every spread; a page with more content scrolls inside the book.
- On phones and in portrait on a tablet you see one page at a time; swipe to turn pages.
- A centred, horizontally scrollable row of categories (Lunch, Voorgerechten, Hoofdgerechten, Desserts, Borrel) sits above the book on desktop and at the bottom of the screen on mobile. Clicking a category opens its chapter: a title page in the category colour with a short list of its recipes on the right. Turning the page from there goes through that category's recipes and on to the next chapter. Clicking the open category again goes back to the home spread.
- Each category has its own colour: butter yellow for Lunch, Cool Blue for Voorgerechten, deep olive for Hoofdgerechten, Cassis for Desserts (Pinterest Palette 2026 plus olive), and pink with burgundy for Borrel. In a category, that colour is the base: the background takes the bold colour, the pages a pastel of the same hue, and the text a dark shade of it (every pair is at least 4.5:1 contrast).
- With no category selected you see the home spread on a warm brown desk: "hand me downs" with a short intro on the left, and the cooks ("Aanschuiven bij") on the right, each with their photo and number of recipes. Clicking a cook opens their own spread with all their recipes; these pages are not in the category row. A round "Random" sticker on the home photo takes the colour of a random category on every page load and opens a random recipe from that category.
- Each recipe shows who it's from ("van San") with a small round photo, linking to that cook's page, or their initial in a circle until a photo is added.
- You can tap ingredients and steps to tick them off while cooking. Ticking off the last step pops up a little "Bon appétit!". While a recipe is open, the screen doesn't dim or lock (in browsers that support the Screen Wake Lock API). The − / + buttons change the number of servings and scale the amounts.
- Every recipe has its own link (`index.html#/<slug>`) and can be printed.

## Adding or editing a recipe

1. Copy `recipes/_template.md` to `recipes/<some-name>.md`. Any file name works; files starting with `_` are ignored.
2. Fill in the front matter (`title`, `category`, `servings`, `time`, `kcal`, `by`, `photo`, `image`, `tags`, `note`) and the sections `## Ingredients` and `## Steps`. Any other section you add (for example `## Tips`) is shown on the right-hand page under its own heading. Field values and text appear on the site, so write those in Dutch.
3. Run the build:

   ```sh
   python3 build.py
   ```

4. Open `index.html` in a browser, or reload it. (In the Claude desktop app, the `site` entry in `.claude/launch.json` serves it at http://localhost:8765 for the browser pane.)

The build uses only Python's standard library and writes everything into `recipes.js`. Because the recipes are a plain script file, the site also works when you open it straight from disk (`file://`), and you can host it anywhere static, such as GitHub Pages. Remember to commit `recipes.js` after building.

### Recipe format notes

- Ingredient lines that start with an amount (`300 g …`, `½ bosje …`, `2-3 tenen …`) are scaled when the number of servings changes. Lines without an amount ("zout en peper") stay as they are.
- `### Heading` inside `## Ingredients` starts an ingredient group (for example "Voor de saus").
- `by` is shown as "van …" under the title, with a small round photo. The cooks are listed once in `COOKS` at the top of `book.js`, each with their photo (or `''` while there is none), so their recipes only need `by: San`. Everyone in `COOKS` appears on the home page, even before they have a recipe. To add a photo, put a square image in `images/` and fill it in at `COOKS` (or set `photo: images/name.jpg` in a recipe). Without a photo, a circle with their initials is shown ("T&R" for "Tony & Richard").
- `image` is a photo of the dish (put it in `images/`; landscape works best). It appears at the top of the right page, or above the title on phones.
- A `## Note` section is a personal note from the cook. It appears as a small handwritten card after the steps, with the `note_image` photo pinned to it like a polaroid.
- `tags` are not shown on the page.
- `category` must be one of Lunch, Voorgerecht, Hoofdgerecht, Dessert or Borrel (see `CATEGORIES` in `book.js`; the colours are at the top of `style.css`). Recipes are sorted in that order and then alphabetically. The URL slug is made from the title.

## Files

| File | What it is |
| --- | --- |
| `index.html` | the page |
| `style.css` | styling; the category colours are at the top |
| `book.js` | the book: rendering, home and cook pages, page turning, categories, serving scaling |
| `build.py` | turns `recipes/*.md` into `recipes.js` |
| `recipes/` | the recipes, one Markdown file each |
| `recipes.js` | generated; don't edit by hand |

## Publishing

The site is hosted on GitHub Pages at **https://sanneverde.github.io/handmedowns/**, served straight from the `main` branch (the empty `.nojekyll` file tells GitHub to serve the files as they are).

To update it after adding or editing recipes:

```sh
python3 build.py
git add -A
git commit -m "Add a recipe"
git push
```

GitHub rebuilds the site within a minute or two after each push.
