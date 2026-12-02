/* ==========================================================
   Maison ÉLORA – reservation.js
   Réservation de table · Espace client (connexion, inscription,
   tableau des réservations). Parle avec api.php (backend PHP, XAMPP).
   ========================================================== */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let user = null;
  let config = { maxGuests: 8 };
  const sel = { guests: 2, date: "", time: "" };


  /* ---------- API (api.php, session PHP par cookie) ---------- */
  // "/api/availability?x=1" -> "api.php?r=availability&x=1" ; "/api/reservations/cancel" -> r=reservations_cancel
  function apiUrl(path) {
    const [p, q] = path.replace(/^\/api\//, "").split("?");
    return `api.php?r=${p.replace("/", "_")}${q ? "&" + q : ""}`;
  }
  async function api(path, body) {
    const opt = { headers: {}, credentials: "same-origin" };
    if (body !== undefined) {
      opt.method = "POST";
      opt.headers["Content-Type"] = "application/json";
      opt.body = JSON.stringify(body);
    }
    let res;
    try { res = await fetch(apiUrl(path), opt); }
    catch { throw new Error("SERVER_OFF"); }
    let data;
    try { data = await res.json(); }
    catch { throw new Error("SERVER_OFF"); }   // pas de JSON : PHP/Apache ne tourne pas (ex. page ouverte en file://)
    if (!res.ok) { const e = new Error(data.error || "Erreur serveur."); e.status = res.status; throw e; }
    return data;
  }

  function showOffline(on) {
    const el = $("#resaOffline");
    el.hidden = !on;
    el.textContent = on
      ? "Le serveur n’est pas joignable. Démarrez Apache dans XAMPP, puis ouvrez http://localhost/maison-elora/ (et non le fichier index.html directement)."
      : "";
  }

  /* ---------- Toast (même élément que script.js) ---------- */
  let tt;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2400);
  }

  /* ---------- Formats ---------- */
  const parseDay = d => { const [y, m, j] = d.split("-").map(Number); return new Date(y, m - 1, j); };
  const longDate = d => parseDay(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const shortDate = d => parseDay(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

  /* ==========================================================
     RÉSERVATION
     ========================================================== */
  function renderGuests() {
    const box = $("#guestsPick");
    box.innerHTML = Array.from({ length: config.maxGuests }, (_, i) => i + 1)
      .map(n => `<button type="button" class="pick ${n === sel.guests ? "active" : ""}" data-g="${n}">${n}</button>`).join("");
  }
  $("#guestsPick").addEventListener("click", e => {
    const b = e.target.closest("[data-g]");
    if (!b) return;
    sel.guests = +b.dataset.g;
    sel.time = "";
    renderGuests();
    loadDays();
  });

  async function loadDays() {
    try {
      const { days } = await api(`/api/availability?guests=${sel.guests}`);
      showOffline(false);
      // si la date choisie est devenue complète, on la retire
      const cur = days.find(d => d.date === sel.date);
      if (cur && cur.freeSlots === 0) { sel.date = ""; sel.time = ""; }
      $("#dateStrip").innerHTML = days.map(d => {
        const dt = parseDay(d.date);
        const full = d.freeSlots === 0;
        return `<button type="button" class="date-chip ${d.date === sel.date ? "active" : ""}" data-d="${d.date}" ${full ? "disabled" : ""}>
          <span>${dt.toLocaleDateString("fr-FR", { weekday: "short" })}</span>
          <strong>${dt.getDate()}</strong>
          <em>${full ? "Complet" : dt.toLocaleDateString("fr-FR", { month: "short" })}</em>
        </button>`;
      }).join("");
      if (sel.date) loadSlots(); else renderSlots(null);
      recap();
    } catch (e) {
      if (e.message === "SERVER_OFF") showOffline(true);
      else $("#dateStrip").innerHTML = `<p class="resa-hint">${esc(e.message)}</p>`;
    }
  }
  $("#dateStrip").addEventListener("click", e => {
    const b = e.target.closest("[data-d]");
    if (!b || b.disabled) return;
    sel.date = b.dataset.d; sel.time = "";
    $$(".date-chip").forEach(c => c.classList.toggle("active", c === b));
    loadSlots();
    recap();
  });

  async function loadSlots() {
    try {
      const data = await api(`/api/availability?date=${sel.date}&guests=${sel.guests}`);
      renderSlots(data.slots);
    } catch (e) {
      $("#slotsGrid").innerHTML = `<p class="resa-hint">${esc(e.message === "SERVER_OFF" ? "Serveur non démarré." : e.message)}</p>`;
    }
  }
  function renderSlots(slots) {
    const box = $("#slotsGrid");
    if (!slots) { box.innerHTML = `<p class="resa-hint">Choisissez d’abord une date.</p>`; return; }
    if (sel.time && !slots.some(s => s.time === sel.time && s.free > 0)) sel.time = "";
    box.innerHTML = slots.map(s =>
      `<button type="button" class="pick ${s.time === sel.time ? "active" : ""}" data-t="${s.time}" ${s.free ? "" : "disabled"}>
        ${s.time}<small>${s.free ? (s.free === 1 ? "1 table" : s.free + " tables") : "Complet"}</small></button>`).join("");
    recap();
  }
  $("#slotsGrid").addEventListener("click", e => {
    const b = e.target.closest("[data-t]");
    if (!b || b.disabled) return;
    sel.time = b.dataset.t;
    $$("#slotsGrid .pick").forEach(c => c.classList.toggle("active", c === b));
    recap();
  });

  function recap() {
    const r = $("#resaRecap");
    r.textContent = sel.date && sel.time
      ? `${sel.guests} pers. · ${longDate(sel.date)} · ${sel.time}`
      : "";
  }

  $("#resaBtn").addEventListener("click", async () => {
    const msg = $("#resaMsg"); msg.classList.remove("error"); msg.textContent = "";
    if (!sel.date || !sel.time) { msg.classList.add("error"); msg.textContent = "Choisissez une date et un horaire."; return; }
    if (!user) {
      msg.classList.add("error");
      msg.textContent = "Connectez-vous (ou créez votre compte) pour confirmer la réservation.";
      openAccount();
      return;
    }
    const btn = $("#resaBtn"); btn.disabled = true;
    try {
      const { reservation: r, user: u } = await api("/api/reservations",
        { date: sel.date, time: sel.time, guests: sel.guests, note: $("#resaNote").value });
      user = u; renderSpace();
      msg.textContent = `✓ Réservation ${r.id} confirmée : table ${r.table} (${r.seats} places), ${longDate(r.date)} à ${r.time}.`;
      toast("Réservation confirmée ✓");
      $("#resaNote").value = "";
      sel.time = "";
      loadDays();
    } catch (e) {
      msg.classList.add("error");
      if (e.status === 401) { setUser(null); msg.textContent = "Session expirée, reconnectez-vous."; openAccount(); }
      else msg.textContent = e.message === "SERVER_OFF" ? "Serveur non joignable (Apache/XAMPP démarré ?)." : e.message;
      if (e.status === 409) loadDays();
    } finally { btn.disabled = false; }
  });

  /* ==========================================================
     ESPACE CLIENT
     ========================================================== */
  const modal = $("#accountModal");
  function openAccount() {
    $("#authView").hidden = !!user;
    $("#spaceView").hidden = !user;
    $("#authError").textContent = "";
    modal.classList.add("show"); modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeAccount() {
    modal.classList.remove("show"); modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }
  $("#openAccount").addEventListener("click", openAccount);
  $("#closeAccount").addEventListener("click", closeAccount);
  $("#goReserve").addEventListener("click", closeAccount);
  modal.addEventListener("click", e => { if (e.target === modal) closeAccount(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeAccount(); });

  function setUser(u) {
    user = u;
    $("#accountDot").hidden = !u;
    $("#authView").hidden = !!u;
    $("#spaceView").hidden = !u;
    if (u) renderSpace();
  }

  // Onglets connexion / inscription
  function authMode() { return $('input[name="authTab"]:checked').value; }
  function applyTab() {
    const reg = authMode() === "register";
    $("#authForm").classList.toggle("register", reg);
    $("#authSubmit").textContent = reg ? "Créer mon compte" : "Se connecter";
    $("#aPass").autocomplete = reg ? "new-password" : "current-password";
    $("#authError").textContent = "";
  }
  $$('input[name="authTab"]').forEach(r => r.addEventListener("change", applyTab));
  applyTab();

  $("#authForm").addEventListener("submit", async e => {
    e.preventDefault();
    const err = $("#authError"); err.textContent = "";
    const reg = authMode() === "register";
    const body = { email: $("#aEmail").value.trim(), password: $("#aPass").value };
    if (reg) { body.name = $("#aName").value.trim(); body.phone = $("#aPhone").value.trim(); }
    if (!/^\S+@\S+\.\S+$/.test(body.email)) return (err.textContent = "Email invalide.");
    if (!body.password) return (err.textContent = "Saisissez votre mot de passe.");
    if (reg && body.password.length < 6) return (err.textContent = "Mot de passe : 6 caractères minimum.");
    const btn = $("#authSubmit"); btn.disabled = true;
    try {
      const r = await api(reg ? "/api/register" : "/api/login", body);
      setUser(r.user);
      e.target.reset();
      toast(reg ? "Compte créé, bienvenue !" : "Connexion réussie");
    } catch (ex) {
      err.textContent = ex.message === "SERVER_OFF"
        ? "Serveur non joignable. Démarrez Apache dans XAMPP et ouvrez http://localhost/maison-elora/."
        : ex.message;
    } finally { btn.disabled = false; }
  });

  function renderSpace() {
    if (!user) return;
    $("#spaceName").textContent = user.name;
    const n = user.reservations.filter(r => r.status === "confirmée").length;
    $("#spaceInfo").innerHTML = `
      <div class="line"><span>Email</span><span>${esc(user.email)}</span></div>
      <div class="line"><span>Téléphone</span><span>${esc(user.phone)}</span></div>
      <div class="line"><span>Client depuis</span><span>${esc(user.created.slice(0, 10))}</span></div>
      <div class="line"><span>Réservations actives</span><span>${n}</span></div>`;
    $("#pName").value = user.name; $("#pPhone").value = user.phone;

    const t0 = new Date(), today = `${t0.getFullYear()}-${String(t0.getMonth() + 1).padStart(2, "0")}-${String(t0.getDate()).padStart(2, "0")}`;
    const rows = [...user.reservations].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    $("#resaEmpty").hidden = rows.length > 0;
    $("#resaTable").hidden = rows.length === 0;
    $("#resaRows").innerHTML = rows.map(r => {
      const ok = r.status === "confirmée";
      return `<tr>
        <td>${esc(r.id)}</td><td>${esc(shortDate(r.date))}</td><td>${esc(r.time)}</td>
        <td>N°${r.table}</td><td>${r.guests}</td>
        <td class="${ok ? "st-ok" : "st-no"}">${esc(r.status)}</td>
        <td>${ok && r.date >= today ? `<button class="cancel" data-cancel="${esc(r.id)}">Annuler</button>` : ""}</td>
      </tr>`;
    }).join("");
  }

  $("#resaRows").addEventListener("click", async e => {
    const id = e.target.dataset.cancel;
    if (!id || !confirm("Annuler cette réservation ?")) return;
    try {
      user = await api("/api/reservations/cancel", { id });
      renderSpace(); loadDays();
      toast("Réservation annulée");
    } catch (ex) { toast(ex.message); }
  });

  $("#profileForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      user = await api("/api/profile", { name: $("#pName").value, phone: $("#pPhone").value });
      renderSpace(); toast("Informations enregistrées ✓");
    } catch (ex) { toast(ex.message); }
  });

  $("#logoutBtn").addEventListener("click", async () => {
    try { await api("/api/logout", {}); } catch { /* ignore */ }
    setUser(null);
    closeAccount();
    toast("Vous êtes déconnecté");
  });

  /* ---------- Démarrage ---------- */
  (async function init() {
    try { config = await api("/api/config"); } catch (e) { if (e.message === "SERVER_OFF") showOffline(true); }
    sel.guests = Math.min(sel.guests, config.maxGuests);
    renderGuests();
    try { setUser(await api("/api/me")); } catch { /* pas connecté */ }
    loadDays();
  })();
})();
