/*
 * Kibitz extension: page-independent logic (no chess.com class names).
 * Loaded as a classic content script before content.js; also imported by the unit tests.
 * Exposes globalThis.KibitzCore.
 */
(function (g) {
  'use strict';

  var APP_URL = 'https://kibitz.stokbrot.workers.dev/';
  var HOST = /^https?:\/\/(?:www\.)?chess\.com/i;

  /** Canonical game link for a chess.com game URL or path, or null. */
  function gameLink(text) {
    if (!text) return null;
    var s = String(text).trim();
    var abs = HOST.test(s) ? s : /^\//.test(s) ? 'https://www.chess.com' + s : null;
    if (!abs) return null;
    var path = abs.replace(HOST, '').split(/[?#]/)[0] || '';
    var m =
      /^\/(?:analysis\/)?game\/(live|daily)\/(\d+)/i.exec(path) ||
      /^\/(live|daily)\/game\/(\d+)/i.exec(path);
    if (m) return 'https://www.chess.com/game/' + m[1].toLowerCase() + '/' + m[2];
    var frag = /#g=(\d+)/.exec(abs);
    if (frag && /^\/(live|daily)/i.test(path)) return 'https://www.chess.com/game/' + (/^\/daily/i.test(path) ? 'daily' : 'live') + '/' + frag[1];
    return null;
  }

  /** True when the text is a whole PGN with headers and at least one move. */
  function isPgn(text) {
    return typeof text === 'string' && /\[Event\s+"/.test(text) && /\]\s*\n\s*\n?\s*1\.\s*\S/.test(text);
  }

  /** The first PGN in a text field (the share dialog's PGN tab), or null. */
  function findPgn(root) {
    var fields = root.querySelectorAll('textarea, input, [contenteditable="true"]');
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var v = 'value' in f ? f.value : f.textContent;
      if (isPgn(v)) return v.trim();
    }
    return null;
  }

  /** A game link from the address bar, a text field (share link) or a link on the page. */
  function findLink(root, href) {
    var fromUrl = gameLink(href);
    if (fromUrl) return fromUrl;
    var fields = root.querySelectorAll('input, textarea');
    for (var i = 0; i < fields.length; i++) {
      var l = gameLink(fields[i].value);
      if (l) return l;
    }
    var anchors = root.querySelectorAll('a[href*="/game/"]');
    for (var j = 0; j < anchors.length; j++) {
      var a = gameLink(anchors[j].getAttribute('href'));
      if (a) return a;
    }
    return null;
  }

  /** What to send: a PGN if one is visible (no API delay), else the game link. */
  function findGame(root, href) {
    var pgn = findPgn(root);
    if (pgn) return { kind: 'pgn', text: pgn };
    var link = findLink(root, href);
    if (link) return { kind: 'game', text: link };
    return null;
  }

  /** The app URL that opens the review; data travels in the fragment, never the query. */
  function reviewUrl(game, appUrl) {
    return (appUrl || APP_URL) + '#' + game.kind + '=' + encodeURIComponent(game.text);
  }

  function textOf(el) {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /** Buttons or links whose own text is exactly one of the labels (case-insensitive). */
  function byText(root, labels) {
    var out = [];
    var els = root.querySelectorAll('button, a, [role="button"]');
    for (var i = 0; i < els.length; i++) {
      var t = textOf(els[i]).toLowerCase();
      if (labels.indexOf(t) !== -1) out.push(els[i]);
    }
    return out;
  }

  /**
   * Where the Review button goes, found by visible text, not class names:
   * - game over: next to chess.com's own "Game Review" button
   * - share menu: inside an open dialog that shows a PGN or a game link
   * Returns [{ anchor, place }] with anchor = element to insert after.
   */
  function findSpots(root) {
    var spots = [];
    var review = byText(root, ['game review']);
    for (var i = 0; i < review.length; i++) spots.push({ anchor: review[i], place: 'game-over' });
    var dialogs = root.querySelectorAll('[role="dialog"], dialog, [aria-modal="true"]');
    for (var j = 0; j < dialogs.length; j++) {
      var d = dialogs[j];
      if (!/share/i.test(textOf(d).slice(0, 400))) continue;
      if (!findPgn(d) && !findLink(d, '')) continue;
      var heading = d.querySelector('h1, h2, h3, header') || d.firstElementChild;
      if (heading) spots.push({ anchor: heading, place: 'share' });
    }
    return spots;
  }

  var MESSAGES = {
    notFound: 'Brotboard: no game found on this page. chess.com may have changed it. Copy the PGN (Share → PGN) and tap Paste in Kibitz.',
  };

  g.KibitzCore = {
    APP_URL: APP_URL,
    MESSAGES: MESSAGES,
    gameLink: gameLink,
    isPgn: isPgn,
    findPgn: findPgn,
    findLink: findLink,
    findGame: findGame,
    reviewUrl: reviewUrl,
    findSpots: findSpots,
  };
})(globalThis);
