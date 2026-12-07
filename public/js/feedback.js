// เลือกกลุ่มใน pop-up เขียนฟีดแบ็ก
const groupSelect = document.getElementById("group-select");

if (groupSelect) {
  groupSelect.addEventListener("change", function () {
    document.querySelectorAll("fieldset[data-group]").forEach(function (fieldset) {
      const isSelected = fieldset.dataset.group === groupSelect.value;
      fieldset.hidden = !isSelected;
      fieldset.disabled = !isSelected;
    });
  });
}
