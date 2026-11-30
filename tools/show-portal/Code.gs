/**
 * Bill's show portal: a private page for adding shows to the website.
 *
 * It runs as a Google Apps Script web app, so Google handles the sign-in.
 * Any Google account can sign in and add shows, and every account that signs
 * in is recorded. The owner sees that list on the Accounts tab and can flip
 * one switch to lock sign-ins to the accounts already on it.
 * When a show is saved, the script adds one line to content.js on GitHub
 * (and uploads the flyer, if there is one). GitHub Pages publishes it in
 * about a minute.
 *
 * Setup steps are in README.md next to this file. Nothing private is kept in
 * this file. These live in Project Settings -> Script properties:
 *   GITHUB_TOKEN  a GitHub token that can write to the website's repository
 *   OWNER_EMAIL   the Google account that sees the Accounts tab
 * The page itself keeps two more there: ACCOUNTS (who has signed in) and
 * LOCKED (true when sign-ins are locked to that list).
 */

// ---------- Settings ----------

var REPO = 'Nanoparticalmasterwizard/Test-Bill-Wernicki-comedy';
var BRANCH = 'main';
var CONTENT_PATH = 'content.js';
var FLYER_DIR = 'img/flyers/';
var SITE_URL = 'https://billwernickicomedy.com/';
var TIME_ZONE = 'America/New_York';
var MAX_FLYER_BYTES = 5 * 1024 * 1024;

// ---------- Web app ----------

function doGet() {
  var me = access_(true);
  if (!me.allowed) {
    var t = HtmlService.createTemplateFromFile('NoAccess');
    t.email = me.email;
    return t.evaluate()
      .setTitle('Show portal · Bill Wernicki Comedy')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return HtmlService.createHtmlOutputFromFile('Portal')
    .setTitle('Add a show · Bill Wernicki Comedy')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Called by the page on load: venues to pick from, and what's coming up. */
function getData() {
  var me = requireAllowed_();
  var file = readContent_();
  var data = summarize_(parseShows_(file.text), today_());
  data.me = me.email;
  if (me.owner) data.admin = adminData_();
  return data;
}

/** Called by the page's Save button. Returns the refreshed data. */
function addShow(input) {
  var me = requireAllowed_();
  var show = cleanShow_(input);

  // Upload the flyer first, so the show line never points at a missing file.
  if (input.flyer && input.flyer.data) {
    show.flyer = uploadFlyer_(show, input.flyer);
  }

  // Retry once if someone else changed content.js in the meantime.
  for (var attempt = 0; attempt < 2; attempt++) {
    var file = readContent_();
    var shows = parseShows_(file.text);
    var dupe = shows.filter(function (s) {
      return s.date === show.date && s.venue.toLowerCase() === show.venue.toLowerCase();
    })[0];
    if (dupe) throw new Error(show.venue + ' on ' + show.date + ' is already on the site.');

    var updated = insertShow_(file.text, show);
    var msg = 'Add ' + show.date + ' show at ' + show.venue + ' (from the show portal)';
    var res = github_('put', '/contents/' + CONTENT_PATH, {
      message: msg,
      content: Utilities.base64Encode(updated, Utilities.Charset.UTF_8),
      sha: file.sha,
      branch: BRANCH,
    });
    if (res.code === 409 && attempt === 0) continue;
    if (res.code >= 300) throw new Error(githubError_(res));
    var data = summarize_(parseShows_(updated), today_(), show);
    data.me = me.email;
    if (me.owner) data.admin = adminData_();
    noteShowAdded_(me.email);
    return data;
  }
  throw new Error('The shows list changed while saving. Try again.');
}

// ---------- Who's signed in ----------
//
// ACCOUNTS (script property) is JSON:
//   { "someone@gmail.com": { "first": "...", "last": "...", "shows": 2 } }
// LOCKED is "true" when only the accounts on that list (and the owner) get in.

function props_() { return PropertiesService.getScriptProperties(); }

function currentEmail_() {
  return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
}

function ownerEmail_() {
  return String(props_().getProperty('OWNER_EMAIL') || '').trim().toLowerCase();
}

function isLocked_() { return props_().getProperty('LOCKED') === 'true'; }

function readAccounts_() {
  try { return JSON.parse(props_().getProperty('ACCOUNTS') || '{}') || {}; } catch (e) { return {}; }
}

/** Changes the account list under a lock, so two visits can't overwrite each other. */
function updateAccounts_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var accounts = readAccounts_();
    fn(accounts);
    props_().setProperty('ACCOUNTS', JSON.stringify(accounts));
  } finally {
    lock.releaseLock();
  }
}

/** With record true (a page visit), the account is added to the list or its last visit updated. */
function access_(record) {
  var email = currentEmail_();
  // Google gives the address when the app runs as the person visiting.
  // No address means the deployment is set up differently: keep the door shut.
  if (!email) return { email: '', allowed: false, owner: false };
  var owner = !!ownerEmail_() && email === ownerEmail_();
  var known = !!readAccounts_()[email];
  var allowed = owner || known || !isLocked_();
  if (record && allowed) {
    var now = new Date().toISOString();
    updateAccounts_(function (accounts) {
      var a = accounts[email] || (accounts[email] = { first: now, shows: 0 });
      a.last = now;
    });
  }
  return { email: email, allowed: allowed, owner: owner };
}

function requireAllowed_() {
  var me = access_(false);
  if (!me.allowed) throw new Error('Sign-ins are locked, and this Google account isn\'t on the list.');
  return me;
}

function requireOwner_() {
  var me = access_(false);
  if (!me.owner) throw new Error('Only the owner can change this.');
  return me;
}

function noteShowAdded_(email) {
  updateAccounts_(function (accounts) {
    if (accounts[email]) accounts[email].shows = (accounts[email].shows || 0) + 1;
  });
}

function adminData_() {
  var accounts = readAccounts_();
  var owner = ownerEmail_();
  var list = Object.keys(accounts).map(function (email) {
    var a = accounts[email];
    return { email: email, first: a.first || '', last: a.last || '', shows: a.shows || 0, owner: email === owner };
  }).sort(function (a, b) { return a.last < b.last ? 1 : -1; });
  return { locked: isLocked_(), accounts: list };
}

/** Owner only: the lock switch. */
function setLocked(on) {
  requireOwner_();
  props_().setProperty('LOCKED', on ? 'true' : 'false');
  return adminData_();
}

/** Owner only: takes an account off the list (it can sign in again unless locked). */
function removeAccount(email) {
  var me = requireOwner_();
  email = String(email || '').trim().toLowerCase();
  if (email === me.email) throw new Error('That\'s you. The owner always gets in.');
  updateAccounts_(function (accounts) { delete accounts[email]; });
  return adminData_();
}

/** Owner only: re-reads the list. */
function getAdmin() {
  requireOwner_();
  return adminData_();
}

// ---------- Checking what was typed ----------

function cleanShow_(input) {
  input = input || {};
  var text = function (v, max, label) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    if (/[\u0000-\u001f\u007f]/.test(s)) throw new Error(label + ' has a character the site cannot show.');
    if (s.length > max) throw new Error(label + ' is too long (' + max + ' characters at most).');
    return s;
  };
  var show = {
    date: text(input.date, 10, 'Date'),
    venue: text(input.venue, 60, 'Venue'),
    city: text(input.city, 40, 'City'),
    note: text(input.note, 40, 'Role'),
    time: text(input.time, 5, 'Time'),
    price: text(input.price, 20, 'Price'),
    ticketUrl: text(input.ticketUrl, 300, 'Ticket link'),
    setMinutes: Number(input.setMinutes) || 0,
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date) || isNaN(Date.parse(show.date))) throw new Error('Pick a date.');
  if (show.date < today_()) throw new Error('That date has already passed.');
  if (!show.venue) throw new Error('Pick a venue.');
  if (!show.city) throw new Error('Add the town for ' + show.venue + ', like "Hartford, CT".');
  if (show.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(show.time)) throw new Error('Pick a start time.');
  if (show.ticketUrl && !/^https:\/\/[^\s"<>]+$/.test(show.ticketUrl)) throw new Error('The ticket link has to start with https://');
  if (show.price && /^\d+(\.\d\d)?$/.test(show.price)) show.price = '$' + show.price;
  show.setMinutes = Math.max(1, Math.min(90, Math.round(show.setMinutes || 10)));
  return show;
}

// ---------- content.js ----------

function readContent_() {
  var res = github_('get', '/contents/' + CONTENT_PATH + '?ref=' + encodeURIComponent(BRANCH));
  if (res.code >= 300) throw new Error(githubError_(res));
  var bytes = Utilities.base64Decode(res.json.content.replace(/\s/g, ''));
  return { text: Utilities.newBlob(bytes).getDataAsString('UTF-8'), sha: res.json.sha };
}

/** Finds the "shows: [" ... "]," block. Returns line numbers (0-based). */
function showsBlock_(lines) {
  var start = -1, end = -1, past = -1;
  for (var i = 0; i < lines.length; i++) {
    if (start < 0 && /^\s*shows:\s*\[\s*$/.test(lines[i])) start = i;
    else if (start >= 0 && past < 0 && /^\s*\/\/\s*Past shows/i.test(lines[i])) past = i;
    else if (start >= 0 && /^\s*\],?\s*$/.test(lines[i])) { end = i; break; }
  }
  if (start < 0 || end < 0) throw new Error('Could not find the shows list in content.js.');
  return { start: start, end: end, past: past };
}

function parseShows_(text) {
  var lines = text.split('\n');
  var b = showsBlock_(lines);
  var out = [];
  for (var i = b.start + 1; i < b.end; i++) {
    var s = parseLine_(lines[i]);
    if (s) { s.line = i; out.push(s); }
  }
  return out;
}

/** Reads one `{ date: "...", venue: "...", ... },` line. Returns null if it isn't one. */
function parseLine_(line) {
  var src = line.trim();
  if (src.charAt(0) !== '{') return null;
  var i = 1, obj = {};
  var ws = function () { while (i < src.length && /\s/.test(src.charAt(i))) i++; };
  while (i < src.length) {
    ws();
    if (src.charAt(i) === '}') return obj.date && obj.venue ? obj : null;
    var key = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
    if (!key) return null;
    i += key[0].length; ws();
    if (src.charAt(i) !== ':') return null;
    i++; ws();
    var c = src.charAt(i), val;
    if (c === '"' || c === "'") {
      var j = i + 1, s = '';
      while (j < src.length && src.charAt(j) !== c) {
        if (src.charAt(j) === '\\') { j++; s += src.charAt(j) === 'n' ? '\n' : src.charAt(j); }
        else s += src.charAt(j);
        j++;
      }
      if (j >= src.length) return null;
      val = s; i = j + 1;
    } else {
      var lit = /^(true|false|-?\d+(\.\d+)?)/.exec(src.slice(i));
      if (!lit) return null;
      val = lit[0] === 'true' ? true : lit[0] === 'false' ? false : Number(lit[0]);
      i += lit[0].length;
    }
    obj[key[0]] = val;
    ws();
    if (src.charAt(i) === ',') i++;
  }
  return null;
}

/** One line in the same layout as the hand-written ones. */
function formatLine_(s) {
  var q = function (v) { return JSON.stringify(String(v)); };
  var venue = 'venue: ' + q(s.venue) + ',';
  while (venue.length < 40) venue += ' ';
  var parts = ['date: ' + q(s.date), venue + ' city: ' + q(s.city), 'note: ' + q(s.note)];
  if (s.time) parts.push('time: ' + q(s.time));
  if (s.price) parts.push('price: ' + q(s.price));
  if (s.ticketUrl) parts.push('ticketUrl: ' + q(s.ticketUrl));
  else parts.push('tickets: false');
  if (s.flyer) parts.push('flyer: ' + q(s.flyer));
  parts.push('setMinutes: ' + s.setMinutes);
  return '    { ' + parts.join(', ') + ' },  // added from the show portal';
}

/** Adds the show to the upcoming part of the list, in date order. */
function insertShow_(text, show) {
  var lines = text.split('\n');
  var b = showsBlock_(lines);
  var stop = b.past >= 0 ? b.past : b.end;
  var at = b.start + 1;
  for (var i = b.start + 1; i < stop; i++) {
    var s = parseLine_(lines[i]);
    if (s && s.date <= show.date) at = i + 1;
  }
  lines.splice(at, 0, formatLine_(show));
  return lines.join('\n');
}

/** What the page needs: venues (most recent first) and upcoming shows. */
function summarize_(shows, today, added) {
  var venues = {}, notes = {};
  shows.forEach(function (s) {
    var k = s.venue.toLowerCase();
    var v = venues[k];
    if (!v || s.date > v.last) {
      venues[k] = { venue: s.venue, city: s.city || '', setMinutes: s.setMinutes || 10, last: s.date, count: (v ? v.count : 0) + 1 };
    } else v.count++;
    if (s.note) notes[s.note] = true;
  });
  var list = Object.keys(venues).map(function (k) { return venues[k]; });
  list.sort(function (a, b) { return a.last < b.last ? 1 : a.last > b.last ? -1 : 0; });
  var upcoming = shows.filter(function (s) { return s.date >= today; })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time || '') < (b.time || '') ? -1 : 1; })
    .map(function (s) {
      return { date: s.date, venue: s.venue, city: s.city || '', note: s.note || '', time: s.time || '', price: s.price || '',
               ticketUrl: s.ticketUrl || '', tickets: s.tickets !== false, flyer: s.flyer || '' };
    });
  return { venues: list, notes: Object.keys(notes), upcoming: upcoming, today: today, siteUrl: SITE_URL,
           added: added ? { date: added.date, venue: added.venue } : null };
}

// ---------- Flyer ----------

function uploadFlyer_(show, flyer) {
  var types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  var ext = types[flyer.type];
  if (!ext) throw new Error('The flyer has to be a JPG, PNG or WebP picture.');
  var data = String(flyer.data).replace(/^data:[^,]*,/, '');
  if (data.length * 3 / 4 > MAX_FLYER_BYTES) throw new Error('The flyer is too big (5 MB at most).');
  var slug = show.venue.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  var path = FLYER_DIR + show.date + '-' + slug + '.' + ext;
  var existing = github_('get', '/contents/' + path + '?ref=' + encodeURIComponent(BRANCH));
  var body = { message: 'Add flyer for ' + show.date + ' ' + show.venue + ' (from the show portal)', content: data, branch: BRANCH };
  if (existing.code === 200 && existing.json && existing.json.sha) body.sha = existing.json.sha;
  var res = github_('put', '/contents/' + path, body);
  if (res.code >= 300) throw new Error(githubError_(res));
  return path;
}

// ---------- GitHub ----------

function github_(method, path, body) {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('The portal is missing its GitHub token (Script property GITHUB_TOKEN).');
  var opts = {
    method: method,
    muteHttpExceptions: true,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  };
  if (body) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + path, opts);
  var json = null;
  try { json = JSON.parse(res.getContentText()); } catch (e) {}
  return { code: res.getResponseCode(), json: json };
}

function githubError_(res) {
  if (res.code === 401) return 'GitHub turned down the portal\'s token. It may have expired.';
  if (res.code === 403 || res.code === 404) return 'The portal\'s GitHub token can\'t write to the website.';
  return 'GitHub said no (' + res.code + (res.json && res.json.message ? ': ' + res.json.message : '') + ').';
}

function today_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
}
