let adminRestaurants = [];
let adminMenu = [];
let adminOrders = [];

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(() => (t.style.display = "none"), 3000);
}

// Check Session on Page Load
async function checkAuth() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) {
    showLogin();
    return;
  }

  // Verify user is actually in public.admins table via RLS
  const { data: adminRow, error } = await supabaseClient
    .from("admins")
    .select("email")
    .eq("email", session.user.email)
    .maybeSingle();

  if (error || !adminRow) {
    await supabaseClient.auth.signOut();
    showLogin("Unauthorized account. Access denied.");
    return;
  }

  document.getElementById("loginView").style.display = "none";
  document.getElementById("dashboardView").style.display = "block";
  document.getElementById("loggedAdminEmail").textContent = session.user.email;
  loadAllAdminData();
}

function showLogin(errMsg = "") {
  document.getElementById("loginView").style.display = "flex";
  document.getElementById("dashboardView").style.display = "none";
  if (errMsg) document.getElementById("loginError").textContent = errMsg;
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const btn = document.getElementById("loginBtn");
  btn.disabled = true;
  btn.textContent = "Verifying...";
  document.getElementById("loginError").textContent = "";

  const email = document.getElementById("adminEmail").value.trim();
  const password = document.getElementById("adminPassword").value;

  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  btn.disabled = false;
  btn.textContent = "Sign In";

  if (error) {
    document.getElementById("loginError").textContent = error.message;
    return;
  }
  checkAuth();
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  showLogin();
}

function switchTab(tabId, btn) {
  document.querySelectorAll(".admin-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.getElementById(tabId).classList.add("active");
  btn.classList.add("active");
}

async function loadAllAdminData() {
  const [ordersRes, restRes, menuRes, setRes] = await Promise.all([
    supabaseClient.from("orders").select("*").order("created_at", { ascending: false }),
    supabaseClient.from("restaurants").select("*").order("created_at", { ascending: true }),
    supabaseClient.from("menu_items").select("*").order("created_at", { ascending: false }),
    supabaseClient.from("settings").select("*").eq("id", 1).single()
  ]);

  adminOrders = ordersRes.data || [];
  adminRestaurants = restRes.data || [];
  adminMenu = menuRes.data || [];

  if (setRes.data) {
    document.getElementById("setNormalFee").value = setRes.data.normal_delivery_fee;
    document.getElementById("setLateFee").value = setRes.data.latenight_delivery_fee;
    document.getElementById("setIsLateNight").value = String(setRes.data.is_latenight);
    document.getElementById("setMinOrder").value = setRes.data.min_order_amount;
    document.getElementById("setWhatsapp").value = setRes.data.whatsapp_number;
    document.getElementById("setStoreOpen").value = String(setRes.data.store_open);
  }

  renderStats();
  renderOrdersTable();
  renderMenuTable();
  renderRestTable();
}

function renderStats() {
  const validOrders = adminOrders.filter(o => o.status !== "Rejected");
  const pendingCount = adminOrders.filter(o => ["Pending", "Accepted", "Preparing", "Out for Delivery"].includes(o.status)).length;
  const grossSales = validOrders.reduce((s, o) => s + o.total_amount, 0);
  const netProfit = validOrders.reduce((s, o) => s + (o.estimated_profit || 0), 0);

  document.getElementById("statTotalOrders").textContent = adminOrders.length;
  document.getElementById("statPendingOrders").textContent = pendingCount;
  document.getElementById("statGrossSales").textContent = `₹${grossSales}`;
  document.getElementById("statNetProfit").textContent = `₹${netProfit}`;
}

function renderOrdersTable() {
  const tbody = document.getElementById("ordersTableBody");
  if (!adminOrders.length) {
    tbody.innerHTML = `<tr><td colspan="6">No orders yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = adminOrders.map(o => {
    const itemsList = (o.items || []).map(i => `${i.name} ×${i.qty}`).join("<br>");
    const badgeClass = "status-" + o.status.split(" ")[0];
    const waReply = encodeURIComponent(`Hi ${o.customer_name}, your Zaika order ${o.order_code} (₹${o.total_amount}) is now *${o.status}*!`);
    return `
      <tr>
        <td><strong>${o.order_code}</strong><br><small style="color:var(--muted);">${new Date(o.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</small></td>
        <td><strong>${o.customer_name}</strong> (${o.customer_phone})<br><small>${o.hostel_name} • ${o.room_number}</small>${o.notes ? `<br><small style="color:var(--brand);">Note: ${o.notes}</small>` : ""}</td>
        <td>${itemsList}</td>
        <td><strong>₹${o.total_amount}</strong><br><small style="color:var(--success);">Profit: ₹${o.estimated_profit}</small></td>
        <td><span class="status-badge ${badgeClass}">${o.status}</span></td>
        <td>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${o.status === "Pending" ? `
              <button class="btn btn-success btn-sm" onclick="updateOrderStatus('${o.id}', 'Accepted')">Accept</button>
              <button class="btn btn-danger btn-sm" onclick="updateOrderStatus('${o.id}', 'Rejected')">Reject</button>
            ` : `
              <select class="btn btn-outline btn-sm" onchange="updateOrderStatus('${o.id}', this.value)">
                ${["Pending", "Accepted", "Preparing", "Out for Delivery", "Delivered", "Rejected"].map(st =>
                  `<option value="${st}" ${o.status === st ? "selected" : ""}>${st}</option>`
                ).join("")}
              </select>
            `}
            <a href="https://wa.me/91${o.customer_phone.replace(/\D/g, '').slice(-10)}?text=${waReply}" target="_blank" class="btn btn-outline btn-sm" style="text-decoration:none;">WhatsApp</a>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

async function updateOrderStatus(orderId, newStatus) {
  const { error } = await supabaseClient.from("orders").update({ status: newStatus }).eq("id", orderId);
  if (error) {
    showToast("Error: " + error.message);
    return;
  }
  showToast(`Order updated to ${newStatus}`);
  loadAllAdminData();
}

/* RESTAURANTS CRUD */
function renderRestTable() {
  const tbody = document.getElementById("restTableBody");
  tbody.innerHTML = adminRestaurants.map(r => `
    <tr>
      <td><strong>${r.name}</strong></td>
      <td>${r.cuisine}</td>
      <td>${r.prep_time}</td>
      <td>${r.is_open ? "🟢 Open" : "🔴 Closed"}</td>
      <td>
        <button class="btn btn-outline btn-sm" onclick="openRestModal('${r.id}')">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteRestaurant('${r.id}')">Delete</button>
      </td>
    </tr>
  `).join("");
}

function openRestModal(id = null) {
  const r = adminRestaurants.find(x => x.id === id);
  document.getElementById("restModalTitle").textContent = r ? "Edit Restaurant" : "Add Restaurant";
  document.getElementById("editRestId").value = r ? r.id : "";
  document.getElementById("restName").value = r ? r.name : "";
  document.getElementById("restCuisine").value = r ? r.cuisine : "";
  document.getElementById("restPrepTime").value = r ? r.prep_time : "20-30 mins";
  document.getElementById("restImageUrl").value = r ? (r.image_url || "") : "";
  document.getElementById("restIsOpen").value = r ? String(r.is_open) : "true";
  document.getElementById("restModal").classList.add("open");
}

async function saveRestaurant(e) {
  e.preventDefault();
  const id = document.getElementById("editRestId").value;
  const payload = {
    name: document.getElementById("restName").value.trim(),
    cuisine: document.getElementById("restCuisine").value.trim(),
    prep_time: document.getElementById("restPrepTime").value.trim(),
    image_url: document.getElementById("restImageUrl").value.trim() || null,
    is_open: document.getElementById("restIsOpen").value === "true"
  };

  const { error } = id
    ? await supabaseClient.from("restaurants").update(payload).eq("id", id)
    : await supabaseClient.from("restaurants").insert([payload]);

  if (error) return showToast("Error: " + error.message);
  document.getElementById("restModal").classList.remove("open");
  showToast("Restaurant saved!");
  loadAllAdminData();
}

async function deleteRestaurant(id) {
  if (!confirm("Delete this restaurant and all its dishes?")) return;
  const { error } = await supabaseClient.from("restaurants").delete().eq("id", id);
  if (error) return showToast("Error: " + error.message);
  showToast("Restaurant deleted.");
  loadAllAdminData();
}

/* MENU ITEMS & IMAGE UPLOAD CRUD */
function renderMenuTable() {
  const tbody = document.getElementById("menuTableBody");
  tbody.innerHTML = adminMenu.map(m => {
    const rest = adminRestaurants.find(r => r.id === m.restaurant_id);
    return `
      <tr>
        <td><strong>${m.name}</strong><br><small style="color:var(--muted);">${m.is_veg ? "🟢 Veg" : "🔴 Non-Veg"}</small></td>
        <td>${rest ? rest.name : "—"}</td>
        <td>${m.category}</td>
        <td><strong>₹${m.price}</strong> <small style="color:var(--muted);">(Cost: ₹${m.cost_price})</small></td>
        <td>
          <button class="btn btn-sm ${m.is_available ? "btn-success" : "btn-outline"}" onclick="toggleAvailability('${m.id}', ${!m.is_available})">
            ${m.is_available ? "Available" : "Unavailable"}
          </button>
        </td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="openFoodModal('${m.id}')">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deleteFoodItem('${m.id}')">Delete</button>
        </td>
      </tr>
    `;
  }).join("");
}

function openFoodModal(id = null) {
  const restSelect = document.getElementById("foodRestId");
  restSelect.innerHTML = adminRestaurants.map(r => `<option value="${r.id}">${r.name}</option>`).join("");

  const m = adminMenu.find(x => x.id === id);
  document.getElementById("foodModalTitle").textContent = m ? "Edit Dish" : "Add New Dish";
  document.getElementById("editFoodId").value = m ? m.id : "";
  if (m) restSelect.value = m.restaurant_id;
  document.getElementById("foodName").value = m ? m.name : "";
  document.getElementById("foodDesc").value = m ? (m.description || "") : "";
  document.getElementById("foodCategory").value = m ? m.category : "Meals & Rice";
  document.getElementById("foodPrice").value = m ? m.price : "";
  document.getElementById("foodCostPrice").value = m ? m.cost_price : "";
  document.getElementById("foodIsVeg").value = m ? String(m.is_veg) : "true";
  document.getElementById("foodIsAvail").value = m ? String(m.is_available) : "true";
  document.getElementById("foodImageUrl").value = m ? (m.image_url || "") : "";
  document.getElementById("foodImageFile").value = "";
  document.getElementById("foodModal").classList.add("open");
}

async function saveFoodItem(e) {
  e.preventDefault();
  const btn = document.getElementById("saveFoodBtn");
  btn.disabled = true;
  btn.textContent = "Saving...";

  let imageUrl = document.getElementById("foodImageUrl").value.trim() || null;
  const fileInput = document.getElementById("foodImageFile");

  // Upload image to Supabase Storage if a file is chosen
  if (fileInput.files.length > 0) {
    const file = fileInput.files[0];
    const ext = file.name.split(".").pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

    const { error: uploadError } = await supabaseClient.storage
      .from("food-images")
      .upload(fileName, file);

    if (uploadError) {
      btn.disabled = false;
      btn.textContent = "Save Dish";
      return showToast("Image upload failed: " + uploadError.message);
    }

    const { data: pubData } = supabaseClient.storage.from("food-images").getPublicUrl(fileName);
    imageUrl = pubData.publicUrl;
  }

  const id = document.getElementById("editFoodId").value;
  const payload = {
    restaurant_id: document.getElementById("foodRestId").value,
    name: document.getElementById("foodName").value.trim(),
    description: document.getElementById("foodDesc").value.trim(),
    category: document.getElementById("foodCategory").value.trim(),
    price: Number(document.getElementById("foodPrice").value),
    cost_price: Number(document.getElementById("foodCostPrice").value),
    is_veg: document.getElementById("foodIsVeg").value === "true",
    is_available: document.getElementById("foodIsAvail").value === "true",
    image_url: imageUrl
  };

  const { error } = id
    ? await supabaseClient.from("menu_items").update(payload).eq("id", id)
    : await supabaseClient.from("menu_items").insert([payload]);

  btn.disabled = false;
  btn.textContent = "Save Dish";

  if (error) return showToast("Save error: " + error.message);
  document.getElementById("foodModal").classList.remove("open");
  showToast("Dish saved & live on storefront!");
  loadAllAdminData();
}

async function toggleAvailability(id, newState) {
  const { error } = await supabaseClient.from("menu_items").update({ is_available: newState }).eq("id", id);
  if (error) return showToast("Error: " + error.message);
  showToast("Availability updated.");
  loadAllAdminData();
}

async function deleteFoodItem(id) {
  if (!confirm("Delete this food item permanently?")) return;
  const { error } = await supabaseClient.from("menu_items").delete().eq("id", id);
  if (error) return showToast("Error: " + error.message);
  showToast("Dish deleted.");
  loadAllAdminData();
}

/* SETTINGS */
async function saveSettings(e) {
  e.preventDefault();
  const payload = {
    normal_delivery_fee: Number(document.getElementById("setNormalFee").value),
    latenight_delivery_fee: Number(document.getElementById("setLateFee").value),
    is_latenight: document.getElementById("setIsLateNight").value === "true",
    min_order_amount: Number(document.getElementById("setMinOrder").value),
    whatsapp_number: document.getElementById("setWhatsapp").value.trim(),
    store_open: document.getElementById("setStoreOpen").value === "true",
    updated_at: new Date().toISOString()
  };

  const { error } = await supabaseClient.from("settings").update(payload).eq("id", 1);
  if (error) return showToast("Error: " + error.message);
  showToast("Settings updated!");
  loadAllAdminData();
}

checkAuth();