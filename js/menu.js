// Phone menu: one button opens and closes the list of links.
(function () {
  var button = document.querySelector(".menu");
  var sheet = document.getElementById("sheet");
  if (!button || !sheet) return;

  function set(open) {
    button.setAttribute("aria-expanded", String(open));
    sheet.hidden = !open;
  }

  button.addEventListener("click", function () {
    set(button.getAttribute("aria-expanded") !== "true");
  });

  sheet.addEventListener("click", function (e) {
    if (e.target.closest("a")) set(false);
  });

  document.addEventListener("click", function (e) {
    if (button.getAttribute("aria-expanded") === "true" && !e.target.closest(".menu, .sheet")) set(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
      set(false);
      button.focus();
    }
  });

  // The picture switch (pool page): add ?sharp to the address to see the crisper plate.
  var plate = document.querySelector(".plate");
  if (plate && /pool\.webp(\?|$)/.test(plate.getAttribute("src")) && /[?&]sharp\b/.test(location.search)) {
    plate.src = plate.getAttribute("src").replace(/\.webp(?=\?|$)/, "-sharp.webp");
  }
})();
