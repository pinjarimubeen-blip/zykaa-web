let restaurants = [];
let menuItems = [];
let settings = {
  normal_delivery_fee: 20,
  latenight_delivery_fee: 30,
  is_latenight: false,
  min_order_amount: 80,
  whatsapp_number: Zaika_CONFIG.DEFAULT_WHATSAPP,
  store_open: true
};
let cart = JSON.parse(localStorage.getItem("Zaika_cart") || "[]");
let selectedRestaurantId = null;
let currentFilter = "ALL";

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(() => (t.style.display = "none"), 3000);
}

async function initStore() {
  try {
    const [setRes, restRes, menuRes] = await Promise.all([
      supabaseClient.from("settings").select("*").eq("id", 1).single(),
      supabaseClient.from("restaurants").select("*").order("created_at", { ascending: true }),
      supabaseClient.from("menu_items").select("*").order("created_at", { ascending: false })
    ]);

    if (setRes.data) settings = setRes.data;
    if (restRes.data) restaurants = restRes.data;
    if (menuRes.data) menuItems = menuRes.data;

    updateStoreBanners();
    buildCategoryChips();
    renderRestaurants();
    renderMenu();
    updateCartUI();
  } catch (err) {
    console.error(err);
    showToast("Error loading menu. Check your Supabase config.");
  }
}

function getActiveDeliveryFee() {
  return settings.is_latenight ? settings.latenight_delivery_fee : settings.normal_delivery_fee;
}

function updateStoreBanners() {
  const fee = getActiveDeliveryFee();
  document.getElementById("deliveryFeeBanner").textContent = settings.is_latenight
    ? `🌙 Late-Night Delivery: ₹${fee}`
    : `🛵 Delivery: ₹${fee}`;
  document.getElementById("minOrderBanner").textContent = `📦 Min Order: ₹${settings.min_order_amount}`;

  const pill = document.getElementById("storeStatusPill");
  if (!settings.store_open) {
    pill.textContent = "🔴 Currently Closed — Taking Orders Soon";
    pill.style.background = "rgba(220, 38, 38, 0.25)";
    pill.style.color = "#fca5a5";
  }
}

function buildCategoryChips() {
  const categories = [...new Set(menuItems.map(i => i.category).filter(Boolean))];
  const container = document.getElementById("filterChips");
  categories.forEach(cat => {
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.textContent = cat;
    btn.onclick = () => setFilter(cat, btn);
    container.appendChild(btn);
  });
}

function setFilter(filter, btnEl) {
  currentFilter = filter;
  document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
  btnEl.classList.add("active");
  renderMenu();
}

function selectRestaurant(id) {
  selectedRestaurantId = id;
  document.getElementById("clearRestBtn").style.display = id ? "inline-flex" : "none";
  const r = restaurants.find(x => x.id === id);
  document.getElementById("menuHeading").textContent = r ? `Menu — ${r.name}` : "Popular on Campus";
  renderRestaurants();
  renderMenu();
}

function renderRestaurants() {
  const grid = document.getElementById("restaurantGrid");
  if (!restaurants.length) {
    grid.innerHTML = "<p>No restaurants live right now.</p>";
    return;
  }
  grid.innerHTML = restaurants.map(r => `
    <div class="rest-card ${selectedRestaurantId === r.id ? "selected" : ""}" onclick="selectRestaurant('${r.id}')">
      <img class="rest-img" src="${r.image_url || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=600'}" alt="${r.name}" />
      <div class="rest-body">
        <div class="rest-top">
          <div class="rest-name">${r.name}</div>
          <span class="rating-badge">★ ${r.rating}</span>
        </div>
        <div class="rest-meta">${r.cuisine} • ⏱️ ${r.prep_time}</div>
        ${!r.is_open ? '<div style="color:var(--danger); font-size:0.8rem; font-weight:700; margin-top:4px;">Currently Closed</div>' : ""}
      </div>
    </div>
  `).join("");
}

function renderMenu() {
  const grid = document.getElementById("foodGrid");
  const query = document.getElementById("searchInput").value.toLowerCase().trim();

  const filtered = menuItems.filter(item => {
    const rest = restaurants.find(r => r.id === item.restaurant_id);
    if (!item.is_available || (rest && !rest.is_open)) return false;
    if (selectedRestaurantId && item.restaurant_id !== selectedRestaurantId) return false;
    if (currentFilter === "VEG" && !item.is_veg) return false;
    if (currentFilter === "NONVEG" && item.is_veg) return false;
    if (currentFilter !== "ALL" && currentFilter !== "VEG" && currentFilter !== "NONVEG" && item.category !== currentFilter) return false;
    if (query && !item.name.toLowerCase().includes(query) && !(item.description || "").toLowerCase().includes(query)) return false;
    return true;
  });

  if (!filtered.length) {
    grid.innerHTML = "<p>No matching dishes available right now.</p>";
    return;
  }

  grid.innerHTML = filtered.map(item => {
    const rest = restaurants.find(r => r.id === item.restaurant_id);
    const inCart = cart.find(c => c.id === item.id);
    return `
      <div class="food-card">
        <div class="food-info">
          <div>
            <div class="veg-icon ${item.is_veg ? "" : "nonveg"}"></div>
            <div class="food-rest">${rest ? rest.name : "Campus Kitchen"}</div>
            <div class="food-title">${item.name}</div>
            <div class="food-desc">${item.description || ""}</div>
          </div>
          <div class="food-price">₹${item.price}</div>
        </div>
        <div class="food-media">
          <img src="${item.image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400'}" alt="${item.name}" />
          <div class="add-control">
            ${inCart
              ? `<div class="qty-box">
                   <button onclick="changeQty('${item.id}', -1)">−</button>
                   <span>${inCart.qty}</span>
                   <button onclick="changeQty('${item.id}', 1)">+</button>
                 </div>`
              : `<button class="add-btn" onclick="addToCart('${item.id}')">ADD</button>`
            }
          </div>
        </div>
      </div>
    `;
  }).join("");
}

function addToCart(itemId) {
  const item = menuItems.find(i => i.id === itemId);
  if (!item) return;
  const rest = restaurants.find(r => r.id === item.restaurant_id);
  const existing = cart.find(c => c.id === itemId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({
      id: item.id,
      name: item.name,
      price: item.price,
      qty: 1,
      restaurant_name: rest ? rest.name : ""
    });
  }
  saveCart();
  showToast(`Added ${item.name} to cart`);
}

function changeQty(itemId, delta) {
  const idx = cart.findIndex(c => c.id === itemId);
  if (idx === -1) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCart();
}

function saveCart() {
  localStorage.setItem("Zaika_cart", JSON.stringify(cart));
  renderMenu();
  updateCartUI();
}

function toggleCart(open) {
  document.getElementById("cartOverlay").classList.toggle("open", open);
  updateCartUI();
}

function updateCartUI() {
  const totalQty = cart.reduce((sum, i) => sum + i.qty, 0);
  document.getElementById("cartCount").textContent = totalQty;

  const container = document.getElementById("cartItemsContainer");
  const checkoutSec = document.getElementById("checkoutSection");

  if (!cart.length) {
    container.innerHTML = `<p style="text-align:center; color:var(--muted); padding:40px 0;">Your cart is empty. Add hot food from AVIT kitchens!</p>`;
    checkoutSec.style.display = "none";
    return;
  }

  checkoutSec.style.display = "block";
  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  const fee = getActiveDeliveryFee();
  const grandTotal = subtotal + fee;

  container.innerHTML = cart.map(item => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid var(--border);">
      <div>
        <div style="font-weight:700; font-size:0.92rem;">${item.name}</div>
        <div style="font-size:0.78rem; color:var(--muted);">₹${item.price} × ${item.qty}</div>
      </div>
      <div class="qty-box" style="border:1px solid var(--border); border-radius:8px;">
        <button onclick="changeQty('${item.id}', -1)">−</button>
        <span>${item.qty}</span>
        <button onclick="changeQty('${item.id}', 1)">+</button>
      </div>
    </div>
  `).join("");

  document.getElementById("billSummary").innerHTML = `
    <div class="bill-row"><span>Item Subtotal</span><span>₹${subtotal}</span></div>
    <div class="bill-row"><span>${settings.is_latenight ? "Late-Night" : "Campus"} Delivery Fee</span><span>₹${fee}</span></div>
    <div class="bill-row bill-total"><span>Total Payable</span><span>₹${grandTotal}</span></div>
    ${subtotal < settings.min_order_amount ? `<div style="color:var(--danger); font-size:0.8rem; margin-top:6px;">Add ₹${settings.min_order_amount - subtotal} more to meet ₹${settings.min_order_amount} minimum order.</div>` : ""}
  `;
}

async function placeOrder(e) {
  e.preventDefault();
  if (!settings.store_open) {
    showToast("Zaika is currently closed.");
    return;
  }
  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  if (subtotal < settings.min_order_amount) {
    showToast(`Minimum order is ₹${settings.min_order_amount}`);
    return;
  }

  const btn = document.getElementById("placeOrderBtn");
  btn.disabled = true;
  btn.textContent = "Placing Order...";

  const orderCode = "ZK-" + Math.floor(1000 + Math.random() * 9000);
  const payload = { 
    order_code: orderCode,
    customer_name: document.getElementById("custName").value.trim(),
    customer_phone: document.getElementById("custPhone").value.trim(),
    hostel_name: document.getElementById("custHostel").value,
    room_number: document.getElementById("custRoom").value.trim(),
    notes: document.getElementById("custNotes").value.trim(),
    items: cart,
    subtotal: subtotal,
    delivery_fee: getActiveDeliveryFee(),
    total_amount: subtotal + getActiveDeliveryFee()
  };

  const { error } = await supabaseClient.from("orders").insert([payload]);

  btn.disabled = false;
  btn.textContent = "Place Order (Pay UPI / Cash on Delivery)";

  if (error) {
    showToast("Order failed: " + error.message);
    return;
  }

  // Save last order locally for convenience
  localStorage.setItem("Zaika_last_order", JSON.stringify({ code: orderCode, phone: payload.customer_phone }));

  const itemLines = cart.map(i => `• ${i.name} x${i.qty} (₹${i.price * i.qty})`).join("\n");
  const waText = encodeURIComponent(
    `*New Zaika Order: ${orderCode}*\n` +
    `Name: ${payload.customer_name}\n` +
    `Hostel: ${payload.hostel_name}, ${payload.room_number}\n` +
    `Items:\n${itemLines}\n` +
    `*Total: ₹${payload.total_amount}* (incl. ₹${payload.delivery_fee} delivery)`
  );
  const waPhone = (settings.whatsapp_number || Zaika_CONFIG.DEFAULT_WHATSAPP).replace(/\D/g, "");
  document.getElementById("whatsappShareBtn").href = `https://wa.me/${waPhone}?text=${waText}`;
  document.getElementById("confirmedOrderCode").textContent = orderCode;

  cart = [];
  saveCart();
  toggleCart(false);
  document.getElementById("confirmModal").classList.add("open");
}

function openTrackModal() {
  const saved = JSON.parse(localStorage.getItem("Zaika_last_order") || "null");
  if (saved) {
    document.getElementById("trackCodeInput").value = saved.code;
    document.getElementById("trackPhoneInput").value = saved.phone;
  }
  document.getElementById("trackModal").classList.add("open");
}

async function trackCustomerOrder(e) {
  e.preventDefault();
  const code = document.getElementById("trackCodeInput").value.trim();
  const phone = document.getElementById("trackPhoneInput").value.trim();
  const resDiv = document.getElementById("trackResult");
  resDiv.innerHTML = "Checking...";

  const { data, error } = await supabaseClient.rpc("track_order", {
    p_order_code: code,
    p_phone: phone
  });

  if (error || !data || !data.length) {
    resDiv.innerHTML = `<p style="color:var(--danger); font-size:0.88rem;">Order not found. Check your Order ID and 10-digit phone number.</p>`;
    return;
  }

  const order = data[0];
  const badgeClass = "status-" + order.status.split(" ")[0];
  resDiv.innerHTML = `
    <div class="bill-box">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong>${order.order_code}</strong>
        <span class="status-badge ${badgeClass}">${order.status}</span>
      </div>
      <div style="font-size:0.85rem; margin-bottom:6px;">Deliver to: <strong>${order.hostel_name}, ${order.room_number}</strong></div>
      <div style="font-size:0.85rem; margin-bottom:6px;">
        ${order.items.map(i => `${i.name} ×${i.qty}`).join(", ")}
      </div>
      <div class="bill-total">Total: ₹${order.total_amount}</div>
    </div>
  `;
}

initStore();