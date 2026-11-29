# handmedowns

**Hand Me Downs** is a recipe archive that looks like an open recipe book. The site's text is in Dutch.

- On desktop and in landscape on a tablet you see a two-page spread. The left page has the title, intro and ingredients; the right page has the method, tips and a handwritten note. Pages turn with an animation.
- On phones and in portrait on a tablet you see one page at a time; swipe to turn pages.
- A horizontally scrollable row of chapters ("Inhoud", "Ontbijt", "Hoofdgerecht", "Dessert", …) jumps to the table of contents or to the first recipe in that category. It sits above the book on desktop and at the bottom of the screen on mobile.
- The first spread is a title page and a table of contents with search (by name, tag or ingredient). Everything in it is clickable; there are no page numbers.
- The title page has a colour picker with five themes based on the mood boards: Kers, Mandarijn, Augurk, Mosterd and Gietijzer. The choice is remembered in the browser, and `index.html?theme=pickle` (ids: `cherry`, `tangerine`, `pickle`, `mustard`, `cast-iron`) opens a specific one. Once a favourite is chosen, the picker and the other themes can be removed.
- You can tap ingredients and steps to tick them off while cooking. The − / + buttons change the number of servings and scale the amounts.
- Every recipe has its own link (`index.html#/<slug>`) and can be printed.

## Adding or editing a recipe

1. Copy `recipes/_template.md` to `recipes/<some-name>.md`. Any file name works; files starting with `_` are ignored.
2. Fill in the front matter (`title`, `category`, `servings`, `time`, `kcal`, `from`, `year`, `equipment`, `tags`, `note`) and the sections `## Ingredients` and `## Steps`. Any other section (`## Tips`, …) is shown on the right-hand page under its own heading. Field values and text appear on the site, so write those in Dutch.
3. Run the build:

   ```sh
   python3 build.py
   ```

4. Open `index.html` in a browser, or reload it.

The build uses only Python's standard library and writes everything into `recipes.js`. Because the recipes are a plain script file, the site also works when you open it straight from disk (`file://`), and you can host it anywhere static, such as GitHub Pages. Remember to commit `recipes.js` after building.

### Recipe format notes

- Ingredient lines that start with an amount (`300 g …`, `½ bosje …`, `2-3 tenen …`) are scaled when the number of servings changes. Lines without an amount ("zout en peper") stay as they are.
- `### Heading` inside `## Ingredients` starts an ingredient group (for example "Voor de saus").
- If you fill in `from`, the page shows "Uit de keuken van …".
- `tags` are not shown, but they are searchable.
- Recipes are sorted by category (Ontbijt → Lunch → … → Hoofdgerecht → … → Dessert; see `CATEGORY_ORDER` in `book.js`; `CORE_CATEGORIES` are always shown in the chapter row, even while empty) and then alphabetically. The URL slug is made from the title.

## Files

| File | What it is |
| --- | --- |
| `index.html` | the page |
| `style.css` | styling; the colour themes are at the top |
| `book.js` | the book: rendering, page turning, chapters, search, serving scaling, theme picker |
| `build.py` | turns `recipes/*.md` into `recipes.js` |
| `recipes/` | the recipes, one Markdown file each |
| `recipes.js` | generated; don't edit by hand |
