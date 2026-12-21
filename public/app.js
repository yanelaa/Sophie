const API = "/api";
let products = [];
let categories = [];
let cart = [];
let whatsappNumber = "";

const $ = (selector) => document.querySelector(selector);
const money = (value) => `S/ ${Number(value || 0).toFixed(2)}`;
const imageUrl = (value) => {
  if (!value) return "https://placehold.co/600x800/f3efeb/8c8178?text=SOPHIE+BOUTIQUE";
  if (/^https?:\/\//i.test(value)) return value;
  return value.startsWith("/") ? value : `/${value}`;
};
function safe(text) {
  return String(text ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[char]));
}
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2300);
}
function productPrice(product) {
  const offer = Number(product.precio_oferta);
  return offer > 0 && offer < Number(product.precio) ? offer : Number(product.precio);
}
async function loadStore() {
  try {
    const [productRes, categoryRes, configRes] = await Promise.all([
      fetch(`${API}/productos`), fetch(`${API}/categorias`), fetch(`${API}/configuracion-publica`)
    ]);
    if (!productRes.ok || !categoryRes.ok) throw new Error("No se pudo cargar el catálogo.");
    products = await productRes.json();
    categories = await categoryRes.json();
    const config = await configRes.json();
    whatsappNumber = config.whatsapp || "";
    renderCategories();
    renderProducts();
  } catch (error) {
    $("#resultMessage").textContent = error.message + " Comprueba que Node.js y MySQL estén funcionando.";
    $("#productGrid").innerHTML = '<div class="empty-state">No fue posible mostrar los productos.</div>';
  }
}
function renderCategories() {
  const select = $("#categoryFilter");
  select.innerHTML = '<option value="">Todas las categorías</option>' +
    categories.map(c => `<option value="${safe(c.ID)}">${safe(c.nombre)}</option>`).join("");
  $("#categoryChips").innerHTML =
    `<button class="chip active" data-category="">Todos</button>` +
    categories.map(c => `<button class="chip" data-category="${safe(c.ID)}">${safe(c.nombre)}</button>`).join("");
}
function selectedProducts() {
  const term = $("#searchInput").value.trim().toLowerCase();
  const category = $("#categoryFilter").value;
  const sort = $("#sortFilter").value;
  let list = products.filter(p => {
    const matchesTerm = !term || [p.nombre, p.Codigo, p.descripcion].some(v => String(v || "").toLowerCase().includes(term));
    return matchesTerm && (!category || String(p.id_categoria) === String(category));
  });
  if (sort === "low") list.sort((a,b) => productPrice(a)-productPrice(b));
  if (sort === "high") list.sort((a,b) => productPrice(b)-productPrice(a));
  if (sort === "name") list.sort((a,b) => a.nombre.localeCompare(b.nombre, "es"));
  return list;
}
function categoryName(id) {
  return categories.find(c => String(c.ID) === String(id))?.nombre || "Colección";
}
function renderProducts() {
  const list = selectedProducts();
  $("#resultMessage").textContent = `${list.length} producto(s)`;
  $("#productGrid").innerHTML = list.length ? list.map(p => {
    const hasOffer = Number(p.precio_oferta) > 0 && Number(p.precio_oferta) < Number(p.precio);
    return `<article class="product-card" data-product="${safe(p.id_producto)}">
      <div class="product-image-wrap">
        <img class="product-image" src="${safe(imageUrl(p.Imagen))}" alt="${safe(p.nombre)}" loading="lazy"
             onerror="this.src='https://placehold.co/600x800/f3efeb/8c8178?text=SOPHIE'">
        ${hasOffer ? '<span class="product-tag">OFERTA</span>' : ""}
      </div>
      <div class="product-info">
        <div class="product-category">${safe(categoryName(p.id_categoria))}</div>
        <h3 class="product-name">${safe(p.nombre)}</h3>
        <div class="product-description">${safe(p.descripcion)}</div>
        <div class="price-row"><strong>${money(productPrice(p))}</strong>
          ${hasOffer ? `<span class="price-old">${money(p.precio)}</span>` : ""}
        </div>
      </div>
    </article>`;
  }).join("") : '<div class="empty-state">No encontramos productos con esa búsqueda.</div>';
}
function openProduct(id) {
  const p = products.find(item => String(item.id_producto) === String(id));
  if (!p) return;
  const hasOffer = Number(p.precio_oferta) > 0 && Number(p.precio_oferta) < Number(p.precio);
  $("#productDetail").innerHTML = `<div class="detail-layout">
    <img src="${safe(imageUrl(p.Imagen))}" alt="${safe(p.nombre)}">
    <div>
      <span class="product-category">${safe(categoryName(p.id_categoria))}</span>
      <h2>${safe(p.nombre)}</h2>
      <p>${safe(p.descripcion || "Una prenda seleccionada para ti.")}</p>
      <div class="price-row"><strong>${money(productPrice(p))}</strong>
        ${hasOffer ? `<span class="price-old">${money(p.precio)}</span>` : ""}
      </div>
      <label for="detailQty">Cantidad</label>
      <input id="detailQty" type="number" min="1" max="20" value="1">
      <button class="primary-button" id="detailAdd">Agregar a mi bolsa</button>
    </div>
  </div>`;
  $("#detailAdd").addEventListener("click", () => {
    const qty = Math.max(1, Math.min(20, Number($("#detailQty").value) || 1));
    addToCart(p.id_producto, qty);
    $("#productDialog").close();
  });
  $("#productDialog").showModal();
}
function addToCart(id, qty = 1) {
  const p = products.find(item => String(item.id_producto) === String(id));
  if (!p) return;
  const existing = cart.find(item => String(item.id) === String(id));
  if (existing) existing.qty += qty;
  else cart.push({ id: p.id_producto, qty, name: p.nombre, price: productPrice(p), image: p.Imagen });
  renderCart();
  showToast("Producto agregado a tu bolsa.");
}
function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  $("#cartCount").textContent = count;
  $("#cartItems").innerHTML = cart.length ? cart.map(item => `
    <div class="cart-line">
      <img src="${safe(imageUrl(item.image))}" alt="">
      <div><strong>${safe(item.name)}</strong><small>${money(item.price)} c/u</small>
        <div class="qty-controls">
          <button data-action="minus" data-id="${safe(item.id)}">−</button><span>${item.qty}</span>
          <button data-action="plus" data-id="${safe(item.id)}">+</button>
        </div>
      </div>
      <button class="remove-item" data-action="remove" data-id="${safe(item.id)}">Quitar</button>
    </div>`).join("") : '<div class="empty-state">Tu bolsa está vacía.</div>';
  const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  $("#cartTotal").textContent = money(total);
}
function openCart() {
  $("#cartDrawer").classList.add("open");
  $("#cartOverlay").classList.add("open");
}
function closeCart() {
  $("#cartDrawer").classList.remove("open");
  $("#cartOverlay").classList.remove("open");
}
function orderWhatsApp() {
  if (!cart.length) return showToast("Agrega productos antes de realizar tu pedido.");
  if (!whatsappNumber) return showToast("El número de WhatsApp aún no está configurado.");
  const lines = cart.map(item => `• ${item.name} x${item.qty} — ${money(item.price * item.qty)}`);
  const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const message = `Hola, SOPHIE BOUTIQUE. Quiero realizar este pedido:\n\n${lines.join("\n")}\n\nTotal: ${money(total)}\n\n¿Me confirman disponibilidad y forma de pago?`;
  const number = whatsappNumber.replace(/\D/g, "");
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
}
$("#searchInput").addEventListener("input", renderProducts);
$("#categoryFilter").addEventListener("change", () => {
  document.querySelectorAll(".chip").forEach(chip => chip.classList.toggle("active", chip.dataset.category === $("#categoryFilter").value));
  renderProducts();
});
$("#sortFilter").addEventListener("change", renderProducts);
$("#categoryChips").addEventListener("click", event => {
  const chip = event.target.closest("[data-category]");
  if (!chip) return;
  $("#categoryFilter").value = chip.dataset.category;
  document.querySelectorAll(".chip").forEach(item => item.classList.toggle("active", item === chip));
  renderProducts();
});
document.querySelectorAll("[data-nav-category]").forEach(link => link.addEventListener("click", () => {
  const found = categories.find(c => String(c.nombre).toLowerCase() === link.dataset.navCategory.toLowerCase());
  if (found) $("#categoryFilter").value = found.ID;
  renderProducts();
}));
$("#productGrid").addEventListener("click", event => {
  const card = event.target.closest("[data-product]");
  if (card) openProduct(card.dataset.product);
});
$("#openCart").addEventListener("click", openCart);
$("#closeCart").addEventListener("click", closeCart);
$("#cartOverlay").addEventListener("click", closeCart);
$("#closeProduct").addEventListener("click", () => $("#productDialog").close());
$("#cartItems").addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const item = cart.find(p => String(p.id) === String(button.dataset.id));
  if (!item) return;
  if (button.dataset.action === "plus") item.qty++;
  if (button.dataset.action === "minus") item.qty--;
  if (button.dataset.action === "remove" || item.qty <= 0) cart = cart.filter(p => String(p.id) !== String(button.dataset.id));
  renderCart();
});
$("#whatsappOrder").addEventListener("click", orderWhatsApp);
$("#year").textContent = new Date().getFullYear();
renderCart();
loadStore();
