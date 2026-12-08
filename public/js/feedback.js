// เลือกกลุ่มใน pop up เขียนฟีดแบ็ก
const groupSelect = document.getElementById("group-select");
const sendForm = document.getElementById("send-form");

if (groupSelect) {
  groupSelect.addEventListener("change", function () {
    document.querySelectorAll("fieldset[data-group]").forEach(function (fieldset) {
      const isSelected = fieldset.dataset.group === groupSelect.value;
      fieldset.hidden = !isSelected;
      fieldset.disabled = !isSelected;
    });
  });
}

// กลุ่มที่ยังไม่มีเพื่อน ห้ามส่ง
if (sendForm) {
  sendForm.querySelector('button[type="submit"]').addEventListener("click", function (event) {
    const fieldset = sendForm.querySelector(`fieldset[data-group="${groupSelect.value}"]`);
    const note = fieldset.querySelector(".no-members");
    if (note) {
      event.preventDefault();
      note.classList.add("errors");
      note.scrollIntoView({ block: "center" });
    }
  });
}
