// The email address is not in the page. It arrives scrambled on the button
// (see tools/pages/shared.mjs) and is put together here, only when a visitor
// presses it. Programs that collect addresses from pages find nothing to take.
(function () {
  var buttons = document.querySelectorAll(".reveal");
  if (!buttons.length) return;

  function address(code) {
    var s = atob(code), out = "";
    for (var i = s.length - 1; i >= 0; i--) out += String.fromCharCode(s.charCodeAt(i) - 3);
    return out;
  }

  Array.prototype.forEach.call(buttons, function (button) {
    button.addEventListener("click", function () {
      var a = address(button.getAttribute("data-k"));
      var box = button.parentNode;

      var link = document.createElement("a");
      link.className = "mail";
      link.href = "mailto:" + a;
      link.textContent = a;

      var copy = document.createElement("button");
      copy.type = "button";
      copy.className = "copy";
      copy.textContent = "Copy";
      copy.setAttribute("aria-live", "polite");
      copy.addEventListener("click", function () {
        function done() {
          copy.textContent = "Copied";
          setTimeout(function () { copy.textContent = "Copy"; }, 1800);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(a).then(done, function () {});
        }
      });

      var row = document.createElement("p");
      row.className = "shown";
      row.appendChild(link);
      if (navigator.clipboard && navigator.clipboard.writeText) row.appendChild(copy);

      box.replaceChild(row, button);
      box.classList.add("is-shown");
      link.focus();
    });
  });
})();
