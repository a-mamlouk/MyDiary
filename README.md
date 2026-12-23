# Diary

A mini cooking app for saving your own recipes. It runs entirely in your browser — no server, no account, no build step.

## Features

- **Recipe list** – all your recipes as cards with a thumbnail, ingredient count and servings, most recently edited first.
- **Add recipes manually** – dish name, ingredients (quantity + name) and step-by-step instructions. New empty rows appear automatically as you type.
- **Units** – each ingredient has a quantity, an optional unit picker (gram, kilo, litre, big spoon, coffee spoon) and a name. You can still type units like `200 g` straight into the quantity.
- **Add a picture** two ways:
  - **Upload picture** – pick an image from your phone or computer. It is downscaled (max 800px, JPEG) so several recipes fit in storage.
  - **From link** – paste an image URL from the internet.
- **Automatic scaling** – change the "For N people" number and ingredient quantities rescale (supports values like `200 g`, `1/2 cup`, `1 1/2 tsp`, `0,5 l`).
- **Autosave** – every change is saved instantly; a small "Saved" indicator confirms it.
- **Share a recipe** – tap **Share recipe** on a recipe page. On a phone this opens the share sheet (WhatsApp, email, AirDrop…); on a computer it downloads a `<name>.diary.json` file. Uploaded pictures are included in the file.
- **Import a recipe** – tap **Import recipe** on the list screen and pick one or more `.diary.json` files you received. They are added as new recipes and never overwrite existing ones.
- **Search and filter** – search by dish name, ingredient or tag; tap tag chips (or **Favorites**) to narrow the list.
- **Tags** – label recipes (dinner, dessert, vegetarian…) on the recipe page; type a tag and press Enter or comma. Existing tags are suggested.
- **Favorites** – tap the star on a card or recipe page. Favorites are pinned to the top of the list.
- **Full backup and restore** – **Back up all recipes** at the bottom of the list saves everything (including favorites) as one file; **Restore backup** brings it back, with a preview of what is new or updated.
- **Prep and cook time, plus notes** – optional minutes for each, and a free-text notes box for tweaks. The list card shows the total time.
- **Cooking mode** – tap **Start cooking** on a recipe: big text, tick off ingredients and steps as you go (the next step is highlighted and progress is remembered if you leave), and the screen stays on. Editing the recipe clears the ticks.
- **Built-in timers** – times written in a step ("bake 20 minutes", "1h30", "10-15 min") become one-tap timer buttons; the **Timer** button starts a custom one. Several can run at once. When one ends, the app beeps, vibrates and shows a dialog until you stop it. Timers keep their end time, so they are still correct if you leave the screen — but the alarm only sounds while the app is open.
- **Delete** a recipe from its page. Recipes that were created but left empty are discarded automatically.

## Usage

No installation needed. Either:

- Open `index.html` directly in your browser, or
- Serve the folder with any static server, e.g. `python -m http.server` and visit `http://localhost:8000`.

To use it on your phone, serve it from your computer and open `http://<your-computer-ip>:8000` on the same Wi-Fi network.

## Data & storage

- Recipes are stored in your browser's `localStorage` (key `diary.recipes.v2`), so they stay on that device and browser only.
- Sharing a recipe as a file also works as a manual backup.
- Clearing site data or browser storage **deletes your recipes**. Data is not synced between devices or browsers.
- Uploaded pictures are saved inside the recipe data; images added by link are stored as the URL only, so they need an internet connection and break if the source removes the image.
- localStorage has a limited size (typically ~5 MB). If it fills up, the app will warn you — use smaller pictures or delete a recipe.
- Recipes from the first version of the app (`diary.recipe.v1`) are migrated automatically.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Page markup for the list and editor screens |
| `style.css` | Styling |
| `app.js` | Storage, routing (`#/` and `#/r/<id>`), scaling, image handling |
