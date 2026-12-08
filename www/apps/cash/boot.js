/* Cash: wiring. Needs TS, CASH, CU, CEntry and CV. */
(function (g) {
  'use strict';
  var T = g.TS, K = g.CASH, U = g.CU, V = g.CV, CE = g.CEntry;
  V.init();
  document.getElementById('fab').addEventListener('click', function () { T.haptic(6); CE.open(); });
  document.getElementById('sheet').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-x]')) U.closeSheet(); });
  document.getElementById('snack').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-undo]')) U.undo(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && U.sheetOpen()) { e.preventDefault(); U.closeSheet(); } });
  /* The hub asks this first when the Android back button is pressed: an open sheet closes before the app leaves this tab. */
  g.TSBack = function () { if (U.sheetOpen()) { U.closeSheet(); return true; } return false; };
  /* data may have changed behind our back: the hub pinged us, or the page came back after a while (a new day, a restored backup) */
  T.onData(function () { K.load(); V.render(); });
  /* the hub can open the add sheet for us (a tapped reminder) */
  g.addEventListener('message', function (e) { var d = e.data; if (d && d.goView === 'add') CE.open(); });
})(window);
