// ใช้ร่วมกันทุกหน้าที่มี pop-up (<dialog>)

// ปุ่มที่มี data-open-modal="ชื่อ pop-up" → กดแล้วเปิด pop-up นั้น
document.querySelectorAll("[data-open-modal]").forEach(function (button) {
  button.addEventListener("click", function () {
    document.getElementById(button.dataset.openModal).showModal();
  });
});

// ปุ่มที่มี data-close-modal → กดแล้วปิด pop-up ที่ปุ่มนั้นอยู่ข้างใน
document.querySelectorAll("[data-close-modal]").forEach(function (button) {
  button.addEventListener("click", function () {
    button.closest("dialog").close();
  });
});

// ถ้าเซิร์ฟเวอร์บอกให้เปิด pop-up ไหนค้างไว้ (เช่น กรอกผิด) ให้เปิดทันทีที่โหลดหน้า
const initial = document.querySelector("[data-initial-modal]");
if (initial && initial.dataset.initialModal) {
  document.getElementById(initial.dataset.initialModal).showModal();
}
