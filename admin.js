(() => {
  const SESSION_KEY = "uni_market_admin_authed";

  const state = {
    serverData: null,
    filterStatus: "all",
    searchText: "",
  };

  const els = {
    loginScreen: document.getElementById("admin-login-screen"),
    loginForm: document.getElementById("admin-login-form"),
    pinInput: document.getElementById("admin-pin-input"),
    dashboard: document.getElementById("admin-dashboard"),
    btnLogout: document.getElementById("btn-admin-logout"),

    controlCard: document.querySelector(".control-card"),
    systemStatusText: document.getElementById("system-status-text"),
    btnToggleBooking: document.getElementById("btn-toggle-booking"),
    roundSettingsForm: document.getElementById("round-settings-form"),
    roundTitleInput: document.getElementById("round-title-input"),
    roundDateInput: document.getElementById("round-date-input"),

    zoneStats: document.getElementById("admin-zone-stats"),
    vendorSearch: document.getElementById("vendor-search"),
    vendorFilterTabs: document.getElementById("vendor-filter-tabs"),
    vendorList: document.getElementById("admin-vendor-list"),

    assistForm: document.getElementById("assist-form"),
    assistVendorSelect: document.getElementById("assist-vendor-select"),
    assistStallSelect: document.getElementById("assist-stall-select"),

    btnFillPink: document.getElementById("btn-fill-pink"),
    btnFillOrange: document.getElementById("btn-fill-orange"),
    btnResetAll: document.getElementById("btn-reset-all"),

    bookingList: document.getElementById("admin-booking-list"),

    modal: document.getElementById("admin-modal"),
    modalTitle: document.getElementById("admin-modal-title"),
    modalBody: document.getElementById("admin-modal-body"),
    modalClose: document.getElementById("admin-modal-close"),
    toast: document.getElementById("admin-toast"),
  };

  let toastTimer = null;

  function showToast(msg, type = "info") {
    els.toast.textContent = msg;
    els.toast.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3200);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "เกิดข้อผิดพลาด");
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

  function renderSystemControl() {
    const round = state.serverData?.round;
    if (!round) return;
    const isOpen = Boolean(round.is_open);

    els.controlCard.className = `card control-card ${isOpen ? "is-open" : "is-closed"}`;
    els.systemStatusText.textContent = isOpen ? "🟢 กำลังเปิดรับจองล็อค" : "🔴 ปิดระบบรับจองชั่วคราว";
    els.btnToggleBooking.textContent = isOpen ? "⏸️ กดเพื่อปิดรับจอง" : "▶️ กดเพื่อเปิดรับจอง";
    els.btnToggleBooking.className = `btn-toggle-system ${isOpen ? "turn-off" : "turn-on"}`;

    els.roundTitleInput.value = round.title || "";
    els.roundDateInput.value = round.event_date || "";
  }

  function renderZoneStats() {
    const zones = state.serverData?.zones;
    if (!zones) return;
    els.zoneStats.innerHTML = Object.values(zones)
      .map(
        (z) => `
      <div class="zstat ${z.id}">
        <div class="zstat-name">${escapeHtml(z.name)}</div>
        <div class="zstat-num">${z.isFull ? "เต็มแล้ว!" : `ว่าง ${z.available}/${z.capacity}`}</div>
      </div>
    `
      )
      .join("");
  }

  function renderVendorSection() {
    const data = state.serverData;
    if (!data) return;

    const realVendors = data.vendors.filter((v) => !v.phone.startsWith("099"));
    const bookingByVendor = Object.fromEntries(data.bookings.map((b) => [b.vendor_id, b]));

    const counts = {
      all: realVendors.length,
      pending: realVendors.filter((v) => v.status === "pending").length,
      approved: realVendors.filter((v) => v.status === "approved").length,
      rejected: realVendors.filter((v) => v.status === "rejected").length,
    };

    const tabs = [
      { id: "all", label: `ทั้งหมด (${counts.all})` },
      { id: "pending", label: `⏳ รออนุมัติ (${counts.pending})` },
      { id: "approved", label: `✅ อนุมัติแล้ว (${counts.approved})` },
      { id: "rejected", label: `❌ ไม่อนุมัติ (${counts.rejected})` },
    ];

    els.vendorFilterTabs.innerHTML = "";
    tabs.forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `filter-tab ${state.filterStatus === t.id ? "active" : ""}`;
      btn.textContent = t.label;
      btn.addEventListener("click", () => {
        state.filterStatus = t.id;
        renderVendorSection();
      });
      els.vendorFilterTabs.appendChild(btn);
    });

    const query = state.searchText.trim().toLowerCase();
    const order = { pending: 0, approved: 1, rejected: 2 };
    const filtered = realVendors
      .filter((v) => (state.filterStatus === "all" ? true : v.status === state.filterStatus))
      .filter((v) => {
        if (!query) return true;
        return (
          v.shop_name.toLowerCase().includes(query) ||
          v.owner_name.toLowerCase().includes(query) ||
          v.phone.includes(query) ||
          v.product_detail.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || b.id - a.id);

    els.vendorList.innerHTML = "";
    if (filtered.length === 0) {
      els.vendorList.innerHTML = `<p class="sub">ไม่พบร้านค้าในเงื่อนไขนี้</p>`;
      return;
    }

    const statusMap = {
      pending: { label: "⏳ รออนุมัติ", cls: "pending" },
      approved: { label: "✅ อนุมัติแล้ว", cls: "approved" },
      rejected: { label: "❌ ไม่อนุมัติ", cls: "rejected" },
    };

    filtered.forEach((v) => {
      const booking = bookingByVendor[v.id];
      const st = statusMap[v.status] || statusMap.pending;
      const catOptions = Object.values(data.categories)
        .map((c) => `<option value="${c.id}" ${c.id === v.category ? "selected" : ""}>${escapeHtml(c.shortLabel)}</option>`)
        .join("");

      const row = document.createElement("div");
      row.className = `vendor-row is-${v.status}`;
      row.innerHTML = `
        <div class="vendor-left">
          ${v.stove_image ? `<img class="stove-thumb" src="${v.stove_image}" data-detail-id="${v.id}" alt="รูปเตา" title="กดดูรายละเอียดและขยายรูป" />` : ""}
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>${escapeHtml(v.shop_name)}</strong>
              <span class="status-pill ${st.cls}">${st.label}</span>
              ${booking ? `<span class="status-pill approved">จองล็อค ${escapeHtml(booking.stall_id)}</span>` : ""}
            </div>
            <div style="font-size:0.92rem;color:#334155;">
              เจ้าของ: ${escapeHtml(v.owner_name)} • โทร: ${escapeHtml(v.phone)}
            </div>
            <div style="font-size:0.92rem;color:#475569;">
              สินค้า: ${escapeHtml(v.product_detail)}
              ${v.stove_image ? ` • <span style="color:#dc2626;font-weight:700;">📷 มีรูปเตาแนบ</span>` : ""}
            </div>
          </div>
        </div>
        <div class="vendor-actions">
          <button class="btn-sm detail" data-detail-id="${v.id}" type="button">ดูข้อมูล</button>
          <select class="cat-select" data-vid="${v.id}" aria-label="เปลี่ยนโซน">${catOptions}</select>
          ${
            v.status !== "approved"
              ? `<button class="btn-sm approve" data-approve="${v.id}" type="button">✅ อนุมัติ</button>`
              : ""
          }
          ${
            v.status !== "rejected"
              ? `<button class="btn-sm reject" data-reject="${v.id}" type="button">❌ ไม่อนุมัติ</button>`
              : ""
          }
        </div>
      `;
      els.vendorList.appendChild(row);
    });

    els.vendorList.querySelectorAll("[data-detail-id]").forEach((el) => {
      el.addEventListener("click", () => {
        const vid = Number(el.getAttribute("data-detail-id"));
        const v = data.vendors.find((item) => item.id === vid);
        if (v) openVendorModal(v);
      });
    });

    els.vendorList.querySelectorAll("[data-approve]").forEach((btn) => {
      btn.addEventListener("click", () => updateVendor(Number(btn.getAttribute("data-approve")), "approved"));
    });

    els.vendorList.querySelectorAll("[data-reject]").forEach((btn) => {
      btn.addEventListener("click", () => updateVendor(Number(btn.getAttribute("data-reject")), "rejected"));
    });

    els.vendorList.querySelectorAll(".cat-select").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const vid = Number(sel.getAttribute("data-vid"));
        const res = await api(`/api/staff/vendors/${vid}/update`, {
          method: "POST",
          body: JSON.stringify({ category: sel.value }),
        });
        state.serverData = res.state;
        renderAll();
        showToast("เปลี่ยนโซนให้ร้านค้าแล้ว", "success");
      });
    });
  }

  async function updateVendor(vendorId, status) {
    const sel = els.vendorList.querySelector(`select[data-vid="${vendorId}"]`);
    const category = sel ? sel.value : undefined;
    const res = await api(`/api/staff/vendors/${vendorId}/update`, {
      method: "POST",
      body: JSON.stringify({ status, category }),
    });
    state.serverData = res.state;
    renderAll();
    showToast(status === "approved" ? "อนุมัติร้านค้าสำเร็จ!" : "ปฏิเสธร้านค้าแล้ว", status === "approved" ? "success" : "info");
  }

  function openVendorModal(vendor) {
    const data = state.serverData;
    const cat = data.categories[vendor.category];
    const booking = data.bookings.find((b) => b.vendor_id === vendor.id);

    els.modalTitle.textContent = vendor.shop_name;
    els.modalBody.innerHTML = `
      <div style="display:grid;gap:8px;">
        <div><strong>เจ้าของร้าน:</strong> ${escapeHtml(vendor.owner_name)}</div>
        <div><strong>เบอร์โทรศัพท์:</strong> ${escapeHtml(vendor.phone)}</div>
        <div><strong>สินค้าที่ขาย:</strong> ${escapeHtml(vendor.product_detail)}</div>
        <div><strong>ประเภท/โซน:</strong> ${escapeHtml(cat.label)}</div>
        <div><strong>สถานะ:</strong> ${escapeHtml(vendor.status)} ${booking ? `(จองล็อค ${escapeHtml(booking.stall_id)})` : ""}</div>
        <div><strong>วันที่สมัคร:</strong> ${escapeHtml(vendor.created_at)}</div>
        ${
          vendor.stove_image
            ? `<div style="margin-top:8px;"><strong>หลักฐานรูปถ่ายเตา:</strong><br/><img src="${vendor.stove_image}" alt="รูปเตา" style="width:100%;max-height:320px;object-fit:contain;border-radius:12px;border:2px solid #dc2626;margin-top:6px;background:#fff;" /></div>`
            : `<div style="color:#64748b;">ไม่มีรูปถ่ายเตาแนบ</div>`
        }
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
          ${vendor.status !== "approved" ? `<button id="modal-approve" class="btn-sm approve" type="button">✅ อนุมัติร้านนี้</button>` : ""}
          ${vendor.status !== "rejected" ? `<button id="modal-reject" class="btn-sm reject" type="button">❌ ไม่อนุมัติ</button>` : ""}
          ${vendor.status !== "pending" ? `<button id="modal-pending" class="btn-sm neutral" type="button">⏳ ตั้งเป็นรออนุมัติ</button>` : ""}
        </div>
      </div>
    `;
    els.modal.classList.remove("hidden");

    document.getElementById("modal-approve")?.addEventListener("click", async () => {
      await updateVendor(vendor.id, "approved");
      closeModal();
    });
    document.getElementById("modal-reject")?.addEventListener("click", async () => {
      await updateVendor(vendor.id, "rejected");
      closeModal();
    });
    document.getElementById("modal-pending")?.addEventListener("click", async () => {
      await updateVendor(vendor.id, "pending");
      closeModal();
    });
  }

  function closeModal() {
    els.modal.classList.add("hidden");
  }

  function renderAssistAndBookings() {
    const data = state.serverData;
    if (!data) return;

    const bookedIds = new Set(data.bookings.map((b) => b.vendor_id));
    const eligible = data.vendors.filter((v) => v.status === "approved" && !bookedIds.has(v.id));

    els.assistVendorSelect.innerHTML = eligible.length
      ? eligible
          .map((v) => `<option value="${v.id}">${escapeHtml(v.shop_name)} (${escapeHtml(data.categories[v.category].shortLabel)})</option>`)
          .join("")
      : `<option value="">ไม่มีร้านที่รอจอง</option>`;

    const freeStalls = data.stalls.filter((s) => !s.booking);
    els.assistStallSelect.innerHTML = freeStalls.length
      ? freeStalls.map((s) => `<option value="${s.id}">ล็อค ${s.code} — ${escapeHtml(data.zones[s.zone].name)}</option>`).join("")
      : `<option value="">เต็มหมดแล้ว</option>`;

    els.bookingList.innerHTML = "";
    if (data.bookings.length === 0) {
      els.bookingList.innerHTML = `<p class="sub">ยังไม่มีรายการจองในรอบนี้</p>`;
      return;
    }

    data.bookings.forEach((b) => {
      const row = document.createElement("div");
      row.className = "vendor-row";
      row.innerHTML = `
        <div>
          <strong>ล็อค ${escapeHtml(b.stall_id)}</strong> • ${escapeHtml(b.shop_name)} (${escapeHtml(b.phone)})<br/>
          <small>${escapeHtml(b.product_detail)} • ${b.booked_by === "staff" ? "สตาฟจองให้" : "แม่ค้าจองเอง"}</small>
        </div>
        <div class="vendor-actions">
          <button class="btn-sm ${b.checked_in ? "approve" : "neutral"}" data-checkin="${b.id}" data-next="${b.checked_in ? 0 : 1}" type="button">
            ${b.checked_in ? "✅ มาตั้งร้านแล้ว" : "เช็กอินหน้างาน"}
          </button>
          <button class="btn-sm cancel" data-cancel="${b.id}" type="button">ยกเลิกจอง</button>
        </div>
      `;
      els.bookingList.appendChild(row);
    });

    els.bookingList.querySelectorAll("[data-checkin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await api(`/api/staff/bookings/${btn.getAttribute("data-checkin")}/checkin`, {
          method: "POST",
          body: JSON.stringify({ checkedIn: btn.getAttribute("data-next") === "1" }),
        });
        state.serverData = res.state;
        renderAll();
      });
    });

    els.bookingList.querySelectorAll("[data-cancel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await api(`/api/bookings/${btn.getAttribute("data-cancel")}`, { method: "DELETE" });
        state.serverData = res.state;
        renderAll();
        showToast("ยกเลิกรายการจองแล้ว", "info");
      });
    });
  }

  function renderAll() {
    renderSystemControl();
    renderZoneStats();
    renderVendorSection();
    renderAssistAndBookings();
  }

  async function loadDashboard() {
    state.serverData = await api("/api/state");
    els.loginScreen.classList.add("hidden");
    els.dashboard.classList.remove("hidden");
    renderAll();
  }

  // Event Listeners
  els.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/staff/auth", {
        method: "POST",
        body: JSON.stringify({ pin: els.pinInput.value }),
      });
      sessionStorage.setItem(SESSION_KEY, "1");
      await loadDashboard();
      showToast("เข้าสู่ระบบหลังบ้านสำเร็จ", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  els.btnLogout.addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_KEY);
    els.dashboard.classList.add("hidden");
    els.loginScreen.classList.remove("hidden");
  });

  els.btnToggleBooking.addEventListener("click", async () => {
    const nextOpen = !state.serverData.round.is_open;
    const res = await api("/api/staff/round", {
      method: "POST",
      body: JSON.stringify({ isOpen: nextOpen }),
    });
    state.serverData = res.state;
    renderAll();
    showToast(nextOpen ? "เปิดระบบรับจองล็อคแล้ว" : "ปิดระบบรับจองล็อคแล้ว", nextOpen ? "success" : "info");
  });

  els.roundSettingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await api("/api/staff/round", {
      method: "POST",
      body: JSON.stringify({
        isOpen: Boolean(state.serverData.round.is_open),
        title: els.roundTitleInput.value,
        eventDate: els.roundDateInput.value,
      }),
    });
    state.serverData = res.state;
    renderAll();
    showToast("บันทึกข้อมูลรอบตลาดแล้ว", "success");
  });

  els.vendorSearch.addEventListener("input", () => {
    state.searchText = els.vendorSearch.value;
    renderVendorSection();
  });

  els.assistForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const vendorId = Number(els.assistVendorSelect.value);
    const stallId = els.assistStallSelect.value;
    if (!vendorId || !stallId) return;
    try {
      const res = await api("/api/staff/bookings/assist", {
        method: "POST",
        body: JSON.stringify({ vendorId, stallId }),
      });
      state.serverData = res.state;
      renderAll();
      showToast(`จองล็อค ${stallId} แทนร้านค้าแล้ว!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  els.btnFillPink.addEventListener("click", async () => {
    const res = await api("/api/demo/fill-zone", { method: "POST", body: JSON.stringify({ zone: "pink" }) });
    state.serverData = res.state;
    renderAll();
    showToast("จำลองโซนชมพูเต็มแล้ว", "success");
  });

  els.btnFillOrange.addEventListener("click", async () => {
    const res = await api("/api/demo/fill-zone", { method: "POST", body: JSON.stringify({ zone: "orange" }) });
    state.serverData = res.state;
    renderAll();
    showToast("จำลองโซนส้มอ่อนเต็มแล้ว", "success");
  });

  els.btnResetAll.addEventListener("click", async () => {
    const res = await api("/api/demo/reset", { method: "POST" });
    state.serverData = res.state;
    renderAll();
    showToast("รีเซ็ตข้อมูลเริ่มต้นแล้ว", "info");
  });

  els.modalClose.addEventListener("click", closeModal);
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) closeModal();
  });

  if (sessionStorage.getItem(SESSION_KEY) === "1") {
    loadDashboard().catch((err) => showToast(err.message, "error"));
  }
})();
