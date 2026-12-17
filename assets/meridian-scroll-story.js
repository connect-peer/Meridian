/* Scroll-led stories across Meridian routes. Native wheel/touch scrolling stays in control. */
(function () {
  "use strict";
  var gsap = window.gsap;
  var ScrollTrigger = window.ScrollTrigger;
  if (!gsap || !ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  var progressRoot = document.getElementById("meridianScrollExperience");
  var routeContext = null;
  var activeRoute = "";
  var refreshTimer = 0;
  var routeNames = {
    welcome: "Your journey",
    home: "Find a Mentor",
    profile: "Mentor journey",
    feed: "Learning feed",
    doubts: "Doubts",
    sessions: "Bearings calls",
    dashboard: "Mentor dashboard",
    me: "My page",
    settings: "Settings",
    pricing: "Pricing"
  };

  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail: detail }));
  }

  function ScrollCompass() {
    var _React = window.React;
    var initialPage = Array.prototype.slice.call(document.querySelectorAll("[data-v]"))
      .filter(function (element) { return !element.hidden; })[0];
    var initialRoute = initialPage ? initialPage.dataset.v.split(" ")[0] : "welcome";
    var statePair = _React.useState({ progress: 0, label: "Your journey", index: 1, count: 1, visible: false, scrollable: false, route: initialRoute });
    var state = statePair[0], setState = statePair[1];
    _React.useEffect(function () {
      var hideTimer = 0;
      var frame = 0;
      var sizeObserver = null;
      function updateProgress() {
        frame = 0;
        var documentHeight = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
        var maxScroll = Math.max(0, documentHeight - window.innerHeight);
        var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
        var info = { progress: maxScroll > 100 ? Math.max(0, Math.min(100, Math.round(scrollTop / maxScroll * 100))) : 0, scrollable: maxScroll > 100 };
        setState(function (current) {
          return Object.assign({}, current, { progress: info.progress || 0, scrollable: Boolean(info.scrollable), visible: current.visible || (info.progress || 0) > 2 });
        });
        if (info.progress > 2) {
          window.clearTimeout(hideTimer);
          hideTimer = window.setTimeout(function () { setState(function (current) { return Object.assign({}, current, { visible: false }); }); }, 1250);
        }
      }
      function queueProgress() {
        if (!frame) frame = window.requestAnimationFrame(updateProgress);
      }
      function onChapter(event) {
        var info = event.detail || {};
        setState(function (current) { return Object.assign({}, current, { label: info.label || current.label, index: info.index || 1, count: info.count || 1 }); });
      }
      function onRoute(event) {
        var route = event.detail && event.detail.route;
        setState(function (current) { return Object.assign({}, current, { route: route, label: routeNames[route] || "Your next step", index: 1, count: 1, visible: false }); });
        queueProgress();
      }
      window.addEventListener("scroll", queueProgress, { passive: true });
      window.addEventListener("resize", queueProgress, { passive: true });
      document.addEventListener("meridian:scroll-chapter", onChapter);
      document.addEventListener("meridian:view-change", onRoute);
      if ("ResizeObserver" in window) {
        sizeObserver = new ResizeObserver(queueProgress);
        if (document.body) sizeObserver.observe(document.body);
        var appMain = document.getElementById("top");
        if (appMain) sizeObserver.observe(appMain);
      }
      queueProgress();
      return function () {
        if (frame) window.cancelAnimationFrame(frame);
        if (sizeObserver) sizeObserver.disconnect();
        window.clearTimeout(hideTimer);
        window.removeEventListener("scroll", queueProgress);
        window.removeEventListener("resize", queueProgress);
        document.removeEventListener("meridian:scroll-chapter", onChapter);
        document.removeEventListener("meridian:view-change", onRoute);
      };
    }, []);

    return _React.createElement(_React.Fragment, null,
      _React.createElement("div", {
        className: "meridian-scroll-progress" + (state.scrollable ? " is-scrollable" : ""),
        role: "progressbar", "aria-label": "Page reading progress", "aria-valuemin": 0, "aria-valuemax": 100,
        "aria-valuenow": state.progress, "aria-valuetext": state.progress + "% through " + state.label
      }, _React.createElement("span", { style: { transform: "scaleX(" + state.progress / 100 + ")" } })),
      state.route === "welcome" ? _React.createElement("aside", {
        className: "meridian-scroll-compass" + (state.visible && state.count > 1 ? " is-visible" : ""),
        "aria-hidden": "true"
      }, _React.createElement("span", null, "YOUR NEXT BEARING"),
      _React.createElement("b", null, state.label),
      _React.createElement("small", null, String(state.index).padStart(2, "0") + " / " + String(state.count).padStart(2, "0")) : null);
  }

  var reactRoot = null;
  function mountReactCompass() {
    if (!reactRoot && progressRoot && window.React && window.ReactDOM && window.ReactDOM.createRoot) {
      reactRoot = window.ReactDOM.createRoot(progressRoot);
      reactRoot.render(window.React.createElement(ScrollCompass));
    }
  }
  window.MeridianMountScrollExperience = mountReactCompass;
  mountReactCompass();

  function activePage(route) {
    var pages = document.querySelectorAll("[data-v]");
    for (var i = 0; i < pages.length; i++) {
      if (!pages[i].hidden && pages[i].dataset.v.split(" ").indexOf(route) >= 0) return pages[i];
    }
    return null;
  }

  function visibleTargets(page, selector) {
    if (!page) return [];
    return Array.prototype.slice.call(page.querySelectorAll(selector)).filter(function (element) {
      return !element.closest("[hidden]") && element.getClientRects().length > 0;
    });
  }

  function labelFor(element, route, index) {
    var explicit = element.dataset.storyLabel;
    var heading = element.querySelector("h1,h2,h3,b,[data-current-title]");
    var text = (explicit || (heading && heading.textContent) || routeNames[route] || "Your next step").replace(/\s+/g, " ").trim();
    return text.length > 46 ? text.slice(0, 43) + "…" : (text || ("Step " + (index + 1)));
  }

  var targetsByRoute = {
    welcome: ".public-feature,.public-final-cta",
    home: ".featured-mentor-spotlight:not([hidden]),.meridian-matches:not([hidden]),.mentor-orbit-toggle,.grid .card",
    profile: ".profile-head,[data-journey-stage]",
    feed: ".social-feed-title,.social-post,.social-side-card",
    doubts: ".doubt-page-title,.doubt-story-question,.doubt-story-answers",
    sessions: ".social-feed-title,.session-list-panel,.session-row",
    dashboard: ".wrap > h2,.wrap > .box,.session-row",
    me: ".wrap > h2,.wrap > .box,.social-post",
    settings: ".wrap > h2,.wrap > .box",
    pricing: ".wrap > h2,.wrap > .box"
  };
  var chaptersByRoute = {
    welcome: ".public-feature,.public-final-cta",
    home: ".featured-mentor-spotlight:not([hidden]),.meridian-matches:not([hidden]),.mentor-orbit-toggle,.grid .card",
    profile: ".profile-head,[data-journey-stage]",
    feed: ".social-feed-title,.social-post",
    doubts: ".doubt-page-title,.doubt-story-question,.doubt-story-answers",
    sessions: ".social-feed-title,.session-list-panel,.session-row",
    dashboard: ".wrap > h2,.wrap > .box,.session-row",
    me: ".wrap > h2,.wrap > .box",
    settings: ".wrap > h2,.wrap > .box",
    pricing: ".wrap > h2,.wrap > .box"
  };

  function setupRoute(route) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (routeContext) routeContext.revert();
    activeRoute = route;
    var page = activePage(route);
    if (!page) return;
    var motionTargets = visibleTargets(page, targetsByRoute[route] || ".box,.card,.session-row");
    var chapters = visibleTargets(page, chaptersByRoute[route] || targetsByRoute[route] || ".box,.card");
    emit("meridian:scroll-chapter", { label: routeNames[route] || "Your next step", index: 1, count: Math.max(1, chapters.length) });
    motionTargets.forEach(function (element) {
      element.dataset.gsapScrollStory = "1";
      element.classList.remove("motion-target", "motion-in", "motion-word");
    });

    routeContext = gsap.context(function () {
      motionTargets.forEach(function (element) {
        var travel = window.matchMedia("(max-width: 640px)").matches ? 16 : 27;
        var trigger = { trigger: element, start: "top 93%", end: "top 65%", scrub: 0.68, invalidateOnRefresh: true };
        var cardBody = element.matches(".card") && element.querySelector(".body");
        if (cardBody) {
          var cardTimeline = gsap.timeline({ scrollTrigger: trigger });
          cardTimeline.fromTo(element, { autoAlpha: 0 }, { autoAlpha: 1, duration: 1, ease: "none" }, 0);
          cardTimeline.fromTo(cardBody, { y: travel }, { y: 0, duration: 1, ease: "none" }, 0);
        } else {
          gsap.fromTo(element, { autoAlpha: 0, y: travel }, { autoAlpha: 1, y: 0, ease: "none", scrollTrigger: trigger });
        }
      });

      chapters.forEach(function (element, index) {
        ScrollTrigger.create({
          trigger: element,
          start: "top center",
          end: "bottom center",
          onEnter: function () { emit("meridian:scroll-chapter", { label: labelFor(element, route, index), index: index + 1, count: chapters.length }); },
          onEnterBack: function () { emit("meridian:scroll-chapter", { label: labelFor(element, route, index), index: index + 1, count: chapters.length }); }
        });
      });

      if (route === "welcome") {
        var layout = page.querySelector(".public-story-layout");
        var stage = page.querySelector(".public-story-stage");
        if (layout && stage) gsap.fromTo(stage, { y: 16 }, { y: -16, ease: "none", scrollTrigger: { trigger: layout, start: "top bottom", end: "bottom top", scrub: 0.82 } });
      }
    }, page);

    ScrollTrigger.refresh();
  }

  function scheduleRouteSetup(route) {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(function () { setupRoute(route || activeRoute); }, 120);
  }

  document.addEventListener("meridian:view-change", function (event) {
    scheduleRouteSetup(event.detail && event.detail.route);
  });
  window.addEventListener("resize", function () { scheduleRouteSetup(activeRoute); }, { passive: true });
  var appRoot = document.getElementById("top");
  if (appRoot && "MutationObserver" in window) {
    new MutationObserver(function (records) {
      if (records.some(function (record) { return record.addedNodes.length || record.removedNodes.length; })) scheduleRouteSetup(activeRoute);
    }).observe(appRoot, { childList: true, subtree: true });
  }

  var initialRoute = Array.prototype.slice.call(document.querySelectorAll("[data-v]"))
    .filter(function (element) { return !element.hidden; })
    .map(function (element) { return element.dataset.v.split(" ")[0]; })[0] || "welcome";
  scheduleRouteSetup(initialRoute);
})();
