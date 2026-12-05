(() => {
  "use strict";
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const body = document.body;
  const homeHero = document.querySelector(".meridian-signal-hero");
  const canvas = document.getElementById("meridianSignalCanvas");
  document.getElementById("signalFindMentor")?.addEventListener("click", () => {
    const target = document.getElementById("q");
    target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    window.setTimeout(() => target?.focus({ preventScroll: true }), reduce ? 0 : 420);
  });

  function revealTargets(root) {
    if (reduce || !root || !("IntersectionObserver" in window)) return;
    root.querySelectorAll(".signal-eyebrow,#homeTitle,#homeIntro,.signal-actions,.signal-proof,.signal-visual,.community-question,.card,.social-post,.session-row,.box").forEach((el) => {
      if (el.dataset.motionObserved) return;
      el.dataset.motionObserved = "1";
      el.classList.add("motion-target");
      if (el.id === "homeTitle") el.classList.add("motion-word");
      motionObserver.observe(el);
    });
  }

  let motionObserver;
  if (!reduce && "IntersectionObserver" in window) {
    body.classList.add("motion-ready");
    motionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("motion-in");
        motionObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -5% 0px" });
    revealTargets(document);
    new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
      if (node.nodeType === 1) revealTargets(node.matches?.(".community-question,.card,.social-post,.session-row,.box") ? node.parentElement || node : node);
    }))).observe(document.getElementById("top") || document.body, { childList: true, subtree: true });
  }

  if (!canvas || !homeHero || !canvas.getContext) return;
  const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
  if (!ctx) return;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches || false;
  const state = { width: 0, height: 0, dpr: 1, pointerX: .52, pointerY: .45, visible: false, raf: 0, lastFrame: 0, phase: 0 };
  const frameDelay = coarse ? 52 : 34;

  function resize() {
    const rect = homeHero.getBoundingClientRect();
    state.width = Math.max(1, rect.width);
    state.height = Math.max(1, rect.height);
    state.dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.35);
    canvas.width = Math.round(state.width * state.dpr);
    canvas.height = Math.round(state.height * state.dpr);
    canvas.style.width = state.width + "px";
    canvas.style.height = state.height + "px";
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    draw(performance.now());
  }

  function draw(now) {
    if (!state.width || !state.height) return;
    ctx.clearRect(0, 0, state.width, state.height);
    const pitch = coarse ? 23 : 19;
    const columns = Math.ceil(state.width / pitch);
    const rows = Math.ceil(state.height / pitch);
    const phase = state.phase;
    const px = state.pointerX * state.width;
    const py = state.pointerY * state.height;
    ctx.fillStyle = "#ffe94a";
    for (let row = 0; row <= rows; row++) {
      const baseY = row * pitch;
      const ny = baseY / state.height;
      for (let col = 0; col <= columns; col++) {
        const x = col * pitch;
        const nx = x / state.width;
        const envelope = Math.sin(Math.PI * Math.min(1, Math.max(0, nx * .86 + .08))) * .5 + .18;
        const wave = Math.sin(nx * 9.2 - phase * 1.05 + ny * 2.6) * 13
          + Math.sin(nx * 4.2 + phase * .58 - ny * 5.7) * 10
          + Math.sin(ny * 8 + phase * .42) * 4;
        const distance = coarse ? 0 : Math.hypot(x - px, baseY - py);
        const influence = distance < 190 ? (1 - distance / 190) * 8 : 0;
        const y = baseY + wave * envelope + influence;
        const crest = Math.max(0, (Math.sin(nx * 9.2 - phase + ny * 2.7) + 1) * .5);
        const alpha = Math.min(.5, (.055 + crest * .18 + envelope * .04) * (nx < .18 ? .42 : 1));
        const radius = .65 + crest * (coarse ? .95 : 1.65) + (influence ? .7 : 0);
        ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(state.width * .72, state.height * .43, 0, state.width * .72, state.height * .43, state.width * .4);
    glow.addColorStop(0, "rgba(255,233,74,.055)"); glow.addColorStop(1, "rgba(255,233,74,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, state.width, state.height);
  }

  function tick(now) {
    state.raf = 0;
    if (!state.visible || document.hidden) return;
    if (now - state.lastFrame >= frameDelay) {
      const delta = state.lastFrame ? Math.min(2, (now - state.lastFrame) / 1000) : .04;
      state.lastFrame = now;
      state.phase += delta * (coarse ? .48 : .7);
      draw(now);
    }
    state.raf = requestAnimationFrame(tick);
  }
  function play() { if (reduce || state.raf || !state.visible || document.hidden) return; state.raf = requestAnimationFrame(tick); }
  function pause() { if (state.raf) cancelAnimationFrame(state.raf); state.raf = 0; }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      state.visible = entries.some((entry) => entry.isIntersecting);
      if (state.visible) { state.lastFrame = 0; play(); } else pause();
    }, { threshold: 0 }).observe(homeHero);
  } else { state.visible = true; play(); }
  if (!coarse) homeHero.addEventListener("pointermove", (event) => {
    const rect = homeHero.getBoundingClientRect();
    state.pointerX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    state.pointerY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  }, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(homeHero);
  else window.addEventListener("resize", resize, { passive: true });
  document.addEventListener("visibilitychange", () => document.hidden ? pause() : play());
  resize();
})();

