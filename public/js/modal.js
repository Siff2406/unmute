// เปิด pop-up
document.querySelectorAll("[data-open-modal]").forEach(function (button) {
  button.addEventListener("click", function () {
    document.getElementById(button.dataset.openModal).showModal();
  });
});

// ปิด pop-up
document.querySelectorAll("[data-close-modal]").forEach(function (button) {
  button.addEventListener("click", function () {
    button.closest("dialog").close();
  });
});

// เปิด pop-up ตอนโหลดหน้า
const initial = document.querySelector("[data-initial-modal]");
if (initial && initial.dataset.initialModal) {
  document.getElementById(initial.dataset.initialModal).showModal();
}
