// js/admin-home.js — Standalone Admin Home customizer synced with Tools data model.
import { loadData, saveData, uploadImage as uploadToCloud } from "./db.js";
import { requireAdmin } from "./admin-login.js";
import { normalizeAppData, isToolNew, slugify } from "./data.js";

let appData = normalizeAppData(null), previousData = structuredClone(appData);

function showPopup(message, confirmCallback) {
  const ov = document.getElementById("popup-overlay"), msg = document.getElementById("popup-message");
  msg.textContent = message; ov.style.display = "flex";
  document.getElementById("popup-confirm").onclick = () => { confirmCallback(); ov.style.display = "none"; };
  document.getElementById("popup-cancel").onclick = () => { ov.style.display = "none"; };
}

function renderList() { renderSlides(); renderCategories(); renderTools(); }

function renderSlides() {
  const c = document.getElementById("slideshow-list"); c.innerHTML = "";
  appData.slideshow.forEach((s, i) => {
    const d = document.createElement("div"); d.className = "item";
    d.innerHTML = `<div class="image-container"><img src="${s.src}" alt="${s.alt}"><i class="fas fa-pencil-alt edit-icon" onclick="changeSlideImage(${i})"></i></div><input type="text" value="${s.alt}" onchange="updateSlide(${i}, 'alt', this.value)" placeholder="Alt Text"><button onclick="removeSlide(${i})">Remove</button>`;
    c.appendChild(d);
  });
}

function renderCategories() {
  const c = document.getElementById("categories-list"); c.innerHTML = "";
  appData.categories.forEach((cat, i) => {
    const d = document.createElement("div"); d.className = "item";
    d.innerHTML = `<div class="image-container"><img src="${cat.src}" alt="${cat.label}"><i class="fas fa-pencil-alt edit-icon" onclick="changeCategoryImage(${i})"></i></div><input type="text" value="${cat.label}" onchange="updateCategory(${i}, 'label', this.value)" placeholder="Label"><input type="text" value="${cat.code || ''}" maxlength="4" onchange="updateCategory(${i}, 'code', this.value.toUpperCase())" placeholder="Code"><button onclick="removeCategory(${i})">Remove</button>`;
    c.appendChild(d);
  });
}

function renderTools() {
  const c = document.getElementById("products-list"); c.innerHTML = "";
  appData.tools.forEach((t, i) => {
    const d = document.createElement("div"); d.className = "item";
    d.innerHTML = `<div class="image-container"><img src="${t.src}" alt="${t.name}"><i class="fas fa-pencil-alt edit-icon" onclick="changeProductImage(${i})"></i></div><input type="text" value="${t.name}" onchange="updateProduct(${i}, 'name', this.value)" placeholder="Tool Name"><input type="text" value="${(t.categories || []).join(',')}" onchange="updateProductCats(${i}, this.value)" placeholder="AUD,VFX"><input type="text" value="${t.pageLink || ''}" onchange="updateProduct(${i}, 'pageLink', this.value)" placeholder="Page Link"><input type="text" value="${t.acceptedFiles || ''}" onchange="updateProduct(${i}, 'acceptedFiles', this.value)" placeholder="Accepted Files"><div style="display:flex;gap:6px;flex-wrap:wrap"><button onclick="toggleNewBadge(${i})">${isToolNew(t) ? "Remove NEW" : "Mark NEW"}</button><button onclick="removeProduct(${i})">Remove</button></div>`;
    c.appendChild(d);
  });
}

async function uploadImage(file, cb) { try { cb(await uploadToCloud(file)); } catch (e) { showPopup("Upload failed: " + e.message, () => {}); } }

window.updateSlide = (i, f, v) => { appData.slideshow[i][f] = v; };
window.updateCategory = (i, f, v) => { appData.categories[i][f] = v; };
window.updateProduct = (i, f, v) => { appData.tools[i][f] = v; };
window.updateProductCats = (i, v) => { appData.tools[i].categories = v.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 3); };
window.toggleNewBadge = (i) => { const t = appData.tools[i]; if (isToolNew(t)) t.hideNewBadge = true; else { t.hideNewBadge = false; t.createdAt = Date.now(); } renderTools(); };

window.addSlide = () => {
  const f = document.getElementById("new-slide-file"), alt = document.getElementById("new-slide-alt").value;
  if (f.files.length && alt) uploadImage(f.files[0], (src) => { appData.slideshow.push({ src, alt, cards: [] }); f.value = ""; document.getElementById("new-slide-alt").value = ""; renderSlides(); });
};
window.addCategory = () => {
  const f = document.getElementById("new-category-file"), label = document.getElementById("new-category-label").value.trim(), code = (document.getElementById("new-category-code")?.value.trim() || label.slice(0, 3)).toUpperCase();
  if (f.files.length && label) uploadImage(f.files[0], (src) => { appData.categories.push({ id: `cat-${slugify(label)}`, code, label, src, aliases: [label.toLowerCase()] }); f.value = ""; document.getElementById("new-category-label").value = ""; if (document.getElementById("new-category-code")) document.getElementById("new-category-code").value = ""; renderCategories(); });
};
window.addProduct = () => {
  const f = document.getElementById("new-product-file"), name = document.getElementById("new-product-name").value.trim(), cats = document.getElementById("new-product-cats").value, pageLink = document.getElementById("new-product-link").value.trim(), acceptedFiles = document.getElementById("new-product-accepts").value.trim();
  if (f.files.length && name) uploadImage(f.files[0], (src) => {
    const id = `${slugify(name)}-${Date.now().toString(36).slice(-4)}`, categories = cats.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 3);
    appData.tools.push({ id, name, src, categories: categories.length ? categories : ["VFX"], pageLink: pageLink || `#room/create?tool=${id}`, acceptedFiles, createdAt: Date.now(), hideNewBadge: false });
    f.value = ""; document.getElementById("new-product-name").value = ""; document.getElementById("new-product-cats").value = ""; document.getElementById("new-product-link").value = ""; document.getElementById("new-product-accepts").value = "";
    renderTools();
  });
};

window.removeSlide = (i) => showPopup("Remove this slide?", () => { appData.slideshow.splice(i, 1); renderSlides(); });
window.removeCategory = (i) => showPopup("Remove this category?", () => { appData.categories.splice(i, 1); renderCategories(); });
window.removeProduct = (i) => showPopup("Remove this tool?", () => { appData.tools.splice(i, 1); renderTools(); });

const pickImg = (cb) => { const inp = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" }); inp.onchange = (e) => { if (e.target.files[0]) uploadImage(e.target.files[0], cb); }; inp.click(); };
window.changeSlideImage = (i) => pickImg((u) => { appData.slideshow[i].src = u; renderSlides(); });
window.changeCategoryImage = (i) => pickImg((u) => { appData.categories[i].src = u; renderCategories(); });
window.changeProductImage = (i) => pickImg((u) => { appData.tools[i].src = u; renderTools(); });

window.saveChanges = () => showPopup("Save changes?", async () => { try { await saveData(appData); previousData = structuredClone(appData); renderList(); } catch (e) { showPopup("Save failed: " + e.message, () => {}); } });
window.undoChanges = () => showPopup("Undo all changes?", async () => { appData = structuredClone(previousData); renderList(); try { await saveData(appData); } catch (e) { showPopup("Save failed: " + e.message, () => {}); } });

(async () => { await requireAdmin(); appData = normalizeAppData(await loadData()); previousData = structuredClone(appData); renderList(); })();