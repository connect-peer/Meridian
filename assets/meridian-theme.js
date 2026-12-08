(function () {
  "use strict";

  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  var meta = document.querySelector('meta[name="theme-color"]');
  var validChoices = ["system", "light", "dark"];

  function readChoice() {
    var value = "system";
    try { value = localStorage.getItem("meridian-theme") || "system"; } catch (_) {}
    return validChoices.indexOf(value) >= 0 ? value : "system";
  }

  function applyTheme(choice) {
    if (validChoices.indexOf(choice) < 0) choice = "system";
    var resolved = choice === "system" ? (media && media.matches ? "dark" : "light") : choice;
    root.dataset.themePreference = choice;
    root.dataset.theme = resolved;
    if (meta) meta.setAttribute("content", resolved === "dark" ? "#0B0B0C" : "#F4F2EA");
    document.dispatchEvent(new CustomEvent("meridian-themechange", { detail: { theme: resolved, preference: choice } }));
    document.querySelectorAll("[data-theme-choice]").forEach(function (input) {
      input.checked = input.value === choice;
    });
  }

  applyTheme(readChoice());
  document.addEventListener("change", function (event) {
    var input = event.target.closest && event.target.closest("[data-theme-choice]");
    if (!input) return;
    try { localStorage.setItem("meridian-theme", input.value); } catch (_) {}
    applyTheme(input.value);
  });
  if (media) {
    var onSystemChange = function () {
      if (readChoice() === "system") applyTheme("system");
    };
    if (media.addEventListener) media.addEventListener("change", onSystemChange);
    else if (media.addListener) media.addListener(onSystemChange);
  }
  window.addEventListener("storage", function (event) {
    if (event.key === "meridian-theme") applyTheme(readChoice());
  });
})();
