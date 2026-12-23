// Storage layer. Recipes (with their pictures) live in IndexedDB, which has no 5 MB limit like localStorage.
//   storage.loadAll()                 -> { recipes, shop, plan, pantry, cook, timers }
//   storage.saveRecipes(all, changed) -> saves only the recipes in `changed` (array), or everything when it is null
//   storage.setKV(name, value)        -> saves one of the small lists: shop, plan, pantry, cook, timers
// If IndexedDB isn't available the same calls fall back to localStorage, so the app keeps working.
// The first time it runs with IndexedDB it copies what the old localStorage version stored, checks the copy, then removes the old data.
(function () {
  const DB_NAME = "diary", DB_VERSION = 1;
  const LS = {
    recipes: "diary.recipes.v2", legacy: "diary.recipe.v1", shop: "diary.shop.v1", plan: "diary.plan.v1",
    pantry: "diary.storage.v1", cook: "diary.cook.v1", timers: "diary.timers.v1",
  };
  const KV_NAMES = ["shop", "plan", "pantry", "cook", "timers"];

  const lsRead = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const rid = () => Math.random().toString(36).slice(2, 10);

  // the very first version of the app stored one recipe under its own key
  function legacyRecipe(old) {
    return { title: "", image: "", servings: 2, ingredients: [], steps: [], ...old, id: rid(), updated: Date.now() };
  }

  // everything the localStorage version of the app saved
  function readLocalStorage() {
    let recipes = lsRead(LS.recipes);
    if (!Array.isArray(recipes)) {
      recipes = [];
      const old = lsRead(LS.legacy);
      if (old && typeof old === "object" && (old.title || old.image || (Array.isArray(old.ingredients) && old.ingredients.some((i) => i && (i.name || i.qty))))) {
        recipes = [legacyRecipe(old)];
      }
    }
    return {
      recipes: recipes.filter((r) => r && typeof r.id === "string"),
      shop: lsRead(LS.shop) || [], plan: lsRead(LS.plan) || {}, pantry: lsRead(LS.pantry) || [],
      cook: lsRead(LS.cook) || {}, timers: lsRead(LS.timers) || [],
    };
  }

  function lsStorage(onError) {
    return {
      kind: "localStorage",
      async loadAll() { return readLocalStorage(); },
      saveRecipes(all) { try { localStorage.setItem(LS.recipes, JSON.stringify(all)); } catch (e) { onError(e); } },
      setKV(name, value) { try { localStorage.setItem(LS[name], JSON.stringify(value)); } catch (e) { onError(e); } },
    };
  }

  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const txDone = (tx) => new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error("aborted"));
  });

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("recipes", { keyPath: "id" }); // one record per recipe: saving one doesn't rewrite the rest
        req.result.createObjectStore("kv");                         // small lists, keyed by name
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error("IndexedDB is blocked"));
    });
  }

  async function migrate(db) {
    const data = readLocalStorage();
    const tx = db.transaction(["recipes", "kv"], "readwrite");
    const done = txDone(tx);
    data.recipes.forEach((r) => tx.objectStore("recipes").put(r));
    KV_NAMES.forEach((n) => tx.objectStore("kv").put(data[n], n));
    tx.objectStore("kv").put(true, "migrated");
    await done;
    // only throw the old copy away once the new one reads back complete
    const stored = await reqP(db.transaction("recipes").objectStore("recipes").count());
    if (stored === new Set(data.recipes.map((r) => r.id)).size) {
      Object.values(LS).forEach((k) => { try { localStorage.removeItem(k); } catch {} });
    }
  }

  async function idbStorage(onError) {
    const db = await openDB();
    if (!(await reqP(db.transaction("kv").objectStore("kv").get("migrated")))) await migrate(db);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // ask the browser not to clear it when space is low
    let known = new Set(); // ids that are in the database, so a full save can delete the ones you removed
    const watch = (tx) => { tx.onabort = () => onError(tx.error); };
    return {
      kind: "indexedDB",
      async loadAll() {
        const kv = db.transaction("kv").objectStore("kv");
        const [recipes, ...rest] = await Promise.all([
          reqP(db.transaction("recipes").objectStore("recipes").getAll()),
          ...KV_NAMES.map((n) => reqP(kv.get(n))),
        ]);
        known = new Set(recipes.map((r) => r.id));
        const out = { recipes };
        KV_NAMES.forEach((n, i) => { out[n] = rest[i]; });
        return out;
      },
      saveRecipes(all, changed) {
        const tx = db.transaction("recipes", "readwrite");
        watch(tx);
        const store = tx.objectStore("recipes");
        if (changed) {
          changed.forEach((r) => { store.put(r); known.add(r.id); });
          return;
        }
        const ids = new Set();
        all.forEach((r) => { store.put(r); ids.add(r.id); });
        known.forEach((id) => { if (!ids.has(id)) store.delete(id); });
        known = ids;
      },
      setKV(name, value) {
        const tx = db.transaction("kv", "readwrite");
        watch(tx);
        tx.objectStore("kv").put(value, name);
      },
    };
  }

  window.createStorage = async function (onError) {
    if (window.indexedDB) {
      try {
        return await Promise.race([
          idbStorage(onError),
          new Promise((_, rej) => setTimeout(() => rej(new Error("IndexedDB timed out")), 5000)),
        ]);
      } catch (e) { console.warn("IndexedDB unavailable, using localStorage:", e); }
    }
    return lsStorage(onError);
  };
})();
