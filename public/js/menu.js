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

// ฟอร์มที่มี data-confirm="ข้อความ" → ถามยืนยันก่อนส่ง (เช่น ปุ่มลบบันทึก)
document.querySelectorAll("form[data-confirm]").forEach(function (form) {
  form.addEventListener("submit", function (event) {
    if (!confirm(form.dataset.confirm)) {
      event.preventDefault();
    }
  });
});
