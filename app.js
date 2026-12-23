// JIVE Marketplace Core Engine
let currentUser = null;
let currentProfile = null;
let currentShop = null;
let allProducts = [];
let activeCategory = "All";
let searchQuery = "";
let isSignupMode = false;
let cart = JSON.parse(localStorage.getItem("jive_cart") || "[]");

const $ = (id) => document.getElementById(id);
const money = (num) => `${JIVE_CONFIG.CURRENCY_SYMBOL}${Number(num || 0).toFixed(2)}`;

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(() => (t.style.display = "none"), 3000);
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

window.addEventListener("load", async () => {
  setTimeout(() => {
    const splash = $("splashScreen");
    if (splash) {
      splash.style.opacity = "0";
      setTimeout(() => (splash.style.display = "none"), 400);
    }
  }, 1100);
  await initApp();
});

async function initApp() {
  bindUIEvents();
  updateCartBadge();
  await checkAuthSession();
  await loadProducts();
}

function bindUIEvents() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll(".cat-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".cat-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeCategory = pill.dataset.cat;
      renderProducts();
    });
  });

  $("searchInput").addEventListener("input", (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderProducts();
  });

  $("toggleAuthModeBtn").addEventListener("click", () => {
    isSignupMode = !isSignupMode;
    $("authTitle").textContent = isSignupMode ? "Create JIVE Account" : "Sign In to JIVE";
    $("authSubmitBtn").textContent = isSignupMode ? "Create Account" : "Sign In";
    $("signupExtraFields").style.display = isSignupMode ? "block" : "none";
    $("toggleAuthModeBtn").textContent = isSignupMode
      ? "Already have an account? Sign In"
      : "New here? Create an Account";
  });

  $("authSubmitBtn").addEventListener("click", handleAuthSubmit);
  $("logoutBtn").addEventListener("click", handleLogout);
  $("switchToSellerBtn").addEventListener("click", () => switchView("view-seller"));
  $("createShopBtn").addEventListener("click", handleCreateShop);
  $("addProductBtn").addEventListener("click", handleAddProduct);
  $("payNowBtn").addEventListener("click", handlePaystackCheckout);
}

function switchView(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((n) => {
    n.classList.toggle("active", n.dataset.view === viewId);
  });
  $(viewId).classList.add("active");

  if (viewId === "view-cart") renderCart();
  if (viewId === "view-orders") loadBuyerOrders();
  if (viewId === "view-seller") loadSellerStudio();
  if (viewId === "view-account" && currentProfile?.role === "admin") loadAdminStats();
}

async function checkAuthSession() {
  const { data } = await supabaseClient.auth.getSession();
  currentUser = data?.session?.user || null;
  if (currentUser) {
    const { data: prof } = await supabaseClient
      .from("profiles")
      .select("*")
      .eq("id", currentUser.id)
      .single();
    currentProfile = prof;
    $("userRoleBadge").textContent = prof?.role || "Buyer";
    $("authBox").style.display = "none";
    $("profileBox").style.display = "block";
    $("profileInfoText").innerHTML = `<strong>${prof?.full_name || "User"}</strong><br>${currentUser.email}<br>Role: <strong>${(prof?.role || "buyer").toUpperCase()}</strong>`;
    if (prof?.role === "admin") {
      $("adminPanelBox").style.display = "block";
      loadAdminStats();
    }
  } else {
    currentProfile = null;
    $("userRoleBadge").textContent = "Guest";
    $("authBox").style.display = "block";
    $("profileBox").style.display = "none";
    $("adminPanelBox").style.display = "none";
  }
}

async function handleAuthSubmit() {
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value.trim();
  if (!email || password.length < 6) return showToast("Enter valid email & 6+ char password");

  $("authSubmitBtn").disabled = true;
  if (isSignupMode) {
    const fullName = $("authName").value.trim() || email.split("@")[0];
    const role = $("authRole").value;
    const { error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role } }
    });
    $("authSubmitBtn").disabled = false;
    if (error) return showToast(error.message);
    showToast("Account created! Signing you in...");
    await checkAuthSession();
  } else {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    $("authSubmitBtn").disabled = false;
    if (error) return showToast(error.message);
    showToast("Welcome back to JIVE!");
    await checkAuthSession();
  }
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  currentUser = null;
  currentProfile = null;
  currentShop = null;
  showToast("Signed out");
  await checkAuthSession();
  switchView("view-home");
}

async function loadProducts() {
  const { data, error } = await supabaseClient
    .from("products")
    .select("*, shops(shop_name, city)")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    $("productCount").textContent = "0 items";
    return;
  }
  allProducts = data || [];
  renderProducts();
}

function renderProducts() {
  const filtered = allProducts.filter((p) => {
    const matchCat = activeCategory === "All" || p.category === activeCategory;
    const matchSearch =
      !searchQuery ||
      p.title.toLowerCase().includes(searchQuery) ||
      (p.shops?.shop_name || "").toLowerCase().includes(searchQuery);
    return matchCat && matchSearch;
  });

  $("productCount").textContent = `${filtered.length} item${filtered.length === 1 ? "" : "s"}`;
  const grid = $("productGrid");

  if (!filtered.length) {
    grid.innerHTML = `<div class="card-box" style="grid-column:1/-1; text-align:center; color:var(--muted);">No products listed yet. Tap <strong>Sell</strong> below to list the first item!</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map(
      (p) => `
      <div class="product-card">
        <img class="product-img" src="${p.image_url || "https://placeholder.com"}" alt="${p.title}" />
        <div class="product-body">
          <div class="shop-tag">${p.shops?.shop_name || "JIVE Seller"} • ${p.shops?.city || "Ghana"}</div>
          <div class="product-title">${p.title}</div>
          <div class="product-price">${money(p.price)}</div>
          <button class="btn btn-primary btn-sm" onclick="addToCart('${p.id}')">Add to Cart</button>
        </div>
      </div>`
    )
    .join("");
}
function addToCart(productId) {
  const product = allProducts.find((p) => p.id === productId);
  if (!product) return;
  const existing = cart.find((item) => item.id === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({
      id: product.id,
      shop_id: product.shop_id,
      shop_name: product.shops?.shop_name || "JIVE Seller",
      title: product.title,
      price: Number(product.price),
      qty: 1
    });
  }
  saveCart();
  showToast(`Added ${product.title} to cart`);
}

function changeCartQty(index, delta) {
  cart[index].qty += delta;
  if (cart[index].qty <= 0) cart.splice(index, 1);
  saveCart();
  renderCart();
}

function saveCart() {
  localStorage.setItem("jive_cart", JSON.stringify(cart));
  updateCartBadge();
}

function updateCartBadge() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  const badge = $("cartBadge");
  badge.textContent = count;
  badge.style.display = count > 0 ? "inline-block" : "none";
}

function renderCart() {
  const box = $("cartItemsBox");
  const checkoutBox = $("checkoutFormBox");
  if (!cart.length) {
    box.innerHTML = `<p style="text-align:center; color:var(--muted);">Your cart is empty. Browse JIVE products to start shopping!</p>`;
    checkoutBox.style.display = "none";
    return;
  }

  let total = 0;
  box.innerHTML = cart
    .map((item, idx) => {
      const sub = item.price * item.qty;
      total += sub;
      return `
      <div class="list-row">
        <div>
          <div style="font-weight:700; font-size:0.9rem;">${item.title}</div>
          <div style="font-size:0.75rem; color:var(--muted);">${item.shop_name} • ${money(item.price)} each</div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button class="btn-outline" style="width:28px; height:28px; border-radius:6px;" onclick="changeCartQty(${idx}, -1)">-</button>
          <strong>${item.qty}</strong>
          <button class="btn-outline" style="width:28px; height:28px; border-radius:6px;" onclick="changeCartQty(${idx}, 1)">+</button>
        </div>
      </div>`;
    })
    .join("");

  $("cartTotalDisplay").textContent = money(total);
  checkoutBox.style.display = "block";
}

async function handlePaystackCheckout() {
  if (!currentUser) {
    showToast("Please sign in first to checkout");
    return switchView("view-account");
  }
  const address = $("deliveryAddress").value.trim();
  const city = $("deliveryCity").value;
  const phone = $("buyerPhone").value.trim();
  if (!address || !phone) return showToast("Enter delivery address and phone number");

  const totalAmount = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const ref = "JIVE_" + Date.now();

  const handler = PaystackPop.setup({
    key: JIVE_CONFIG.PAYSTACK_PUBLIC_KEY,
    email: currentUser.email,
    amount: Math.round(totalAmount * 100),
    currency: JIVE_CONFIG.CURRENCY,
    ref,
    callback: async function (response) {
      await recordPaidOrder(totalAmount, city, address, phone, response.reference);
    },
    onClose: function () {
      showToast("Payment window closed");
    }
  });
  handler.openIframe();
}

async function recordPaidOrder(totalAmount, city, address, phone, reference) {
  const { data: orderData, error } = await supabaseClient
    .from("orders")
    .insert({
      buyer_id: currentUser.id,
      total_amount: totalAmount,
      delivery_city: city,
      delivery_address: address,
      buyer_phone: phone,
      payment_reference: reference,
      payment_status: "paid"
    })
    .select()
    .single();

  if (error) return showToast("Order save error: " + error.message);

  const itemsPayload = cart.map((item) => ({
    order_id: orderData.id,
    product_id: item.id,
    shop_id: item.shop_id,
    quantity: item.qty,
    unit_price: item.price,
    status: "processing"
  }));

  await supabaseClient.from("order_items").insert(itemsPayload);
  cart = [];
  saveCart();
  showToast("Payment successful! Order placed.");
  switchView("view-orders");
}
async function loadBuyerOrders() {
  const list = $("buyerOrdersList");
  if (!currentUser) {
    list.innerHTML = `<div class="card-box">Sign in under <strong>Account</strong> to view your orders.</div>`;
    return;
  }
  const { data } = await supabaseClient
    .from("orders")
    .select("*, order_items(quantity, unit_price, status, products(title))")
    .eq("buyer_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (!data?.length) {
    list.innerHTML = `<div class="card-box">You have not placed any orders yet.</div>`;
    return;
  }

  list.innerHTML = data
    .map(
      (o) => `
      <div class="card-box">
        <div class="list-row">
          <strong>Order #${o.id.slice(0, 6).toUpperCase()}</strong>
          <span class="badge badge-green">${o.payment_status}</span>
        </div>
        <div style="font-size:0.82rem; color:var(--muted); margin:6px 0;">
          Deliver to: ${o.delivery_address}, ${o.delivery_city}
        </div>
        ${(o.order_items || [])
          .map(
            (i) => `<div class="list-row" style="font-size:0.85rem;">
              <span>${i.quantity}x ${i.products?.title || "Item"}</span>
              <span class="badge badge-yellow">${i.status}</span>
            </div>`
          )
          .join("")}
        <div style="text-align:right; font-weight:800; margin-top:8px;">Total: ${money(o.total_amount)}</div>
      </div>`
    )
    .join("");
}

async function loadSellerStudio() {
  if (!currentUser) {
    showToast("Sign in or create a Seller account first");
    return switchView("view-account");
  }

  const { data: shop } = await supabaseClient
    .from("shops")
    .select("*")
    .eq("owner_id", currentUser.id)
    .maybeSingle();

  currentShop = shop;
  if (!shop) {
    $("sellerSetupBox").style.display = "block";
    $("sellerDashboardBox").style.display = "none";
    return;
  }

  $("sellerSetupBox").style.display = "none";
  $("sellerDashboardBox").style.display = "block";
  $("sellerShopTitle").textContent = shop.shop_name;

  const { data: myProds } = await supabaseClient
    .from("products")
    .select("*")
    .eq("shop_id", shop.id)
    .order("created_at", { ascending: false });

  $("sellerProductsList").innerHTML = (myProds || []).length
    ? myProds
        .map(
          (p) => `<div class="card-box list-row">
            <div><strong>${p.title}</strong><br><span style="font-size:0.8rem; color:var(--muted);">${money(p.price)} • Stock: ${p.stock}</span></div>
            <span class="badge badge-green">${p.category}</span>
          </div>`
        )
        .join("")
    : `<div class="card-box">No products listed yet. Add your first product above!</div>`;

  const { data: items } = await supabaseClient
    .from("order_items")
    .select("*, products(title), orders(delivery_city, delivery_address, buyer_phone)")
    .eq("shop_id", shop.id)
    .order("created_at", { ascending: false });

  const gross = (items || []).reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);
  const net = gross * (1 - JIVE_CONFIG.PLATFORM_COMMISSION_RATE);
  $("statSellerRevenue").textContent = money(gross);
  $("statSellerPayout").textContent = money(net);

  $("sellerOrdersList").innerHTML = (items || []).length
    ? items
        .map(
          (i) => `<div class="card-box">
            <div class="list-row">
              <strong>${i.quantity}x ${i.products?.title || "Product"}</strong>
              <span class="badge badge-yellow">${i.status}</span>
            </div>
            <div style="font-size:0.8rem; color:var(--muted); margin:6px 0;">
              Buyer: ${i.orders?.buyer_phone || ""} • ${i.orders?.delivery_address || ""}, ${i.orders?.delivery_city || ""}
            </div>
            <button class="btn btn-outline btn-sm" onclick="markItemShipped('${i.id}')">Mark as Shipped</button>
          </div>`
        )
        .join("")
    : `<div class="card-box">No customer orders yet.</div>`;
}

async function handleCreateShop() {
  const shopName = $("newShopName").value.trim();
  const city = $("newShopCity").value.trim() || "Accra";
  const phone = $("newShopPhone").value.trim();
  if (!shopName) return showToast("Enter your shop name");

  await supabaseClient.from("profiles").update({ role: "seller" }).eq("id", currentUser.id);
  const { error } = await supabaseClient.from("shops").insert({
    owner_id: currentUser.id,
    shop_name: shopName,
    city,
    whatsapp_number: phone
  });

  if (error) return showToast(error.message);
  showToast("Your JIVE shop is live!");
  await checkAuthSession();
  await loadSellerStudio();
}

async function handleAddProduct() {
  if (!currentShop) return;
  const title = $("prodTitle").value.trim();
  const category = $("prodCategory").value;
  const price = parseFloat($("prodPrice").value);
  const stock = parseInt($("prodStock").value, 10) || 1;
  const file = $("prodImageFile").files[0];

  if (!title || isNaN(price) || price <= 0) return showToast("Enter valid product title and price");

  $("addProductBtn").disabled = true;
  $("addProductBtn").textContent = "Publishing...";

  let imageUrl = "";
  if (file) {
    const ext = file.name.split(".").pop();
    const filePath = `${currentShop.id}/${Date.now()}.${ext}`;
    const { error: upErr } = await supabaseClient.storage.from("products").upload(filePath, file);
    if (!upErr) {
      const { data: pub } = supabaseClient.storage.from("products").getPublicUrl(filePath);
      imageUrl = pub.publicUrl;
    }
  }

  const { error } = await supabaseClient.from("products").insert({
    shop_id: currentShop.id,
    title,
    category,
    price,
    stock,
    image_url: imageUrl
  });

  $("addProductBtn").disabled = false;
  $("addProductBtn").textContent = "Publish Product";

  if (error) return showToast(error.message);
  $("prodTitle").value = "";
  $("prodPrice").value = "";
  $("prodImageFile").value = "";
  showToast("Product published to JIVE!");
  await loadSellerStudio();
  await loadProducts();
}

async function markItemShipped(itemId) {
  await supabaseClient.from("order_items").update({ status: "shipped" }).eq("id", itemId);
  showToast("Order marked as shipped!");
  loadSellerStudio();
}

async function loadAdminStats() {
  const { data } = await supabaseClient.from("orders").select("total_amount").eq("payment_status", "paid");
  const gross = (data || []).reduce((s, o) => s + Number(o.total_amount), 0);
  $("adminGrossSales").textContent = money(gross);
  $("adminCommission").textContent = money(gross * JIVE_CONFIG.PLATFORM_COMMISSION_RATE);
}
