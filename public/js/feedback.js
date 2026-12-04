// เปลี่ยนกลุ่มใน pop-up → แสดงรายชื่อเพื่อนของกลุ่มนั้น ซ่อนกลุ่มอื่น
// fieldset ที่ disabled จะไม่ถูกส่งไปกับฟอร์ม จึงส่งไปแค่เพื่อนในกลุ่มที่เลือก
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
