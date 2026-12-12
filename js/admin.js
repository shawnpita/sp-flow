import { loadData, saveData } from "./data.js";

let appData = loadData();

function renderList() {
  renderSlides();
  renderCategories();
  renderProducts();
}

function renderSlides() {
  const container = document.getElementById("slideshow-list");
  container.innerHTML = "";
  appData.slideshow.forEach((slide, index) => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<strong>Slide ${
      index + 1
    }:</strong> URL: <input type="text" value="${
      slide.src
    }" onchange="updateSlide(${index}, 'src', this.value)" style="width:300px;">
    Alt: <input type="text" value="${
      slide.alt
    }" onchange="updateSlide(${index}, 'alt', this.value)" style="width:200px;">
    <button onclick="removeSlide(${index})">Remove</button>`;
    container.appendChild(div);
  });
}

function renderCategories() {
  const container = document.getElementById("categories-list");
  container.innerHTML = "";
  appData.categories.forEach((cat, index) => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<strong>Category ${
      index + 1
    }:</strong> URL: <input type="text" value="${
      cat.src
    }" onchange="updateCategory(${index}, 'src', this.value)" style="width:300px;">
    Label: <input type="text" value="${
      cat.label
    }" onchange="updateCategory(${index}, 'label', this.value)" style="width:200px;">
    <button onclick="removeCategory(${index})">Remove</button>`;
    container.appendChild(div);
  });
}

function renderProducts() {
  const container = document.getElementById("products-list");
  container.innerHTML = "";
  appData.products.forEach((prod, index) => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<strong>Product ${
      index + 1
    }:</strong> URL: <input type="text" value="${
      prod.src
    }" onchange="updateProduct(${index}, 'src', this.value)" style="width:300px;">
    Price: <input type="text" value="${
      prod.price
    }" onchange="updateProduct(${index}, 'price', this.value)" style="width:100px;">
    Discounted: <input type="text" value="${
      prod.discounted
    }" onchange="updateProduct(${index}, 'discounted', this.value)" style="width:100px;">
    <button onclick="removeProduct(${index})">Remove</button>`;
    container.appendChild(div);
  });
}

// Expose functions for inline event handlers
window.updateSlide = function (index, field, value) {
  appData.slideshow[index][field] = value;
};
window.removeSlide = function (index) {
  appData.slideshow.splice(index, 1);
  renderSlides();
};
window.addSlide = function () {
  const src = document.getElementById("new-slide-src").value;
  const alt = document.getElementById("new-slide-alt").value;
  if (src && alt) {
    appData.slideshow.push({ src, alt });
    document.getElementById("new-slide-src").value = "";
    document.getElementById("new-slide-alt").value = "";
    renderSlides();
  }
};

window.updateCategory = function (index, field, value) {
  appData.categories[index][field] = value;
};
window.removeCategory = function (index) {
  appData.categories.splice(index, 1);
  renderCategories();
};
window.addCategory = function () {
  const src = document.getElementById("new-category-src").value;
  const label = document.getElementById("new-category-label").value;
  if (src && label) {
    appData.categories.push({ src, label });
    document.getElementById("new-category-src").value = "";
    document.getElementById("new-category-label").value = "";
    renderCategories();
  }
};

window.updateProduct = function (index, field, value) {
  appData.products[index][field] = value;
};
window.removeProduct = function (index) {
  appData.products.splice(index, 1);
  renderProducts();
};
window.addProduct = function () {
  const src = document.getElementById("new-product-src").value;
  const price = document.getElementById("new-product-price").value;
  const discounted = document.getElementById("new-product-discounted").value;
  if (src && price && discounted) {
    appData.products.push({ src, price, discounted });
    document.getElementById("new-product-src").value = "";
    document.getElementById("new-product-price").value = "";
    document.getElementById("new-product-discounted").value = "";
    renderProducts();
  }
};

window.saveChanges = function () {
  saveData(appData);
  alert("Changes saved! Refresh the main page to see updates.");
};

document.addEventListener("DOMContentLoaded", renderList);
