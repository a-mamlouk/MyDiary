const KEY = "diary.recipes.v2";
const OLD_KEY = "diary.recipe.v1";
const $ = (id) => document.getElementById(id);

/* ---------- storage ---------- */
let recipes = load();

function load() {
  try {
    const v2 = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(v2)) return v2.map((r) => ({
      ...r, tags: cleanTags(r.tags), favorite: r.favorite === true,
      prepTime: minutes(r.prepTime), cookTime: minutes(r.cookTime), notes: typeof r.notes === "string" ? r.notes : "",
    }));
  } catch {}
  // migrate the single recipe from the first version
  try {
    const old = JSON.parse(localStorage.getItem(OLD_KEY));
    if (old && (old.title || old.image || old.ingredients?.some((i) => i.name || i.qty))) {
      return [{ ...blankRecipe(), ...old, id: uid(), updated: Date.now() }];
    }
  } catch {}
  return [];
}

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
function save(touch = true) {
  if (current && touch) {
    current.updated = Date.now(); // a star isn't an edit, so it passes touch = false
    if (cookState[current.id]) { delete cookState[current.id]; saveCook(); } // edited recipe: old check marks no longer line up
  }
  try { localStorage.setItem(KEY, JSON.stringify(recipes)); } catch {
    alert("Storage is full - try a smaller picture or delete a recipe.");
  }
  const el = $("saved");
  el.classList.add("show");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => el.classList.remove("show"), 900);
}

/* ---------- routing ---------- */
let current = null;

function route() {
  const m = location.hash.match(/^#\/r\/(\w+)(\/cook)?/);
  const r = m && recipes.find((x) => x.id === m[1]);
  $("cookView").hidden = true;
  if (!(r && m[2])) leaveCook();
  if (r && m[2]) showCook(r); else if (r) showEditor(r); else showList();
}
window.addEventListener("hashchange", route);

/* ---------- list screen ---------- */
let query = "";
let favOnly = false;
let activeTags = new Set();

function showList() {
  current = null;
  // drop recipes that were created but never filled in
  recipes = recipes.filter((r) => r.title.trim() || r.image || r.ingredients.some((i) => i.name.trim()) || r.steps.some((s) => s.text.trim()));
  localStorage.setItem(KEY, JSON.stringify(recipes));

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
        localStorage.setItem(KEY, JSON.stringify(recipes));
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
  $("backupBtn").hidden = recipes.length === 0;
}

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
  if (!n || !confirm(`Delete ${n} recipe${n === 1 ? "" : "s"}? This can't be undone.`)) return;
  recipes = recipes.filter((r) => !selected.has(r.id));
  selected.clear();
  selecting = false;
  localStorage.setItem(KEY, JSON.stringify(recipes));
  showList();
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
function showEditor(r) {
  current = r;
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
  if (!confirm("Delete this recipe?")) return;
  recipes = recipes.filter((r) => r !== current);
  current = null;
  localStorage.setItem(KEY, JSON.stringify(recipes));
  location.hash = "#/";
});

/* ---------- share / import ---------- */
const FORMAT = "diary-recipe";

// e.g. 1050_12232026 = 10:50 on 12/23/2026
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}${p(d.getMinutes())}_${p(d.getMonth() + 1)}${p(d.getDate())}${d.getFullYear()}`;
}

function fileName(r) {
  const base = (r.title.trim() || "recipe").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "recipe";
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

async function shareFile(file, title) {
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
    return { qty, unit: str(i && i.unit), name: str(i && i.name), ...parseQty(qty) };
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
  if (!recipes.length) return;
  const json = JSON.stringify({ format: BUNDLE_FORMAT, version: 1, backup: true, recipes: recipes.map((r) => exportable(r, true)) }, null, 2);
  const n = recipes.length;
  shareFile(new File([json], `diary-backup-${n}-recipes_${stamp()}.diary.json`, { type: "application/json" }), `Diary backup (${n} recipe${n === 1 ? "" : "s"})`);
});

async function importFiles(files, title) {
  const candidates = [];
  let failed = 0;
  for (const f of files) {
    try {
      const data = JSON.parse(await f.text());
      const items = data && data.format === BUNDLE_FORMAT && Array.isArray(data.recipes)
        ? data.recipes.map((recipe) => sanitizeImported({ format: FORMAT, recipe }))
        : [sanitizeImported(data)];
      const ok = items.filter(Boolean);
      candidates.push(...ok);
      if (!ok.length) failed++;
    } catch { failed++; }
  }
  if (failed) alert(failed === files.length ? "That file isn't a Diary recipe." : `${failed} file(s) weren't valid Diary recipes and were skipped.`);
  if (candidates.length) openImportPreview(candidates, title);
}

/* ---------- import preview ---------- */
// "new" = not in your diary, "update" = incoming copy is newer, "same" = you already have it or newer
function importStatus(item) {
  const mine = recipes.find((r) => r.id === item.id);
  if (!mine) return "new";
  return item.updated > mine.updated ? "update" : "same";
}
const STATUS_LABEL = { new: "New", update: "Update", same: "Already up to date" };

function openImportPreview(candidates, title = "Import recipes") {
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
    $("importConfirm").textContent = n ? `Import selected (${n})` : "Import selected";
    $("importConfirm").disabled = n === 0;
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
    dlg.close();
    try { localStorage.setItem(KEY, JSON.stringify(recipes)); } catch {
      alert("Storage is full - delete a recipe and try again.");
    }
    showList();
  };
  refresh();
  dlg.showModal();
}

/* ---------- scaling ---------- */
// Quantity text like "200 g", "1/2 cup", "1 1/2 tsp", "0,5 l" -> number + rest.
function parseQty(text) {
  const m = text.match(/^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!m) return { num: null, rest: text };
  const raw = m[1];
  let num;
  if (raw.includes("/")) {
    const parts = raw.split(/\s+/);
    const [a, b] = parts[parts.length - 1].split("/").map(Number);
    num = (parts.length === 2 ? Number(parts[0]) : 0) + a / b;
  } else num = Number(raw.replace(",", "."));
  return { num: isFinite(num) ? num : null, rest: m[2] ? " " + m[2] : "" };
}

function formatNum(n) {
  return String(Math.round(n * 100) / 100);
}

function scaleIngredients(ratio) {
  current.ingredients.forEach((it) => {
    if (it.num == null) Object.assign(it, parseQty(it.qty || "")); // e.g. migrated data
    if (it.num == null) return;
    it.num *= ratio; // keep full precision so 2 -> 3 -> 2 returns to the original
    it.qty = formatNum(it.num) + it.rest;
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
  $("removeImg").hidden = !has;
  if (has) $("photoImg").src = current.image;
}

$("file").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const img = new Image();
  const url = URL.createObjectURL(f);
  img.onload = () => {
    // downscale so several recipes fit in localStorage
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
$("photoImg").addEventListener("error", () => {
  if (current && current.image.startsWith("http")) {
    alert("Couldn't load that image link.");
    current.image = ""; renderPhoto(); save();
  }
});
$("removeImg").addEventListener("click", () => { current.image = ""; renderPhoto(); save(); });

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
  items.splice(i, 1);
  save();
  renderList(listEl, items, row, isEmpty);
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
    unit.addEventListener("change", () => { item.unit = unit.value; save(); sync(); });
    const name = Object.assign(document.createElement("input"), {
      className: "ing-name", placeholder: "Add ingredient", value: item.name,
    });
    qty.addEventListener("input", () => {
      item.qty = qty.value;
      const p = parseQty(qty.value);
      item.num = p.num; item.rest = p.rest;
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
const COOK_KEY = "diary.cook.v1";   // { recipeId: { ing: [indexes], steps: [indexes] } }
const TIMER_KEY = "diary.timers.v1"; // [ { id, label, end } ]
let cooking = null;

function readJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); if (v && typeof v === "object") return v; } catch {}
  return fallback;
}
let cookState = readJSON(COOK_KEY, {});
function saveCook() { try { localStorage.setItem(COOK_KEY, JSON.stringify(cookState)); } catch {} }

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

let timers = (Array.isArray(readJSON(TIMER_KEY, [])) ? readJSON(TIMER_KEY, []) : [])
  .filter((t) => t && typeof t.end === "number" && Date.now() - t.end < 3600e3); // forget timers that ended over an hour ago
let tickHandle = null;
let ringing = [];
let beepHandle = null;
let audioCtx = null;

function saveTimers() { try { localStorage.setItem(TIMER_KEY, JSON.stringify(timers)); } catch {} }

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

ensureTick();

route();
