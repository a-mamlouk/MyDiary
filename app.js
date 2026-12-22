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
  [...recipes].sort((a, b) => b.updated - a.updated).forEach((r) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "card";
    a.href = "#/r/" + r.id;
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
}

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

function fileName(r) {
  const base = (r.title.trim() || "recipe").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "recipe";
  return base + ".diary.json";
}

$("shareBtn").addEventListener("click", async () => {
  const r = current;
  const { id, updated, ...recipe } = r;
  recipe.ingredients = recipe.ingredients.filter((i) => !ingEmpty(i));
  recipe.steps = recipe.steps.filter((s) => !stepEmpty(s));
  const json = JSON.stringify({ format: FORMAT, version: 1, recipe }, null, 2);
  const file = new File([json], fileName(r), { type: "application/json" });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: r.title.trim() || "Recipe" });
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
    id: uid(),
    title: str(r.title),
    image: /^(https?:|data:image\/)/.test(image) ? image : "",
    servings: servings >= 1 ? servings : 2,
    ingredients, steps,
    updated: Date.now(),
  };
}

$("importFile").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  let added = 0;
  for (const f of files) {
    try {
      const r = sanitizeImported(JSON.parse(await f.text()));
      if (r) { recipes.push(r); added++; }
    } catch {}
  }
  if (added) {
    try { localStorage.setItem(KEY, JSON.stringify(recipes)); } catch {
      alert("Storage is full - delete a recipe and try again.");
    }
    showList();
  }
  const failed = files.length - added;
  if (failed) alert(failed === files.length ? "That file isn't a Diary recipe." : `${failed} file(s) weren't valid Diary recipes and were skipped.`);
});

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
  const fieldIdx = focusIdx >= 0 ? [...active.closest("li").querySelectorAll("input,textarea")].indexOf(active) : 0;
  const sel = focusIdx >= 0 ? active.selectionStart : 0;

  while (items.length > 1 && isEmpty(items[items.length - 1]) && isEmpty(items[items.length - 2])) items.pop();
  if (!items.length || !isEmpty(items[items.length - 1])) items.push(row.blank());

  listEl.innerHTML = "";
  items.forEach((item, i) => listEl.appendChild(row.build(item, i)));

  if (focusIdx >= 0 && listEl.children[focusIdx]) {
    const f = listEl.children[focusIdx].querySelectorAll("input,textarea")[fieldIdx];
    f.focus(); f.setSelectionRange(sel, sel);
  }
}

const UNITS = ["gram", "kilo", "liter", "big spoon", "coffee spoon"];

const ingredientRow = {
  blank: () => ({ qty: "", unit: "", name: "", num: null, rest: "" }),
  build(item) {
    const li = document.createElement("li");
    const qty = Object.assign(document.createElement("input"), {
      className: "ing-qty", placeholder: "e.g. 200 g", value: item.qty,
    });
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
    li.append(qty, unit, name);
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
    ta.addEventListener("input", () => { item.text = ta.value; autosize(ta); save(); sync(); });
    li.append(num, ta);
    requestAnimationFrame(() => autosize(ta));
    return li;
  },
};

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
  });
}

route();
