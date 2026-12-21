const $ = s => document.querySelector(s);
async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Ocurrió un error.");
  return data;
}
async function checkSession() {
  try {
    await api("/api/admin/yo");
    $("#loginPanel").classList.add("hidden");
    $("#adminPanel").classList.remove("hidden");
    await loadAdminData();
  } catch (_) {
    $("#loginPanel").classList.remove("hidden");
    $("#adminPanel").classList.add("hidden");
  }
}
async function loadAdminData() {
  const [categories, products] = await Promise.all([api("/api/categorias"), api("/api/productos")]);
  $("#adminCategory").innerHTML = categories.map(c => `<option value="${c.ID}">${escapeHtml(c.nombre)}</option>`).join("");
  $("#adminProductList").innerHTML = products.map(p => `
    <div class="admin-row"><span><strong>${escapeHtml(p.nombre)}</strong><br><small>${escapeHtml(p.Codigo)} · S/ ${Number(p.precio).toFixed(2)}</small></span>
    <button data-deactivate="${p.id_producto}">Desactivar</button></div>`).join("") || "<p>No hay productos activos.</p>";
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
}
$("#loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget));
  try {
    await api("/api/admin/login", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) });
    $("#loginMessage").textContent = "";
    await checkSession();
  } catch (error) { $("#loginMessage").textContent = error.message; }
});
$("#productForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await api("/api/admin/productos", { method:"POST", body:form });
    $("#saveMessage").textContent = "Producto guardado correctamente.";
    event.currentTarget.reset();
    await loadAdminData();
  } catch (error) { $("#saveMessage").textContent = error.message; }
});
$("#adminProductList").addEventListener("click", async event => {
  const button = event.target.closest("[data-deactivate]");
  if (!button) return;
  if (!confirm("¿Desactivar este producto? Ya no aparecerá en la tienda.")) return;
  try { await api(`/api/admin/productos/${button.dataset.deactivate}`, {method:"DELETE"}); await loadAdminData(); }
  catch (error) { alert(error.message); }
});
$("#logoutButton").addEventListener("click", async () => {
  await api("/api/admin/logout", {method:"POST"});
  checkSession();
});
checkSession();
