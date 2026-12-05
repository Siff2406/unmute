// เมนูโปรไฟล์ (<details>) เปิด/ปิดได้เองอยู่แล้ว
// ไฟล์นี้แค่เพิ่ม: คลิกที่อื่นบนหน้า หรือกด Esc แล้วให้เมนูปิด
const profileMenu = document.querySelector(".profile-menu");

if (profileMenu) {
  document.addEventListener("click", function (event) {
    if (!profileMenu.contains(event.target)) {
      profileMenu.open = false;
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      profileMenu.open = false;
    }
  });
}

// ============================================================
// เมนูแฮมเบอร์เกอร์ (☰) — ใช้เฉพาะจอกว้างไม่เกิน 960px
// JS แค่สลับ class "open" กับ aria-expanded ส่วนหน้าตาและ animation อยู่ใน style.css
// ============================================================
const menuButton = document.querySelector(".menu-toggle");
const siteMenu = document.getElementById("site-menu");

if (menuButton && siteMenu) {
  function setMenu(open) {
    siteMenu.classList.toggle("open", open);
    menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    menuButton.setAttribute("aria-label", open ? "ปิดเมนู" : "เปิดเมนู");
    // ล็อกไม่ให้หน้าเว็บด้านหลังเลื่อนตอนแผงเปิด
    document.body.classList.toggle("menu-open", open);
  }

  // กดปุ่ม ☰ → สลับเปิด/ปิด
  menuButton.addEventListener("click", function () {
    setMenu(!siteMenu.classList.contains("open"));
  });

  // กดที่อื่นบนหน้า เช่นพื้นหลังมืด (ไม่ใช่ในเมนูหรือปุ่ม) → ปิด
  document.addEventListener("click", function (event) {
    if (!siteMenu.contains(event.target) && !menuButton.contains(event.target)) {
      setMenu(false);
    }
  });

  // กดลิงก์ในเมนู (เช่น "วิธีใช้งาน" ที่เลื่อนลงในหน้าเดิม) → ปิดเมนูด้วย
  siteMenu.addEventListener("click", function (event) {
    if (event.target.closest("a")) {
      setMenu(false);
    }
  });

  // กด Tab / Shift+Tab ออกจากเมนูและปุ่ม ☰ ไปส่วนอื่นของหน้า → ปิด ไม่ให้แผงค้างบังเนื้อหา
  // (relatedTarget = ตัวที่กำลังจะได้ focus ต่อ, ถ้ายังอยู่ในเมนูหรือที่ปุ่ม ☰ ไม่ต้องปิด)
  function closeIfFocusLeaves(event) {
    const next = event.relatedTarget;
    if (next && !siteMenu.contains(next) && next !== menuButton) {
      setMenu(false);
    }
  }
  siteMenu.addEventListener("focusout", closeIfFocusLeaves);
  menuButton.addEventListener("focusout", closeIfFocusLeaves);

  // กด Esc → ปิด แล้วย้าย focus กลับไปที่ปุ่ม (คนใช้คีย์บอร์ดจะได้ไม่หลง)
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && siteMenu.classList.contains("open")) {
      setMenu(false);
      menuButton.focus();
    }
  });

  // ขยาย/ย่อจอข้ามเส้น 960px → ปิดเมนู ไม่ให้ค้างสถานะเปิดไว้ (ตัวเลขต้องตรงกับใน style.css)
  window.matchMedia("(max-width: 960px)").addEventListener("change", function () {
    setMenu(false);
  });
}

// ฟอร์มที่มี data-confirm="ข้อความ" → ถามยืนยันก่อนส่ง (เช่น ปุ่มลบบันทึก)
document.querySelectorAll("form[data-confirm]").forEach(function (form) {
  form.addEventListener("submit", function (event) {
    if (!confirm(form.dataset.confirm)) {
      event.preventDefault();
    }
  });
});
