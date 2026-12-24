// ==========================================
// JIVE MARKETPLACE - APP.JS (PART 1 OF 4)
// ==========================================
let db = null;
let currentUser = null;
let currentProfile = null;
let allProducts = [];
let activeCategory = 'All';
let selectedProduct = null;
let chosenSize = '';
let chosenColor = '';
let cart = JSON.parse(localStorage.getItem('jive_cart') || '[]');
let isSignUpMode = false;
let activeChat = null;

function esc(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function getDb() {
  if (db) return db;
  if (!window.supabase || !window.supabase.createClient) {
    await loadScript('https://' + 'cdn.jsdelivr.net' + '/npm/@supabase/supabase-js@2');
  }
  db = window.supabase.createClient(JIVE_CONFIG.SUPABASE_URL, JIVE_CONFIG.SUPABASE_KEY);
  return db;
}

if (localStorage.getItem('jive_theme') === 'dark') {
  document.body.classList.add('dark-mode');
  document.getElementById('themeBtn').textContent = '☀️';
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-mode');
  localStorage.setItem('jive_theme', isDark ? 'dark' : 'light');
  document.getElementById('themeBtn').textContent = isDark ? '☀️' : '🌙';
}

function navTo(viewId, btnEl) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-' + viewId).classList.add('active');
  if (btnEl) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  if (viewId === 'wishlist') loadWishlist();
  if (viewId === 'suppliers') loadSuppliers();
  if (viewId === 'messages') loadChatThreads();
  if (viewId === 'account' && currentUser) {
    loadBuyerOrders();
    loadSellerOrders();
    loadAdminSuppliers();
  }
}

async function initApp() {
  updateCartBadge();
  filterProducts();
  const fb = document.getElementById('authFeedback');
  try {
    await getDb();
    if (!window.PaystackPop) {
      loadScript('https://' + 'js.paystack.co' + '/v1/inline.js');
    }
    const { data: { session } } = await db.auth.getSession();
    if (session && session.user) {
      currentUser = session.user;
      await loadUserProfile();
    }
    await loadProducts();
  } catch (err) {
    if (fb) fb.textContent = 'Connection error: ' + err.message;
  }
}

async function loadUserProfile() {
  if (!db || !currentUser) return;
  let { data } = await db.from('profiles').select('*').eq('id', currentUser.id).single();

  if (!data) {
    const fallbackName = currentUser.email.split('@')[0];
    await db.from('profiles').insert({
      id: currentUser.id,
      full_name: fallbackName,
      email: currentUser.email,
      role: 'buyer'
    });
    const res = await db.from('profiles').select('*').eq('id', currentUser.id).single();
    data = res.data;
  }

  if (data) {
    currentProfile = data;
    const firstName = data.full_name.split(' ')[0];
    document.getElementById('welcomeText').textContent = `Welcome, ${firstName} 👋`;
    document.getElementById('profName').textContent = data.full_name;
    document.getElementById('profRoleBadge').textContent =
      data.role === 'admin' ? 'Main Admin' :
      data.supplier_status === 'approved' ? `Verified Supplier (${data.shop_name})` :
      data.supplier_status === 'pending' ? 'Supplier Pending Approval' : 'Buyer Account';
    if (data.avatar_url) document.getElementById('userAvatarImg').src = data.avatar_url;

    document.getElementById('authCard').classList.add('hidden');
    document.getElementById('profileSection').classList.remove('hidden');

    if (data.shop_name) {
      document.getElementById('storeSetupCard').classList.add('hidden');
      document.getElementById('addProductCard').classList.remove('hidden');
    }
  }
}
// ==========================================
// JIVE MARKETPLACE - APP.JS (PART 2 OF 4)
// ==========================================

function toggleAuthMode() {
  isSignUpMode = !isSignUpMode;
  document.getElementById('authTitle').textContent = isSignUpMode ? 'Create JIVE Account' : 'Sign In to JIVE';
  document.getElementById('authSubmitBtn').textContent = isSignUpMode ? 'Create Account' : 'Sign In';
  document.getElementById('authName').classList.toggle('hidden', !isSignUpMode);
  document.getElementById('authSwitchText').textContent = isSignUpMode ? 'Already have an account? Sign In' : 'New here? Create an Account';
  document.getElementById('authFeedback').textContent = '';
}

async function handleAuth(e) {
  e.preventDefault();
  const fb = document.getElementById('authFeedback');
  const btn = document.getElementById('authSubmitBtn');
  btn.disabled = true;
  fb.textContent = 'Connecting to JIVE...';

  try {
    await getDb();
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const fullName = document.getElementById('authName').value.trim() || 'JIVE User';

    if (isSignUpMode) {
      fb.textContent = 'Creating account...';
      const { data, error } = await db.auth.signUp({ email, password });
      btn.disabled = false;
      if (error) { fb.textContent = error.message; return; }
      if (data.user) {
        await db.from('profiles').insert({ id: data.user.id, full_name: fullName, email, role: 'buyer' });
        if (!data.session) {
          fb.textContent = 'Account created! Tap Sign In below.';
          toggleAuthMode();
          return;
        }
        currentUser = data.user;
        fb.textContent = '';
        await loadUserProfile();
      }
    } else {
      fb.textContent = 'Signing in...';
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      btn.disabled = false;
      if (error) { fb.textContent = error.message; return; }
      currentUser = data.user;
      fb.textContent = '';
      await loadUserProfile();
    }
  } catch (err) {
    btn.disabled = false;
    fb.textContent = 'Error: ' + err.message;
  }
}

async function signOutUser() {
  if (db) await db.auth.signOut();
  location.reload();
}

function compressImage(file, maxW = 700) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxW / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function uploadAvatar(e) {
  if (!currentUser || !e.target.files[0]) return;
  const dataUrl = await compressImage(e.target.files[0], 300);
  await db.from('profiles').update({ avatar_url: dataUrl }).eq('id', currentUser.id);
  document.getElementById('userAvatarImg').src = dataUrl;
  alert('Profile photo updated!');
}

async function loadProducts() {
  await getDb();
  const { data } = await db.from('products').select('*').order('created_at', { ascending: false });
  allProducts = data || [];
  filterProducts();
}

function toggleFilterDrawer() {
  document.getElementById('filterDrawer').classList.toggle('hidden');
}

function quickRange(min, max) {
  document.getElementById('minPrice').value = min;
  document.getElementById('maxPrice').value = max;
  filterProducts();
}

function resetFilters() {
  document.getElementById('searchInput').value = '';
  document.getElementById('minPrice').value = '';
  document.getElementById('maxPrice').value = '';
  document.getElementById('filterCondition').value = 'All';
  document.getElementById('filterCity').value = 'All';
  activeCategory = 'All';
  document.querySelectorAll('.cat-pill').forEach((p, i) => p.classList.toggle('active', i === 0));
  filterProducts();
}

function setCategory(cat, el) {
  activeCategory = cat;
  document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  filterProducts();
}

function filterProducts() {
  const q = document.getElementById('searchInput').value.toLowerCase().trim();
  const minP = parseFloat(document.getElementById('minPrice').value) || 0;
  const maxP = parseFloat(document.getElementById('maxPrice').value) || Infinity;
  const cond = document.getElementById('filterCondition').value;
  const city = document.getElementById('filterCity').value;

  const filtered = allProducts.filter(p => {
    const matchCat = activeCategory === 'All' || p.category === activeCategory;
    const matchQ = !q || p.title.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    const matchPrice = Number(p.price) >= minP && Number(p.price) <= maxP;
    const matchCond = cond === 'All' || p.condition === cond;
    const matchCity = city === 'All' || p.city === city;
    return matchCat && matchQ && matchPrice && matchCond && matchCity;
  });

  renderProductGrid(filtered, 'productGrid');
}

function renderProductGrid(items, containerId) {
  const grid = document.getElementById(containerId);
  if (!items.length) {
    grid.innerHTML = `<div class="card" style="grid-column:1/-1; text-align:center;">No products listed yet. Sign in under <strong>Account → Seller Studio</strong> to post your first product!</div>`;
    return;
  }
  grid.innerHTML = items.map(p => {
        const fallbackImg = "data:image/svg+xml;utf8,<svg xmlns='http://w3.org' width='300' height='300'><rect width='100%' height='100%' fill='%23e2e8f0'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='%2364748b' font-family='sans-serif' font-size='20' font-weight='bold'>JIVE</text></svg>";
    const img = (p.images && p.images[0]) ? p.images[0] : (p.image_url || fallbackImg);
    
    return `
      <div class="prod-card" onclick="openProductModal('${p.id}')">
        <div class="prod-img-wrap">
          <span class="cond-tag">${esc(p.condition || 'Brand New')}</span>
          <img src="${img}" alt="${esc(p.title)}">
        </div>
        <div class="prod-body">
          <div class="prod-title">${esc(p.title)}</div>
          <div class="prod-price">₵${Number(p.price).toFixed(2)}</div>
          <div class="prod-meta">${esc(p.shop_name)} • ${esc(p.city || 'Ghana')}</div>
        </div>
      </div>`;
  }).join('');
}
// ==========================================
// JIVE MARKETPLACE - APP.JS (PART 3 OF 4)
// ==========================================

function openProductModal(id) {
    const p = allProducts.find(x => String(x.id) === String(id));
  
  if (!p) return;
  selectedProduct = p;

  const imgs = (p.images && p.images.length) ? p.images : ['https://placehold.co'];
  document.getElementById('mMainImg').src = imgs[0];
  document.getElementById('mThumbs').innerHTML = imgs.map((src, idx) =>
    `<img src="${src}" class="${idx === 0 ? 'active' : ''}" onclick="switchModalImg('${src}', this)">`
  ).join('');

  document.getElementById('mCondition').textContent = p.condition || 'Brand New';
  document.getElementById('mShop').textContent = p.shop_name;
  document.getElementById('mTitle').textContent = p.title;
  document.getElementById('mPrice').textContent = `₵${Number(p.price).toFixed(2)}`;
  document.getElementById('mDesc').textContent = p.description || '';

  const sizes = (p.sizes && p.sizes.length) ? p.sizes : ['Standard'];
  chosenSize = sizes[0];
  document.getElementById('mSizePills').innerHTML = sizes.map((s, idx) =>
    `<button type="button" class="var-pill ${idx === 0 ? 'selected' : ''}" onclick="pickSize('${esc(s)}', this)">${esc(s)}</button>`
  ).join('');

  const colors = (p.colors && p.colors.length) ? p.colors : ['Default'];
  chosenColor = colors[0];
  document.getElementById('mColorPills').innerHTML = colors.map((c, idx) =>
    `<button type="button" class="var-pill ${idx === 0 ? 'selected' : ''}" onclick="pickColor('${esc(c)}', this)">${esc(c)}</button>`
  ).join('');

  loadProductReviews(p.id);
  document.getElementById('productModal').classList.remove('hidden');
}

function closeProductModal() {
  document.getElementById('productModal').classList.add('hidden');
}

function switchModalImg(src, el) {
  document.getElementById('mMainImg').src = src;
  document.querySelectorAll('#mThumbs img').forEach(i => i.classList.remove('active'));
  el.classList.add('active');
}

function pickSize(val, el) {
  chosenSize = val;
  document.querySelectorAll('#mSizePills .var-pill').forEach(b => b.classList.remove('selected'));
  el.classList.add('selected');
}

function pickColor(val, el) {
  chosenColor = val;
  document.querySelectorAll('#mColorPills .var-pill').forEach(b => b.classList.remove('selected'));
  el.classList.add('selected');
}

async function toggleWishlistCurrent() {
  if (!currentUser) return alert('Please sign in under Account first to save items.');
  if (!selectedProduct) return;

  await db.from('wishlist').insert({
    user_id: currentUser.id,
    product_id: selectedProduct.id,
    selected_size: chosenSize,
    selected_color: chosenColor
  });
  alert(`Saved to Wishlist (${chosenSize}, ${chosenColor})!`);
}

async function loadWishlist() {
  const grid = document.getElementById('wishlistGrid');
  if (!currentUser) {
    grid.innerHTML = `<div class="card" style="text-align:center;">Sign in under <strong>Account</strong> to view your saved Wishlist.</div>`;
    return;
  }
  const { data } = await db.from('wishlist').select('*, products(*)').eq('user_id', currentUser.id).order('created_at', { ascending: false });
  if (!data || !data.length) {
    grid.innerHTML = `<div class="card" style="text-align:center;">Your Wishlist is empty. Tap <strong>Save Wishlist</strong> on any product!</div>`;
    return;
  }
  grid.innerHTML = data.filter(w => w.products).map(w => {
    const p = w.products;
    const img = (p.images && p.images[0]) ? p.images[0] : 'https://placehold.co';
    return `
      <div class="wish-row">
        <img src="${img}" onclick="openProductModal('${p.id}')">
        <div class="wish-info" onclick="openProductModal('${p.id}')">
          <div class="prod-title">${esc(p.title)}</div>
          <div class="prod-price">₵${Number(p.price).toFixed(2)}</div>
          <span class="badge-blue">${esc(w.selected_size)} • ${esc(w.selected_color)}</span>
        </div>
        <div class="wish-actions">
          <button type="button" class="primary-btn-sm" onclick="openProductModal('${p.id}')">Buy</button>
          <button type="button" class="chip-btn secondary" onclick="removeWishlistItem('${w.id}')">Remove</button>
        </div>
      </div>`;
  }).join('');
}

async function removeWishlistItem(wishId) {
  await db.from('wishlist').delete().eq('id', wishId);
  loadWishlist();
}

async function loadProductReviews(productId) {
  const box = document.getElementById('modalReviewsList');
  const formWrap = document.getElementById('reviewFormWrap');
  formWrap.classList.add('hidden');

  const { data: revs } = await db.from('reviews').select('*').eq('product_id', productId).order('created_at', { ascending: false });
  box.innerHTML = (revs && revs.length) ? revs.map(r => `
    <div class="card" style="padding:8px; margin-bottom:0;">
      <strong>${esc(r.buyer_name)}</strong> <span class="badge-green">Verified Buyer</span> • ${'★'.repeat(r.rating)}
      <p class="prod-meta" style="margin-top:3px;">${esc(r.comment)}</p>
    </div>`).join('') : `<p class="prod-meta">No reviews yet.</p>`;

  if (currentUser) {
    const { data: bought } = await db.from('orders').select('id').eq('buyer_id', currentUser.id).eq('product_id', productId).limit(1);
    if (bought && bought.length) formWrap.classList.remove('hidden');
  }
}

async function submitReview() {
  if (!currentUser || !selectedProduct) return;
  const rating = parseInt(document.getElementById('revStars').value, 10);
  const comment = document.getElementById('revText').value.trim();
  if (!comment) return alert('Write a short review first.');

  await db.from('reviews').insert({
    product_id: selectedProduct.id,
    buyer_id: currentUser.id,
    buyer_name: currentProfile ? currentProfile.full_name : 'Verified Buyer',
    rating,
    comment
  });
  document.getElementById('revText').value = '';
  loadProductReviews(selectedProduct.id);
}

function updateCartBadge() {
  document.getElementById('cartCount').textContent = cart.reduce((sum, i) => sum + i.qty, 0);
}

function addToCartFromModal() {
  if (!selectedProduct) return;
  cart.push({
    id: selectedProduct.id,
    supplier_id: selectedProduct.supplier_id,
    title: selectedProduct.title,
    price: Number(selectedProduct.price),
    size: chosenSize,
    color: chosenColor,
    qty: 1
  });
  localStorage.setItem('jive_cart', JSON.stringify(cart));
  updateCartBadge();
  closeProductModal();
  alert(`Added to cart (${chosenSize}, ${chosenColor})!`);
}

function buyNowFromModal() {
  addToCartFromModal();
  openCartModal();
}
// ==========================================
// JIVE MARKETPLACE - APP.JS (PART 4 OF 4)
// ==========================================

function openCartModal() {
  const list = document.getElementById('cartItemsList');
  if (!cart.length) {
    list.innerHTML = `<p class="sec-sub">Your cart is empty.</p>`;
    document.getElementById('cartTotalText').textContent = '₵0.00';
  } else {
    let total = 0;
    list.innerHTML = cart.map((item, idx) => {
      total += item.price * item.qty;
      return `
        <div class="card" style="display:flex; justify-content:space-between; align-items:center; padding:10px;">
          <div>
            <strong>${esc(item.title)}</strong>
            <div class="prod-meta">Size: ${esc(item.size)} • Color: ${esc(item.color)}</div>
            <div class="prod-price">₵${item.price.toFixed(2)}</div>
          </div>
          <button type="button" class="chip-btn secondary" onclick="removeCartItem(${idx})">Remove</button>
        </div>`;
    }).join('');
    document.getElementById('cartTotalText').textContent = `₵${total.toFixed(2)}`;
  }
  document.getElementById('cartModal').classList.remove('hidden');
}

function closeCartModal() {
  document.getElementById('cartModal').classList.add('hidden');
}

function removeCartItem(idx) {
  cart.splice(idx, 1);
  localStorage.setItem('jive_cart', JSON.stringify(cart));
  updateCartBadge();
  openCartModal();
}

function payWithPaystack() {
  if (!currentUser) return alert('Please sign in under Account before checking out.');
  if (!cart.length) return alert('Your cart is empty.');
  if (!window.PaystackPop) return alert('Paystack is loading, please tap again.');

  const city = document.getElementById('checkoutCity').value;
  const address = document.getElementById('checkoutAddress').value.trim();
  const phone = document.getElementById('checkoutPhone').value.trim();
  if (!address || !phone) return alert('Please enter your delivery address and phone number.');

  const totalAmount = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  const handler = PaystackPop.setup({
    key: JIVE_CONFIG.PAYSTACK_PUBLIC_KEY,
    email: currentUser.email,
    amount: Math.round(totalAmount * 100),
    currency: 'GHS',
    ref: 'JIVE_' + Date.now(),
    callback: async function(response) {
      for (const item of cart) {
        const fee = Number((item.price * 0.05).toFixed(2));
        const payout = Number((item.price - fee).toFixed(2));
        await db.from('orders').insert({
          buyer_id: currentUser.id,
          supplier_id: item.supplier_id,
          product_id: item.id,
          product_title: item.title,
          selected_size: item.size,
          selected_color: item.color,
          quantity: item.qty,
          total_amount: item.price,
          platform_fee: fee,
          supplier_payout: payout,
          delivery_city: city,
          delivery_address: address,
          buyer_phone: phone,
          paystack_ref: response.reference + '_' + Math.random().toString(36).slice(2, 6),
          payment_status: 'paid',
          order_status: 'Payment Confirmed'
        });
      }
      cart = [];
      localStorage.setItem('jive_cart', '[]');
      updateCartBadge();
      closeCartModal();
      alert('Payment successful! Your order is confirmed.');
      navTo('account');
    }
  });
  handler.openIframe();
}

async function loadSuppliers() {
  const { data } = await db.from('profiles').select('*').eq('supplier_status', 'approved');
  const box = document.getElementById('suppliersList');
  if (!data || !data.length) {
    box.innerHTML = `<div class="card">No approved suppliers listed yet.</div>`;
    return;
  }
  box.innerHTML = data.map(s => `
    <div class="card" style="display:flex; justify-content:space-between; align-items:center;">
      <div>
        <span class="badge-green">Verified Supplier</span>
        <h3 style="margin-top:4px;">${esc(s.shop_name)}</h3>
        <p class="prod-meta">${esc(s.city || 'Ghana')} • ${esc(s.momo_network || 'MoMo')} Verified</p>
      </div>
      <button type="button" class="chip-btn" onclick="filterByShop('${esc(s.shop_name)}')">View Shop</button>
    </div>`).join('');
}

function filterByShop(shopName) {
  navTo('home');
  const filtered = allProducts.filter(p => p.shop_name === shopName);
  renderProductGrid(filtered, 'productGrid');
}

async function chatWithSupplier() {
  if (!currentUser) return alert('Please sign in first to chat with sellers.');
  if (!selectedProduct) return;
  if (selectedProduct.supplier_id === currentUser.id) return alert('This is your own product listing.');

  const roomId = [currentUser.id, selectedProduct.supplier_id, selectedProduct.id].sort().join('_');
  activeChat = {
    roomId,
    partnerId: selectedProduct.supplier_id,
    partnerName: selectedProduct.shop_name,
    productId: selectedProduct.id,
    productTitle: `${selectedProduct.title} (${chosenSize}, ${chosenColor})`,
    productPrice: selectedProduct.price
  };
  closeProductModal();
  navTo('messages');
  openChatRoom(activeChat);
}

async function loadChatThreads() {
  const box = document.getElementById('chatThreadList');
  if (!currentUser) {
    box.innerHTML = `<div class="card">Sign in under Account to view messages.</div>`;
    return;
  }
  const { data } = await db.from('messages')
    .select('*')
    .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
    .order('created_at', { ascending: false });

  const rooms = {};
  (data || []).forEach(m => { if (!rooms[m.room_id]) rooms[m.room_id] = m; });
  const list = Object.values(rooms);

  if (!list.length) {
    box.innerHTML = `<div class="card">No messages yet. Tap <strong>Chat Seller</strong> on any product!</div>`;
    return;
  }
  box.innerHTML = list.map(m => {
    const partnerId = m.sender_id === currentUser.id ? m.receiver_id : m.sender_id;
    return `
      <div class="card" onclick="openChatRoom({roomId:'${m.room_id}', partnerId:'${partnerId}', partnerName:'Supplier Chat', productId:'${m.product_id}', productTitle:'${esc(m.product_title)}', productPrice:${m.product_price || 0}})">
        <strong>${esc(m.product_title || 'Product Inquiry')}</strong>
        <p class="prod-meta" style="margin-top:4px;">${esc(m.body)}</p>
      </div>`;
  }).join('');
}

async function openChatRoom(chatObj) {
  activeChat = chatObj;
  document.getElementById('chatThreadList').classList.add('hidden');
  document.getElementById('activeChatBox').classList.remove('hidden');
  document.getElementById('chatPartnerName').textContent = chatObj.partnerName;
  document.getElementById('chatProductRef').textContent = `${chatObj.productTitle} — ₵${Number(chatObj.productPrice).toFixed(2)}`;

  const { data } = await db.from('messages').select('*').eq('room_id', chatObj.roomId).order('created_at', { ascending: true });
  const msgBox = document.getElementById('chatMessages');
  msgBox.innerHTML = (data || []).map(m => `
    <div class="msg-bubble ${m.sender_id === currentUser.id ? 'msg-mine' : 'msg-theirs'}">${esc(m.body)}</div>
  `).join('');
  msgBox.scrollTop = msgBox.scrollHeight;
}

function closeChat() {
  document.getElementById('activeChatBox').classList.add('hidden');
  document.getElementById('chatThreadList').classList.remove('hidden');
  loadChatThreads();
}

async function sendChatMessage(e) {
  e.preventDefault();
  if (!activeChat || !currentUser) return;
  const input = document.getElementById('chatInput');
  const body = input.value.trim();
  if (!body) return;
  input.value = '';

  await db.from('messages').insert({
    room_id: activeChat.roomId,
    product_id: activeChat.productId,
    product_title: activeChat.productTitle,
    product_price: activeChat.productPrice,
    sender_id: currentUser.id,
    receiver_id: activeChat.partnerId,
    body
  });
  openChatRoom(activeChat);
}

function showAccountSub(tab, btn) {
  document.querySelectorAll('.sub-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('sub-' + tab).classList.remove('hidden');
  document.querySelectorAll('.sub-pill').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

async function saveStorefront(e) {
  e.preventDefault();
  if (!currentUser) return;
  const updates = {
    shop_name: document.getElementById('shopNameInput').value.trim(),
    city: document.getElementById('shopCityInput').value,
    momo_network: document.getElementById('momoNetworkInput').value,
    momo_number: document.getElementById('momoNumberInput').value.trim(),
    momo_name: document.getElementById('momoNameInput').value.trim(),
    role: 'supplier',
    supplier_status: 'pending'
  };
  const { error } = await db.from('profiles').update(updates).eq('id', currentUser.id);
  if (error) return alert(error.message);
  alert('Storefront & MoMo wallet saved! Status: Pending Admin Approval.');
  await loadUserProfile();
}
// ==========================================
// JIVE MARKETPLACE - APP.JS (PART 5 OF 5)
// ==========================================

function togglePasswordView() {
  const pwd = document.getElementById('authPassword');
  const btn = document.getElementById('togglePwdBtn');
  if (pwd.type === 'password') {
    pwd.type = 'text';
    btn.textContent = 'Hide';
  } else {
    pwd.type = 'password';
    btn.textContent = 'Show';
  }
}

async function publishProduct(e) {
  e.preventDefault();
  if (!currentProfile || currentProfile.supplier_status !== 'approved') {
    return alert('Your storefront must be approved by the Admin before publishing products.');
  }
  const files = Array.from(document.getElementById('pPhotos').files).slice(0, 4);
  if (!files.length) return alert('Select at least 1 product photo.');

  const images = [];
  for (const f of files) images.push(await compressImage(f, 700));

  const sizes = document.getElementById('pSizes').value.split(',').map(s => s.trim()).filter(Boolean);
  const colors = document.getElementById('pColors').value.split(',').map(c => c.trim()).filter(Boolean);

  const { error } = await db.from('products').insert({
    supplier_id: currentUser.id,
    shop_name: currentProfile.shop_name,
    title: document.getElementById('pTitle').value.trim(),
    category: document.getElementById('pCategory').value,
    condition: document.getElementById('pCondition').value,
    price: parseFloat(document.getElementById('pPrice').value),
    stock: parseInt(document.getElementById('pStock').value, 10) || 1,
    sizes,
    colors,
    city: currentProfile.city || 'Accra',
    description: document.getElementById('pDesc').value.trim(),
    images
  });
  if (error) return alert(error.message);
  e.target.reset();
  alert('Product published live on JIVE!');
  await loadProducts();
}

async function loadBuyerOrders() {
  const { data } = await db.from('orders').select('*').eq('buyer_id', currentUser.id).order('created_at', { ascending: false });
  const box = document.getElementById('buyerOrdersList');
  box.innerHTML = (data && data.length) ? data.map(o => `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>${esc(o.product_title)}</strong>
        <span class="badge-blue">${esc(o.order_status)}</span>
      </div>
      <p class="prod-meta" style="margin-top:4px;">Size: ${esc(o.selected_size)} • Color: ${esc(o.selected_color)} • Paid: ₵${Number(o.total_amount).toFixed(2)}</p>
      <p class="prod-meta">${esc(o.delivery_city)} — ${esc(o.delivery_address)}</p>
    </div>`).join('') : `<div class="card">No orders placed yet.</div>`;
}

async function loadSellerOrders() {
  const { data } = await db.from('orders').select('*').eq('supplier_id', currentUser.id).order('created_at', { ascending: false });
  const box = document.getElementById('sellerOrdersList');
  const orders = data || [];
  const totalEarned = orders.reduce((sum, o) => sum + Number(o.supplier_payout || 0), 0);

  const summaryHtml = `
    <div class="seller-stat-bar">
      <div class="card" style="margin-bottom:0; text-align:center;">
        <div class="prod-meta">Shop Orders</div>
        <div class="price-lg">${orders.length}</div>
      </div>
      <div class="card" style="margin-bottom:0; text-align:center;">
        <div class="prod-meta">Net Earnings (95%)</div>
        <div class="price-lg" style="color:var(--accent);">₵${totalEarned.toFixed(2)}</div>
      </div>
    </div>`;

  box.innerHTML = summaryHtml + (orders.length ? orders.map(o => `
    <div class="card">
      <strong>${esc(o.product_title)} (${esc(o.selected_size)}, ${esc(o.selected_color)})</strong>
      <p class="prod-meta">Your 95% Payout: <strong>₵${Number(o.supplier_payout).toFixed(2)}</strong> • Status: ${esc(o.order_status)}</p>
      <p class="prod-meta">Deliver to: ${esc(o.delivery_city)}, ${esc(o.delivery_address)} (${esc(o.buyer_phone)})</p>
      <div style="display:flex; gap:8px; margin-top:8px;">
        <button type="button" class="chip-btn" onclick="updateOrderStatus('${o.id}', 'Shipped')">Mark Shipped</button>
        <button type="button" class="primary-btn-sm" onclick="updateOrderStatus('${o.id}', 'Delivered')">Mark Delivered</button>
      </div>
    </div>`).join('') : `<div class="card">No incoming shop orders yet.</div>`);
}


async function updateOrderStatus(orderId, status) {
  await db.from('orders').update({ order_status: status }).eq('id', orderId);
  loadSellerOrders();
}

async function loadAdminSuppliers() {
  if (!currentProfile || currentProfile.role !== 'admin') {
    document.getElementById('adminTabBtn').classList.add('hidden');
    return;
  }
  document.getElementById('adminTabBtn').classList.remove('hidden');

  const { data: suppliers } = await db.from('profiles').select('*').neq('supplier_status', 'none');
  const supBox = document.getElementById('adminSuppliersList');
  supBox.innerHTML = (suppliers && suppliers.length) ? suppliers.map(s => `
    <div class="card">
      <strong>${esc(s.shop_name)}</strong> (${esc(s.full_name)})
      <p class="prod-meta">MoMo: ${esc(s.momo_network)} ${esc(s.momo_number)} (${esc(s.momo_name)})</p>
      <p class="prod-meta">Status: <strong>${esc(s.supplier_status)}</strong></p>
      <div style="display:flex; gap:8px; margin-top:8px;">
        <button type="button" class="primary-btn-sm" onclick="setSupplierStatus('${s.id}', 'approved')">Approve</button>
        <button type="button" class="chip-btn secondary" onclick="setSupplierStatus('${s.id}', 'rejected')">Reject</button>
      </div>
    </div>`).join('') : `<div class="card">No supplier applications yet.</div>`;

  const { data: orders } = await db.from('orders').select('*').order('created_at', { ascending: false });
  let gross = 0;
  let profit = 0;
  (orders || []).forEach(o => {
    gross += Number(o.total_amount || 0);
    profit += Number(o.platform_fee || 0);
  });
  document.getElementById('adminGrossSales').textContent = `₵${gross.toFixed(2)}`;
  document.getElementById('adminNetCommission').textContent = `₵${profit.toFixed(2)}`;

  const payBox = document.getElementById('adminPayoutsList');
  payBox.innerHTML = (orders && orders.length) ? orders.map(o => {
    const sup = (suppliers || []).find(s => s.id === o.supplier_id);
    const momoInfo = sup ? `${sup.momo_network} ${sup.momo_number} (${sup.momo_name})` : 'Check Supplier Profile';
    return `
      <div class="card">
        <strong>${esc(o.product_title)}</strong> — <span class="badge-blue">${esc(o.order_status)}</span>
        <p class="prod-meta">Send 95% Payout: <strong>₵${Number(o.supplier_payout).toFixed(2)}</strong></p>
        <p class="prod-meta">${esc(momoInfo)}</p>
        ${o.payment_status !== 'settled'
          ? `<button type="button" class="primary-btn-sm" style="margin-top:8px;" onclick="markPayoutSent('${o.id}')">Mark MoMo Sent</button>`
          : `<span class="badge-green" style="margin-top:6px;">MoMo Payout Sent</span>`}
      </div>`;
  }).join('') : `<div class="card">No orders to settle yet.</div>`;

  const prodBox = document.getElementById('adminProductsList');
  prodBox.innerHTML = (allProducts && allProducts.length) ? allProducts.map(p => `
    <div class="card" style="display:flex; justify-content:space-between; align-items:center;">
      <div>
        <strong>${esc(p.title)}</strong>
        <div class="prod-meta">${esc(p.shop_name)} • ₵${Number(p.price).toFixed(2)}</div>
      </div>
      <button type="button" class="chip-btn secondary" onclick="adminDeleteProduct('${p.id}')">Remove</button>
    </div>`).join('') : `<div class="card">No live products.</div>`;
}

async function setSupplierStatus(profileId, status) {
  await db.from('profiles').update({ supplier_status: status }).eq('id', profileId);
  loadAdminSuppliers();
}

async function promoteUserByEmail(targetRole) {
  const email = document.getElementById('promoteEmailInput').value.trim();
  if (!email) return alert('Enter a registered user email first.');
  const updates = targetRole === 'admin'
    ? { role: 'admin', supplier_status: 'approved' }
    : { role: 'supplier', supplier_status: 'approved' };

  const { error } = await db.from('profiles').update(updates).eq('email', email);
  if (error) return alert(error.message);
  document.getElementById('promoteEmailInput').value = '';
  alert(`Updated ${email} to ${targetRole.toUpperCase()}!`);
  loadAdminSuppliers();
}

async function markPayoutSent(orderId) {
  await db.from('orders').update({ payment_status: 'settled' }).eq('id', orderId);
  loadAdminSuppliers();
}

async function adminDeleteProduct(prodId) {
  if (!confirm('Remove this product from the marketplace?')) return;
  await db.from('products').delete().eq('id', prodId);
  await loadProducts();
  loadAdminSuppliers();
}

initApp();

