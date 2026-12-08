/* Load the scroll motion tools after first paint; keep slow-data and reduced-motion users light. */
(function () {
  "use strict";
  var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  var lowData = connection && (connection.saveData || /^(slow-)?2g$/.test(connection.effectiveType || ""));
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (lowData || reduced) return;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function loadScrollExperience() {
    loadScript("https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js")
      .then(function () { return loadScript("https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/ScrollTrigger.min.js"); })
      .then(function () {
        var story = document.createElement("script");
        story.src = "assets/meridian-scroll-story.js?v=20261208-live-scroll-progress";
        document.body.appendChild(story);
      })
      .catch(function () { document.documentElement.classList.add("scroll-motion-fallback"); });

    loadScript("https://unpkg.com/react@18.3.1/umd/react.production.min.js")
      .then(function () { return loadScript("https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"); })
      .then(function () { if (window.MeridianMountScrollExperience) window.MeridianMountScrollExperience(); })
      .catch(function () { /* GSAP scroll scenes continue without the optional React compass. */ });
  }

  if ("requestIdleCallback" in window) window.requestIdleCallback(loadScrollExperience, { timeout: 1800 });
  else window.setTimeout(loadScrollExperience, 650);
})();
