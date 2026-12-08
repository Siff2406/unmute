//เมนูโปรไฟล์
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

//แฮมเบอร์เกอร์
const menuButton = document.querySelector(".menu-toggle");
const siteMenu = document.getElementById("site-menu");

if (menuButton && siteMenu) {
  function setMenu(open) {
    siteMenu.classList.toggle("open", open);
    menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    menuButton.setAttribute("aria-label", open ? "ปิดเมนู" : "เปิดเมนู");
    document.documentElement.classList.toggle("menu-open", open);
  }

  menuButton.addEventListener("click", function () {
    setMenu(!siteMenu.classList.contains("open"));
  });

  document.addEventListener("click", function (event) {
    if (!siteMenu.contains(event.target) && !menuButton.contains(event.target)) {
      setMenu(false);
    }
  });

  siteMenu.addEventListener("click", function (event) {
    if (event.target.closest("a")) {
      setMenu(false);
    }
  });

  function closeIfFocusLeaves(event) {
    const next = event.relatedTarget;
    if (next && !siteMenu.contains(next) && next !== menuButton) {
      setMenu(false);
    }
  }
  siteMenu.addEventListener("focusout", closeIfFocusLeaves);
  menuButton.addEventListener("focusout", closeIfFocusLeaves);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && siteMenu.classList.contains("open")) {
      setMenu(false);
      menuButton.focus();
    }
  });

  window.matchMedia("(max-width: 960px)").addEventListener("change", function () {
    setMenu(false);
  });
}
