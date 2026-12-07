// ปุ่มแสดง/ซ่อนรหัสผ่าน
document.querySelectorAll('input[type="password"]').forEach(function (input) {
  const wrap = document.createElement("span");
  wrap.className = "password-wrap";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "password-toggle";
  button.textContent = "แสดง";
  button.setAttribute("aria-label", "แสดงรหัสผ่าน");
  wrap.appendChild(button);

  button.addEventListener("click", function () {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.textContent = show ? "ซ่อน" : "แสดง";
    button.setAttribute("aria-label", show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน");
  });
});
