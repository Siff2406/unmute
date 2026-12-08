//ป้อบอัพ
document.querySelectorAll("[data-open-modal]").forEach(function (button) {
  button.addEventListener("click", function () {
    document.getElementById(button.dataset.openModal).showModal();
  });
});

document.querySelectorAll("[data-close-modal]").forEach(function (button) {
  button.addEventListener("click", function () {
    button.closest("dialog").close();
  });
});

const initial = document.querySelector("[data-initial-modal]");
if (initial && initial.dataset.initialModal) {
  document.getElementById(initial.dataset.initialModal).showModal();
}
