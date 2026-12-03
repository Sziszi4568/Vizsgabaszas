/*
 * Demó adatok – csak akkor használja az oldal, ha a Flask szerver nem érhető el
 * (például ha az index.html-t közvetlenül, fájlként nyitod meg).
 * Ugyanazok a minták, mint az app.py SEED listájában.
 */
(function () {
  "use strict";

  var STEPS = [
    ["ROGZITVE", "Megrendelés rögzítve"],
    ["RAKTARBAN", "Raktárba érkezett"],
    ["CSOMAGOLAS", "Komissiózás és csomagolás"],
    ["UTON", "Úton"],
    ["KEZBESITVE", "Kézbesítve"]
  ];

  var SEED = {
    "LN-2030-0001": {
      partner: "Példa Kereskedelmi Kft.", origin: "Budapest Kelenföld (LK)", destination: "Győr",
      status: "UTON", etaH: 6,
      events: [
        [30, "Ügyfélportál", "Megrendelés rögzítve"],
        [26, "Budapest Kelenföld (LK)", "Raktárba érkezett, bevételezve"],
        [20, "Budapest Kelenföld (LK)", "Komissiózás és csomagolás befejezve"],
        [3, "Budapest Kelenföld (LK)", "Kiszállításra átadva"],
        [1, "M1 autópálya, Tatabánya", "Úton a címzett felé"]
      ]
    },
    "LN-2030-0002": {
      partner: "Minta Ipari Zrt.", origin: "Dunaújváros (RB)", destination: "Szeged",
      status: "CSOMAGOLAS", etaH: 30,
      events: [
        [20, "Ügyfélportál", "Megrendelés rögzítve"],
        [14, "Dunaújváros (RB)", "Raktárba érkezett, bevételezve"],
        [2, "Dunaújváros (RB)", "Komissiózás és csomagolás folyamatban"]
      ]
    },
    "LN-2030-0003": {
      partner: "Teszt Bútor Kft.", origin: "Budapest Kelenföld (LK)", destination: "Debrecen",
      status: "KEZBESITVE", etaH: -2,
      events: [
        [72, "Ügyfélportál", "Megrendelés rögzítve"],
        [66, "Budapest Kelenföld (LK)", "Raktárba érkezett, bevételezve"],
        [50, "Budapest Kelenföld (LK)", "Komissiózás és csomagolás befejezve"],
        [30, "Budapest Kelenföld (LK)", "Kiszállításra átadva"],
        [3, "Debrecen", "Kézbesítve a címzettnek"]
      ]
    },
    "LN-2030-0004": {
      partner: "Demo Elektronika Bt.", origin: "Budapest Kelenföld (LK)", destination: "Pécs",
      status: "RAKTARBAN", etaH: 48,
      events: [
        [8, "Ügyfélportál", "Megrendelés rögzítve"],
        [2, "Budapest Kelenföld (LK)", "Raktárba érkezett, bevételezve"]
      ]
    }
  };

  function hoursFromNow(h) {
    return new Date(Date.now() + h * 3600 * 1000).toISOString();
  }

  window.LN_DEMO = {
    build: function (code) {
      var s = SEED[code];
      if (!s) return null;
      var step = STEPS.findIndex(function (x) { return x[0] === s.status; });
      var events = s.events
        .map(function (e) { return { time: hoursFromNow(-e[0]), location: e[1], title: e[2] }; })
        .reverse();
      return {
        code: code,
        partner: s.partner,
        origin: s.origin,
        destination: s.destination,
        status: s.status,
        status_label: STEPS[step][1],
        step: step,
        eta: hoursFromNow(s.etaH),
        updated: events[0].time,
        events: events
      };
    }
  };
})();
