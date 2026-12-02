/* ==========================================================
   Maison ÉLORA – script.js
   Menu rendering · Cart (localStorage) · Checkout · UI effects
   ========================================================== */
(() => {
  "use strict";

  /* ---------- Product data ---------- */
  // Photos live in /images/products/. Filenames below must match.
  const PRODUCTS = [
    { id: "espresso",   name: "Espresso",     price: 18, cat: "cafe",     img: "images/products/espresso.jpg",   desc: "Intense et velouté, torréfaction signature." },
    { id: "cappuccino", name: "Cappuccino",   price: 28, cat: "cafe",     img: "images/products/cappuccino.jpg", desc: "Espresso, lait onctueux et mousse soyeuse.", featured: true },
    { id: "latte",      name: "Latte",        price: 30, cat: "cafe",     img: "images/products/latte.jpg",      desc: "Douceur lactée et notes de café délicates." },
    { id: "iced",       name: "Iced Coffee",  price: 32, cat: "boisson",  img: "images/products/iced-coffee.jpg", desc: "Café glacé rafraîchissant, servi sur glace." },
    { id: "matcha",     name: "Matcha Latte", price: 38, cat: "boisson",  img: "images/products/matcha-latte.jpg", desc: "Thé vert matcha premium, crémeux et vif.", featured: true },
    { id: "cheesecake", name: "Cheesecake",   price: 45, cat: "douceur",  img: "images/products/cheesecake.jpg", desc: "Crémeux sur sablé beurré, coulis de fruits rouges.", featured: true },
    { id: "croissant",  name: "Croissant",    price: 20, cat: "douceur",  img: "images/products/croissant.jpg",  desc: "Pur beurre, feuilleté et doré à souhait.", featured: true },
    { id: "cookies",    name: "Cookies",      price: 22, cat: "douceur",  img: "images/products/cookies.jpg",    desc: "Généreux en chocolat, moelleux au cœur." }
  ];
  const TAGS = { cafe: "Café", boisson: "Boisson", douceur: "Douceur" };
  const DELIVERY_FEE = 20;          // MAD
  const FREE_DELIVERY_FROM = 250;   // MAD
  const KEY = "elora_cart_v1";
  const MODE_KEY = "elora_mode_v1";

  /* ---------- Helpers ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const fmt = n => `${n} MAD`;
  const byId = id => PRODUCTS.find(p => p.id === id);

  /* ---------- State (localStorage) ---------- */
  let cart = load(KEY, []).filter(i => byId(i.id) && i.qty > 0);
  let mode = load(MODE_KEY, "takeaway");

  function load(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v ?? fallback;
    } catch { return fallback; }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(cart));
      localStorage.setItem(MODE_KEY, JSON.stringify(mode));
    } catch { /* storage unavailable: cart still works for this session */ }
  }

  /* ---------- Image with graceful fallback ---------- */
  function imgHTML(p) {
    // If a photo file is missing, show a refined name plate instead of an icon
    return `<img src="${p.img}" alt="${p.name}" loading="lazy" decoding="async" onerror="this.outerHTML='<div class=&quot;ph&quot;><span>${p.name}</span></div>'">`;
  }

  /* ---------- Render products ---------- */
  function cardHTML(p) {
    return `
      <article class="card reveal" data-cat="${p.cat}">
        <div class="card-img">
          <span class="tag">${TAGS[p.cat]}</span>
          ${imgHTML(p)}
        </div>
        <div class="card-body">
          <h3>${p.name}</h3>
          <p class="desc">${p.desc}</p>
          <div class="price">${p.price} <small>MAD</small></div>
          <button class="add-btn" data-add="${p.id}">Ajouter au panier</button>
        </div>
      </article>`;
  }
  $("#featuredGrid").innerHTML = PRODUCTS.filter(p => p.featured).map(cardHTML).join("");
  $("#menuGrid").innerHTML = PRODUCTS.map(cardHTML).join("");

  // Add buttons (event delegation)
  document.addEventListener("click", e => {
    const btn = e.target.closest("[data-add]");
    if (!btn) return;
    addToCart(btn.dataset.add);
    btn.classList.add("added");
    const old = btn.textContent;
    btn.textContent = "Ajouté ✓";
    setTimeout(() => { btn.classList.remove("added"); btn.textContent = old; }, 1200);
  });

  // Menu filters
  $("#filters").addEventListener("click", e => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    $$(".chip").forEach(c => c.classList.toggle("active", c === chip));
    const f = chip.dataset.filter;
    $$("#menuGrid .card").forEach(c => {
      c.classList.toggle("hide", f !== "all" && c.dataset.cat !== f);
      c.classList.add("visible");
    });
  });

  /* ---------- Cart logic ---------- */
  function addToCart(id) {
    const item = cart.find(i => i.id === id);
    item ? item.qty++ : cart.push({ id, qty: 1 });
    update();
    toast(`${byId(id).name} ajouté au panier`);
    const c = $("#cartCount");
    c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump");
  }
  function changeQty(id, delta) {
    const item = cart.find(i => i.id === id);
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) cart = cart.filter(i => i.id !== id);
    update();
  }
  function removeItem(id) { cart = cart.filter(i => i.id !== id); update(); }
  function clearCart() { cart = []; update(); }

  function totals() {
    const sub = cart.reduce((s, i) => s + byId(i.id).price * i.qty, 0);
    const fee = mode === "delivery" && sub > 0 && sub < FREE_DELIVERY_FROM ? DELIVERY_FEE : 0;
    return { sub, fee, total: sub + fee };
  }
  const count = () => cart.reduce((s, i) => s + i.qty, 0);

  function update() {
    save();
    renderCart();
  }

  function renderCart() {
    $("#cartCount").textContent = count();
    const box = $("#cartItems");

    if (!cart.length) {
      box.innerHTML = `
        <div class="cart-empty">
          <svg class="big" viewBox="0 0 64 64" width="56" height="56" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 24h36v14a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14V24z"/><path d="M46 28h4a6 6 0 0 1 0 12h-5"/><path d="M20 10c-2 3 2 5 0 8M28 10c-2 3 2 5 0 8M36 10c-2 3 2 5 0 8"/></svg>
          <p class="script">Votre panier est vide</p>
          <p>Découvrez notre menu et laissez-vous tenter.</p>
        </div>`;
      $("#cartFoot").style.display = "none";
      return;
    }
    $("#cartFoot").style.display = "";

    box.innerHTML = cart.map(i => {
      const p = byId(i.id);
      return `
        <div class="cart-item">
          <div class="ci-img">${imgHTML(p)}</div>
          <div class="ci-info">
            <h4>${p.name}</h4>
            <span class="unit">${fmt(p.price)} / unité</span>
            <div class="qty">
              <button data-dec="${p.id}" aria-label="Diminuer">−</button>
              <span>${i.qty}</span>
              <button data-inc="${p.id}" aria-label="Augmenter">+</button>
            </div>
          </div>
          <div class="ci-side">
            <span class="ci-total">${fmt(p.price * i.qty)}</span>
            <button class="remove" data-rem="${p.id}">Retirer</button>
          </div>
        </div>`;
    }).join("");

    const t = totals();
    $("#subTotal").textContent = fmt(t.sub);
    $("#deliveryFee").textContent = mode === "delivery" ? (t.fee ? fmt(t.fee) : "Offerte") : "—";
    $("#grandTotal").textContent = fmt(t.total);
    $$('input[name="mode"]').forEach(r => (r.checked = r.value === mode));
  }

  $("#cartItems").addEventListener("click", e => {
    const t = e.target;
    if (t.dataset.inc) changeQty(t.dataset.inc, 1);
    else if (t.dataset.dec) changeQty(t.dataset.dec, -1);
    else if (t.dataset.rem) removeItem(t.dataset.rem);
  });
  $("#clearCart").addEventListener("click", clearCart);
  $$('input[name="mode"]').forEach(r =>
    r.addEventListener("change", () => { mode = r.value; update(); })
  );

  /* ---------- Drawer open / close ---------- */
  const drawer = $("#cartDrawer"), overlay = $("#overlay");
  function openCart() {
    drawer.classList.add("open"); overlay.classList.add("show");
    drawer.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeCart() {
    drawer.classList.remove("open"); overlay.classList.remove("show");
    drawer.setAttribute("aria-hidden", "true");
    if (!$("#checkoutModal").classList.contains("show")) document.body.style.overflow = "";
  }
  $("#openCart").addEventListener("click", openCart);
  $("#closeCart").addEventListener("click", closeCart);
  overlay.addEventListener("click", closeCart);

  /* ---------- Checkout ---------- */
  const modal = $("#checkoutModal");

  function openCheckout() {
    if (!cart.length) return;
    const t = totals();
    const lines = cart.map(i => {
      const p = byId(i.id);
      return `<div class="line"><span>${i.qty} × ${p.name}</span><span>${fmt(p.price * i.qty)}</span></div>`;
    }).join("");
    $("#checkoutSummary").innerHTML = `
      <div class="meta">${mode === "delivery" ? "🛵 Livraison" : "🛍️ À emporter"}</div>
      ${lines}
      ${mode === "delivery" ? `<div class="line"><span>Livraison</span><span>${t.fee ? fmt(t.fee) : "Offerte"}</span></div>` : ""}
      <div class="line total"><span>Total</span><span>${fmt(t.total)}</span></div>`;

    $("#addressField").style.display = mode === "delivery" ? "" : "none";
    $("#checkoutError").textContent = "";
    $("#checkoutStep").hidden = false;
    $("#successStep").hidden = true;
    closeCart();
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeCheckout() {
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }
  $("#checkoutBtn").addEventListener("click", openCheckout);
  $("#closeCheckout").addEventListener("click", closeCheckout);
  $("#successClose").addEventListener("click", closeCheckout);
  modal.addEventListener("click", e => { if (e.target === modal) closeCheckout(); });

  $("#checkoutForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = $("#kName").value.trim();
    const phone = $("#kPhone").value.trim();
    const address = $("#kAddress").value.trim();
    const err = $("#checkoutError");

    if (name.length < 2) return (err.textContent = "Veuillez saisir votre nom complet.");
    if (!/^[+\d][\d\s().-]{7,}$/.test(phone)) return (err.textContent = "Veuillez saisir un numéro de téléphone valide.");
    if (mode === "delivery" && address.length < 5) return (err.textContent = "Veuillez saisir votre adresse de livraison.");

    const t = totals();
    const ref = "EL-" + Math.floor(100000 + Math.random() * 900000);
    $("#successText").innerHTML =
      `Merci ${escapeHTML(name)} ! Votre commande <b>${ref}</b> d’un montant de <b>${fmt(t.total)}</b> est enregistrée.<br>` +
      (mode === "delivery"
        ? "Nous vous livrerons très bientôt."
        : "Elle sera prête à retirer en boutique dans quelques minutes.");
    $("#checkoutStep").hidden = true;
    $("#successStep").hidden = false;

    clearCart();
    e.target.reset();
  });

  function escapeHTML(s) {
    return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ---------- Contact form (front-end demo) ---------- */
  $("#contactForm").addEventListener("submit", e => {
    e.preventDefault();
    const fields = [$("#cName"), $("#cEmail"), $("#cMsg")];
    let ok = true;
    fields.forEach(f => {
      const valid = f.type === "email" ? /^\S+@\S+\.\S+$/.test(f.value) : f.value.trim().length > 1;
      f.parentElement.classList.toggle("invalid", !valid);
      if (!valid) ok = false;
    });
    const note = $("#contactNote");
    if (!ok) { note.textContent = "Merci de compléter correctement tous les champs."; note.classList.add("error"); return; }
    note.classList.remove("error");
    note.textContent = "Merci ! Votre message a bien été envoyé. Nous vous répondrons très vite.";
    e.target.reset();
  });

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1900);
  }

  /* ---------- Header, mobile nav, logo fallback ---------- */
  const header = $("#header");
  const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 50);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const burger = $("#burger"), links = $("#navLinks");
  function setNav(open) {
    links.classList.toggle("open", open);
    burger.classList.toggle("open", open);
    burger.setAttribute("aria-expanded", open);
  }
  burger.addEventListener("click", () => setNav(!links.classList.contains("open")));
  $$("#navLinks a").forEach(a => a.addEventListener("click", () => setNav(false)));

  // If images/logo.png is missing, show a text wordmark until it's added
  $("#navLogo").addEventListener("error", e => {
    e.target.hidden = true;
    $("#navLogoText").hidden = false;
  });
  if ($("#navLogo").complete && $("#navLogo").naturalWidth === 0) {
    $("#navLogo").hidden = true;
    $("#navLogoText").hidden = false;
  }

  /* ---------- Scroll reveal ---------- */
  const io = "IntersectionObserver" in window
    ? new IntersectionObserver((entries, obs) => {
        entries.forEach((en, i) => {
          if (en.isIntersecting) {
            en.target.style.transitionDelay = `${(i % 4) * 90}ms`;
            en.target.classList.add("visible");
            obs.unobserve(en.target);
          }
        });
      }, { threshold: .12 })
    : null;
  $$(".reveal").forEach(el => (io ? io.observe(el) : el.classList.add("visible")));

  /* ---------- Misc ---------- */
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    closeCart(); closeCheckout(); setNav(false);
  });
  $("#year").textContent = new Date().getFullYear();

  renderCart();
})();
