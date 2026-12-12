(function () {
  "use strict";

  var CFG = window.ISSACHAR_CONFIG || {};
  var DEMO = !CFG.DATA_URL;

  // Noches del evento (fecha de Colombia). Deben coincidir con NOCHES en Code.gs.
  var NOCHES = { "2026-12-12": "Sábado", "2026-12-13": "Domingo" };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    total: $("total"), nSabado: $("nSabado"), nDomingo: $("nDomingo"), live: $("live"), liveText: $("liveText"),
    nocheHoy: $("nocheHoy"), form: $("form"), submit: $("submit"), formStatus: $("formStatus"), dup: $("dup"),
    sNeiva: $("sNeiva"), sInvitados: $("sInvitados"), sEdad: $("sEdad"),
    barsCiudad: $("barsCiudad"), barsMedio: $("barsMedio"), ranking: $("ranking"),
    search: $("search"), filtros: $("filtros"), grid: $("grid"), empty: $("empty"), toast: $("toast")
  };
  var F = els.form.elements;

  var registros = [];          // más reciente primero
  var known = null;            // ids ya vistos (null = primera carga)
  var version = "";
  var inFlight = false, fails = 0, shownTotal = 0;
  var filtro = "todas";
  var enviando = false;

  /* ---------- utilidades ---------- */
  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function titleCase(s) {
    return clean(s).toLowerCase().replace(/(^|[\s(-])(\S)/g, function (m, sp, c) { return sp + c.toUpperCase(); });
  }
  function norm(s) { return clean(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  // Número comparable: sin espacios ni signos y sin el indicativo 57 de Colombia.
  function telKey(s) {
    var d = digits(s);
    if (d.length === 12 && d.indexOf("57") === 0) d = d.slice(2);
    return d;
  }
  function fmtPhone(s) {
    var d = telKey(s);
    return d.length === 10 ? d.slice(0, 3) + " " + d.slice(3, 6) + " " + d.slice(6) : clean(s);
  }
  function intl(s) { var d = telKey(s); return d.length === 10 ? "57" + d : d; }
  function initials(n) {
    var p = titleCase(n).split(" ").filter(Boolean);
    return ((p[0] || "")[0] || "") + ((p.length > 1 ? p[p.length > 3 ? 2 : p.length - 1] : "")[0] || "");
  }
  function hoyISO(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function timeAgo(d) {
    if (!d || isNaN(d)) return "";
    var s = Math.round((Date.now() - d) / 1000);
    if (s < 60) return "hace un momento";
    var m = Math.round(s / 60); if (m < 60) return "hace " + m + " min";
    var h = Math.round(m / 60); if (h < 24) return "hace " + h + " h";
    return d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric" });
  }
  function hora(d) {
    return d && !isNaN(d) ? d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", hour12: true }) : "";
  }
  function ciudadDe(r) { return /^s[ií]/i.test(r.viveNeiva) ? "Neiva" : titleCase(r.ciudad) || "Sin ciudad"; }
  function invitado(r) { return !!clean(r.invito); }
  function medioDe(r) {
    if (invitado(r)) return "Invitado por alguien";
    var m = clean(r.medio);
    return /^otro/i.test(m) ? "Otro" : (m || "Sin dato");
  }

  /* ---------- render ---------- */
  function animateNumber(el, from, to) {
    var start = performance.now(), dur = 800;
    (function step(now) {
      var p = Math.min(1, (now - start) / dur);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))).toLocaleString("es-CO");
      if (p < 1) requestAnimationFrame(step);
    })(start);
  }

  function countBy(fn, list) {
    var map = {};
    (list || registros).forEach(function (r) {
      var v = fn(r); if (!v) return;
      var k = norm(v);
      if (!map[k]) map[k] = [v, 0];
      map[k][1]++;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b[1] - a[1]; });
  }

  function bars(container, counts, max) {
    if (!counts.length) { container.innerHTML = '<p class="muted">Aún no hay registros.</p>'; return; }
    var total = registros.length || 1;
    container.innerHTML = counts.slice(0, max).map(function (c) {
      var pct = Math.round((c[1] / total) * 100);
      return '<div><div class="bar__row"><span>' + esc(c[0]) + '</span><strong>' + c[1] + ' · ' + pct +
        '%</strong></div><div class="bar__track"><div class="bar__fill" style="width:' + pct + '%"></div></div></div>';
    }).join("");
  }

  function renderStats() {
    var n = registros.length;
    if (n !== shownTotal) {
      animateNumber(els.total, shownTotal, n);
      if (known && n > shownTotal) { els.total.classList.remove("bump"); void els.total.offsetWidth; els.total.classList.add("bump"); }
      shownTotal = n;
    }
    els.nSabado.textContent = registros.filter(function (r) { return r.noche === "Sábado"; }).length;
    els.nDomingo.textContent = registros.filter(function (r) { return r.noche === "Domingo"; }).length;

    var neiva = registros.filter(function (r) { return ciudadDe(r) === "Neiva"; }).length;
    var inv = registros.filter(invitado).length;
    var edades = registros.map(function (r) { return parseInt(r.edad, 10); }).filter(function (e) { return e > 0; });
    els.sNeiva.textContent = n ? Math.round(neiva / n * 100) + "%" : "0%";
    els.sInvitados.textContent = n ? Math.round(inv / n * 100) + "%" : "0%";
    els.sEdad.textContent = edades.length ? Math.round(edades.reduce(function (a, b) { return a + b; }, 0) / edades.length) + " años" : "–";

    bars(els.barsCiudad, countBy(ciudadDe), 6);
    bars(els.barsMedio, countBy(medioDe), 6);

    var rank = countBy(function (r) { return titleCase(r.invito); }).slice(0, 10);
    els.ranking.innerHTML = rank.length ? rank.map(function (c) {
      return '<li><span class="r__name">' + esc(c[0]) + '</span><span class="r__n">' + c[1] + (c[1] === 1 ? " persona" : " personas") + '</span></li>';
    }).join("") : '<li class="muted" style="grid-column:1/-1">Aún nadie ha invitado a una persona registrada.</li>';
  }

  function cardHtml(r, isNew) {
    var tel = clean(r.telefono), wa = clean(r.whatsapp);
    var telWa = /^s[ií]/i.test(r.tieneWhatsapp);
    var lines = [];
    if (tel) {
      lines.push('<span class="card__tel"><a href="tel:+' + esc(intl(tel)) + '">📞 ' + esc(fmtPhone(tel)) + '</a>' +
        (telWa ? '<a class="wa" href="https://wa.me/' + esc(intl(tel)) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '</span>');
    }
    if (wa) {
      lines.push('<span class="card__tel">WhatsApp: <a class="wa" href="https://wa.me/' + esc(intl(wa)) + '" target="_blank" rel="noopener">' +
        esc(fmtPhone(wa)) + '</a></span>');
    }
    if (!tel && !wa) lines.push('<span>Sin teléfono</span>');
    lines.push(invitado(r) ? '<span>Lo invitó: <b>' + esc(titleCase(r.invito)) + '</b></span>'
      : '<span>Se enteró por: <b>' + esc(clean(r.medio) || "—") + '</b></span>');
    lines.push('<span>Registrado ' + esc(timeAgo(r._d)) + (r._d ? " · " + esc(hora(r._d)) : "") + '</span>');
    var edad = clean(r.edad);
    return '<li class="card' + (isNew ? " is-new" : "") + '">' +
      '<div class="card__top"><span class="avatar">' + esc(initials(r.nombre)) + '</span>' +
      '<div class="card__body"><p class="card__name">' + esc(titleCase(r.nombre)) + '</p>' +
      '<p class="card__meta">' + (edad ? esc(edad) + " años · " : "") + esc(ciudadDe(r)) + '</p></div>' +
      (r.noche ? '<span class="tag">' + esc(r.noche) + '</span>' : '') + '</div>' +
      '<div class="card__info">' + lines.join("") + '</div></li>';
  }

  function renderList(newIds) {
    var q = norm(els.search.value), qd = digits(q);
    var list = registros.filter(function (r) {
      if (filtro !== "todas" && r.noche !== filtro) return false;
      if (!q) return true;
      return norm(r.nombre).indexOf(q) !== -1 ||
        (qd.length >= 3 && (telKey(r.telefono).indexOf(qd) !== -1 || telKey(r.whatsapp).indexOf(qd) !== -1));
    });
    els.grid.innerHTML = list.map(function (r) { return cardHtml(r, newIds && newIds[r.id]); }).join("");
    els.empty.hidden = list.length > 0;
    els.empty.textContent = q ? "No encontramos a nadie con esa búsqueda." :
      filtro !== "todas" ? "Todavía no hay personas registradas el " + filtro.toLowerCase() + "." : "Todavía no hay personas registradas.";
  }

  var toastTimer;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove("show"); }, 4500);
  }
  function setLive(ok, text) { els.live.classList.toggle("is-error", !ok); els.liveText.textContent = text; }

  /* ---------- formulario ---------- */
  function radio(name) { var el = els.form.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : ""; }
  function show(id, on) { $(id).hidden = !on; }
  function setErr(name, msg) {
    var p = els.form.querySelector('.err[data-for="' + name + '"]');
    if (p) p.textContent = msg || "";
    var input = F[name];
    if (input && input.classList) input.classList.toggle("invalid", !!msg);
  }

  function syncForm() {
    var hayTel = digits(F.telefono.value).length > 0;
    show("wrapTieneWa", hayTel);
    show("wrapWhatsapp", hayTel && radio("tieneWhatsapp") === "No");
    show("wrapCiudad", radio("viveNeiva") === "No");
    var nadie = F.nadie.checked;
    show("wrapInvito", !nadie);
    show("wrapMedio", nadie);
    show("wrapOtro", nadie && radio("medio") === "Otro");
    checkDup();
  }

  function buscarDuplicado(numeros) {
    var keys = numeros.map(telKey).filter(function (k) { return k.length >= 7; });
    if (!keys.length) return null;
    for (var i = 0; i < registros.length; i++) {
      var r = registros[i];
      var suyos = [telKey(r.telefono), telKey(r.whatsapp)];
      for (var j = 0; j < keys.length; j++) if (suyos.indexOf(keys[j]) !== -1) return r;
    }
    return null;
  }
  function numerosDelForm() {
    var nums = [F.telefono.value];
    if (!els.form.querySelector("#wrapWhatsapp").hidden) nums.push(F.whatsapp.value);
    return nums;
  }
  function showDup(r) {
    if (!r) { els.dup.hidden = true; els.dup.innerHTML = ""; return; }
    els.dup.hidden = false;
    els.dup.innerHTML = '<strong>Este número ya está registrado. No se puede registrar de nuevo.</strong>' +
      '<span class="dup__who">' + esc(titleCase(r.nombre)) + '</span><br>' +
      esc([clean(r.edad) ? clean(r.edad) + " años" : "", ciudadDe(r), fmtPhone(r.telefono || r.whatsapp)].filter(Boolean).join(" · ")) + '<br>' +
      'Registrado ' + esc((r.noche ? "el " + r.noche.toLowerCase() + " · " : "") + hora(r._d || parseDate(r.t)));
  }
  function checkDup() {
    var r = buscarDuplicado(numerosDelForm());
    showDup(r);
    els.submit.disabled = !!r || enviando;
    return r;
  }

  function validar() {
    var ok = true;
    function need(name, cond, msg) { setErr(name, cond ? "" : msg); if (!cond) ok = false; }
    need("nombre", clean(F.nombre.value).length >= 3, "Escribe el nombre completo.");
    var edad = Number(F.edad.value);
    need("edad", F.edad.value !== "" && Number.isInteger(edad) && edad >= 1 && edad <= 120, "Escribe la edad en años (número entero).");
    var tel = digits(F.telefono.value);
    need("telefono", !tel || (tel.length >= 7 && tel.length <= 15), "El teléfono debe tener entre 7 y 15 dígitos.");
    if (tel) {
      need("tieneWhatsapp", !!radio("tieneWhatsapp"), "Indica si el número tiene WhatsApp.");
      var wa = digits(F.whatsapp.value);
      if (radio("tieneWhatsapp") === "No") need("whatsapp", !wa || (wa.length >= 7 && wa.length <= 15), "El WhatsApp debe tener entre 7 y 15 dígitos.");
      else setErr("whatsapp", "");
    } else { setErr("tieneWhatsapp", ""); setErr("whatsapp", ""); }
    need("viveNeiva", !!radio("viveNeiva"), "Indica si vive en Neiva.");
    if (radio("viveNeiva") === "No") need("ciudad", clean(F.ciudad.value).length >= 2, "Escribe la ciudad donde vive.");
    else setErr("ciudad", "");
    if (F.nadie.checked) {
      setErr("invito", "");
      need("medio", !!radio("medio"), "Indica cómo se enteró.");
      if (radio("medio") === "Otro") need("otro", clean(F.otro.value).length >= 2, "Escribe cómo se enteró.");
      else setErr("otro", "");
    } else {
      need("invito", clean(F.invito.value).length >= 2, "Escribe quién lo invitó o marca «Nadie me invitó».");
      setErr("medio", ""); setErr("otro", "");
    }
    return ok;
  }

  function datosDelForm() {
    var tel = clean(F.telefono.value);
    var tieneWa = tel ? radio("tieneWhatsapp") : "";
    var nadie = F.nadie.checked;
    var medio = nadie ? radio("medio") : "";
    if (medio === "Otro") medio = "Otro: " + clean(F.otro.value);
    return {
      nombre: titleCase(F.nombre.value),
      edad: String(Number(F.edad.value)),
      telefono: tel,
      tieneWhatsapp: tieneWa,
      whatsapp: tieneWa === "No" ? clean(F.whatsapp.value) : "",
      viveNeiva: radio("viveNeiva"),
      ciudad: radio("viveNeiva") === "Sí" ? "Neiva" : titleCase(F.ciudad.value),
      invito: nadie ? "" : titleCase(F.invito.value),
      medio: medio
    };
  }

  function resetForm() {
    els.form.reset();
    Array.prototype.forEach.call(els.form.querySelectorAll(".err"), function (p) { p.textContent = ""; });
    Array.prototype.forEach.call(els.form.querySelectorAll(".invalid"), function (i) { i.classList.remove("invalid"); });
    syncForm();
    F.nombre.focus();
  }

  function setStatus(msg, cls) { els.formStatus.textContent = msg; els.formStatus.className = "form__status" + (cls ? " " + cls : ""); }

  els.form.addEventListener("input", function (e) {
    if (e.target.name && e.target.classList.contains("invalid")) setErr(e.target.name, "");
    syncForm();
  });
  els.form.addEventListener("change", syncForm);
  els.form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (enviando) return;
    setStatus("");
    if (!validar()) { setStatus("Revisa los campos marcados.", "bad"); var bad = els.form.querySelector(".invalid, .err:not(:empty)"); if (bad) bad.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (checkDup()) return;
    var datos = datosDelForm();
    enviando = true; els.submit.disabled = true; els.submit.textContent = "Registrando…";
    registrar(datos).then(function (j) {
      if (j.ok) {
        toast("✓ Registro guardado: " + datos.nombre.split(" ")[0] + (j.noche ? " · " + j.noche.toLowerCase() : ""));
        setStatus("✓ Registro guardado: " + datos.nombre + ".", "ok");
        resetForm();
      } else if (j.duplicado) {
        showDup(normaliza(j.duplicado));
        setStatus("Ese número ya estaba registrado.", "bad");
      } else {
        setStatus("No se pudo registrar: " + (j.error || "error desconocido") + ".", "bad");
      }
    }).catch(function () {
      setStatus("No se pudo conectar. Revisa el internet e intenta de nuevo; los datos siguen en el formulario.", "bad");
    }).then(function () {
      enviando = false; els.submit.textContent = "Registrar"; checkDup();
    });
  });

  /* ---------- datos ---------- */
  function parseDate(t) { var d = new Date(t); return isNaN(d) ? null : d; }
  function normaliza(r) {
    return {
      id: clean(r.id) || clean(r.t) + "|" + clean(r.nombre), t: clean(r.t), noche: clean(r.noche),
      nombre: clean(r.nombre), edad: clean(r.edad), telefono: clean(r.telefono), tieneWhatsapp: clean(r.tieneWhatsapp),
      whatsapp: clean(r.whatsapp), viveNeiva: clean(r.viveNeiva), ciudad: clean(r.ciudad),
      invito: clean(r.invito), medio: clean(r.medio), _d: parseDate(r.t)
    };
  }

  function apply(raw) {
    var next = raw.map(normaliza).filter(function (r) { return r.nombre; });
    next.sort(function (a, b) { return (b._d || 0) - (a._d || 0); });
    var newIds = {}, nuevos = [];
    if (known) next.forEach(function (r) { if (!known.has(r.id)) { newIds[r.id] = 1; nuevos.push(r); } });
    known = new Set(next.map(function (r) { return r.id; }));
    registros = next;
    renderStats();
    renderList(newIds);
    checkDup();
  }

  function url(params) {
    var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
    return CFG.DATA_URL + (CFG.DATA_URL.indexOf("?") === -1 ? "?" : "&") + q + "&_=" + Date.now();
  }
  function getJSON(u, ms) {
    var c = new AbortController();
    var timer = setTimeout(function () { c.abort(); }, ms);
    return fetch(u, { cache: "no-store", signal: c.signal })
      .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
      .finally(function () { clearTimeout(timer); });
  }
  function registrar(datos) {
    if (DEMO) return Demo.registrar(datos);
    var p = { accion: "registrar" };
    for (var k in datos) p[k] = datos[k];
    return getJSON(url(p), 30000);
  }

  // Consulta en espera: el Apps Script responde apenas hay un cambio (o a los ~25 s).
  function poll() {
    if (inFlight || document.hidden) return;
    inFlight = true;
    (DEMO ? Demo.wait(version) : getJSON(url({ since: version }), 60000)).then(function (j) {
      inFlight = false; fails = 0;
      setLive(true, DEMO ? "Modo demo · en vivo" : "En vivo");
      if (j.cambio) apply(j.registros || []);
      if (j.version) version = String(j.version);
      setTimeout(poll, 200);
    }).catch(function () {
      inFlight = false; fails++;
      setLive(false, "Reconectando…");
      setTimeout(poll, Math.min(30000, 2000 * Math.pow(2, fails - 1)));
    });
  }

  /* ---------- modo demo (sin DATA_URL) ---------- */
  var Demo = (function () {
    var nombres = ["Juan David", "Laura Sofía", "Santiago", "Valentina", "Andrés Felipe", "María José", "Camilo", "Daniela", "Sebastián", "Natalia", "Mateo", "Juliana", "Nicolás", "Paula Andrea"];
    var apellidos = ["Perdomo", "Trujillo", "Rojas", "Polanía", "Vargas", "Cuéllar", "Quintero", "Medina", "Charry", "Losada", "Salazar", "Ortiz", "Bahamón", "Calderón"];
    var ciudades = ["Pitalito", "Garzón", "Campoalegre", "Rivera", "Bogotá"];
    var invitadores = ["Pastor Carlos Medina", "Ana Lucía Rojas", "Jhon Fredy Perdomo", "Iglesia Filadelfia", "Laura Charry"];
    var medios = ["Redes sociales", "Redes sociales", "Radio", "En la calle", "Otro: Un afiche"];
    var seed = 11;
    function rnd(a) { seed = (seed * 9301 + 49297) % 233280; return a[Math.floor((seed / 233280) * a.length)]; }
    function one(date, noche) {
      var neiva = rnd([1, 1, 1, 0]), inv = rnd([1, 1, 0]), tel = rnd([1, 1, 1, 0]), wa = rnd([1, 1, 1, 0]);
      var nombre = rnd(nombres) + " " + rnd(apellidos) + " " + rnd(apellidos);
      return { id: date.getTime() + "|" + nombre, t: date.toISOString(), noche: noche, nombre: nombre,
        edad: String(14 + Math.floor((seed / 233280) * 40)),
        telefono: tel ? "3" + String(100000000 + Math.floor((seed / 233280) * 899999999)) : "",
        tieneWhatsapp: tel ? (wa ? "Sí" : "No") : "", whatsapp: tel && !wa ? "3" + String(200000000 + Math.floor((seed / 233280) * 699999999)) : "",
        viveNeiva: neiva ? "Sí" : "No", ciudad: neiva ? "Neiva" : rnd(ciudades),
        invito: inv ? rnd(invitadores) : "", medio: inv ? "" : rnd(medios) };
    }
    var rows = [], now = Date.now();
    for (var i = 26; i > 0; i--) rows.push(one(new Date(now - i * 9e4), "Sábado"));
    var v = 1, waiters = [];
    function out() { return { cambio: true, version: String(v), registros: rows.slice() }; }
    function bump() { v++; var w = waiters; waiters = []; w.forEach(function (f) { f(out()); }); }
    function nocheDe(d) { return NOCHES[hoyISO(d)] || d.toLocaleDateString("es-CO", { weekday: "long" }).replace(/^\w/, function (c) { return c.toUpperCase(); }); }
    (function otraPersona() {   // simula a otro integrante del equipo registrando
      setTimeout(function () { var d = new Date(); rows.push(one(d, nocheDe(d))); bump(); otraPersona(); }, 15000 + Math.random() * 10000);
    })();
    return {
      wait: function (since) {
        if (String(since) !== String(v)) return Promise.resolve(out());
        return new Promise(function (ok) { waiters.push(ok); });
      },
      registrar: function (d) {
        return new Promise(function (ok) {
          setTimeout(function () {
            var keys = [telKey(d.telefono), telKey(d.whatsapp)].filter(function (k) { return k.length >= 7; });
            var dup = rows.filter(function (r) { return keys.some(function (k) { return k === telKey(r.telefono) || k === telKey(r.whatsapp); }); })[0];
            if (dup) return ok({ ok: false, duplicado: dup });
            var now = new Date(), r = {};
            for (var k in d) r[k] = d[k];
            r.t = now.toISOString(); r.noche = nocheDe(now); r.id = now.getTime() + "|" + d.nombre;
            rows.push(r); bump(); ok({ ok: true, noche: r.noche });
          }, 500);
        });
      }
    };
  })();

  /* ---------- inicio ---------- */
  (function () {
    var n = NOCHES[hoyISO()];
    els.nocheHoy.textContent = n ? "Hoy se registra como: " + n.toLowerCase() : "Hoy no es noche de evento: se guardará con la fecha de hoy";
  })();
  els.search.addEventListener("input", function () { renderList(null); });
  els.filtros.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    filtro = b.dataset.f;
    Array.prototype.forEach.call(els.filtros.children, function (x) { x.setAttribute("aria-pressed", x === b); });
    renderList(null);
  });
  setInterval(function () { renderList(null); }, 60000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
  syncForm();
  poll();
})();
