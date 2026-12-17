/*
 * Kibitz extension: adds a "Review" button on chess.com.
 * Places (found by visible text, see core.js): next to "Game Review" on the game-over screen, and
 * inside the Share dialog. On a game page where neither is present, a small floating button.
 * One click opens Kibitz with the PGN (or the game link) in the URL fragment.
 */
(function () {
  'use strict';
  var core = globalThis.KibitzCore;
  if (!core) return;
  var MARK = 'data-kibitz';
  var ICON = chrome.runtime.getURL('icons/icon-32.png');

  function makeButton(place) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'kibitz-btn kibitz-' + place;
    b.setAttribute(MARK, place);
    b.title = 'Review in Brotboard';
    var img = document.createElement('img');
    img.src = ICON;
    img.alt = '';
    var span = document.createElement('span');
    span.textContent = 'Review';
    b.appendChild(img);
    b.appendChild(span);
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      open(b.closest('[role="dialog"], dialog, [aria-modal="true"]'));
    });
    return b;
  }

  function open(scope) {
    var game = (scope && core.findGame(scope, '')) || core.findGame(document, location.href);
    if (!game) return toast(core.MESSAGES.notFound);
    window.open(core.reviewUrl(game), '_blank', 'noopener');
  }

  var toastTimer = 0;
  function toast(text) {
    var t = document.querySelector('.kibitz-toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'kibitz-toast';
      t.setAttribute('role', 'alert');
      document.body.appendChild(t);
    }
    t.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, 7000);
  }

  function update() {
    var spots = core.findSpots(document);
    for (var i = 0; i < spots.length; i++) {
      var s = spots[i];
      var next = s.anchor.nextElementSibling;
      if (next && next.hasAttribute(MARK)) continue;
      if (s.anchor.parentElement && s.anchor.parentElement.querySelector(':scope > [' + MARK + ']')) continue;
      s.anchor.insertAdjacentElement('afterend', makeButton(s.place));
    }
    var floating = document.querySelector('[' + MARK + '="floating"]');
    var inline = document.querySelector('[' + MARK + '="game-over"], [' + MARK + '="share"]');
    var onGame = !!core.gameLink(location.href);
    if (onGame && !inline && !floating) document.body.appendChild(makeButton('floating'));
    else if ((!onGame || inline) && floating) floating.remove();
  }

  var queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    setTimeout(function () { queued = false; update(); }, 300);
  }).observe(document.documentElement, { childList: true, subtree: true });
  update();
})();
