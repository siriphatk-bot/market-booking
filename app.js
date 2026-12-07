(() => {
  const STORAGE_KEY = "uni_market_current_phone";

  const CATEGORY_COLORS = {
    handmade: "pink",
    ready_electric: "blue",
    small_stove: "orange",
    big_fryer: "red",
  };

  const CATEGORY_SIMPLE = {
    handmade: { title: "🧶 แฮนด์เมด / ของใช้ (โซนชมพู)", sub: "ไม่ใช้เตา ไม่มีควัน" },
    ready_electric: { title: "🥤 ของสำเร็จรูป / ไฟฟ้า (โซนฟ้า)", sub: "ใช้ปลั๊กไฟได้ ห้ามตั้งเตา" },
    small_stove: { title: "🍳 เตาเล็ก-กลาง (โซนส้ม)", sub: "เตาแก๊ส/ไฟฟ้าขนาดเล็ก" },
    big_fryer: { title: "🔥 กระทะทอดใหญ่ / ควันเยอะ (โซนแดง)", sub: "ต้องถ่ายรูปเตาส่งตรวจ" },
  };

  const state = {
    serverData: null,
    currentVendorId: null,
    activeTab: "map",
    stoveImageData: "",
  };

  const els = {
    roundStatusBadge: document.getElementById("round-status-badge"),
    roundTitle: document.getElementById("round-title"),
    btnSwitchUser: document.getElementById("btn-switch-user"),
    quickAccountSelect: document.getElementById("quick-account-select"),
    btnGoRegisterQuick: document.getElementById("btn-go-register-quick"),

    viewAuth: document.getElementById("view-auth"),
    viewMap: document.getElementById("view-map"),
    viewPass: document.getElementById("view-pass"),

    tabLogin: document.getElementById("tab-login"),
    tabRegister: document.getElementById("tab-register"),
    formLogin: document.getElementById("form-login"),
    formRegister: document.getElementById("form-register"),
    loginPhone: document.getElementById("login-phone"),
    regPhone: document.getElementById("reg-phone"),
    regShop: document.getElementById("reg-shop"),
    regOwner: document.getElementById("reg-owner"),
    regDetail: document.getElementById("reg-detail"),
    regCategoryList: document.getElementById("reg-category-list"),
    stoveUploadBox: document.getElementById("stove-upload-box"),
    regStoveFile: document.getElementById("reg-stove-file"),
    btnPickStove: document.getElementById("btn-pick-stove"),
    btnSampleStove: document.getElementById("btn-sample-stove"),
    stovePreviewWrap: document.getElementById("stove-preview-wrap"),
    stovePreviewImg: document.getElementById("stove-preview-img"),
    regAutoWrap: document.getElementById("reg-auto-wrap"),
    regAutoApprove: document.getElementById("reg-auto-approve"),
    regRedNotice: document.getElementById("reg-red-notice"),

    vendorStatusCard: document.getElementById("vendor-status-card"),
    quickPickCard: document.getElementById("quick-pick-card"),
    marketMapBoard: document.getElementById("market-map-board"),
    myPassContainer: document.getElementById("my-pass-container"),

    navMap: document.getElementById("nav-map"),
    navPass: document.getElementById("nav-pass"),

    stallModal: document.getElementById("stall-modal"),
    modalStallBadge: document.getElementById("modal-stall-badge"),
    modalBody: document.getElementById("modal-body"),
    modalClose: document.getElementById("modal-close"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;

  function showToast(msg, type = "info") {
    els.toast.textContent = msg;
    els.toast.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3400);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "เกิดข้อผิดพลาด");
      err.data = data;
      throw err;
    }
    return data;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function getCurrentVendor() {
    if (!state.serverData || !state.currentVendorId) return null;
    return state.serverData.vendors.find((v) => v.id === state.currentVendorId) || null;
  }

  function getMyBooking(vendorId) {
    if (!state.serverData || !vendorId) return null;
    return state.serverData.bookings.find((b) => b.vendor_id === vendorId) || null;
  }

  function getAllowedZones(vendor) {
    const data = state.serverData;
    if (!vendor || !data) return { zones: [], overflowUnlocked: false };
    const cat = data.categories[vendor.category];
    if (!cat) return { zones: [], overflowUnlocked: false };

    const primary = cat.primaryZone;
    const overflow = cat.overflowZone;
    const allowed = [primary];
    let overflowUnlocked = false;
    if (overflow && data.zones[primary].isFull) {
      allowed.push(overflow);
      overflowUnlocked = true;
    }
    return { zones: allowed, overflowUnlocked };
  }

  function canVendorBookStall(vendor, stall) {
    if (!vendor) return { ok: false, reason: "กรุณาเข้าสู่ระบบร้านค้าก่อน" };
    if (vendor.status === "pending") {
      return { ok: false, reason: "ร้านนี้รอสตาฟตรวจสอบและอนุมัติก่อนครับ" };
    }
    if (vendor.status === "rejected") {
      return { ok: false, reason: "คำขอไม่ผ่านการอนุมัติ กรุณาติดต่อสตาฟ" };
    }
    const data = state.serverData;
    const { zones } = getAllowedZones(vendor);
    if (zones.includes(stall.zone)) return { ok: true, reason: "" };

    const cat = data.categories[vendor.category];
    if (cat.overflowZone === stall.zone) {
      const pZone = data.zones[cat.primaryZone];
      return { ok: false, reason: `ต้องรอให้โซนหลักเต็มก่อน (ยังว่าง ${pZone.available} ล็อค)` };
    }
    return { ok: false, reason: `ร้านของคุณจองได้เฉพาะโซนที่กำหนดไว้เท่านั้น` };
  }

  function renderHeaderAndSwitcher() {
    const round = state.serverData?.round;
    if (!round) return;
    els.roundTitle.textContent = round.title;
    els.roundStatusBadge.textContent = round.is_open ? "เปิดจอง" : "ปิดรับจอง";
    els.roundStatusBadge.className = `badge-round ${round.is_open ? "" : "closed"}`;

    const vendors = (state.serverData?.vendors || []).filter((v) => !v.phone.startsWith("099"));
    const active = getCurrentVendor();
    els.quickAccountSelect.innerHTML = vendors
      .map((v) => {
        const simple = CATEGORY_SIMPLE[v.category]?.title.split(" ")[0] || "";
        const tag = v.status === "pending" ? " (รออนุมัติ)" : v.status === "rejected" ? " (ไม่ผ่าน)" : "";
        return `<option value="${v.id}" ${active?.id === v.id ? "selected" : ""}>${escapeHtml(v.shop_name)} • ${simple}${tag}</option>`;
      })
      .join("");
  }

  function renderAuthCategories() {
    const categories = state.serverData?.categories;
    if (!categories) return;
    const prevSelected = document.querySelector('input[name="regCategory"]:checked')?.value || "handmade";

    els.regCategoryList.innerHTML = "";
    Object.values(categories).forEach((cat) => {
      const color = CATEGORY_COLORS[cat.id];
      const info = CATEGORY_SIMPLE[cat.id];
      const label = document.createElement("label");
      label.className = `category-option cat-${color}`;
      label.innerHTML = `
        <input type="radio" name="regCategory" value="${cat.id}" ${cat.id === prevSelected ? "checked" : ""} />
        <div>
          <strong>${escapeHtml(info.title)}</strong>
          <small>${escapeHtml(info.sub)}</small>
        </div>
      `;
      label.querySelector("input").addEventListener("change", updateStoveBoxVisibility);
      els.regCategoryList.appendChild(label);
    });
    updateStoveBoxVisibility();
  }

  function updateStoveBoxVisibility() {
    const selected = document.querySelector('input[name="regCategory"]:checked')?.value;
    const isRed = selected === "big_fryer";
    els.stoveUploadBox.classList.toggle("hidden", !isRed);
    els.regAutoWrap.classList.toggle("hidden", isRed);
    els.regRedNotice.classList.toggle("hidden", !isRed);
  }

  function renderVendorStatusAndQuickPick() {
    const vendor = getCurrentVendor();
    const data = state.serverData;

    if (!vendor) {
      els.vendorStatusCard.className = "card status-card";
      els.vendorStatusCard.innerHTML = `
        <div class="status-shop-name">กรุณาเข้าสู่ระบบร้านค้า</div>
        <div class="status-big-guide">กดปุ่ม "เปลี่ยนร้าน" ด้านบน เพื่อเข้าสู่ระบบหรือสมัครใหม่</div>
      `;
      els.quickPickCard.classList.add("hidden");
      return;
    }

    const color = CATEGORY_COLORS[vendor.category];
    const simple = CATEGORY_SIMPLE[vendor.category];
    const myBooking = getMyBooking(vendor.id);

    if (vendor.status === "pending") {
      els.vendorStatusCard.className = "card status-card is-pending";
      els.vendorStatusCard.innerHTML = `
        <div class="status-shop-name">${escapeHtml(vendor.shop_name)}</div>
        <span class="status-zone-pill ${color}">${escapeHtml(simple.title)}</span>
        <div class="status-big-guide">⏳ รอสตาฟ${vendor.category === "big_fryer" ? "ตรวจรูปเตาและ" : ""}อนุมัติ</div>
      `;
      els.quickPickCard.classList.add("hidden");
      return;
    }

    if (vendor.status === "rejected") {
      els.vendorStatusCard.className = "card status-card is-rejected";
      els.vendorStatusCard.innerHTML = `
        <div class="status-shop-name">${escapeHtml(vendor.shop_name)}</div>
        <div class="status-big-guide">❌ ไม่ผ่านการอนุมัติ (กรุณาติดต่อสตาฟ)</div>
      `;
      els.quickPickCard.classList.add("hidden");
      return;
    }

    if (myBooking) {
      els.vendorStatusCard.className = "card status-card is-booked";
      els.vendorStatusCard.innerHTML = `
        <div class="status-shop-name">${escapeHtml(vendor.shop_name)}</div>
        <span class="status-zone-pill ${color}">${escapeHtml(simple.title)}</span>
        <div class="status-big-guide">✅ จองแล้ว: ล็อค <strong>${escapeHtml(myBooking.stall_id)}</strong></div>
        <div style="margin-top:10px;">
          <button id="status-open-pass" class="btn-primary" type="button" style="width:100%">🎫 ดูบัตรจองของฉัน</button>
        </div>
      `;
      document.getElementById("status-open-pass").addEventListener("click", () => {
        state.activeTab = "pass";
        renderAll();
      });
      els.quickPickCard.classList.add("hidden");
      return;
    }

    // Approved & ready to book
    if (!data.round.is_open) {
      els.vendorStatusCard.className = "card status-card is-rejected";
      els.vendorStatusCard.innerHTML = `
        <div class="status-shop-name">${escapeHtml(vendor.shop_name)}</div>
        <span class="status-zone-pill ${color}">${escapeHtml(simple.title)}</span>
        <div class="status-big-guide">🔒 ขณะนี้ระบบปิดรับจองชั่วคราว</div>
      `;
      els.quickPickCard.classList.add("hidden");
      return;
    }

    const { zones, overflowUnlocked } = getAllowedZones(vendor);
    const freeStalls = data.stalls.filter((s) => !s.booking && zones.includes(s.zone));

    els.vendorStatusCard.className = "card status-card";
    els.vendorStatusCard.innerHTML = `
      <div class="status-shop-name">${escapeHtml(vendor.shop_name)}</div>
      <span class="status-zone-pill ${color}">${escapeHtml(simple.title)}</span>
      <div class="status-big-guide">
        ${
          overflowUnlocked
            ? "🔓 โซนหลักเต็มแล้ว! จองโซนสำรองได้"
            : freeStalls.length > 0
              ? `👇 แตะเลือกล็อค "ว่าง" ได้เลย (เหลือ ${freeStalls.length} ล็อค)`
              : "😢 โซนของคุณเต็มหมดแล้ว"
        }
      </div>
    `;

    if (data.round.is_open && freeStalls.length > 0) {
      els.quickPickCard.classList.remove("hidden");
      els.quickPickCard.innerHTML = `
        <div class="quick-pick-title">⚡ กดเลือกล็อคว่างตรงนี้ได้เลย (หรือจิ้มในผัง):</div>
        <div class="quick-pick-grid"></div>
      `;
      const grid = els.quickPickCard.querySelector(".quick-pick-grid");
      freeStalls.forEach((stall) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `quick-stall-btn ${stall.zone}`;
        b.innerHTML = `<span>${escapeHtml(stall.code)}</span><small>ว่าง</small>`;
        b.addEventListener("click", () => openStallModal(stall));
        grid.appendChild(b);
      });
    } else {
      els.quickPickCard.classList.add("hidden");
    }
  }

  function createStallElement(stall) {
    const vendor = getCurrentVendor();
    const myBooking = vendor ? getMyBooking(vendor.id) : null;
    const isMine = myBooking && myBooking.stall_id === stall.id;
    const isTaken = Boolean(stall.booking) && !isMine;
    const check = canVendorBookStall(vendor, stall);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `stall-tile ${stall.zone}`;

    if (isMine) {
      btn.classList.add("is-mine");
    } else if (isTaken) {
      btn.classList.add("is-taken");
    } else if (vendor && !check.ok) {
      btn.classList.add("is-locked");
    }

    let stateText = "ว่าง";
    if (isMine) {
      stateText = "ของฉัน ✓";
    } else if (isTaken) {
      stateText = "เต็ม";
    } else if (vendor && !check.ok) {
      stateText = "🔒";
    }

    btn.innerHTML = `
      <span class="stall-code">${escapeHtml(stall.code)}</span>
      <span class="stall-state">${escapeHtml(stateText)}</span>
    `;
    btn.addEventListener("click", () => openStallModal(stall));
    return btn;
  }

  function renderMapBoard() {
    const stalls = state.serverData?.stalls || [];
    const byId = Object.fromEntries(stalls.map((s) => [s.id, s]));

    const board = els.marketMapBoard;
    board.innerHTML = "";

    const topWall = document.createElement("div");
    topWall.className = "env-banner";
    topWall.textContent = "🏢 ด้านบนติดตึก (ไม่มีที่ระบายควัน — ห้ามตั้งเตา)";
    board.appendChild(topWall);

    const topRow = document.createElement("div");
    topRow.className = "top-row-grid";
    ["P1", "P2", "P3", "P4", "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"].forEach((id) => {
      if (byId[id]) topRow.appendChild(createStallElement(byId[id]));
    });
    board.appendChild(topRow);

    const pedRoad = document.createElement("div");
    pedRoad.className = "road-pedestrian";
    pedRoad.textContent = "🚶 ถนนคนเดิน (ในโดม)";
    board.appendChild(pedRoad);

    const midGrid = document.createElement("div");
    midGrid.className = "middle-dome-grid";

    const midLeft = document.createElement("div");
    midLeft.className = "mid-left-grid";
    ["P5", "P6", "P7", "P8", "P9", "P10"].forEach((id) => {
      if (byId[id]) midLeft.appendChild(createStallElement(byId[id]));
    });

    const branch = document.createElement("div");
    branch.className = "branch-walkway";
    branch.textContent = "ทางเดิน";

    const midRightWrap = document.createElement("div");
    midRightWrap.className = "mid-right-wrap";
    const midRight = document.createElement("div");
    midRight.className = "mid-right-grid";
    [
      "B9", "B10", "B11", "B12", "O1", "O2", "O3", "O4",
      "O5", "O6", "O7", "O8", "O9", "O10", "O11", "O12",
    ].forEach((id) => {
      if (byId[id]) midRight.appendChild(createStallElement(byId[id]));
    });

    const exitTag = document.createElement("div");
    exitTag.className = "dome-exit-tag";
    exitTag.textContent = "🚪 ทางออก (ระบายควัน)";

    midRightWrap.appendChild(midRight);
    midRightWrap.appendChild(exitTag);

    midGrid.appendChild(midLeft);
    midGrid.appendChild(branch);
    midGrid.appendChild(midRightWrap);
    board.appendChild(midGrid);

    const vehRoad = document.createElement("div");
    vehRoad.className = "road-vehicle";
    vehRoad.textContent = "🚗 ถนนรถวิ่ง";
    board.appendChild(vehRoad);

    const outdoorBanner = document.createElement("div");
    outdoorBanner.className = "env-banner outdoor";
    outdoorBanner.textContent = "🔥 นอกโดม: พื้นที่ใหญ่ ระบายควันดี (กระทะทอดใหญ่)";
    board.appendChild(outdoorBanner);

    const bottomRow = document.createElement("div");
    bottomRow.className = "bottom-red-grid";
    ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9"].forEach((id) => {
      if (byId[id]) bottomRow.appendChild(createStallElement(byId[id]));
    });
    board.appendChild(bottomRow);
  }

  function openStallModal(stall) {
    const data = state.serverData;
    const zone = data.zones[stall.zone];
    const vendor = getCurrentVendor();
    const myBooking = vendor ? getMyBooking(vendor.id) : null;
    const isMine = myBooking && myBooking.stall_id === stall.id;
    const isTaken = Boolean(stall.booking) && !isMine;
    const check = canVendorBookStall(vendor, stall);

    els.modalStallBadge.textContent = `ล็อค ${stall.code}`;
    els.modalStallBadge.style.background = `var(--${stall.zone}-bg)`;
    els.modalStallBadge.style.color = `var(--${stall.zone}-text)`;

    const prosHtml = stall.advantages.slice(0, 2).map((a) => `<li>✅ ${escapeHtml(a)}</li>`).join("");
    const consHtml = stall.disadvantages.slice(0, 2).map((d) => `<li>⚠️ ${escapeHtml(d)}</li>`).join("");

    let actionHtml = "";
    if (!vendor) {
      actionHtml = `<button id="modal-go-login" class="btn-primary-lg" type="button" style="width:100%">เข้าสู่ระบบเพื่อจอง</button>`;
    } else if (isMine) {
      actionHtml = `
        <div style="display:grid;gap:10px;">
          <button id="modal-go-pass" class="btn-primary-lg" type="button">🎫 เปิดบัตรจองของฉัน</button>
          <button id="modal-cancel-booking" class="btn-danger-outline" type="button">ยกเลิกการจอง</button>
        </div>
      `;
    } else if (isTaken) {
      actionHtml = `
        <div class="alert-warn">
          <strong>จองแล้ว:</strong> ${escapeHtml(stall.booking.shop_name)} (${escapeHtml(stall.booking.product_detail)})
        </div>
      `;
    } else if (!data.round.is_open) {
      actionHtml = `<div class="alert-warn">ขณะนี้ปิดรับจองชั่วคราว</div>`;
    } else if (myBooking) {
      actionHtml = `<div class="alert-warn">คุณจองล็อค <strong>${escapeHtml(myBooking.stall_id)}</strong> ไปแล้ว (1 ร้าน จองได้ 1 ล็อค)</div>`;
    } else if (!check.ok) {
      actionHtml = `<div class="alert-warn">${escapeHtml(check.reason)}</div>`;
    } else {
      actionHtml = `<button id="modal-confirm-book" class="btn-primary-lg" type="button" style="width:100%">✅ ยืนยันจองล็อค ${escapeHtml(stall.code)}</button>`;
    }

    els.modalBody.innerHTML = `
      <div style="font-weight:800;margin-bottom:8px;">${escapeHtml(zone.name)}</div>
      <ul>${prosHtml}${consHtml}</ul>
      ${actionHtml}
    `;

    els.stallModal.classList.remove("hidden");

    document.getElementById("modal-go-login")?.addEventListener("click", () => {
      closeModal();
      state.activeTab = "auth";
      renderAll();
    });

    document.getElementById("modal-go-pass")?.addEventListener("click", () => {
      closeModal();
      state.activeTab = "pass";
      renderAll();
    });

    const confirmBtn = document.getElementById("modal-confirm-book");
    if (confirmBtn) {
      confirmBtn.addEventListener("click", async () => {
        try {
          confirmBtn.disabled = true;
          const res = await api("/api/bookings", {
            method: "POST",
            body: JSON.stringify({ vendorId: vendor.id, stallId: stall.id }),
          });
          state.serverData = res.state;
          closeModal();
          renderAll();
          showToast(`จองล็อค ${stall.code} สำเร็จ!`, "success");
        } catch (err) {
          showToast(err.message, "error");
          confirmBtn.disabled = false;
        }
      });
    }

    const cancelBtn = document.getElementById("modal-cancel-booking");
    if (cancelBtn && myBooking) {
      cancelBtn.addEventListener("click", async () => {
        const res = await api(`/api/bookings/${myBooking.id}`, { method: "DELETE" });
        state.serverData = res.state;
        closeModal();
        renderAll();
        showToast(`ยกเลิกล็อค ${stall.code} แล้ว`, "info");
      });
    }
  }

  function closeModal() {
    els.stallModal.classList.add("hidden");
  }

  function generateQrSvg(seedText) {
    let hash = 2166136261;
    for (let i = 0; i < seedText.length; i += 1) {
      hash ^= seedText.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const size = 9;
    const cell = 15;
    let rects = "";
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const isCorner = (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
        const bit = ((hash >>> ((r * size + c) % 24)) ^ (r * 7 + c * 13)) & 1;
        if (isCorner || bit) {
          rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell - 1}" height="${cell - 1}" rx="2" fill="#0f172a"/>`;
        }
      }
    }
    return `<svg width="${size * cell}" height="${size * cell}" viewBox="0 0 ${size * cell} ${size * cell}">${rects}</svg>`;
  }

  function renderMyPass() {
    const vendor = getCurrentVendor();
    const data = state.serverData;
    if (!vendor) {
      els.myPassContainer.innerHTML = `
        <div class="card" style="text-align:center;">
          <h2>ยังไม่ได้เข้าสู่ระบบ</h2>
          <button id="pass-login-btn" class="btn-primary-lg" type="button" style="margin-top:10px;">เข้าสู่ระบบ</button>
        </div>
      `;
      document.getElementById("pass-login-btn").addEventListener("click", () => {
        state.activeTab = "auth";
        renderAll();
      });
      return;
    }

    const myBooking = getMyBooking(vendor.id);
    const simple = CATEGORY_SIMPLE[vendor.category];
    if (!myBooking) {
      els.myPassContainer.innerHTML = `
        <div class="card" style="text-align:center;">
          <h2>ยังไม่ได้จองล็อค</h2>
          <p class="subtext">${escapeHtml(vendor.shop_name)}</p>
          <button id="pass-map-btn" class="btn-primary-lg" type="button">ไปหน้าผังเพื่อจองล็อค</button>
        </div>
      `;
      document.getElementById("pass-map-btn").addEventListener("click", () => {
        state.activeTab = "map";
        renderAll();
      });
      return;
    }

    const stall = data.stalls.find((s) => s.id === myBooking.stall_id);
    const zone = data.zones[stall.zone];

    els.myPassContainer.innerHTML = `
      <div class="pass-card">
        <div class="pass-header">
          <div>บัตรจองล็อค • ${escapeHtml(data.round.event_date)}</div>
          <div class="pass-stall-big">${escapeHtml(stall.code)}</div>
          <div style="font-weight:800;font-size:1.1rem;">${escapeHtml(zone.name)}</div>
        </div>
        <div class="pass-body">
          <div class="pass-qr-box">
            ${generateQrSvg(`${data.round.id}-${stall.code}-${vendor.phone}`)}
            <div style="margin-top:6px;font-weight:800;">${myBooking.checked_in ? "✅ เช็กอินหน้างานแล้ว" : "ยื่นให้สตาฟสแกนวันงาน"}</div>
          </div>
          <div><strong>ร้าน:</strong> ${escapeHtml(vendor.shop_name)}</div>
          <div><strong>สินค้า:</strong> ${escapeHtml(vendor.product_detail)}</div>
          <div><strong>โซนที่ล็อค:</strong> ${escapeHtml(simple.title)}</div>
          <button id="pass-cancel-btn" class="btn-danger-outline" type="button">ยกเลิกการจองล็อคนี้</button>
        </div>
      </div>
    `;

    document.getElementById("pass-cancel-btn").addEventListener("click", async () => {
      const res = await api(`/api/bookings/${myBooking.id}`, { method: "DELETE" });
      state.serverData = res.state;
      renderAll();
      showToast("ยกเลิกการจองเรียบร้อย", "info");
    });
  }

  function renderTabs() {
    els.viewAuth.classList.toggle("hidden", state.activeTab !== "auth");
    els.viewMap.classList.toggle("hidden", state.activeTab !== "map");
    els.viewPass.classList.toggle("hidden", state.activeTab !== "pass");

    els.navMap.classList.toggle("active", state.activeTab === "map");
    els.navPass.classList.toggle("active", state.activeTab === "pass");
  }

  function renderAll() {
    renderHeaderAndSwitcher();
    renderAuthCategories();
    renderVendorStatusAndQuickPick();
    renderMapBoard();
    renderMyPass();
    renderTabs();
  }

  // Compress selected photo to manageable JPEG Data URL for mobile uploads
  function compressImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("อ่านไฟล์รูปภาพไม่ได้"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("ไฟล์รูปภาพไม่ถูกต้อง"));
        img.onload = () => {
          const maxDim = 760;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function buildSampleStoveDataUrl() {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="260" viewBox="0 0 420 260">' +
      '<rect width="420" height="260" fill="#fef2f2"/>' +
      '<rect x="35" y="150" width="350" height="75" rx="12" fill="#475569"/>' +
      '<ellipse cx="210" cy="120" rx="140" ry="42" fill="#1e293b"/>' +
      '<ellipse cx="210" cy="112" rx="115" ry="26" fill="#fbbf24"/>' +
      '<text x="210" y="246" font-size="16" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#991b1b">' +
      "รูปถ่ายตัวอย่าง: กระทะทอดใหญ่ + เตาแก๊ส</text></svg>";
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  // Event Listeners
  els.quickAccountSelect.addEventListener("change", () => {
    const vid = Number(els.quickAccountSelect.value);
    const v = state.serverData.vendors.find((item) => item.id === vid);
    if (v) {
      state.currentVendorId = v.id;
      localStorage.setItem(STORAGE_KEY, v.phone);
      if (state.activeTab === "auth") state.activeTab = "map";
      renderAll();
      showToast(`สลับเป็นร้าน: ${v.shop_name}`, "success");
    }
  });

  els.btnGoRegisterQuick.addEventListener("click", () => {
    state.activeTab = "auth";
    els.tabRegister.click();
    renderTabs();
  });

  els.btnSwitchUser.addEventListener("click", () => {
    state.activeTab = "auth";
    renderTabs();
  });

  els.tabLogin.addEventListener("click", () => {
    els.tabLogin.classList.add("active");
    els.tabRegister.classList.remove("active");
    els.formLogin.classList.remove("hidden");
    els.formRegister.classList.add("hidden");
  });

  els.tabRegister.addEventListener("click", () => {
    els.tabRegister.classList.add("active");
    els.tabLogin.classList.remove("active");
    els.formRegister.classList.remove("hidden");
    els.formLogin.classList.add("hidden");
    updateStoveBoxVisibility();
  });

  els.btnPickStove.addEventListener("click", () => els.regStoveFile.click());

  els.regStoveFile.addEventListener("change", async () => {
    const file = els.regStoveFile.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      state.stoveImageData = dataUrl;
      els.stovePreviewImg.src = dataUrl;
      els.stovePreviewWrap.classList.remove("hidden");
      showToast("แนบรูปเตาเรียบร้อย!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  els.btnSampleStove.addEventListener("click", () => {
    const sample = buildSampleStoveDataUrl();
    state.stoveImageData = sample;
    els.stovePreviewImg.src = sample;
    els.stovePreviewWrap.classList.remove("hidden");
    showToast("ใส่รูปตัวอย่างเตาแล้ว", "info");
  });

  els.formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ phone: els.loginPhone.value }),
      });
      state.serverData = res.state;
      state.currentVendorId = res.vendor.id;
      localStorage.setItem(STORAGE_KEY, res.vendor.phone);
      state.activeTab = "map";
      renderAll();
      showToast(`ยินดีต้อนรับ ${res.vendor.shop_name}`, "success");
    } catch (err) {
      if (err.data?.needRegister) {
        els.regPhone.value = err.data.phone || els.loginPhone.value;
        els.tabRegister.click();
      }
      showToast(err.message, "error");
    }
  });

  els.formRegister.addEventListener("submit", async (e) => {
    e.preventDefault();
    const selectedCat = document.querySelector('input[name="regCategory"]:checked')?.value;
    if (selectedCat === "big_fryer" && !state.stoveImageData) {
      showToast("กรุณาแนบรูปเตา/กระทะใหญ่ก่อนส่งข้อมูลครับ", "error");
      return;
    }

    try {
      const res = await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          phone: els.regPhone.value,
          shopName: els.regShop.value,
          ownerName: els.regOwner.value,
          productDetail: els.regDetail.value,
          category: selectedCat,
          stoveImage: selectedCat === "big_fryer" ? state.stoveImageData : "",
          autoApprove: selectedCat !== "big_fryer" && els.regAutoApprove.checked,
        }),
      });
      state.serverData = res.state;
      state.currentVendorId = res.vendor.id;
      state.stoveImageData = "";
      els.stovePreviewWrap.classList.add("hidden");
      localStorage.setItem(STORAGE_KEY, res.vendor.phone);
      state.activeTab = "map";
      els.formRegister.reset();
      renderAll();
      showToast(
        res.vendor.status === "approved"
          ? "สมัครสำเร็จ! กดเลือกล็อคว่างได้เลย"
          : "ส่งข้อมูลแล้ว! รอสตาฟตรวจสอบและอนุมัติในระบบหลังบ้าน",
        "success"
      );
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  els.navMap.addEventListener("click", () => {
    state.activeTab = "map";
    renderAll();
  });
  els.navPass.addEventListener("click", () => {
    state.activeTab = "pass";
    renderAll();
  });

  els.modalClose.addEventListener("click", closeModal);
  els.stallModal.addEventListener("click", (e) => {
    if (e.target === els.stallModal) closeModal();
  });

  async function init() {
    const data = await api("/api/state");
    state.serverData = data;
    const savedPhone = localStorage.getItem(STORAGE_KEY);
    const defaultVendor =
      (savedPhone && data.vendors.find((v) => v.phone === savedPhone)) ||
      data.vendors.find((v) => v.phone === "0811111111") ||
      data.vendors[0];
    state.currentVendorId = defaultVendor ? defaultVendor.id : null;
    renderAll();
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  init().catch((err) => showToast(`โหลดข้อมูลไม่สำเร็จ: ${err.message}`, "error"));
})();
