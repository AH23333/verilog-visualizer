/* ==========================================================================
   Verilog Visualizer — release site interactions
   Vanilla JS. No dependencies. Everything degrades without JS.
   ========================================================================== */
(() => {
  "use strict";

  const doc = document;
  const root = doc.documentElement;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  const $ = (sel, ctx = doc) => ctx.querySelector(sel);
  const $$ = (sel, ctx = doc) => Array.from(ctx.querySelectorAll(sel));

  /* ---------- theme ---------- */
  const themeMeta = $('meta[name="theme-color"]');
  const themeButtons = $$("[data-theme-toggle]");

  function setTheme(theme, persist = true) {
    if (theme === "paper") {
      root.dataset.theme = "paper";
    } else {
      delete root.dataset.theme;
    }
    if (persist) {
      try {
        localStorage.setItem("vv-theme", theme);
      } catch (_) {
        /* storage may be private */
      }
    }
    themeButtons.forEach((btn) => {
      const isPaper = theme === "paper";
      btn.setAttribute("aria-pressed", String(isPaper));
      btn.setAttribute("aria-label", isPaper ? "切换到深色主题" : "切换到纸色主题");
      btn.title = isPaper ? "深色主题" : "纸色主题";
    });
    if (themeMeta) {
      themeMeta.setAttribute("content", theme === "paper" ? "#f2eee4" : "#08090a");
    }
  }

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = root.dataset.theme === "paper" ? "ink" : "paper";
      setTheme(next);
    });
  });

  setTheme(root.dataset.theme === "paper" ? "paper" : "ink", false);

  /* ---------- header ---------- */
  const header = $(".site-header");
  const onScroll = () => {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 18);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------- mobile menu ---------- */
  const navToggle = $(".nav-toggle");
  const mobileMenu = $(".mobile-menu");

  function closeMenu() {
    doc.body.classList.remove("nav-open");
    if (navToggle) {
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "打开导航");
    }
    doc.body.style.removeProperty("overflow");
  }

  if (navToggle && mobileMenu) {
    navToggle.addEventListener("click", () => {
      const open = !doc.body.classList.contains("nav-open");
      doc.body.classList.toggle("nav-open", open);
      navToggle.setAttribute("aria-expanded", String(open));
      navToggle.setAttribute("aria-label", open ? "关闭导航" : "打开导航");
      doc.body.style.overflow = open ? "hidden" : "";
    });

    $$("a", mobileMenu).forEach((a) => a.addEventListener("click", closeMenu));
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenu();
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1040) closeMenu();
    });
  }

  /* ---------- reveal on scroll ---------- */
  const revealItems = $$("[data-reveal]");
  if ("IntersectionObserver" in window && !reduced) {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -7% 0px" }
    );
    revealItems.forEach((el) => revealObserver.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add("is-in"));
  }

  $$("[data-reveal-group]").forEach((group) => {
    $$("[data-reveal]", group).forEach((el, i) => {
      if (!el.style.getPropertyValue("--d")) {
        el.style.setProperty("--d", `${Math.min(i * 90, 540)}ms`);
      }
    });
  });

  /* ---------- number counters ---------- */
  const counters = $$("[data-count]");
  const animateCount = (el) => {
    if (el.dataset.counted === "1") return;
    el.dataset.counted = "1";
    const target = Number(el.dataset.count || 0);
    const suffix = el.dataset.suffix || "";
    const prefix = el.dataset.prefix || "";
    if (reduced || !Number.isFinite(target)) {
      el.textContent = prefix + target + suffix;
      return;
    }
    const duration = 1300;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = prefix + Math.round(target * eased) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  if ("IntersectionObserver" in window) {
    const countObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          animateCount(entry.target);
          countObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.6 }
    );
    counters.forEach((el) => countObserver.observe(el));
  } else {
    counters.forEach(animateCount);
  }

  /* ---------- device tilt ---------- */
  if (finePointer && !reduced) {
    $$("[data-tilt]").forEach((wrap) => {
      const device = $(".device", wrap);
      if (!device) return;
      let frame = 0;
      let tx = 0;
      let ty = 0;

      wrap.addEventListener("pointermove", (e) => {
        const rect = wrap.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width - 0.5;
        const py = (e.clientY - rect.top) / rect.height - 0.5;
        ty = px * 5;
        tx = -py * 4;
        if (frame) return;
        frame = requestAnimationFrame(() => {
          device.style.transform = `perspective(1600px) rotateY(${ty - 3}deg) rotateX(${tx}deg)`;
          frame = 0;
        });
      });

      wrap.addEventListener("pointerleave", () => {
        device.style.transform = "";
      });
    });
  }

  /* ---------- card spotlight ---------- */
  $$(".flow-card").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });

  /* ---------- logic demo ---------- */
  const logic = $("[data-logic-demo]");
  if (logic) {
    const state = { a: 1, b: 0, gate: "AND" };
    const aButtons = $$('[data-io="a"]', logic);
    const bButtons = $$('[data-io="b"]', logic);
    const gateButtons = $$("[data-gate]", logic);
    const gateLabel = $("#logic-gate-label", logic);
    const outLabel = $("#logic-out-label", logic);
    const readout = $("[data-logic-readout]", logic);

    const outputFor = () => {
      if (state.gate === "OR") return state.a || state.b;
      if (state.gate === "XOR") return state.a ^ state.b;
      return state.a && state.b;
    };

    const paint = () => {
      aButtons.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.value) === state.a)));
      bButtons.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.value) === state.b)));
      gateButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.gate === state.gate)));
      const y = outputFor();
      if (gateLabel) gateLabel.textContent = state.gate;
      if (outLabel) outLabel.textContent = `Y = ${y}`;
      if (readout) readout.textContent = String(y);

      const setWire = (id, on) => {
        const el = $(id, logic);
        if (el) el.classList.toggle("on", Boolean(on));
      };
      setWire("#logic-a-wire", state.a);
      setWire("#logic-b-wire", state.b);
      setWire("#logic-out-wire", y);
      const lamp = $("#logic-lamp", logic);
      if (lamp) lamp.classList.toggle("on", Boolean(y));
      const gate = $("#logic-gate", logic);
      if (gate) gate.classList.toggle("active", true);
    };

    aButtons.forEach((b) =>
      b.addEventListener("click", () => {
        state.a = Number(b.dataset.value);
        paint();
      })
    );
    bButtons.forEach((b) =>
      b.addEventListener("click", () => {
        state.b = Number(b.dataset.value);
        paint();
      })
    );
    gateButtons.forEach((b) =>
      b.addEventListener("click", () => {
        state.gate = b.dataset.gate;
        paint();
      })
    );
    paint();
  }

  /* ---------- agent approval demo ---------- */
  $$("[data-agent-demo]").forEach((demo) => {
    const result = $("[data-agent-result]", demo);
    const approve = $("[data-agent-approve]", demo);
    const reject = $("[data-agent-reject]", demo);
    const reset = $("[data-agent-reset]", demo);
    const approval = $(".agent-approval", demo);

    const finish = (ok) => {
      if (result) {
        result.hidden = false;
        result.textContent = ok
          ? "已批准 · 写入前快照已入账 · 审计行 A-1042"
          : "已拒绝 · 未落盘 · 超时即拒";
        result.style.color = ok ? "var(--mint)" : "var(--red)";
      }
      if (approval) {
        approval.style.borderColor = ok ? "rgba(139,224,198,.45)" : "rgba(239,107,91,.45)";
        approval.style.background = ok ? "rgba(139,224,198,.05)" : "rgba(239,107,91,.045)";
      }
      [approve, reject].forEach((btn) => {
        if (btn) btn.disabled = true;
      });
      if (reset) reset.hidden = false;
    };

    if (approve) approve.addEventListener("click", () => finish(true));
    if (reject) reject.addEventListener("click", () => finish(false));
    if (reset) {
      reset.addEventListener("click", () => {
        if (result) {
          result.hidden = true;
          result.textContent = "";
          result.style.color = "";
        }
        if (approval) {
          approval.style.removeProperty("border-color");
          approval.style.removeProperty("background");
        }
        [approve, reject].forEach((btn) => {
          if (btn) btn.disabled = false;
        });
        reset.hidden = true;
      });
    }
  });

  /* ---------- copy to clipboard ---------- */
  const toast = (() => {
    let el;
    let timer;
    return (message) => {
      if (!el) {
        el = doc.createElement("div");
        el.className = "toast";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        doc.body.appendChild(el);
      }
      el.textContent = message;
      el.classList.add("is-show");
      clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove("is-show"), 2200);
    };
  })();

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const ta = doc.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      doc.body.appendChild(ta);
      ta.select();
      try {
        doc.execCommand("copy");
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        ta.remove();
      }
    });
  }

  $$("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const selector = btn.dataset.copy;
      let text = "";
      if (selector && selector.startsWith("#")) {
        const target = $(selector);
        text = target ? (target.innerText || target.textContent || "").trim() : "";
      } else {
        text = (btn.dataset.copy || "").trim();
      }
      if (!text) return;
      try {
        await copyText(text);
        toast("已复制到剪贴板");
      } catch (_) {
        toast("复制失败，请手动选择");
      }
    });
  });

  /* ---------- lightbox ---------- */
  let lightbox = null;
  function ensureLightbox() {
    if (lightbox) return lightbox;
    lightbox = doc.createElement("dialog");
    lightbox.className = "lightbox";
    lightbox.innerHTML = `
      <div class="lightbox__bar">
        <span data-lightbox-caption>截图</span>
        <button type="button" data-lightbox-close>关闭 ESC</button>
      </div>
      <img alt="" />
    `;
    doc.body.appendChild(lightbox);
    $("[data-lightbox-close]", lightbox).addEventListener("click", () => lightbox.close());
    lightbox.addEventListener("click", (e) => {
      if (e.target === lightbox) lightbox.close();
    });
    return lightbox;
  }

  $$("[data-lightbox]").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const img = $("img", trigger);
      if (!img) return;
      const dlg = ensureLightbox();
      const full = img.dataset.full || img.currentSrc || img.src;
      const pic = $("img", dlg);
      pic.src = full;
      pic.alt = img.alt || "Verilog Visualizer 界面截图";
      const caption = $("[data-lightbox-caption]", dlg);
      if (caption) caption.textContent = img.alt || "Verilog Visualizer";
      dlg.showModal();
    });
  });

  /* ---------- workflow rail ---------- */
  const railLinks = $$(".rail-item");
  const steps = $$(".step-block");
  if (railLinks.length && steps.length && "IntersectionObserver" in window) {
    const stepObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.id;
          railLinks.forEach((link) => {
            link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
          });
        });
      },
      { rootMargin: "-28% 0px -58% 0px", threshold: 0 }
    );
    steps.forEach((step) => stepObserver.observe(step));
  }

  /* ---------- year ---------- */
  $$("[data-year]").forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  /* ---------- external links ---------- */
  $$('a[href^="http"]').forEach((a) => {
    if (a.hostname && a.hostname !== window.location.hostname) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
  });
})();
