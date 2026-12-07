// ตัวนับตัวอักษร
document.querySelectorAll("textarea[maxlength]").forEach(function (box) {
  const counter = document.createElement("small");
  counter.className = "char-count";
  box.after(counter);

  function update() {
    counter.textContent = box.value.length + "/" + box.maxLength + " ตัวอักษร";
  }
  box.addEventListener("input", update);
  update();
});
