# Diary

A mini cooking app for saving your own recipes. It runs entirely in your browser — no server, no account, no build step.

## Features

- **Recipe list** – all your recipes as cards with a thumbnail, ingredient count and servings, most recently edited first.
- **Add recipes manually** – dish name, ingredients (quantity + name) and step-by-step instructions. New empty rows appear automatically as you type.
- **Add a picture** two ways:
  - **Upload picture** – pick an image from your phone or computer. It is downscaled (max 800px, JPEG) so several recipes fit in storage.
  - **From link** – paste an image URL from the internet.
- **Automatic scaling** – change the "For N people" number and ingredient quantities rescale (supports values like `200 g`, `1/2 cup`, `1 1/2 tsp`, `0,5 l`).
- **Autosave** – every change is saved instantly; a small "Saved" indicator confirms it.
- **Delete** a recipe from its page. Recipes that were created but left empty are discarded automatically.

## Usage

No installation needed. Either:

- Open `index.html` directly in your browser, or
- Serve the folder with any static server, e.g. `python -m http.server` and visit `http://localhost:8000`.

To use it on your phone, serve it from your computer and open `http://<your-computer-ip>:8000` on the same Wi-Fi network.

## Data & storage

- Recipes are stored in your browser's `localStorage` (key `diary.recipes.v2`), so they stay on that device and browser only.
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
