const $ = (id) => document.getElementById(id);

// Everything runs inside this function so the data can be read from IndexedDB (async) before the first screen is drawn.
(async () => {
/* ---------- storage ---------- */
let storageWarnedAt = 0;
const storage = await createStorage(() => { // a write failed (usually: the device is out of space)
  if (Date.now() - storageWarnedAt < 5000) return;
  storageWarnedAt = Date.now();
  alert("Couldn't save your changes - the device storage is full. Try a smaller picture or delete a recipe.");
});
const state = await storage.loadAll();

let recipes = (Array.isArray(state.recipes) ? state.recipes : [])
  .filter((r) => r && typeof r.id === "string")
  .map((r) => ({
    ...r, tags: cleanTags(r.tags), favorite: r.favorite === true,
    ingredients: Array.isArray(r.ingredients) ? r.ingredients : [], steps: Array.isArray(r.steps) ? r.steps : [],
    prepTime: minutes(r.prepTime), cookTime: minutes(r.cookTime), notes: typeof r.notes === "string" ? r.notes : "",
  }));

// Saving a recipe you are editing is delayed a moment (typing = many saves) and written on its own;
// anything bigger (delete, import, undo) saves the whole list.
let pendingSave = new Set(), pendingTimer = 0;
function persistRecipes(only) {
  if (only) {
    pendingSave.add(only);
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flushRecipes, 300);
    return;
  }
  pendingSave.clear();
  clearTimeout(pendingTimer);
  storage.saveRecipes(recipes, null);
}
function flushRecipes() {
  clearTimeout(pendingTimer);
  const list = [...pendingSave].filter((r) => recipes.includes(r)); // skip ones deleted in the meantime
  pendingSave.clear();
  if (list.length) storage.saveRecipes(recipes, list);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flushRecipes(); });
window.addEventListener("pagehide", flushRecipes);

function uid() { return Math.random().toString(36).slice(2, 10); }
function blankRecipe() {
  return { id: uid(), title: "", image: "", servings: 2, ingredients: [], steps: [], tags: [], favorite: false, prepTime: 0, cookTime: 0, notes: "", updated: Date.now() };
}

// whole minutes, 0 = not set
function minutes(v) { const n = Math.round(Number(v)); return n > 0 ? Math.min(n, 9999) : 0; }
function fmtMin(n) { return n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? " " + (n % 60) + " min" : ""}` : `${n} min`; }

// trimmed, de-duplicated (ignoring case), max 30 chars each
function cleanTags(list) {
  const seen = new Set(), out = [];
  for (const t of Array.isArray(list) ? list : []) {
    const tag = (typeof t === "string" ? t : "").trim().replace(/\s+/g, " ").slice(0, 30);
    if (tag && !seen.has(tag.toLowerCase())) { seen.add(tag.toLowerCase()); out.push(tag); }
  }
  return out;
}
const allTags = () => cleanTags(recipes.flatMap((r) => r.tags || [])).sort((a, b) => a.localeCompare(b));

let saveTimer;
let dirty = false; // the recipe open in the editor has changes that are not saved yet
const clone = (o) => JSON.parse(JSON.stringify(o));

// The editor works on a copy: nothing reaches the saved list until Save is pressed.
// Compares what the recipe contains, ignoring the empty row kept at the bottom of each list
// and the internal number fields (so going back to the same amounts counts as no change).
function recipeText(r) {
  const plain = {
    ...r,
    ingredients: r.ingredients.filter((i) => !ingEmpty(i)).map((i) => ({ qty: i.qty, unit: i.unit, name: i.name })),
    steps: r.steps.filter((s) => !stepEmpty(s)).map((s) => ({ text: s.text })),
    updated: 0,
  };
  const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); // same key order every time
  return JSON.stringify(plain, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(byKey)) : v));
}
function hasUnsavedChanges() {
  const saved = recipes.find((r) => r.id === current.id);
  return !saved || recipeText(saved) !== recipeText(current);
}

// after every edit: Save is enabled only when the recipe differs from the saved one
function save() {
  const changed = hasUnsavedChanges();
  dirty = changed;
  $("saveBtn").disabled = !changed;
  const el = $("saved");
  clearTimeout(saveTimer);
  if (changed) {
    el.textContent = "Not saved yet";
    el.classList.add("show");
  } else {
    el.classList.remove("show");
  }
}

function saveRecipe() {
  if (!current) return;
  const done = clone(current);
  done.updated = Date.now();
  const i = recipes.findIndex((r) => r.id === done.id);
  if (i < 0) recipes.push(done); else recipes[i] = done;
  if (cookState[done.id]) { delete cookState[done.id]; saveCook(); } // edited recipe: old check marks no longer line up
  current = clone(done); // keep editing a separate copy, so unsaved edits never reach the saved list
  dirty = false;
  persistRecipes(done);
  flushRecipes();
  $("saveBtn").disabled = true;
  const el = $("saved");
  el.textContent = "Saved";
  el.classList.add("show");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => el.classList.remove("show"), 1500);
}

// Leaving the editor throws away anything that was not saved.
function leaveEditor() {
  if (current && dirty) toast("Changes not saved");
  current = null;
  dirty = false;
}

/* ---------- routing ---------- */
let current = null;

function route() {
  const h = location.hash;
  const m = h.match(/^#\/r\/(\w+)(\/cook)?/);
  const r = m && recipes.find((x) => x.id === m[1]);
  if (current && !(r && !m[2] && r.id === current.id)) leaveEditor(); // going anywhere but back to this recipe's editor
  ["listView", "editView", "cookView", "planView", "shopView", "storageView"].forEach((id) => { $(id).hidden = true; });
  // the three top-level screens share the tab bar
  const tab = r ? null : h === "#/plan" ? "plan" : h === "#/shop" ? "shop" : h === "#/storage" ? "storage" : "list";
  $("tabs").hidden = !tab;
  $("tabs").querySelectorAll("a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  if (!(r && m[2])) leaveCook();
  if (r && m[2]) showCook(r);
  else if (r) showEditor(r);
  else if (tab === "plan") showPlan();
  else if (tab === "shop") showShop();
  else if (tab === "storage") showStorage();
  else showList();
}
window.addEventListener("hashchange", route);

/* ---------- list screen ---------- */
let query = "";
let favOnly = false;
let activeTags = new Set();

function showList() {
  current = null;
  // drop recipes that were created but never filled in
  const filled = recipes.filter((r) => r.title.trim() || r.image || r.notes.trim() || r.tags.length || r.prepTime || r.cookTime
    || r.ingredients.some((i) => i.name.trim()) || r.steps.some((s) => s.text.trim()));
  if (filled.length !== recipes.length) { recipes = filled; persistRecipes(); }

  $("editView").hidden = true;
  $("listView").hidden = false;
  document.title = "Diary";

  selected = new Set([...selected].filter((id) => recipes.some((r) => r.id === id)));
  renderFilters();
  renderCards();
  updateSelectUI();
}

const STAR_SVG = (filled) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.2 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z"/></svg>`;

function matches(r) {
  if (favOnly && !r.favorite) return false;
  if (activeTags.size && ![...activeTags].every((t) => r.tags.some((x) => x.toLowerCase() === t.toLowerCase()))) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return q.split(/\s+/).every((word) =>
    r.title.toLowerCase().includes(word) ||
    r.tags.some((t) => t.toLowerCase().includes(word)) ||
    r.ingredients.some((i) => i.name.toLowerCase().includes(word)));
}

function renderFilters() {
  const tags = allTags();
  // forget filters that no longer exist (e.g. the last recipe with that tag was deleted)
  activeTags = new Set([...activeTags].filter((t) => tags.some((x) => x.toLowerCase() === t.toLowerCase())));
  if (!recipes.some((r) => r.favorite)) favOnly = false;

  $("search").value = query;
  $("searchBar").hidden = recipes.length === 0;
  const box = $("filters");
  box.innerHTML = "";
  const chip = (label, on, onClick, cls = "") => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip " + cls; b.textContent = label;
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
    b.addEventListener("click", () => { onClick(); renderFilters(); renderCards(); });
    box.append(b);
  };
  if (recipes.some((r) => r.favorite)) chip("\u2605 Favorites", favOnly, () => { favOnly = !favOnly; }, "fav");
  tags.forEach((t) => chip(t, activeTags.has(t), () => { if (activeTags.has(t)) activeTags.delete(t); else activeTags.add(t); }));
  box.hidden = box.children.length === 0;
}

function renderCards() {
  const list = $("recipeList");
  list.innerHTML = "";
  const shown = recipes.filter(matches)
    .sort((a, b) => (b.favorite - a.favorite) || (b.updated - a.updated)); // favourites first, then most recently edited
  shown.forEach((r) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "card";
    a.href = "#/r/" + r.id;
    if (selecting) {
      const cb = document.createElement("input");
      cb.type = "checkbox"; cb.className = "check"; cb.tabIndex = -1;
      cb.checked = selected.has(r.id);
      a.classList.toggle("selected", cb.checked);
      a.prepend(cb);
      a.addEventListener("click", (e) => {
        e.preventDefault();
        if (selected.has(r.id)) selected.delete(r.id); else selected.add(r.id);
        cb.checked = selected.has(r.id);
        a.classList.toggle("selected", cb.checked);
        updateSelectUI();
      });
    }
    const thumb = document.createElement("div");
    thumb.className = "thumb";
    if (r.image) thumb.style.backgroundImage = `url("${r.image.replace(/"/g, "%22")}")`;
    const txt = document.createElement("div");
    txt.className = "card-text";
    const h = document.createElement("h3");
    h.textContent = r.title.trim() || "Untitled dish";
    const p = document.createElement("p");
    const n = r.ingredients.filter((i) => i.name.trim()).length;
    const total = (r.prepTime || 0) + (r.cookTime || 0);
    p.textContent = `${n} ingredient${n === 1 ? "" : "s"} \u00b7 ${r.servings} ${r.servings === 1 ? "person" : "people"}` + (total ? ` \u00b7 ${fmtMin(total)}` : "");
    txt.append(h, p);
    if (r.tags.length) {
      const t = document.createElement("p");
      t.className = "card-tags";
      t.textContent = r.tags.map((x) => "#" + x).join("  ");
      txt.append(t);
    }
    a.append(thumb, txt);
    if (!selecting) {
      const star = document.createElement("button");
      star.type = "button"; star.className = "icon-btn star"; star.innerHTML = STAR_SVG(r.favorite);
      star.classList.toggle("on", r.favorite);
      star.setAttribute("aria-label", r.favorite ? "Remove from favorites" : "Add to favorites");
      star.setAttribute("aria-pressed", r.favorite);
      star.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation();
        r.favorite = !r.favorite;
        persistRecipes(r);
        renderFilters(); renderCards();
      });
      a.append(star);
    }
    li.append(a);
    list.append(li);
  });
  const filtering = query.trim() || favOnly || activeTags.size;
  $("emptyMsg").hidden = recipes.length > 0;
  $("noMatch").hidden = !(recipes.length > 0 && shown.length === 0 && filtering);
  $("backupBar").hidden = selecting;
  $("backupBtn").hidden = !hasAnything();
}

// a backup is worth making as soon as there is anything at all to keep
const hasAnything = () => recipes.length > 0 || shop.length > 0 || pantry.length > 0 || Object.keys(plan).length > 0;

$("search").addEventListener("input", (e) => { query = e.target.value; renderCards(); });
$("clearFilters").addEventListener("click", () => {
  query = ""; favOnly = false; activeTags.clear();
  renderFilters(); renderCards();
});

/* ---------- multi-select ---------- */
let selecting = false;
let selected = new Set();

function updateSelectUI() {
  $("selectBtn").textContent = selecting ? "Cancel" : "Select";
  $("selectBtn").hidden = !selecting && recipes.length === 0;
  $("importLabel").hidden = selecting;
  $("newBtn").hidden = selecting;
  $("selectBar").hidden = !selecting;
  $("backupBar").hidden = selecting;
  $("deleteSelBtn").disabled = selected.size === 0;
  $("deleteSelLabel").textContent = selected.size ? `Delete (${selected.size})` : "Delete";
  $("exportBtn").disabled = selected.size === 0;
  $("exportBtn").textContent = selected.size ? `Export selected (${selected.size})` : "Export selected";
}

$("deleteSelBtn").addEventListener("click", () => {
  const n = selected.size;
  if (!n) return;
  withUndo(["recipes", "plan", "shop"], () => {
    recipes = recipes.filter((r) => !selected.has(r.id));
    selected.clear();
    selecting = false;
    persistRecipes();
    showList();
    return `Deleted ${n} recipe${n === 1 ? "" : "s"}`;
  });
});

$("selectBtn").addEventListener("click", () => {
  selecting = !selecting;
  selected.clear();
  showList();
});

$("newBtn").addEventListener("click", () => {
  const r = blankRecipe();
  recipes.push(r);
  location.hash = "#/r/" + r.id;
});

/* ---------- editor screen ---------- */
function showEditor(original) {
  if (!current || current.id !== original.id) { // a new visit starts from the saved version
    current = clone(original);
    dirty = false;
    $("saved").classList.remove("show");
    $("saveBtn").disabled = true;
  }
  const r = current;
  $("listView").hidden = true;
  $("editView").hidden = false;
  $("linkForm").hidden = true;
  document.title = (r.title.trim() || "New recipe") + " - Diary";
  window.scrollTo(0, 0);

  $("title").value = r.title;
  $("servings").value = r.servings;
  renderFav();
  renderTags();
  $("prepTime").value = r.prepTime || "";
  $("cookTime").value = r.cookTime || "";
  $("notes").value = r.notes || "";
  requestAnimationFrame(() => autosize($("notes")));
  renderPhoto();
  renderList($("ingredients"), r.ingredients, ingredientRow, ingEmpty);
  renderList($("steps"), r.steps, stepRow, stepEmpty);
}

$("title").addEventListener("input", (e) => { current.title = e.target.value; save(); });

$("prepTime").addEventListener("input", (e) => { current.prepTime = minutes(e.target.value); save(); });
$("cookTime").addEventListener("input", (e) => { current.cookTime = minutes(e.target.value); save(); });
$("notes").addEventListener("input", (e) => { current.notes = e.target.value; autosize(e.target); save(); });
$("shopBtn").addEventListener("click", () => {
  shopToast(addRecipeToShop(current));
});
$("cookBtn").addEventListener("click", () => { location.hash = "#/r/" + current.id + "/cook"; });

function renderFav() {
  const b = $("favBtn");
  b.innerHTML = STAR_SVG(current.favorite);
  b.classList.toggle("on", current.favorite);
  b.setAttribute("aria-pressed", current.favorite);
  b.setAttribute("aria-label", current.favorite ? "Remove from favorites" : "Add to favorites");
}
$("favBtn").addEventListener("click", () => {
  current.favorite = !current.favorite;
  renderFav(); save(false);
});

$("saveBtn").addEventListener("click", saveRecipe);

/* ---------- tags ---------- */
function renderTags() {
  const box = $("tagList");
  box.innerHTML = "";
  current.tags.forEach((t) => {
    const chip = document.createElement("span");
    chip.className = "chip tag";
    chip.append(t);
    const x = document.createElement("button");
    x.type = "button"; x.textContent = "\u00d7"; x.setAttribute("aria-label", "Remove tag " + t);
    x.addEventListener("click", () => {
      current.tags = current.tags.filter((y) => y !== t);
      renderTags(); save();
    });
    chip.append(x);
    box.append(chip);
  });
  // suggestions: tags used elsewhere that this recipe doesn't have yet
  const dl = $("tagSuggestions");
  dl.innerHTML = "";
  allTags().filter((t) => !current.tags.some((y) => y.toLowerCase() === t.toLowerCase()))
    .forEach((t) => dl.append(new Option(t)));
}

function addTagsFromInput() {
  const input = $("tagInput");
  const typed = input.value.split(",");
  input.value = "";
  const next = cleanTags([...current.tags, ...typed]);
  if (next.length === current.tags.length) return;
  current.tags = next;
  renderTags(); save();
}
$("tagInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); addTagsFromInput(); }
});
$("tagInput").addEventListener("input", (e) => {
  if (e.target.value.includes(",")) addTagsFromInput(); // comma ends a tag
});
$("tagInput").addEventListener("change", addTagsFromInput); // also picks up datalist choices and blur

$("deleteBtn").addEventListener("click", () => {
  withUndo(["recipes", "plan", "shop"], () => {
    const name = current.title.trim() || "Untitled dish";
    recipes = recipes.filter((r) => r.id !== current.id); // current is a copy, so match by id
    current = null;
    persistRecipes();
    location.hash = "#/";
    return `Deleted "${name}"`;
  });
});

/* ---------- share / import ---------- */
const FORMAT = "diary-recipe";

// e.g. 1050_12232026 = 10:50 on 12/23/2026
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}${p(d.getMinutes())}_${p(d.getMonth() + 1)}${p(d.getDate())}${d.getFullYear()}`;
}

function fileName(r) {
  // keeps letters from any language (é, ü, Arabic...), digits, spaces and dashes
  const base = (r.title.trim() || "recipe").replace(/[^\p{L}\p{M}\p{N}\- ]+/gu, "").trim().replace(/\s+/g, "-") || "recipe";
  return `${base}_${stamp()}.diary.json`;
}

const BUNDLE_FORMAT = "diary-recipes";

function exportable(r, withFavorite = false) {
  const recipe = { ...r }; // keeps id + updated so a re-import can update the same recipe
  if (!withFavorite) delete recipe.favorite; // a star is personal: only backups carry it
  recipe.ingredients = recipe.ingredients.filter((i) => !ingEmpty(i));
  recipe.steps = recipe.steps.filter((s) => !stepEmpty(s));
  return recipe;
}

// Inside the Android app the browser's share/download don't work, so a small native plugin (FileSharePlugin.java) is used:
// the file is written to the app's cache and handed to Android's share sheet (Bluetooth, Nearby Share, WhatsApp, e-mail...).
function nativePlugin(name) {
  const cap = window.Capacitor;
  if (!cap || !(cap.isNativePlatform && cap.isNativePlatform())) return null;
  try { return (cap.Plugins && cap.Plugins[name]) || cap.registerPlugin(name); } catch { return null; }
}

// pieces of ~512k characters, never cutting an emoji in half
function chunksOf(text, size = 512 * 1024) {
  const out = [];
  for (let i = 0; i < text.length;) {
    let end = Math.min(i + size, text.length);
    const c = text.charCodeAt(end - 1);
    if (end < text.length && c >= 0xd800 && c <= 0xdbff) end--; // ends on the first half of a pair
    out.push(text.slice(i, end));
    i = end;
  }
  return out.length ? out : [""];
}

// Resolves "share", "save" or null. Tapping outside the box does nothing; Cancel / Back close it with null.
function askExportChoice() {
  const dlg = $("exportDialog");
  return new Promise((resolve) => {
    let choice = null;
    const done = (c) => { choice = c; dlg.close(); };
    $("exportShare").onclick = () => done("share");
    $("exportSave").onclick = () => done("save");
    $("exportCancel").onclick = () => done(null);
    dlg.addEventListener("close", () => resolve(choice), { once: true });
    dlg.showModal();
  });
}

async function shareFile(file, title) {
  const FileShare = nativePlugin("FileShare");
  if (FileShare) {
    try {
      const parts = chunksOf(await file.text());
      for (let k = 0; k < parts.length; k++) await FileShare.writeChunk({ filename: file.name, text: parts[k], append: k > 0 });
      const choice = await askExportChoice();
      if (choice === "share") {
        await FileShare.share({ filename: file.name, title });
      } else if (choice === "save") {
        try { await FileShare.save({ filename: file.name }); toast("Saved"); }
        catch (e) { if (!/cancel/i.test(String(e && (e.message || e)))) throw e; }
      }
      return; // anything else (Cancel, Back) does nothing
    } catch (err) {
      console.warn("Native share failed, trying the browser way:", err);
    }
  }
  // The share sheet is for phones/tablets; desktop browsers often show nothing, so they just download.
  const touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch (err) {
      if (err.name === "AbortError") return; // user closed the share sheet
    }
  }
  // fallback: download the file
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("shareBtn").addEventListener("click", () => {
  const r = current;
  const json = JSON.stringify({ format: FORMAT, version: 1, recipe: exportable(r) }, null, 2);
  shareFile(new File([json], fileName(r), { type: "application/json" }), r.title.trim() || "Recipe");
});

// Several recipes go out as ONE file, so there is only one thing to send.
$("exportBtn").addEventListener("click", () => {
  const picked = recipes.filter((r) => selected.has(r.id));
  if (!picked.length) return;
  const json = JSON.stringify({ format: BUNDLE_FORMAT, version: 1, recipes: picked.map(exportable) }, null, 2);
  const name = picked.length === 1 ? fileName(picked[0]) : `diary-${picked.length}-recipes_${stamp()}.diary.json`;
  shareFile(new File([json], name, { type: "application/json" }), `${picked.length} recipe${picked.length === 1 ? "" : "s"}`);
  selecting = false;
  selected.clear();
  showList();
});

function sanitizeImported(data) {
  const r = data && data.format === FORMAT && data.recipe;
  if (!r || typeof r !== "object") return null;
  const str = (v) => (typeof v === "string" ? v : "");
  const servings = parseInt(r.servings, 10);
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).map((i) => {
    const qty = str(i && i.qty);
    const parsed = parseQty(qty);
    // a backup keeps the exact amount (e.g. 1.5 shown as 2), so scaling after a restore is still right
    const exact = i && typeof i.num === "number" && isFinite(i.num) ? { num: i.num, to: typeof i.to === "number" ? i.to : null } : {};
    if (i && typeof i.count === "boolean") exact.count = i.count;
    return { qty, unit: str(i && i.unit), name: str(i && i.name), ...parsed, ...exact };
  });
  const steps = (Array.isArray(r.steps) ? r.steps : []).map((s) => ({ text: str(s && s.text) }));
  const image = str(r.image);
  return {
    id: /^\w{1,32}$/.test(r.id) ? r.id : uid(), // files from before ids were exported get a fresh one
    title: str(r.title),
    image: /^(https?:|data:image\/)/.test(image) ? image : "",
    servings: servings >= 1 ? servings : 2,
    ingredients, steps,
    tags: cleanTags(r.tags),
    prepTime: minutes(r.prepTime), cookTime: minutes(r.cookTime),
    notes: str(r.notes).slice(0, 5000),
    favorite: r.favorite === true ? true : undefined, // undefined = file says nothing, keep my own star
    // the sender's edit time, so we can tell which copy is newer
    updated: Number.isFinite(r.updated) ? r.updated : Date.now(),
  };
}

$("importFile").addEventListener("change", (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  importFiles(files, "Import recipes");
});
$("restoreFile").addEventListener("change", (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  importFiles(files, "Restore backup");
});

/* ---------- full backup ---------- */
// A backup is the normal bundle format with every recipe (and your stars), so restoring is just an import.
$("backupBtn").addEventListener("click", () => {
  if (!hasAnything()) return;
  const json = JSON.stringify({ format: BUNDLE_FORMAT, version: 1, backup: true, recipes: recipes.map((r) => exportable(r, true)), plan, shopping: shop, storage: pantry }, null, 2);
  const n = recipes.length;
  shareFile(new File([json], `diary-backup-${n}-recipes_${stamp()}.diary.json`, { type: "application/json" }), `Diary backup (${n} recipe${n === 1 ? "" : "s"})`);
});

async function importFiles(files, title) {
  const candidates = [];
  const extras = { plan: [], shop: [], storage: [] }; // meal plan + shopping list that came inside a backup
  let failed = 0;
  for (const f of files) {
    try {
      const data = JSON.parse(await f.text());
      const isBundle = !!data && data.format === BUNDLE_FORMAT;
      if (isBundle) {
        extras.plan.push(sanitizePlan(data.plan));
        extras.shop.push(...sanitizeShop(data.shopping));
        extras.storage.push(...sanitizePantry(data.storage));
      }
      const items = isBundle && Array.isArray(data.recipes)
        ? data.recipes.map((recipe) => sanitizeImported({ format: FORMAT, recipe }))
        : [sanitizeImported(data)];
      const ok = items.filter(Boolean);
      candidates.push(...ok);
      if (!ok.length && !isBundle) failed++; // a backup with no recipes in it is still a valid file
    } catch { failed++; }
  }
  if (failed) alert(failed === files.length ? "That file isn't a Diary recipe." : `${failed} file(s) weren't valid Diary recipes and were skipped.`);
  if (candidates.length || hasExtras(extras)) openImportPreview(candidates, title, extras);
}

function hasExtras(x) {
  return x.plan.some((p) => Object.keys(p).length > 0) || x.shop.length > 0 || x.storage.length > 0;
}

/* ---------- import preview ---------- */
// "new" = not in your diary, "update" = incoming copy is newer, "same" = you already have it or newer
function importStatus(item) {
  const mine = recipes.find((r) => r.id === item.id);
  if (!mine) return "new";
  return item.updated > mine.updated ? "update" : "same";
}
const STATUS_LABEL = { new: "New", update: "Update", same: "Already up to date" };

function openImportPreview(candidates, title = "Import recipes", extras = null) {
  const dlg = $("importDialog");
  $("importTitle").textContent = title;
  const list = $("importList");
  list.innerHTML = "";
  const boxes = candidates.map((item) => {
    const status = importStatus(item);
    const li = document.createElement("li");
    const label = document.createElement("label");
    label.className = "import-row";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = status !== "same"; // the default is "everything that would change something"
    const txt = document.createElement("div");
    const h = document.createElement("h3");
    h.textContent = item.title.trim() || "Untitled dish";
    const n = item.ingredients.filter((i) => i.name.trim()).length;
    const p = document.createElement("p");
    p.textContent = `${n} ingredient${n === 1 ? "" : "s"} · ${item.steps.filter((s) => s.text.trim()).length} steps`;
    txt.append(h, p);
    const badge = document.createElement("span");
    badge.className = "badge " + status;
    badge.textContent = STATUS_LABEL[status];
    label.append(cb, txt, badge);
    li.append(label);
    list.append(li);
    cb.addEventListener("change", refresh);
    return cb;
  });

  function refresh() {
    const n = boxes.filter((b) => b.checked).length;
    const listsOn = !!extras && hasExtras(extras); // a backup's plan / shopping list / storage can be restored without any recipe
    $("importConfirm").textContent = n ? `Import selected (${n})` : listsOn ? "Restore lists" : "Import selected";
    $("importConfirm").disabled = n === 0 && !listsOn;
    $("importAll").textContent = n === boxes.length ? "Select none" : "Select all";
  }
  $("importAll").onclick = () => {
    const all = boxes.some((b) => !b.checked);
    boxes.forEach((b) => { b.checked = all; });
    refresh();
  };
  $("importCancel").onclick = () => dlg.close();
  $("importConfirm").onclick = () => {
    let added = 0, replaced = 0;
    candidates.forEach((item, k) => {
      if (!boxes[k].checked) return;
      const i = recipes.findIndex((r) => r.id === item.id);
      if (i < 0) { item.favorite = item.favorite === true; recipes.push(item); added++; }
      else { item.favorite = item.favorite ?? recipes[i].favorite ?? false; recipes[i] = item; replaced++; } // explicit choice, so even "already up to date" overwrites
    });
    if (extras) applyExtras(extras);
    dlg.close();
    persistRecipes();
    showList();
  };
  refresh();
  dlg.showModal();
}

/* ---------- scaling ---------- */
// Quantity text like "200 g", "1/2 cup", "1 1/2 tsp", "0,5 l" -> number + rest.
// "½" and "1½" are read as "1/2" and "1 1/2"
const FRACTION_CHARS = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅛": "1/8" };
function parseQty(text) {
  const t = text
    .replace(/(\d)\s*([½⅓⅔¼¾⅛])/g, "$1 $2")
    .replace(/[½⅓⅔¼¾⅛]/g, (c) => FRACTION_CHARS[c]);
  const num1 = (raw) => {
    if (raw.includes("/")) {
      const parts = raw.split(/\s+/);
      const [a, b] = parts[parts.length - 1].split("/").map(Number);
      return (parts.length === 2 ? Number(parts[0]) : 0) + a / b;
    }
    return Number(raw.replace(",", "."));
  };
  // a range such as "2-3" or "2 to 3": num is the low end, to is the high end
  const range = t.match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:-|\u2013|to)\s*(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (range) {
    const a = num1(range[1]), b = num1(range[2]);
    if (isFinite(a) && isFinite(b)) return { num: a, to: b, rest: range[3] ? " " + range[3] : "" };
  }
  const m = t.match(/^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!m) return { num: null, to: null, rest: text };
  const num = num1(m[1]);
  return { num: isFinite(num) ? num : null, to: null, rest: m[2] ? " " + m[2] : "" };
}

function formatNum(n) {
  return String(Math.round(n * 100) / 100);
}

// A whole amount of pieces ("3 eggs") is shown in whole pieces: 1.5 becomes 2. The exact number is kept underneath,
// so going back to the original number of people still gives 3.
const wholeAmount = (x) => Number.isInteger(x.num) && x.num >= 1 && x.to == null;
function countItem(i) {
  const whole = i.count !== undefined ? i.count : wholeAmount(i);
  return whole && (i.unit === "Piece" || (!i.unit && !i.rest));
}
function showQty(it) {
  const shown = (n) => formatNum(countItem(it) ? Math.max(1, Math.round(n)) : n);
  it.qty = shown(it.num) + (it.to != null ? "-" + shown(it.to) : "") + it.rest;
}

function scaleIngredients(ratio) {
  current.ingredients.forEach((it) => {
    if (it.num == null) Object.assign(it, parseQty(it.qty || "")); // e.g. migrated data
    if (it.num == null) return;
    if (it.count === undefined) it.count = wholeAmount(it); // remember whether it was a whole amount before scaling
    it.num *= ratio; // keep full precision so 2 -> 3 -> 2 returns to the original
    if (it.to != null) it.to *= ratio;
    showQty(it);
  });
  renderList($("ingredients"), current.ingredients, ingredientRow, ingEmpty);
}

$("servings").addEventListener("input", (e) => {
  const next = parseInt(e.target.value, 10);
  if (!(next >= 1)) return; // ignore empty / invalid while typing
  const ratio = next / current.servings;
  current.servings = next;
  if (ratio !== 1) scaleIngredients(ratio);
  save();
});

/* ---------- picture ---------- */
function renderPhoto() {
  const has = !!current.image;
  $("photoImg").hidden = !has;
  $("photoEmpty").hidden = has;
  $("photoEmpty").textContent = "No picture yet";
  $("removeImg").hidden = !has;
  if (has) $("photoImg").src = current.image;
}

$("file").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const img = new Image();
  const url = URL.createObjectURL(f);
  img.onload = () => {
    // downscale so the pictures stay small
    const max = 800, scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    current.image = c.toDataURL("image/jpeg", 0.7);
    URL.revokeObjectURL(url);
    renderPhoto(); save();
  };
  img.src = url;
  e.target.value = "";
});

$("linkBtn").addEventListener("click", () => {
  $("linkForm").hidden = !$("linkForm").hidden;
  if (!$("linkForm").hidden) $("linkInput").focus();
});
$("linkForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const url = $("linkInput").value.trim();
  if (!url) return;
  current.image = url;
  $("linkInput").value = "";
  $("linkForm").hidden = true;
  renderPhoto(); save();
});
// A link that can't load (e.g. offline) keeps its address; the box says so and Remove is still there.
$("photoImg").addEventListener("error", () => {
  if (current && current.image.startsWith("http")) {
    $("photoImg").hidden = true;
    $("photoEmpty").hidden = false;
    $("photoEmpty").textContent = "Picture can't load right now - check your internet connection";
  }
});
$("removeImg").addEventListener("click", () => {
  const owner = current, prev = current.image;
  current.image = ""; renderPhoto(); save();
  toast("Picture removed", "", "", () => {
    if (current !== owner) { toast("Too late to undo"); return; }
    owner.image = prev; renderPhoto(); save();
  });
});

/* ---------- auto-growing lists ---------- */
function autosize(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }

// Keeps exactly one empty row at the bottom of the list.
function renderList(listEl, items, row, isEmpty) {
  const active = document.activeElement;
  const focusIdx = active && listEl.contains(active) ? [...listEl.children].indexOf(active.closest("li")) : -1;
  const FIELDS = "input,textarea,select";
  const fieldIdx = focusIdx >= 0 ? [...active.closest("li").querySelectorAll(FIELDS)].indexOf(active) : -1;
  const sel = focusIdx >= 0 ? active.selectionStart : 0;

  while (items.length > 1 && isEmpty(items[items.length - 1]) && isEmpty(items[items.length - 2])) items.pop();
  if (!items.length || !isEmpty(items[items.length - 1])) items.push(row.blank());

  listEl.innerHTML = "";
  items.forEach((item, i) => listEl.appendChild(row.build(item, i)));

  if (fieldIdx >= 0 && listEl.children[focusIdx]) {
    const f = listEl.children[focusIdx].querySelectorAll(FIELDS)[fieldIdx];
    if (f) {
      f.focus();
      try { f.setSelectionRange(sel, sel); } catch {} // <select> has no caret
    }
  }
}

const TRASH_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';

function deleteButton(label, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "icon-btn"; b.title = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = TRASH_SVG;
  b.addEventListener("click", onClick);
  return b;
}

function removeItem(listEl, items, item, row, isEmpty) {
  const i = items.indexOf(item);
  if (i < 0) return;
  const owner = current;
  items.splice(i, 1);
  save();
  renderList(listEl, items, row, isEmpty);
  toast(row === stepRow ? "Step removed" : "Ingredient removed", "", "", () => {
    if (current !== owner) { toast("Too late to undo"); return; }
    items.splice(Math.min(i, items.length), 0, item);
    save();
    renderList(listEl, items, row, isEmpty);
  });
}

const UNITS = ["Piece", "Gram", "Kilo", "Millilitre", "Litre", "Big spoon", "Coffee spoon", "Cup", "Pinch"];

const ingredientRow = {
  blank: () => ({ qty: "", unit: "", name: "", num: null, rest: "" }),
  build(item) {
    const li = document.createElement("li");
    li.classList.toggle("blank", ingEmpty(item));
    const del = deleteButton("Delete ingredient", () =>
      removeItem($("ingredients"), current.ingredients, item, ingredientRow, ingEmpty));
    const qty = Object.assign(document.createElement("input"), {
      className: "ing-qty", placeholder: "Amount", value: item.qty, inputMode: "decimal",
    });
    qty.setAttribute("aria-label", "Amount");
    const unit = document.createElement("select");
    unit.className = "ing-unit";
    unit.setAttribute("aria-label", "Unit");
    unit.append(new Option("Unit", ""));
    const units = item.unit && !UNITS.includes(item.unit) ? [...UNITS, item.unit] : UNITS;
    units.forEach((u) => unit.append(new Option(u, u)));
    unit.value = item.unit || "";
    unit.addEventListener("change", () => {
      item.unit = unit.value;
      if (item.num != null) { showQty(item); qty.value = item.qty; } // whole pieces depend on the unit
      save(); sync();
    });
    const name = Object.assign(document.createElement("input"), {
      className: "ing-name", placeholder: "Add ingredient", value: item.name,
    });
    qty.addEventListener("input", () => {
      item.qty = qty.value;
      const p = parseQty(qty.value);
      item.num = p.num; item.to = p.to; item.rest = p.rest; item.count = wholeAmount(p);
      save(); sync();
    });
    name.addEventListener("input", () => { item.name = name.value; save(); sync(); });
    li.append(del, name, qty, unit);
    return li;
  },
};

const stepRow = {
  blank: () => ({ text: "" }),
  build(item, i) {
    const li = document.createElement("li");
    const num = Object.assign(document.createElement("span"), { className: "num", textContent: i + 1 });
    const ta = Object.assign(document.createElement("textarea"), {
      rows: 1, placeholder: "Add step", value: item.text,
    });
    num.classList.toggle("empty", !item.text.trim());
    li.classList.toggle("blank", stepEmpty(item));
    ta.addEventListener("input", () => { item.text = ta.value; autosize(ta); save(); sync(); });
    const del = deleteButton("Delete step", () =>
      removeItem($("steps"), current.steps, item, stepRow, stepEmpty));
    num.addEventListener("contextmenu", (e) => e.preventDefault());
    li._item = item;
    li.addEventListener("pointerdown", (e) => longPressReorder(e, li, item));
    li.append(num, ta, del);
    requestAnimationFrame(() => autosize(ta));
    return li;
  },
};

/* ---------- reorder steps: press and hold, then drag ---------- */
function longPressReorder(e, li, item) {
  if (e.button > 0 || stepEmpty(item) || e.target.closest(".icon-btn")) return;
  // On touch, holding inside the text box selects text, so the number is the grab point there.
  if (e.pointerType !== "mouse" && !e.target.closest(".num")) return;

  const listEl = li.parentElement;
  const startX = e.clientX;
  let lastY = e.clientY, grab = 0, dragging = false;
  const timer = setTimeout(begin, 350);

  function begin() {
    dragging = true;
    grab = lastY - li.getBoundingClientRect().top;
    li.classList.add("dragging");
    listEl.classList.add("reordering");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    getSelection().removeAllRanges();
    if (navigator.vibrate) navigator.vibrate(15);
    move();
  }

  function move() {
    li.style.transform = "";
    const kids = [...listEl.children];
    const last = kids[kids.length - 1];
    const keepLast = last !== li && last._item && stepEmpty(last._item); // the empty row stays at the bottom
    const others = kids.filter((k) => k !== li && !(keepLast && k === last));
    const next = others.find((k) => { const r = k.getBoundingClientRect(); return lastY < r.top + r.height / 2; });
    const target = next || (keepLast ? last : null);
    if (target) { if (li.nextElementSibling !== target) listEl.insertBefore(li, target); }
    else if (li !== listEl.lastElementChild) listEl.append(li);
    [...listEl.children].forEach((k, i) => { k.querySelector(".num").textContent = i + 1; });
    const natural = li.getBoundingClientRect().top;
    li.style.transform = `translateY(${lastY - grab - natural}px)`;
  }

  function onMove(ev) {
    lastY = ev.clientY;
    if (!dragging) {
      if (Math.hypot(ev.clientX - startX, lastY - e.clientY) > 8) finish(false); // it's a scroll or text selection
      return;
    }
    ev.preventDefault();
    move();
  }
  function onEnd() { finish(true); }

  function finish(commit) {
    clearTimeout(timer);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onEnd);
    document.removeEventListener("pointercancel", onEnd);
    if (!dragging) return;
    if (commit) {
      const order = [...listEl.children].map((k) => k._item);
      current.steps.splice(0, current.steps.length, ...order);
      save();
    }
    renderList(listEl, current.steps, stepRow, stepEmpty); // rebuilds rows with the right numbers
  }

  document.addEventListener("pointermove", onMove, { passive: false });
  document.addEventListener("pointerup", onEnd);
  document.addEventListener("pointercancel", onEnd);
}

const ingEmpty = (x) => !x.qty.trim() && !x.name.trim() && !x.unit;
const stepEmpty = (x) => !x.text.trim();

function needsRender(items, isEmpty) {
  const n = items.length;
  if (!n || !isEmpty(items[n - 1])) return true;
  return n > 1 && isEmpty(items[n - 2]);
}

// Only re-render when the row count needs to change (keeps typing smooth).
function sync() {
  if (needsRender(current.ingredients, ingEmpty)) renderList($("ingredients"), current.ingredients, ingredientRow, ingEmpty);
  if (needsRender(current.steps, stepEmpty)) renderList($("steps"), current.steps, stepRow, stepEmpty);
  [...$("steps").children].forEach((li, i) => {
    li.querySelector(".num").classList.toggle("empty", !current.steps[i].text.trim());
    li.classList.toggle("blank", stepEmpty(current.steps[i]));
  });
  [...$("ingredients").children].forEach((li, i) => {
    li.classList.toggle("blank", ingEmpty(current.ingredients[i]));
  });
}

/* ---------- cooking mode ---------- */
// cook state: { recipeId: { ing: [indexes], steps: [indexes] } }   timers: [ { id, label, end } ]
let cooking = null;

let cookState = state.cook && typeof state.cook === "object" && !Array.isArray(state.cook) ? state.cook : {};
function saveCook() { storage.setKV("cook", cookState); }

const ingText = (i) => [i.qty, (i.unit || "").toLowerCase(), i.name].map((x) => (x || "").trim()).filter(Boolean).join(" ");

function showCook(r) {
  current = null; cooking = r;
  $("cookView").hidden = false;
  $("listView").hidden = true;
  $("editView").hidden = true;
  $("timerForm").hidden = true;
  document.title = (r.title.trim() || "Recipe") + " - Diary";
  window.scrollTo(0, 0);

  $("cookBack").href = "#/r/" + r.id;
  $("cookTitle").textContent = r.title.trim() || "Untitled dish";
  const meta = [];
  if (r.prepTime) meta.push("Prep " + fmtMin(r.prepTime));
  if (r.cookTime) meta.push("Cook " + fmtMin(r.cookTime));
  meta.push(`For ${r.servings} ${r.servings === 1 ? "person" : "people"}`);
  $("cookMeta").textContent = meta.join(" \u00b7 ");

  const ingList = $("cookIngredients");
  ingList.innerHTML = "";
  r.ingredients.forEach((it, idx) => {
    if (ingEmpty(it)) return;
    const li = document.createElement("li");
    li._idx = idx;
    const label = document.createElement("label");
    label.className = "check-row";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.addEventListener("change", () => toggleCook("ing", idx));
    const span = document.createElement("span");
    span.textContent = ingText(it);
    label.append(cb, span);
    li.append(label);
    ingList.append(li);
  });
  $("cookIngredientsBox").hidden = !ingList.children.length;

  const stepList = $("cookSteps");
  stepList.innerHTML = "";
  let n = 0;
  r.steps.forEach((st, idx) => {
    if (stepEmpty(st)) return;
    n++;
    const li = document.createElement("li");
    li._idx = idx;
    li.className = "cook-step";
    li.tabIndex = 0;
    li.setAttribute("role", "checkbox");
    const num = Object.assign(document.createElement("span"), { className: "num", textContent: n });
    const body = document.createElement("div");
    body.className = "step-body";
    const text = Object.assign(document.createElement("p"), { className: "step-text", textContent: st.text });
    body.append(text);
    const found = findTimers(st.text);
    if (found.length) {
      const row = document.createElement("div");
      row.className = "step-timers";
      found.forEach((t) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "chip timer-chip";
        b.textContent = "\u23f1 " + t.label;
        b.addEventListener("click", (e) => { e.stopPropagation(); startTimer(`Step ${n0(li)} \u00b7 ${t.label}`, t.secs); });
        row.append(b);
      });
      body.append(row);
    }
    li.append(num, body);
    li.addEventListener("click", () => toggleCook("steps", idx));
    li.addEventListener("keydown", (e) => {
      if (e.target === li && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggleCook("steps", idx); }
    });
    li.addEventListener("contextmenu", (e) => e.preventDefault());
    stepList.append(li);
  });
  $("cookStepsBox").hidden = !stepList.children.length;
  $("cookNotes").textContent = r.notes || "";
  $("cookNotesBox").hidden = !(r.notes || "").trim();
  $("cookEmpty").hidden = !!(ingList.children.length || stepList.children.length);

  updateCook(false);
  renderTimers();
  keepAwake(true);
}
const n0 = (li) => li.querySelector(".num").textContent;

function toggleCook(kind, idx) {
  const st = (cookState[cooking.id] ||= { ing: [], steps: [] });
  const at = st[kind].indexOf(idx);
  if (at < 0) st[kind].push(idx); else st[kind].splice(at, 1);
  saveCook();
  updateCook(at < 0 && kind === "steps");
}

function updateCook(scroll) {
  const st = cookState[cooking.id] || { ing: [], steps: [] };
  [...$("cookIngredients").children].forEach((li) => {
    const on = st.ing.includes(li._idx);
    li.querySelector("input").checked = on;
    li.classList.toggle("done", on);
  });
  const steps = [...$("cookSteps").children];
  let firstOpen = -1, done = 0;
  steps.forEach((li, k) => {
    const on = st.steps.includes(li._idx);
    li.classList.toggle("done", on);
    li.setAttribute("aria-checked", on);
    if (on) done++; else if (firstOpen < 0) firstOpen = k;
  });
  steps.forEach((li, k) => li.classList.toggle("current", k === firstOpen));
  $("cookProgress").textContent = steps.length ? `${done} of ${steps.length} done` : "";
  $("cookDone").hidden = !(steps.length && done === steps.length);
  if (scroll && firstOpen >= 0) steps[firstOpen].scrollIntoView({ behavior: "smooth", block: "center" });
}

function resetCook() { delete cookState[cooking.id]; saveCook(); updateCook(false); }
$("cookReset").addEventListener("click", resetCook);
$("cookFinish").addEventListener("click", () => { resetCook(); location.hash = "#/"; });

function leaveCook() {
  if (!cooking) return;
  cooking = null;
  keepAwake(false);
}

/* keep the screen on while cooking */
let wake = null;
async function keepAwake(on) {
  try {
    if (on) {
      if (!wake && navigator.wakeLock) {
        wake = await navigator.wakeLock.request("screen");
        wake.addEventListener("release", () => { wake = null; });
      }
    } else if (wake) { const w = wake; wake = null; await w.release(); }
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (cooking) keepAwake(true); // the browser drops the lock whenever the page is hidden
  onTick();
});

/* ---------- timers ---------- */
// "20 min", "1 hour 30 minutes", "1h30", "10-15 minutes" (a range uses the longer time), "45 seconds"
function findTimers(text) {
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|\u2013|to)\s*(\d+(?:[.,]\d+)?))?\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?)(?![a-z])(?:(\d{1,2})(?!\d)|\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?)(?![a-z]))?/gi;
  const out = [];
  let m;
  while ((m = re.exec(text))) {
    const num = Number((m[2] || m[1]).replace(",", "."));
    const unit = m[3].toLowerCase();
    let secs;
    if (unit[0] === "h") secs = num * 3600 + Number(m[4] || m[5] || 0) * 60;
    else if (unit[0] === "m") secs = num * 60;
    else secs = num;
    secs = Math.round(secs);
    if (secs > 0 && secs <= 48 * 3600) out.push({ label: m[0].trim().replace(/\s+/g, " "), secs });
  }
  return out;
}

let timers = (Array.isArray(state.timers) ? state.timers : [])
  .filter((t) => t && typeof t.end === "number" && Date.now() - t.end < 3600e3); // forget timers that ended over an hour ago
let tickHandle = null;
let ringing = [];
let beepHandle = null;
let audioCtx = null;

function saveTimers() { storage.setKV("timers", timers); }

function startTimer(label, secs) {
  unlockAudio(); // must happen inside the tap so the alarm can sound later
  timers.push({ id: uid(), label, end: Date.now() + secs * 1000 });
  saveTimers(); ensureTick(); renderTimers();
}

function ensureTick() {
  if (!tickHandle && timers.length) tickHandle = setInterval(onTick, 500);
}

function onTick() {
  const now = Date.now();
  const finished = timers.filter((t) => t.end <= now);
  if (finished.length) {
    timers = timers.filter((t) => t.end > now);
    saveTimers();
    ring(finished.map((t) => t.label));
  }
  renderTimers();
  if (!timers.length && tickHandle) { clearInterval(tickHandle); tickHandle = null; }
}

function clock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000)), p = (n) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}

function renderTimers() {
  const bar = $("timerBar");
  bar.hidden = !timers.length;
  const ids = timers.map((t) => t.id).join();
  if (bar.dataset.ids !== ids) { // only rebuild when timers come or go, so taps on the buttons aren't lost
    bar.dataset.ids = ids;
    bar.innerHTML = "";
    timers.forEach((t) => {
      const row = document.createElement("div");
      row.className = "timer-row"; row.dataset.id = t.id;
      const name = Object.assign(document.createElement("span"), { className: "timer-name", textContent: t.label });
      const time = Object.assign(document.createElement("span"), { className: "timer-time" });
      const x = document.createElement("button");
      x.type = "button"; x.className = "icon-btn"; x.textContent = "\u00d7"; x.setAttribute("aria-label", "Cancel timer " + t.label);
      x.addEventListener("click", () => { timers = timers.filter((y) => y.id !== t.id); saveTimers(); renderTimers(); });
      row.append(name, time, x);
      bar.append(row);
    });
  }
  timers.forEach((t) => {
    const el = bar.querySelector(`[data-id="${t.id}"] .timer-time`);
    if (el) el.textContent = clock(t.end - Date.now());
  });
}

$("timerToggle").addEventListener("click", () => {
  $("timerForm").hidden = !$("timerForm").hidden;
  if (!$("timerForm").hidden) $("timerMin").focus();
});
$("timerForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const min = Number($("timerMin").value.replace(",", "."));
  if (!(min > 0)) return;
  startTimer(`${min} min timer`, Math.round(min * 60));
  $("timerMin").value = "";
  $("timerForm").hidden = true;
});

/* alarm: sound + vibration + a dialog that stays until you stop it */
function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch {}
}
function beep() {
  try {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = 880; g.gain.value = 0.25;
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.3);
  } catch {}
  if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
}
function ring(labels) {
  ringing.push(...labels);
  const ul = $("timerMsg");
  ul.innerHTML = "";
  ringing.forEach((l) => { const li = document.createElement("li"); li.textContent = l; ul.append(li); });
  if (!$("timerDialog").open) $("timerDialog").showModal();
  if (!beepHandle) { beep(); beepHandle = setInterval(beep, 1500); }
}
function stopRinging() {
  ringing = [];
  clearInterval(beepHandle); beepHandle = null;
  if (navigator.vibrate) navigator.vibrate(0);
  if ($("timerDialog").open) $("timerDialog").close();
}
$("timerStop").addEventListener("click", stopRinging);
$("timerDialog").addEventListener("cancel", stopRinging);


/* ---------- shopping list ---------- */
// One line per ingredient per planned meal / manual add. The screen stacks lines with the same name + unit,
// so 2 couscous meals show "2 couscous" but removing one meal takes only its line off the list.
// shop = [ { id, name, qty (number|null), unit, done, entry (plan entry id or ""), sources: [recipe titles] } ]
const AUTO_KEY = "diary.autoshop.v1";
// plan = { "2026-12-23": [ { id, rid (recipe id), slot } ] }
const SLOTS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snack"]];

const str1 = (v, max) => (typeof v === "string" ? v : "").trim().slice(0, max);
function sanitizeShop(list) {
  return (Array.isArray(list) ? list : []).map((i) => i && ({
    id: /^\w{1,32}$/.test(i.id) ? i.id : uid(),
    name: str1(i.name, 100),
    qty: typeof i.qty === "number" && i.qty > 0 && isFinite(i.qty) ? i.qty : null,
    unit: str1(i.unit, 20),
    done: i.done === true,
    entry: /^\w{1,32}$/.test(i.entry) ? i.entry : "", // the planned meal this line came from
    sources: (Array.isArray(i.sources) ? i.sources : []).map((x) => str1(x, 60)).filter(Boolean).slice(0, 12),
  })).filter((i) => i && i.name);
}
function sanitizePlan(obj) {
  const out = {};
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [date, list] of Object.entries(obj)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) continue;
    const ok = list
      .filter((e) => e && /^\w{1,32}$/.test(e.id) && /^\w{1,32}$/.test(e.rid) && SLOTS.some((x) => x[0] === e.slot))
      .map((e) => ({ id: e.id, rid: e.rid, slot: e.slot, ...(Number.isInteger(e.servings) && e.servings >= 1 && e.servings <= 99 ? { servings: e.servings } : {}), ...(e.cooked === true ? { cooked: true } : {}), ...(Array.isArray(e.used) ? { used: sanitizePantry(e.used.map((u) => ({ ...u, id: "x" }))).map(({ name, unit, qty }) => ({ name, unit, qty })).filter((u) => u.qty > 0) } : {}) }));
    if (ok.length) out[date] = ok;
  }
  return out;
}

let shop = sanitizeShop(state.shop);
let plan = sanitizePlan(state.plan);
function saveShop() { storage.setKV("shop", shop); renderShopBadge(); }
function savePlan() { storage.setKV("plan", plan); }

// a restore adds whatever the backup has that you don't (matched by id), and never removes anything
function applyExtras(extras) {
  const haveShop = new Set(shop.map((i) => i.id));
  extras.shop.forEach((i) => { if (!haveShop.has(i.id)) { shop.push(i); haveShop.add(i.id); } });
  const haveEntry = new Set(Object.values(plan).flat().map((e) => e.id));
  extras.plan.forEach((p) => Object.entries(p).forEach(([date, list]) => list.forEach((e) => {
    if (haveEntry.has(e.id)) return;
    haveEntry.add(e.id);
    (plan[date] ||= []).push(e);
  })));
  const havePantry = new Set(pantry.map((i) => i.id));
  extras.storage.forEach((i) => { if (!havePantry.has(i.id)) { addToPantry(i); havePantry.add(i.id); } }); // stacks with what is already there
  saveShop(); savePlan(); savePantry();
}

/* units: "200 g", "1 kilo", "2 Big spoon" ... are understood so duplicates can be added together */
const UNIT_ALIASES = {
  g: ["g", "gr", "gram", "grams", "gramme", "grammes"],
  kg: ["kg", "kilo", "kilos", "kilogram", "kilograms"],
  ml: ["ml", "millilitre", "millilitres", "milliliter", "milliliters"],
  l: ["l", "litre", "litres", "liter", "liters"],
  tbsp: ["tbsp", "tbs", "tablespoon", "tablespoons", "big spoon", "big spoons"],
  tsp: ["tsp", "teaspoon", "teaspoons", "coffee spoon", "coffee spoons"],
  cup: ["cup", "cups"],
  pinch: ["pinch", "pinches"],
  "": ["piece", "pieces", "pc", "pcs"],
};
const UNIT_LOOKUP = {};
Object.entries(UNIT_ALIASES).forEach(([k, list]) => list.forEach((a) => { UNIT_LOOKUP[a] = k; }));
const canonUnit = (u) => { const x = (u || "").trim().toLowerCase().replace(/\.$/, ""); return x in UNIT_LOOKUP ? UNIT_LOOKUP[x] : x; };
const TO_BASE = { kg: ["g", 1000], l: ["ml", 1000] };
const EDIT_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const UNIT_SHOW = { tbsp: "big spoon", tsp: "coffee spoon" };

function ingredientToEntry(i, ratio = 1) {
  const name = (i.name || "").trim();
  if (!name) return null;
  const parsed = parseQty(i.qty || "");
  const p = i.num != null ? { ...parsed, num: i.num } : parsed; // the exact amount, not the rounded text on screen
  let unit = canonUnit((i.unit || "").trim() || p.rest.trim());
  let qty = p.num != null && p.num > 0 ? p.num * ratio : null; // ratio = people cooked for / people in the recipe
  if (qty != null && countItem(i)) qty = Math.max(1, Math.round(qty)); // whole pieces
  if (qty == null) unit = "";
  if (qty != null && TO_BASE[unit]) { qty *= TO_BASE[unit][1]; unit = TO_BASE[unit][0]; }
  return { name, qty, unit };
}

// "2 l milk", "3 eggs", "bread"
function parseManual(text) {
  const p = parseQty(text);
  if (p.num == null || !(p.num > 0)) return { name: text.trim(), qty: null, unit: "" };
  const words = p.rest.trim().split(/\s+/).filter(Boolean);
  let unit = "";
  if (words.length > 1) {
    const two = words.slice(0, 2).join(" ").toLowerCase();
    if (two in UNIT_LOOKUP && UNIT_LOOKUP[two]) { unit = UNIT_LOOKUP[two]; words.splice(0, 2); }
    else if (words[0].toLowerCase() in UNIT_LOOKUP && UNIT_LOOKUP[words[0].toLowerCase()]) { unit = UNIT_LOOKUP[words[0].toLowerCase()]; words.shift(); }
  }
  let qty = p.num;
  if (TO_BASE[unit]) { qty *= TO_BASE[unit][1]; unit = TO_BASE[unit][0]; }
  return { name: words.join(" ") || text.trim(), qty, unit };
}

function addToShop(entries, source, entryId = "") {
  let count = 0;
  entries.forEach((e) => {
    if (!e || !e.name) return;
    count++;
    shop.push({ id: uid(), name: e.name, qty: e.qty, unit: e.unit, done: false, entry: entryId, sources: source ? [source] : [] });
  });
  if (count) saveShop();
  return count;
}
const recipeTitle = (r) => r.title.trim() || "Untitled dish";
const keyOf = (n) => n.name.toLowerCase() + "|" + n.unit;
const EPS = 1e-6;

// what a recipe needs, one line per item (duplicates in the recipe are added together)
function aggregateNeeds(r, ratio = 1) {
  const map = new Map();
  r.ingredients.forEach((i) => {
    const n = ingredientToEntry(i, ratio);
    if (!n) return;
    const ex = map.get(keyOf(n));
    if (!ex) map.set(keyOf(n), { ...n });
    else if (n.qty != null) ex.qty = (ex.qty || 0) + n.qty;
  });
  return [...map.values()];
}
const needsOfMeal = (r, e) => aggregateNeeds(r, (e.servings || r.servings) / r.servings);

// how much of this item the planned meals (today or later, not cooked yet) will use, optionally leaving one meal out
function demand(key, exceptEntryId = "") {
  const today = dkey(new Date());
  let total = 0;
  Object.entries(plan).forEach(([date, list]) => {
    if (date < today) return;
    list.forEach((e) => {
      if (e.cooked || e.id === exceptEntryId) return;
      const r = recipes.find((x) => x.id === e.rid);
      if (r) needsOfMeal(r, e).forEach((n) => { if (n.qty != null && keyOf(n) === key) total += n.qty; });
    });
  });
  return total;
}

// What is still missing for one need, after looking in storage. Storage is shared: what other planned meals will use is not available.
// Returns null when storage covers it.
function shortfall(need, exceptEntryId = "") {
  const have = pantryFind(need);
  if (!have) return need;
  if (need.qty == null || have.qty == null) return null; // "have some": no amount to compare
  const free = Math.max(0, have.qty - demand(keyOf(need), exceptEntryId));
  const missing = need.qty - free;
  return missing > EPS ? { ...need, qty: missing } : null;
}

// Put a meal's missing ingredients on the list. { added: lines put on the list, inStock: ingredients storage already covers }
function addRecipeToShop(r, entryId = "", people = 0) {
  let inStock = 0;
  const buy = [];
  aggregateNeeds(r, (people || r.servings) / r.servings).forEach((n) => {
    const miss = shortfall(n, entryId);
    if (miss) buy.push(miss); else inStock++;
  });
  return { added: addToShop(buy, recipeTitle(r), entryId), inStock };
}

function shopToast(res) {
  if (!res.added && !res.inStock) { toast("This recipe has no ingredients yet"); return; }
  const parts = [];
  if (res.added) parts.push(`Added ${res.added} ingredient${res.added === 1 ? "" : "s"} to your shopping list`);
  if (res.inStock) parts.push(res.added ? `${res.inStock} already in storage` : `Everything is already in storage (${res.inStock} ingredient${res.inStock === 1 ? "" : "s"})`);
  toast(parts.join(" \u00b7 "), res.added ? "#/shop" : "#/storage", res.added ? "View list" : "View storage");
}

// shopping lines of one planned meal: replace the not-yet-bought ones (a per-meal "put on list" / refresh)
function refreshEntryLines(r, e) {
  shop = shop.filter((l) => l.entry !== e.id || l.done);
  const ticked = shop.filter((l) => l.entry === e.id); // ticked but not moved to storage yet: counts as bought
  let inStock = 0;
  const buy = [];
  needsOfMeal(r, e).forEach((n) => {
    let miss = shortfall(n, e.id);
    if (miss && miss.qty != null) {
      const got = ticked.filter((l) => keyOf(l) === keyOf(n)).reduce((a, l) => a + (l.qty || 0), 0);
      miss = miss.qty - got > EPS ? { ...miss, qty: miss.qty - got } : null;
    } else if (miss && ticked.some((l) => keyOf(l) === keyOf(n))) miss = null;
    if (miss) buy.push(miss); else inStock++;
  });
  const added = addToShop(buy, recipeTitle(r), e.id);
  saveShop();
  return { added, inStock };
}

// a meal left the plan: its lines leave the list, unless you already bought them
function removeEntryLines(entryId) {
  let removed = 0, touched = false;
  shop = shop.filter((l) => {
    if (l.entry !== entryId) return true;
    touched = true;
    if (l.done) { l.entry = ""; return true; }
    removed++;
    return false;
  });
  if (touched) saveShop();
  return removed;
}

// what the shopping screen shows: lines with the same name + unit (and tick state) stacked together
function shopGroups() {
  const map = new Map();
  shop.forEach((l) => {
    const key = [l.name.toLowerCase(), l.unit, l.done].join("|");
    let g = map.get(key);
    if (!g) map.set(key, (g = { name: l.name, unit: l.unit, done: l.done, qty: null, lines: [], sources: new Map() }));
    g.lines.push(l);
    if (l.qty != null) g.qty = (g.qty || 0) + l.qty;
    l.sources.forEach((src) => g.sources.set(src, (g.sources.get(src) || 0) + 1));
  });
  return [...map.values()];
}

function shopQtyUnit(i) { // 1100 g reads better as 1.1 kg
  let qty = i.qty, unit = i.unit;
  if (qty != null && qty >= 1000 && unit === "g") { qty /= 1000; unit = "kg"; }
  if (qty != null && qty >= 1000 && unit === "ml") { qty /= 1000; unit = "l"; }
  return { qty, unit };
}
function shopText(i) {
  const { qty, unit } = shopQtyUnit(i);
  return [qty != null ? formatNum(qty) : "", UNIT_SHOW[unit] || unit, i.name].filter(Boolean).join(" ");
}

function renderShopBadge() {
  const n = shopGroups().filter((g) => !g.done).length;
  $("shopCount").textContent = n || "";
  $("shopCount").hidden = !n;
}

function showShop() {
  $("shopView").hidden = false;
  document.title = "Shopping list - Diary";
  window.scrollTo(0, 0);
  renderShop();
}

function renderShop() {
  const ul = $("shopList");
  ul.innerHTML = "";
  const groups = shopGroups();
  [...groups.filter((g) => !g.done), ...groups.filter((g) => g.done)].forEach((g) => { // ticked ones sink to the bottom
    const li = document.createElement("li");
    li.className = "shop-row";
    li.classList.toggle("done", g.done);
    const label = document.createElement("label");
    label.className = "check-row";
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = g.done;
    cb.addEventListener("change", () => { g.lines.forEach((l) => { l.done = cb.checked; }); saveShop(); renderShop(); });
    const txt = document.createElement("span");
    txt.className = "shop-text";
    const main = document.createElement("span");
    main.textContent = shopText(g);
    txt.append(main);
    if (g.sources.size) {
      const src = document.createElement("small");
      src.textContent = [...g.sources].map(([name, n]) => (n > 1 ? `${name} \u00d7${n}` : name)).join(", ");
      txt.append(src);
    }
    label.append(cb, txt);
    const edit = document.createElement("button");
    edit.type = "button"; edit.className = "icon-btn edit-btn"; edit.title = "Edit " + g.name;
    edit.setAttribute("aria-label", "Edit " + g.name);
    edit.innerHTML = EDIT_SVG;
    edit.addEventListener("click", () => openShopEdit(g));
    const del = deleteButton("Remove " + g.name, () => withUndo(["shop"], () => {
      shop = shop.filter((l) => !g.lines.includes(l)); saveShop(); renderShop();
      return `Removed ${g.name}`;
    }));
    li.append(label, edit, del);
    ul.append(li);
  });
  $("shopEmpty").hidden = shop.length > 0;
  const ticked = groups.filter((g) => g.done).length;
  $("shopBought").hidden = !ticked;
  $("shopBought").textContent = `I bought these (${ticked})`;
  $("shopClearDone").hidden = !ticked;
  $("shopClearAll").hidden = shop.length === 0;
  renderShopBadge();
}

// amount + unit + name, like a recipe row; typing "2 l milk" in the name box still works when the amount is empty
function fillUnits(sel, custom = "") {
  sel.innerHTML = "";
  sel.append(new Option("Unit", ""));
  UNITS.forEach((u) => sel.append(new Option(u, u)));
  if (custom) sel.append(new Option(custom, custom)); // a unit you typed yourself, e.g. "cloves"
}
fillUnits($("shopUnit"));

let editing = null; // { kind: "shop", g } or { kind: "storage", item }
function openEdit(kind, target, name, qtyUnit, linked) {
  editing = { kind, target };
  const { qty, unit } = qtyUnit;
  const label = unit ? UNITS.find((u) => canonUnit(u) === unit) : "";
  fillUnits($("editUnit"), unit && !label ? unit : "");
  $("editUnit").value = label || unit || "";
  $("editName").value = name;
  $("editQty").value = qty != null ? formatNum(qty) : "";
  $("editHint").hidden = !linked;
  $("shopEditDialog").showModal();
}
const openShopEdit = (g) => openEdit("shop", g, g.name, shopQtyUnit(g), g.lines.some((l) => l.entry));
const openStorageEdit = (item) => openEdit("storage", item, item.name, shopQtyUnit(item), false);
$("editCancel").addEventListener("click", () => $("shopEditDialog").close());
$("shopEditForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("editName").value.trim();
  if (!name || !editing) return;
  const entry = ingredientToEntry({ qty: $("editQty").value.trim(), unit: $("editUnit").value, name });
  if (editing.kind === "storage") {
    Object.assign(editing.target, { name: entry.name, qty: entry.qty, unit: entry.unit });
    savePantry(); $("shopEditDialog").close(); renderStorage();
    return;
  }
  const g = editing.target;
  // the lines of this row become one line of your own (it keeps its recipe names and tick state)
  shop = shop.filter((l) => !g.lines.includes(l));
  shop.push({ id: uid(), name: entry.name, qty: entry.qty, unit: entry.unit, done: g.done, entry: "", sources: [...g.sources.keys()] });
  saveShop();
  $("shopEditDialog").close();
  renderShop();
});

// amount + unit + name, like a recipe row; typing "2 l milk" in the name box still works when the amount is empty
$("shopForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("shopInput").value.trim();
  if (!name) { $("shopInput").focus(); return; }
  const qty = $("shopQty").value.trim(), unit = $("shopUnit").value;
  addToShop([qty || unit ? ingredientToEntry({ qty, unit, name }) : parseManual(name)], "");
  $("shopInput").value = ""; $("shopQty").value = ""; $("shopUnit").value = "";
  $("shopInput").focus();
  renderShop();
});

// "I bought these": ticked items leave the list and go into storage
$("shopBought").addEventListener("click", () => {
  const done = shop.filter((l) => l.done);
  if (!done.length) return;
  const n = shopGroups().filter((g) => g.done).length;
  withUndo(["shop", "pantry"], () => {
    done.forEach((l) => addToPantry({ name: l.name, qty: l.qty, unit: l.unit }));
    shop = shop.filter((l) => !l.done);
    savePantry(); saveShop(); renderShop();
    return [`Moved ${n} item${n === 1 ? "" : "s"} to storage`, "#/storage", "View"];
  });
});
$("shopClearDone").addEventListener("click", () => withUndo(["shop"], () => {
  const n = shopGroups().filter((g) => g.done).length;
  shop = shop.filter((i) => !i.done); saveShop(); renderShop();
  return `Cleared ${n} ticked item${n === 1 ? "" : "s"}`;
}));
$("shopClearAll").addEventListener("click", () => withUndo(["shop"], () => {
  shop = []; saveShop(); renderShop();
  return "Shopping list cleared";
}));

/* ---------- storage (what you have at home) ---------- */
// pantry = [ { id, name, qty (number|null = "have some"), unit } ]
function sanitizePantry(list) {
  return (Array.isArray(list) ? list : []).map((i) => i && ({
    id: /^\w{1,32}$/.test(i.id) ? i.id : uid(),
    name: str1(i.name, 100),
    qty: typeof i.qty === "number" && i.qty > 0 && isFinite(i.qty) ? i.qty : null,
    unit: str1(i.unit, 20),
  })).filter((i) => i && i.name);
}
let pantry = sanitizePantry(state.pantry);
function savePantry() { storage.setKV("pantry", pantry); }
const pantryFind = (n) => pantry.find((p) => p.name.toLowerCase() === n.name.toLowerCase() && p.unit === n.unit);

// same item + unit stacks: 500 g + 300 g flour = 800 g
function addToPantry(n) {
  if (!n || !n.name) return;
  const have = pantryFind(n);
  if (!have) { pantry.push({ id: uid(), name: n.name, qty: n.qty != null && n.qty > 0 ? n.qty : null, unit: n.unit || "" }); return; }
  if (n.qty != null && n.qty > 0) have.qty = (have.qty || 0) + n.qty;
}

function showStorage() {
  $("storageView").hidden = false;
  document.title = "Storage - Diary";
  window.scrollTo(0, 0);
  renderStorage();
}

function renderStorage() {
  const ul = $("pantryList");
  ul.innerHTML = "";
  [...pantry].sort((a, b) => a.name.localeCompare(b.name)).forEach((item) => {
    const li = document.createElement("li");
    li.className = "shop-row pantry-row";
    const box = document.createElement("div");
    box.className = "check-row pantry-text";
    const txt = document.createElement("span");
    txt.className = "shop-text";
    const main = document.createElement("span");
    main.textContent = shopText(item);
    txt.append(main);
    const planned = item.qty != null ? demand(keyOf(item)) : 0;
    if (planned > EPS) {
      const small = document.createElement("small");
      small.textContent = `${shopText({ qty: planned, unit: item.unit, name: "" }).trim()} planned for meals` + (planned > item.qty + EPS ? " - not enough" : "");
      small.classList.toggle("warn", planned > item.qty + EPS);
      txt.append(small);
    }
    box.append(txt);
    const edit = document.createElement("button");
    edit.type = "button"; edit.className = "icon-btn edit-btn"; edit.title = "Edit " + item.name;
    edit.setAttribute("aria-label", "Edit " + item.name);
    edit.innerHTML = EDIT_SVG;
    edit.addEventListener("click", () => openStorageEdit(item));
    const del = deleteButton("Remove " + item.name, () => withUndo(["pantry"], () => {
      pantry = pantry.filter((x) => x !== item); savePantry(); renderStorage();
      return `Removed ${item.name} from storage`;
    }));
    li.append(box, edit, del);
    ul.append(li);
  });
  $("pantryEmpty").hidden = pantry.length > 0;
}

fillUnits($("pantryUnit"));
$("pantryForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("pantryInput").value.trim();
  if (!name) { $("pantryInput").focus(); return; }
  const qty = $("pantryQty").value.trim(), unit = $("pantryUnit").value;
  addToPantry(qty || unit ? ingredientToEntry({ qty, unit, name }) : parseManual(name));
  $("pantryInput").value = ""; $("pantryQty").value = ""; $("pantryUnit").value = "";
  $("pantryInput").focus();
  savePantry(); renderStorage();
});

/* ---------- toast ---------- */
let toastTimer;
// undo = optional function; the toast then shows an Undo button and stays a bit longer
function toast(msg, href = "", linkText = "", undo = null) {
  const t = $("toast");
  t.innerHTML = "";
  t.append(Object.assign(document.createElement("span"), { className: "toast-msg", textContent: msg }));
  const actions = document.createElement("span");
  actions.className = "toast-actions";
  if (href) actions.append(Object.assign(document.createElement("a"), { href, textContent: linkText }));
  if (undo) {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: "Undo" });
    b.addEventListener("click", () => { hideToast(); clearTimeout(toastTimer); undo(); });
    actions.append(b);
  }
  if (actions.children.length) t.append(actions);
  t.classList.remove("fading");
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 7000 : 3500);
}

// fades the message out, then hides it (a plain hidden = true would make it vanish at once)
function hideToast() {
  const t = $("toast");
  t.classList.add("fading");
  setTimeout(() => {
    if (t.classList.contains("fading")) { t.hidden = true; t.classList.remove("fading"); }
  }, 400);
}

/* ---------- undo for deletes ---------- */
// Before a delete, the affected data is copied; Undo puts that copy back. Only the named stores are touched.
const saveRecipes = () => persistRecipes();
const STORES = {
  recipes: { get: () => recipes, set: (v) => { recipes = v; }, save: saveRecipes },
  shop: { get: () => shop, set: (v) => { shop = v; }, save: () => saveShop() },
  plan: { get: () => plan, set: (v) => { plan = v; }, save: () => savePlan() },
  pantry: { get: () => pantry, set: (v) => { pantry = v; }, save: () => savePantry() },
};

function refreshView() {
  renderShopBadge();
  if (!$("listView").hidden) showList();
  else if (!$("planView").hidden) renderPlan();
  else if (!$("shopView").hidden) renderShop();
  else if (!$("storageView").hidden) renderStorage();
  else route();
}

// action() does the delete and returns the message to show (or [message, link, link text])
function withUndo(names, action) {
  const snap = names.map((n) => [n, JSON.stringify(STORES[n].get())]);
  const out = action();
  const afterAction = names.map((n) => [n, JSON.stringify(STORES[n].get())]);
  const [msg, href = "", linkText = ""] = Array.isArray(out) ? out : [out];
  toast(msg, href, linkText, () => {
    // If nothing changed since the delete, put back the exact copy. Otherwise only add back what was removed,
    // so anything added or changed in the meantime is kept.
    const untouched = afterAction.every(([n, json]) => JSON.stringify(STORES[n].get()) === json);
    snap.forEach(([n, json]) => {
      const old = JSON.parse(json);
      STORES[n].set(untouched ? old : addMissing(STORES[n].get(), old));
    });
    snap.forEach(([n]) => STORES[n].save());
    refreshView();
  });
}

// now = current list (array with ids, or plan object by date); old = the copy from before the delete
function addMissing(now, old) {
  if (Array.isArray(old)) {
    const have = new Set(now.map((x) => x.id));
    return [...now, ...old.filter((x) => !have.has(x.id))];
  }
  const out = JSON.parse(JSON.stringify(now));
  Object.entries(old).forEach(([date, list]) => {
    const have = new Set((out[date] || []).map((e) => e.id));
    const missing = list.filter((e) => !have.has(e.id));
    if (missing.length) out[date] = [...(out[date] || []), ...missing];
  });
  return out;
}

/* ---------- meal planner ---------- */
const dkey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
let weekOffset = 0; // 0 = this week (Monday to Sunday)

function weekDays() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + weekOffset * 7);
  return Array.from({ length: 7 }, (_, k) => { const d = new Date(start); d.setDate(start.getDate() + k); return d; });
}

function showPlan() {
  $("planView").hidden = false;
  document.title = "Meal plan - Diary";
  window.scrollTo(0, 0);
  // forget meals whose recipe was deleted
  let changed = false;
  Object.keys(plan).forEach((date) => {
    const keep = plan[date].filter((e) => recipes.some((r) => r.id === e.rid));
    plan[date].filter((e) => !keep.includes(e)).forEach((e) => removeEntryLines(e.id));
    if (keep.length !== plan[date].length) changed = true;
    if (keep.length) plan[date] = keep; else delete plan[date];
  });
  if (changed) savePlan();
  renderPlan();
}

// Change one line of a meal's shopping list by +/- an amount (keeps what you removed by hand removed)
function nudgeEntryLine(entryId, need, delta, source) {
  if (Math.abs(delta) < EPS) return;
  const mine = shop.filter((l) => l.entry === entryId && !l.done && keyOf(l) === keyOf(need));
  if (delta > 0) {
    if (mine.length) mine[0].qty = (mine[0].qty || 0) + delta;
    else shop.push({ id: uid(), name: need.name, qty: delta, unit: need.unit, done: false, entry: entryId, sources: source ? [source] : [] });
    return;
  }
  let cut = -delta;
  mine.forEach((l) => {
    if (cut < EPS || l.qty == null) return;
    const take = Math.min(l.qty, cut);
    l.qty -= take; cut -= take;
    if (l.qty < EPS) shop = shop.filter((x) => x !== l);
  });
}

function setMealPeople(r, e, next) {
  if (!(next >= 1 && next <= 99)) return;
  const oldNeeds = needsOfMeal(r, e);
  e.servings = next;
  savePlan();
  // what has to be bought changes by (new shortfall - old shortfall): stock is looked at again, not just multiplied
  needsOfMeal(r, e).forEach((n) => {
    if (n.qty == null) return;
    const before = oldNeeds.find((o) => keyOf(o) === keyOf(n));
    const buyNow = shortfall(n, e.id), buyBefore = before && shortfall(before, e.id);
    nudgeEntryLine(e.id, n, (buyNow ? buyNow.qty : 0) - (buyBefore ? buyBefore.qty : 0), recipeTitle(r));
  });
  saveShop();
  renderPlan();
}

// cooked = the ingredients were used up, so the meal's lines leave the shopping list (bought or not)
function setCooked(e, on) {
  const r = recipes.find((x) => x.id === e.rid);
  let msg;
  if (on) {
    e.cooked = true;
    // the ingredients are used up: take them out of storage (what was there), and off the shopping list
    const used = [];
    if (r) needsOfMeal(r, e).forEach((n) => {
      const have = pantryFind(n);
      if (!have || have.qty == null || n.qty == null) return;
      const take = Math.min(have.qty, n.qty);
      if (take < EPS) return;
      have.qty -= take;
      used.push({ name: have.name, unit: have.unit, qty: take });
      if (have.qty < EPS) pantry = pantry.filter((x) => x !== have);
    });
    if (used.length) e.used = used;
    const mine = shop.filter((l) => l.entry === e.id).length;
    if (mine) { shop = shop.filter((l) => l.entry !== e.id); saveShop(); }
    savePantry();
    const parts = [];
    if (used.length) parts.push(`used ${used.length} ingredient${used.length === 1 ? "" : "s"} from storage`);
    if (mine) parts.push(`took ${mine} off your shopping list`);
    msg = parts.length ? "Cooked! " + parts.join(" and ").replace(/^./, (c) => c.toUpperCase()) : "Marked as cooked";
  } else {
    delete e.cooked;
    (e.used || []).forEach((u) => addToPantry(u)); // give back what was used
    const gave = (e.used || []).length;
    delete e.used;
    savePantry();
    msg = (gave ? "Not cooked yet - put the ingredients back in storage. " : "Not cooked yet. ") + 'Tap "Put on shopping list" to check what you need to buy';
  }
  savePlan();
  renderPlan();
  toast(msg);
}

$("planClear").addEventListener("click", () => {
  const keys = weekDays().map(dkey).filter((k) => plan[k] && plan[k].length);
  const entries = keys.flatMap((k) => plan[k]);
  if (!entries.length) return;
  const n = entries.length;
  withUndo(["plan", "shop"], () => {
    let lines = 0;
    entries.forEach((e) => { lines += removeEntryLines(e.id); });
    keys.forEach((k) => delete plan[k]);
    savePlan();
    renderPlan();
    return `Cleared ${n} meal${n === 1 ? "" : "s"}` + (lines ? ` and ${lines} item${lines === 1 ? "" : "s"} from your shopping list` : "");
  });
});

function renderPlan() {
  const days = weekDays();
  $("planClear").hidden = !days.some((d) => (plan[dkey(d)] || []).length);
  const fmt = (d, o) => d.toLocaleDateString(undefined, o);
  $("weekLabel").textContent = `${fmt(days[0], { day: "numeric", month: "short" })} \u2013 ${fmt(days[6], { day: "numeric", month: "short" })}`;
  $("weekToday").hidden = weekOffset === 0;
  const today = dkey(new Date());
  const ul = $("planDays");
  ul.innerHTML = "";
  days.forEach((d) => {
    const key = dkey(d);
    const li = document.createElement("li");
    li.className = "plan-day";
    li.classList.toggle("today", key === today);
    const head = document.createElement("div");
    head.className = "plan-head";
    const name = Object.assign(document.createElement("strong"), { textContent: fmt(d, { weekday: "long", day: "numeric", month: "short" }) });
    const add = document.createElement("button");
    add.type = "button"; add.className = "btn ghost add-meal"; add.textContent = "+ Add meal";
    add.setAttribute("aria-label", "Add meal on " + name.textContent);
    add.addEventListener("click", () => openPicker(key, name.textContent));
    head.append(name, add);
    li.append(head);
    const entries = [...(plan[key] || [])].sort((a, b) => SLOTS.findIndex((x) => x[0] === a.slot) - SLOTS.findIndex((x) => x[0] === b.slot));
    entries.forEach((e) => {
      const r = recipes.find((x) => x.id === e.rid);
      if (!r) return;
      const row = document.createElement("div");
      row.className = "plan-meal";
      const top = document.createElement("div");
      top.className = "plan-meal-top";
      const badge = Object.assign(document.createElement("span"), { className: "badge slot-" + e.slot, textContent: SLOTS.find((x) => x[0] === e.slot)[1] });
      const a = Object.assign(document.createElement("a"), { href: "#/r/" + r.id, textContent: recipeTitle(r) });
      const del = deleteButton("Remove from plan", () => withUndo(["plan", "shop"], () => {
        plan[key] = plan[key].filter((x) => x !== e);
        if (!plan[key].length) delete plan[key];
        savePlan();
        const n = removeEntryLines(e.id);
        renderPlan();
        return "Meal removed" + (n ? ` and ${n} item${n === 1 ? "" : "s"} taken off your shopping list` : "");
      }));
      const check = document.createElement("button");
      check.type = "button"; check.className = "cooked-check";
      check.textContent = "\u2713";
      check.setAttribute("aria-pressed", !!e.cooked);
      check.setAttribute("aria-label", e.cooked ? "Marked as cooked - tap to undo" : "Mark as cooked");
      check.title = e.cooked ? "Cooked - tap to undo" : "Mark as cooked (takes its ingredients off the shopping list)";
      check.addEventListener("click", () => setCooked(e, !e.cooked));
      row.classList.toggle("cooked", !!e.cooked);
      top.append(check, badge, a, del);

      // how many people this meal is for: the shopping list quantities follow
      const people = e.servings || r.servings;
      const ctl = document.createElement("div");
      ctl.className = "plan-meal-ctl";
      const stepper = (txt, label, delta) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "step-btn"; b.textContent = txt; b.setAttribute("aria-label", label);
        b.disabled = people + delta < 1 || people + delta > 99;
        b.addEventListener("click", () => setMealPeople(r, e, people + delta));
        return b;
      };
      const count = Object.assign(document.createElement("span"), { className: "people", textContent: `${people} ${people === 1 ? "person" : "people"}` });
      const toList = document.createElement("button");
      toList.type = "button"; toList.className = "chip"; toList.textContent = "Update shopping list";
      toList.title = "Put this meal's ingredients on the shopping list (replaces the ones not bought yet)";
      toList.addEventListener("click", () => {
        const res = refreshEntryLines(r, e);
        if (res.added || res.inStock) shopToast(res); else toast("This recipe has no ingredients yet");
      });
      ctl.append(stepper("\u2212", "Fewer people", -1), count, stepper("+", "More people", 1), toList);
      row.append(top);
      if (!e.cooked) row.append(ctl); // nothing left to plan for a meal that is done
      li.append(row);
    });
    if (!entries.length) li.append(Object.assign(document.createElement("p"), { className: "muted hint", textContent: "Nothing planned" }));
    ul.append(li);
  });
}

$("weekPrev").addEventListener("click", () => { weekOffset--; renderPlan(); });
$("weekNext").addEventListener("click", () => { weekOffset++; renderPlan(); });
$("weekToday").addEventListener("click", () => { weekOffset = 0; renderPlan(); });

// only meals that have nothing on the list yet, so pressing it twice never doubles anything
$("planToShop").addEventListener("click", () => {
  const today = dkey(new Date());
  let meals = 0, lines = 0, inStock = 0;
  weekDays().map(dkey).filter((k) => k >= today).forEach((k) => (plan[k] || []).forEach((e) => {
    const r = recipes.find((x) => x.id === e.rid);
    if (!r || e.cooked || shop.some((l) => l.entry === e.id)) return;
    const res = addRecipeToShop(r, e.id, e.servings);
    inStock += res.inStock;
    if (res.added) { meals++; lines += res.added; }
  }));
  if (!meals) { toast("Nothing to add - this week's meals are already on your list or in storage"); return; }
  toast(`Added ${meals} meal${meals === 1 ? "" : "s"} (${lines} ingredient${lines === 1 ? "" : "s"}) to your shopping list` + (inStock ? ` \u00b7 ${inStock} already in storage` : ""), "#/shop", "View list");
});

let autoShop = localStorage.getItem(AUTO_KEY) !== "0"; // on by default
$("autoShop").checked = autoShop;
$("autoShop").addEventListener("change", (e) => {
  autoShop = e.target.checked;
  try { localStorage.setItem(AUTO_KEY, autoShop ? "1" : "0"); } catch {}
});

/* picking a recipe for a day */
let pickDate = "", pickSlot = "dinner";
function openPicker(date, label) {
  pickDate = date;
  $("pickTitle").textContent = label;
  $("pickSearch").value = "";
  $("pickPeople").value = "";
  renderPicker();
  $("pickDialog").showModal();
}
function renderPicker() {
  const slots = $("pickSlots");
  slots.innerHTML = "";
  SLOTS.forEach(([id, label]) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.textContent = label;
    b.classList.toggle("on", id === pickSlot); b.setAttribute("aria-pressed", id === pickSlot);
    b.addEventListener("click", () => { pickSlot = id; renderPicker(); });
    slots.append(b);
  });
  const q = $("pickSearch").value.trim().toLowerCase();
  const list = $("pickList");
  list.innerHTML = "";
  const found = recipes.filter((r) => !q || r.title.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q)))
    .sort((a, b) => (b.favorite - a.favorite) || a.title.localeCompare(b.title));
  found.forEach((r) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button"; b.className = "pick-row";
    b.textContent = (r.favorite ? "\u2605 " : "") + (r.title.trim() || "Untitled dish");
    b.addEventListener("click", () => {
      const people = Math.min(99, parseInt($("pickPeople").value, 10) || 0);
      const entry = { id: uid(), rid: r.id, slot: pickSlot, ...(people >= 1 && people !== r.servings ? { servings: people } : {}) };
      (plan[pickDate] ||= []).push(entry);
      savePlan();
      $("pickDialog").close();
      renderPlan();
      if (autoShop && pickDate >= dkey(new Date())) { // meals in the past don't need shopping
        shopToast(addRecipeToShop(r, entry.id, entry.servings));
      }
    });
    li.append(b);
    list.append(li);
  });
  $("pickEmpty").hidden = found.length > 0;
  $("pickEmpty").textContent = recipes.length ? "No recipes match." : "Add some recipes first.";
}
$("pickSearch").addEventListener("input", renderPicker);
$("pickCancel").addEventListener("click", () => $("pickDialog").close());

renderShopBadge();

/* ---------- theme (auto follows the phone's dark mode) ---------- */
const THEME_KEY = "diary.theme.v1";
const THEME_NAMES = { auto: "Auto", light: "Light", dark: "Dark" };
let theme = localStorage.getItem(THEME_KEY);
if (!THEME_NAMES[theme]) theme = "auto";
const darkMq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
function applyTheme() {
  if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  const dark = theme === "dark" || (theme === "auto" && darkMq && darkMq.matches);
  document.querySelector('meta[name="theme-color"]').content = dark ? "#181513" : "#d9622b";
  $("themeBtn").textContent = "Theme: " + THEME_NAMES[theme];
}
$("themeBtn").addEventListener("click", () => {
  theme = theme === "auto" ? "light" : theme === "light" ? "dark" : "auto";
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  applyTheme();
});
if (darkMq) (darkMq.addEventListener ? darkMq.addEventListener("change", applyTheme) : darkMq.addListener(applyTheme));
applyTheme();

/* ---------- installable web app (PWA) ---------- */
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  $("installBtn").hidden = false;
});
$("installBtn").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $("installBtn").hidden = true;
});
window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; });

// Offline support. Not needed inside the Android app (its files are already on the phone).
const inAndroidApp = (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) || /; wv\)/.test(navigator.userAgent);
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !inAndroidApp) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

ensureTick();

route();

/* ---------- backup reminder (Android app only) ---------- */
// A notification every 2 weeks, Sunday at 22:00. The phone shows it even when Diary is closed.
// The plugin can't repeat "every 2 weeks" itself, so a year of dates is scheduled, 2 weeks apart,
// from a fixed start date. Each time the app opens the list is set again, so it never runs out.
const REMINDER_KEY = "diary.backupReminder.v1";
const REMINDER_CHANNEL = "backup";
const REMINDER_FIRST_ID = 7100, REMINDER_COUNT = 26;
const reminderPlugin = () => nativePlugin("LocalNotifications");
let reminder = {};
try { reminder = JSON.parse(localStorage.getItem(REMINDER_KEY)) || {}; } catch {}
function saveReminder() { try { localStorage.setItem(REMINDER_KEY, JSON.stringify(reminder)); } catch {} }

// the first Sunday 22:00 that is after `from`
function firstReminderDate(from) {
  const d = new Date(from);
  d.setHours(22, 0, 0, 0);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); // getDay(): Sunday = 0
  if (d <= from) d.setDate(d.getDate() + 7);
  return d;
}

function reminderDates() {
  const d = new Date(reminder.anchor), now = Date.now();
  while (d <= now) d.setDate(d.getDate() + 14); // skip the ones already past
  const out = [];
  for (let k = 0; k < REMINDER_COUNT; k++) { out.push(new Date(d)); d.setDate(d.getDate() + 14); }
  return out;
}

// Sets the notifications to match the settings. Returns true when they are scheduled.
async function refreshReminder(askPermission) {
  const LN = reminderPlugin();
  if (!LN) return false; // not the Android app
  try {
    await LN.cancel({ notifications: Array.from({ length: REMINDER_COUNT }, (_, k) => ({ id: REMINDER_FIRST_ID + k })) });
    if (!reminder.on) return false;
    let perm = await LN.checkPermissions();
    if (perm.display !== "granted" && askPermission) perm = await LN.requestPermissions();
    if (perm.display !== "granted") return false;
    await LN.createChannel({ id: REMINDER_CHANNEL, name: "Backup reminder", description: "Reminds you to back up your recipes", importance: 4 }).catch(() => {});
    await LN.schedule({
      notifications: reminderDates().map((at, k) => ({
        id: REMINDER_FIRST_ID + k,
        title: "Back up your recipes",
        body: "Open Diary and tap Back up all recipes, then keep the file somewhere safe.",
        channelId: REMINDER_CHANNEL,
        schedule: { at, allowWhileIdle: true },
      })),
    });
    return true;
  } catch (err) {
    console.warn("Backup reminder not set:", err);
    return false;
  }
}

function renderReminderBtn() {
  $("reminderBtn").hidden = !reminderPlugin();
  $("reminderBtn").textContent = "Backup reminder: " + (reminder.on ? "On" : "Off");
}

$("reminderBtn").addEventListener("click", async () => {
  reminder.on = !reminder.on;
  if (!reminder.anchor) reminder.anchor = firstReminderDate(new Date()).toISOString();
  saveReminder(); renderReminderBtn();
  const ok = await refreshReminder(true);
  if (reminder.on && !ok) toast("Allow notifications for Diary in your phone's settings to get the reminder");
});

// first start: reminder on, Sunday 22:00 every 2 weeks from the next Sunday
if (reminder.on === undefined) reminder.on = true;
if (!reminder.anchor) reminder.anchor = firstReminderDate(new Date()).toISOString();
saveReminder();
renderReminderBtn();
refreshReminder(true);

/* ---------- one-time thank-you ---------- */
const THANKS_KEY = "diary.thanks.v1";
$("thanksDialog").addEventListener("close", () => { try { localStorage.setItem(THANKS_KEY, "1"); } catch {} });
$("thanksClose").addEventListener("click", () => $("thanksDialog").close());
if (!localStorage.getItem(THANKS_KEY)) $("thanksDialog").showModal();
})().catch((err) => {
  console.error(err);
  alert("Diary couldn't start: " + (err && err.message ? err.message : err));
});
