/* LogiNet – oldal működése: menü, animációk, szállítmánykövetés, kapcsolat űrlap */
(function () {
  "use strict";

  document.documentElement.classList.remove("no-js");

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // Ha az oldalt fájlként nyitják meg (nincs szerver), demó módban fut.
  var OFFLINE = location.protocol === "file:";

  var STEPS = ["Megrendelés rögzítve", "Raktárba érkezett", "Komissiózás és csomagolás", "Úton", "Kézbesítve"];
  var CODE_RE = /^LN-\d{4}-\d{4}$/;

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  var dateFmt = new Intl.DateTimeFormat("hu-HU", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
  });
  function fmt(iso) { return iso ? dateFmt.format(new Date(iso)) : "–"; }

  /* ---------------- Fejléc és menü ---------------- */
  var header = $(".site-header");
  function onScroll() { header.classList.toggle("scrolled", window.scrollY > 10); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var toggle = $(".nav-toggle");
  var menu = $("#menu");
  function closeMenu() { menu.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }
  toggle.addEventListener("click", function () {
    var open = menu.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  $$("a", menu).forEach(function (a) { a.addEventListener("click", closeMenu); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });

  // Aktív menüpont kiemelése görgetéskor
  var navLinks = $$(".menu ul a");
  var sections = navLinks
    .map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); })
    .filter(Boolean);

  /* ---------------- Megjelenési animációk és számlálók ---------------- */
  function countUp(el) {
    var target = parseInt(el.getAttribute("data-count"), 10);
    var start = null;
    var duration = 1400;
    function frame(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString("hu-HU");
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if ("IntersectionObserver" in window) {
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("visible");
        if (!reduceMotion) $$("[data-count]", entry.target).forEach(countUp);
        revealIO.unobserve(entry.target);
      });
    }, { threshold: 0.12 });
    $$(".reveal").forEach(function (el) { revealIO.observe(el); });

    var navIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        navLinks.forEach(function (a) {
          a.classList.toggle("active", a.getAttribute("href") === "#" + entry.target.id);
        });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach(function (s) { navIO.observe(s); });
  } else {
    $$(".reveal").forEach(function (el) { el.classList.add("visible"); });
  }

  var year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  /* ---------------- Szállítmánykövetés ---------------- */
  var trackForm = $("#track-form");
  var trackInput = $("#track-code");
  var result = $("#track-result");

  function normalize(code) { return String(code || "").trim().toUpperCase(); }

  function fetchShipment(code) {
    function fromDemo() {
      var data = window.LN_DEMO && window.LN_DEMO.build(code);
      return data ? { data: data, demo: true } : { error: "Nincs ilyen azonosítójú szállítmány." };
    }
    if (OFFLINE) return Promise.resolve(fromDemo());

    return fetch("/api/track/" + encodeURIComponent(code), { headers: { Accept: "application/json" } })
      .then(function (res) {
        if (res.ok) return res.json().then(function (data) { return { data: data }; });
        if (res.status === 404 || res.status === 400) {
          return res.json().then(function (body) { return { error: body.error }; });
        }
        return { error: "A szolgáltatás átmenetileg nem elérhető. Próbáld újra később." };
      })
      .catch(fromDemo); // hálózati hiba esetén demó adatok
  }

  function renderError(message) {
    result.className = "track-result error";
    result.innerHTML = "<strong>Nem található.</strong> " + esc(message);
    result.hidden = false;
  }

  function render(s, demo) {
    var steps = STEPS.map(function (label, i) {
      var cls = i < s.step || s.step === STEPS.length - 1 ? "done" : i === s.step ? "current" : "";
      return '<li class="' + cls + '">' + esc(label) + "</li>";
    }).join("");

    var events = s.events.map(function (e) {
      return "<li><time datetime=\"" + esc(e.time) + "\">" + esc(fmt(e.time)) + "</time>" +
        "<strong>" + esc(e.title) + "</strong> <span class=\"loc\">· " + esc(e.location) + "</span></li>";
    }).join("");

    var delivered = s.status === "KEZBESITVE";

    result.className = "track-result";
    result.innerHTML =
      '<div class="track-head">' +
        "<div>" +
          '<span class="label">Szállítmány</span>' +
          "<h3>" + esc(s.code) + "</h3>" +
          '<p class="route">' + esc(s.origin) + '<span class="route-arrow">→</span>' + esc(s.destination) + "</p>" +
        "</div>" +
        '<span class="pill ' + esc(s.status) + '">' + esc(s.status_label) + "</span>" +
      "</div>" +
      '<ol class="steps">' + steps + "</ol>" +
      '<div class="track-meta">' +
        "<div><span>Partner</span><strong>" + esc(s.partner) + "</strong></div>" +
        "<div><span>" + (delivered ? "Kézbesítve" : "Várható kézbesítés") + "</span><strong>" +
          esc(fmt(delivered ? s.updated : s.eta)) + "</strong></div>" +
        "<div><span>Utolsó frissítés</span><strong>" + esc(fmt(s.updated)) + "</strong></div>" +
      "</div>" +
      '<ul class="timeline">' + events + "</ul>" +
      (demo ? '<p class="demo-note">Demó mód: a szerver nem érhető el, ezért mintaadatok látszanak.</p>' : "");
    result.hidden = false;
  }

  function track(rawCode, input) {
    var code = normalize(rawCode);
    trackInput.value = code;
    if (input && input !== trackInput) input.value = code;

    if (!CODE_RE.test(code)) {
      trackInput.classList.remove("invalid");
      void trackInput.offsetWidth; // animáció újraindítása
      trackInput.classList.add("invalid");
      renderError("Hibás formátum. Az azonosító így néz ki: LN-2030-0001");
      return;
    }
    trackInput.classList.remove("invalid");

    var btn = $("button[type=submit]", trackForm);
    btn.disabled = true;
    fetchShipment(code).then(function (r) {
      if (r.error) renderError(r.error);
      else render(r.data, r.demo);
    }).finally(function () { btn.disabled = false; });
  }

  trackForm.addEventListener("submit", function (e) {
    e.preventDefault();
    track(trackInput.value);
  });

  // A hero kártyából indított keresés: a követés szekcióba görget és ott mutatja az eredményt
  var heroForm = $("#hero-track");
  heroForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("#hero-code");
    track(input.value, input);
    document.getElementById("kovetes").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  });

  $$(".demo-code").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var inHero = !!chip.closest(".hero-card");
      if (inHero) $("#hero-code").value = chip.textContent;
      track(chip.textContent);
      if (inHero) document.getElementById("kovetes").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    });
  });

  // Közvetlen link: /#kovetes?kod=LN-2030-0001 vagy ?kod=...
  var params = new URLSearchParams(location.search);
  if (params.get("kod")) track(params.get("kod"));

  /* ---------------- Kapcsolat űrlap ---------------- */
  var form = $("#contact-form");
  var status = $("#contact-status");

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = "form-status " + (kind || "");
  }

  // Tartalék megoldás, ha nincs szerver: a látogató levelezőprogramjában nyitja meg a kitöltött levelet
  function mailtoLink(p) {
    var subject = "LogiNet weboldal – új üzenet: " + p.name;
    var body = "Név: " + p.name + "\nE-mail: " + p.email + "\nCég: " + (p.company || "–") + "\n\nÜzenet:\n" + p.message;
    return "mailto:" + form.getAttribute("data-mailto") +
      "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }

  function offerMailto(p, text) {
    status.className = "form-status err";
    status.textContent = text + " ";
    var a = document.createElement("a");
    a.href = mailtoLink(p);
    a.textContent = "Küldd el e-mailben";
    a.className = "status-link";
    status.appendChild(a);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    $$(".invalid", form).forEach(function (el) { el.classList.remove("invalid"); });

    var invalid = $$("input, textarea", form).filter(function (el) { return !el.checkValidity(); });
    if (invalid.length) {
      invalid.forEach(function (el) { el.classList.add("invalid"); });
      invalid[0].focus();
      setStatus("Kérjük, töltsd ki helyesen a megjelölt mezőket.", "err");
      return;
    }

    var field = function (name) { return form.elements.namedItem(name).value.trim(); };
    var payload = {
      name: field("name"),
      email: field("email"),
      company: field("company"),
      message: field("message")
    };

    var key = form.getAttribute("data-web3forms-key") || "";
    if (!key || key.indexOf("IDE_") === 0) {
      offerMailto(payload, "Az e-mail küldés még nincs beállítva (hiányzik a Web3Forms kulcs).");
      return;
    }

    var btn = $("button[type=submit]", form);
    btn.disabled = true;
    setStatus("Küldés…");

    // 1) E-mail küldése a Web3Forms szolgáltatáson keresztül
    fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        access_key: key,
        subject: "LogiNet weboldal – új üzenet: " + payload.name,
        from_name: "LogiNet weboldal",
        name: payload.name,
        email: payload.email,       // a levélre adott válasz erre a címre megy
        company: payload.company || "–",
        message: payload.message,
        botcheck: form.elements.namedItem("botcheck").checked
      })
    })
      .then(function (res) { return res.json().then(function (body) { return { ok: res.ok && body.success, body: body }; }); })
      .then(function (r) {
        if (r.ok) {
          saveCopy(payload);
          form.reset();
          setStatus("Köszönjük, üzenetedet elküldtük. Hamarosan jelentkezünk.", "ok");
        } else {
          setStatus("Hiba történt a küldéskor: " + (r.body.message || "ismeretlen hiba"), "err");
        }
      })
      .catch(function () { offerMailto(payload, "Az üzenetküldő szolgáltatás most nem érhető el."); })
      .finally(function () { btn.disabled = false; });
  });

  // 2) Másolat mentése a saját adatbázisba (ha a Flask szerver fut); hiba esetén csendben kihagyja
  function saveCopy(p) {
    if (OFFLINE) return;
    fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(p)
    }).catch(function () {});
  }
})();
