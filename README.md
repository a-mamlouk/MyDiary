# Diary

A mini cooking app for saving your own recipes. It runs entirely in your browser — no server, no account, no build step.

## Features

- **Recipe list** – all your recipes as cards with a thumbnail, ingredient count and servings, most recently edited first.
- **Add recipes manually** – dish name, ingredients (quantity + name) and step-by-step instructions. New empty rows appear automatically as you type.
- **Units** – each ingredient has a quantity, an optional unit picker (gram, kilo, litre, big spoon, coffee spoon) and a name. You can still type units like `200 g` straight into the quantity.
- **Add a picture** two ways:
  - **Upload picture** – pick an image from your phone or computer. It is downscaled (max 800px, JPEG) so several recipes fit in storage.
  - **From link** – paste an image URL from the internet.
- **Automatic scaling** – change the "For N people" number and ingredient quantities rescale (supports values like `200 g`, `1/2 cup`, `1 1/2 tsp`, `0,5 l`, `2-3 eggs`, `½ cup`). Whole pieces stay whole: 3 eggs for 2 people shows 2 eggs for 1 person (set the unit to **Piece** for this).
- **Save** – edits to a recipe are kept only when you tap **Save**. Leaving the recipe without saving discards the changes (a notice tells you). The exact amounts are kept, so scaling back to the original number of people gives the original quantities.
- **Share a recipe** – tap **Share recipe** on a recipe page (or **Select** > **Export selected** for several, or **Back up all recipes**). In the Android app this opens Android's share sheet, so you can send the file by **Bluetooth**, Nearby Share, WhatsApp, e-mail, AirDrop-like apps… In a browser on a phone it uses the browser's share sheet; on a computer it downloads a `<name>.diary.json` file. **Pictures you uploaded are inside the file**; a picture added "from link" is only a web address, so the other person needs internet to see it (upload the picture instead to make it travel with the recipe).
- **Import a recipe** – tap **Import recipe** on the list screen and pick one or more `.diary.json` files you received (files received over Bluetooth are usually in the phone's Downloads or Bluetooth folder). They are added as new recipes and never overwrite existing ones.
- **Search and filter** – search by dish name, ingredient or tag; tap tag chips (or **Favorites**) to narrow the list.
- **Tags** – label recipes (dinner, dessert, vegetarian…) on the recipe page; type a tag and press Enter or comma. Existing tags are suggested.
- **Favorites** – tap the star on a card or recipe page. Favorites are pinned to the top of the list.
- **Full backup and restore** – **Back up all recipes** at the bottom of the list saves everything (recipes, favorites, meal plan, shopping list and storage) as one file; **Restore backup** brings it back, with a preview of what is new or updated.
- **Prep and cook time, plus notes** – optional minutes for each, and a free-text notes box for tweaks. The list card shows the total time.
- **Cooking mode** – tap **Start cooking** on a recipe: big text, tick off ingredients and steps as you go (the next step is highlighted and progress is remembered if you leave), and the screen stays on. Editing the recipe clears the ticks.
- **Built-in timers** – times written in a step ("bake 20 minutes", "1h30", "10-15 min") become one-tap timer buttons; the **Timer** button starts a custom one. Several can run at once. When one ends, the app beeps, vibrates and shows a dialog until you stop it. Timers keep their end time, so they are still correct if you leave the screen — but the alarm only sounds while the app is open.
- **Shopping list** – add your own items with an amount, a unit and a name (like a recipe row), or tap **Add to shopping list** on a recipe. Lines with the same item and unit are stacked, and units are understood (800 g + 300 g = 1.1 kg, big spoon = tbsp). Each line shows which recipes it is for (e.g. "Couscous ×2"); tap the pencil to change an item's amount, unit or name (the row then becomes your own line, no longer tied to planned meals); tick items off as you shop (ticked ones sink to the bottom), then tap **I bought these** to move them into **Storage** (or **Clear ticked** to just drop them). The number of open items shows on the tab.
- **Meal planner** – the **Meal plan** tab shows a Monday–Sunday week. Tap **+ Add meal** on a day, pick breakfast / lunch / dinner / snack and a recipe, and move between weeks with the arrows. Deleting a recipe removes it from the plan.
- **Storage** – the **Storage** tab is what you have at home: add items by hand, or let **I bought these** fill it (the same item and unit stack, 500 g + 300 g = 800 g). Under each item you see how much the planned meals will use and a warning if that is more than you have.
- **Stock-aware planning** – when you plan a meal (or tap **Add to shopping list** / **Put on shopping list**), only what storage can't cover goes on the shopping list; the toast says how many ingredients were already in storage. Storage is shared: what other planned meals (today or later, not cooked yet) will use is not counted as available, so two meals that need the same couscous can't both claim your last one. Changing a meal's number of people re-checks storage.
- **Planner ↔ shopping list** – by default, planning a meal (today or later) adds its ingredients to the shopping list, and planning it twice stacks them (2 couscous meals → 2 couscous). Removing a meal from the plan takes its ingredients off the list again, unless you already ticked them as bought. Tick the circle on a meal to mark it **cooked**: its ingredients were used, so they are taken out of storage (as much as you had), its lines come off the shopping list, and the meal is crossed out. Untick it to undo: what was used goes back to storage (tap **Put on shopping list** to re-check what you need to buy). **Clear this week's meals** removes the whole displayed week and takes those ingredients off the list too. You can switch this off with the checkbox on the planner; **Add this week's meals to the list** then adds them on demand (it never adds the same meal twice). Each planned meal has its own **number of people** (set it when you add the meal, or with the − / + on the meal): the shopping quantities scale with it, and lines you removed by hand stay removed. **Update shopping list** on a meal puts its ingredients back (replacing the ones not bought yet).
- **Undo** – deleting anything (a recipe, ingredient, step, picture, meal, shopping or storage item, clearing the list or the week) shows an **Undo** button for a few seconds instead of asking "are you sure?". Undo only puts back what that delete removed.
- **Dark mode** – the **Theme** button at the bottom of the recipe list cycles Auto (follows your phone) / Light / Dark.
- **Offline / installable (PWA)** – when the app is served from a website, it works offline after the first visit and can be installed to the home screen (**Install app** button, or the browser's menu). Pictures added by link still need internet.
- **Delete** a recipe from its page. Recipes that were created but left empty are discarded automatically.

## Usage

No installation needed. Either:

- Open `index.html` directly in your browser, or
- Serve the folder with any static server, e.g. `python -m http.server` and visit `http://localhost:8000`.

To use it on your phone, serve it from your computer and open `http://<your-computer-ip>:8000` on the same Wi-Fi network.

## Use it as an installable web app (PWA)

The Android app doesn't need this (its files are already on the phone). To use Diary as a web app on any device:

1. Run `npm run prepare-web` – this creates the `www/` folder (app files, `manifest.webmanifest`, `sw.js` with the version stamped in, icons).
2. Upload the **contents of `www/`** to any static HTTPS host (GitHub Pages, Netlify, ...). Service workers only run on `https://` (or `localhost`).
3. Open the address on your phone, then use **Install app** / "Add to Home screen". After the first visit it opens offline. A new release (new version in `version.json`) is picked up the next time you open it online.

Your recipes stay in that browser's local storage, separate from the Android app's data – use **Back up all recipes** / **Restore backup** to move them between the two.

## Data & storage

- Everything (recipes with their pictures, meal plan, shopping list, storage, cooking progress) is saved in your browser's **IndexedDB**, so it stays on that device and browser only. IndexedDB has no 5 MB limit: it can hold as much as the device allows (typically hundreds of MB or more), and the app asks the browser to keep the data even when space is low. Each recipe is saved on its own, so editing one doesn't rewrite the others.
- Only tiny settings (theme, "add planned meals to the list", the one-time thank-you) use `localStorage`.
- If IndexedDB isn't available, the app falls back to `localStorage` automatically (limited to ~5 MB; it warns you when it can't save).
- Data from the older `localStorage` versions is copied into IndexedDB the first time the new version opens, checked, and only then removed from `localStorage`.
- Sharing a recipe as a file, and **Back up all recipes**, also work as manual backups.
- Clearing site data or browser storage **deletes your recipes**. Data is not synced between devices or browsers.
- Uploaded pictures are saved inside the recipe (downscaled to 800 px); images added by link are stored as the URL only, so they need an internet connection and break if the source removes the image.
- Recipes from the very first version of the app (`diary.recipe.v1`) are migrated automatically.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Page markup for the list and editor screens |
| `style.css` | Styling |
| `storage.js` | Saving and loading: IndexedDB (with a localStorage fallback and the one-time migration) |
| `app.js` | Routing (`#/`, `#/r/<id>`, `#/plan`, `#/shop`, `#/storage`), scaling, image handling |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA: install info, offline cache, app icons (`node scripts/make-pwa-icons.js` re-creates the icons) |
