const KEY = "diary.recipes.v2";
const OLD_KEY = "diary.recipe.v1";
const $ = (id) => document.getElementById(id);

/* ---------- storage ---------- */
let recipes = load();

function load() {
  try {
    const v2 = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(v2)) return v2;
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
  return { id: uid(), title: "", image: "", servings: 2, ingredients: [], steps: [], updated: Date.now() };
}

let saveTimer;
function save() {
  if (current) current.updated = Date.now();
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
  const m = location.hash.match(/^#\/r\/(\w+)/);
  const r = m && recipes.find((x) => x.id === m[1]);
  if (r) showEditor(r); else showList();
}
window.addEventListener("hashchange", route);

/* ---------- list screen ---------- */
function showList() {
  current = null;
  // drop recipes that were created but never filled in
  recipes = recipes.filter((r) => r.title.trim() || r.image || r.ingredients.some((i) => i.name.trim()) || r.steps.some((s) => s.text.trim()));
  localStorage.setItem(KEY, JSON.stringify(recipes));

  $("editView").hidden = true;
  $("listView").hidden = false;
  document.title = "Diary";

  const list = $("recipeList");
  list.innerHTML = "";
  selected = new Set([...selected].filter((id) => recipes.some((r) => r.id === id)));
  [...recipes].sort((a, b) => b.updated - a.updated).forEach((r) => {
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
    const h = document.createElement("h3");
    h.textContent = r.title.trim() || "Untitled dish";
    const p = document.createElement("p");
    const n = r.ingredients.filter((i) => i.name.trim()).length;
    p.textContent = `${n} ingredient${n === 1 ? "" : "s"} · ${r.servings} ${r.servings === 1 ? "person" : "people"}`;
    txt.append(h, p);
    a.append(thumb, txt);
    li.append(a);
    list.append(li);
  });
  $("emptyMsg").hidden = recipes.length > 0;
  updateSelectUI();
}

/* ---------- multi-select ---------- */
let selecting = false;
let selected = new Set();

function updateSelectUI() {
  $("selectBtn").textContent = selecting ? "Cancel" : "Select";
  $("selectBtn").hidden = !selecting && recipes.length === 0;
  $("importLabel").hidden = selecting;
  $("newBtn").hidden = selecting;
  $("selectBar").hidden = !selecting;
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
  renderPhoto();
  renderList($("ingredients"), r.ingredients, ingredientRow, ingEmpty);
  renderList($("steps"), r.steps, stepRow, stepEmpty);
}

$("title").addEventListener("input", (e) => { current.title = e.target.value; save(); });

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

function exportable(r) {
  const recipe = { ...r }; // keeps id + updated so a re-import can update the same recipe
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
    // the sender's edit time, so we can tell which copy is newer
    updated: Number.isFinite(r.updated) ? r.updated : Date.now(),
  };
}

$("importFile").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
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
  if (candidates.length) openImportPreview(candidates);
});

/* ---------- import preview ---------- */
// "new" = not in your diary, "update" = incoming copy is newer, "same" = you already have it or newer
function importStatus(item) {
  const mine = recipes.find((r) => r.id === item.id);
  if (!mine) return "new";
  return item.updated > mine.updated ? "update" : "same";
}
const STATUS_LABEL = { new: "New", update: "Update", same: "Already up to date" };

function openImportPreview(candidates) {
  const dlg = $("importDialog");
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
      if (i < 0) { recipes.push(item); added++; }
      else { recipes[i] = item; replaced++; } // explicit choice, so even "already up to date" overwrites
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

route();
