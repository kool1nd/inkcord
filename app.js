(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  function node(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var defaults = { dark: 'dark', font: 'sans', size: 'Medium', media: 'links', count: '25' };
  var prefs = load('inkcord_preferences', {});
  Object.keys(defaults).forEach(function (k) { prefs[k] = prefs[k] || defaults[k]; });
  var dms = load('inkcord_dms', []);
  var openedDms = [];
  var guild = null, room = null, cursors = [], oldest = null, roles = {}, me = null, ticket = 0;
  var channelNames = {}, lastMessageState = '', sending = false, replyTo = null, drafts = {};
  var guilds = [], forwardMessage = null, forwardTarget = null, forwardTicket = 0;
  var activeMessageMenu = null;

  function api(path, done, body, method, fail) {
    var x = new XMLHttpRequest();
    x.open(method || (body ? 'POST' : 'GET'), '/api' + path);
    x.setRequestHeader('X-Inkcord', '1');
    x.setRequestHeader('Content-Type', 'application/json');
    x.onload = function () {
      var data;
      try { data = JSON.parse(x.responseText); } catch (e) { data = {}; }
      if (x.status === 401) { location.href = '/login'; return; }
      if (x.status >= 200 && x.status < 300) { el('status').textContent = ''; return done(data); }
      el('status').textContent = x.status === 429
        ? 'Discord rate limit. Wait ' + Math.ceil(data.retry_after || 5) + ' seconds, then try again.'
        : 'Error ' + x.status + ': ' + (data.message || 'request failed');
      if (fail) fail(el('status').textContent);
    };
    x.onerror = function () {
      el('status').textContent = 'Cannot reach the Inkcord server.';
      if (fail) fail(el('status').textContent);
    };
    x.send(body ? JSON.stringify(body) : null);
  }

  function displayName(u) { return u.global_name || u.username; }
  function cdn(kind, id, hash, size) {
    return 'https://cdn.discordapp.com/' + kind + '/' + id + '/' + hash + '.png?size=' + size;
  }
  function picture(box, url, name) {
    box.textContent = '';
    if (!url) { box.textContent = name.charAt(0).toUpperCase(); return; }
    var img = node('img');
    img.src = url;
    img.alt = name;
    box.appendChild(img);
  }
  function avatar(user, cls) {
    var b = node('button', '', 'avatar' + (cls ? ' ' + cls : ''));
    picture(b, user.avatar && cdn('avatars', user.id, user.avatar, 128), displayName(user));
    b.setAttribute('aria-label', 'Profile of ' + displayName(user));
    return b;
  }
  function entry(label, on, click) {
    var b = node('button', label, 'entry' + (on ? ' on' : ''));
    b.onclick = click;
    el('directory').appendChild(b);
  }
  function mark(button) {
    var all = document.querySelectorAll('.server'), i;
    for (i = 0; i < all.length; i++) all[i].className = 'server';
    button.className = 'server on';
  }

  function dmEntries(channels) {
    return channels.filter(function (c) { return c.type === 1 || c.type === 3; }).map(function (c) {
      var recipients = (c.recipients || []).filter(function (u) { return !me || u.id !== me.id; });
      return {
        id: c.id,
        name: c.name || recipients.map(displayName).filter(Boolean).join(', ') || 'Direct message',
        icon: c.type === 3 ? (c.icon && cdn('channel-icons', c.id, c.icon, 128)) || null
          : recipients[0] && recipients[0].avatar ? cdn('avatars', recipients[0].id, recipients[0].avatar, 128) : null,
        lastMessageId: c.last_message_id || null
      };
    });
  }

  // Discord message IDs increase with time. Compare strings to retain full precision.
  function compareMessageIds(a, b) {
    a = String(a || ''); b = String(b || '');
    return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
  }
  function recordDmMessage(channelId, messageId) {
    var dm = dms.filter(function (d) { return d.id === channelId; })[0];
    if (!dm || !messageId || compareMessageIds(messageId, dm.lastMessageId) <= 0) return;
    dm.lastMessageId = messageId;
    save('inkcord_dms', dms);
    if (!guild) showDms();
  }

  function loadDms() {
    api('/users/@me/channels', function (channels) {
      if (!Array.isArray(channels)) return;
      // Keep conversations opened while the list was loading at the top.
      var fetched = dmEntries(channels);
      var current = dms;
      var seen = {};
      dms = current.filter(function (d) {
        return openedDms.indexOf(d.id) !== -1 && !seen[d.id] && (seen[d.id] = true);
      }).concat(fetched.filter(function (d) { return !seen[d.id] && (seen[d.id] = true); }));
      dms.forEach(function (d) {
        var previous = current.filter(function (old) { return old.id === d.id; })[0];
        if (previous && compareMessageIds(previous.lastMessageId, d.lastMessageId) > 0) d.lastMessageId = previous.lastMessageId;
      });
      openedDms = [];
      save('inkcord_dms', dms);
      if (!guild) showDms();
    });
  }

  function showDms() {
    guild = null;
    mark(el('home'));
    el('sideTitle').textContent = 'Direct messages';
    el('directory').textContent = '';
    if (!dms.length) el('directory').appendChild(node('p', 'Open someone’s profile in a server and choose Message.'));
    dms.slice().sort(function (a, b) { return compareMessageIds(b.lastMessageId, a.lastMessageId); }).forEach(function (d) {
      var button = node('button', '', 'entry dm-entry' + (room && room.id === d.id ? ' on' : ''));
      var icon = node('span', '', 'dm-icon');
      icon.setAttribute('aria-hidden', 'true');
      picture(icon, d.icon, d.name || 'Direct message');
      button.appendChild(icon);
      button.appendChild(node('span', d.name, 'dm-name'));
      button.onclick = function () { open(d); showDms(); };
      el('directory').appendChild(button);
    });
  }

  function showGuild(g) {
    guild = g;
    el('sideTitle').textContent = g.name;
    el('directory').textContent = '';
    api('/guilds/' + g.id + '/roles', function (list) {
      list.forEach(function (r) { roles[r.id] = r.name; });
    });
    api('/guilds/' + g.id + '/channels', function (list) {
      if (guild !== g) return;
      list.forEach(function (c) { channelNames[c.id] = c.name; });
      function draw() {
        el('directory').textContent = '';
        list.filter(function (c) { return c.type === 0 || c.type === 5; })
          .sort(function (a, b) { return a.position - b.position; })
          .forEach(function (c) {
            entry('# ' + c.name, room && room.id === c.id, function () {
              open({ id: c.id, name: '# ' + c.name, guild: g.id });
              draw();
            });
          });
      }
      draw();
    });
  }

  function open(r) {
    if (room) drafts[room.id] = el('message').value;
    room = r;
    cursors = [];
    el('chatTitle').textContent = r.name;
    el('composer').hidden = false;
    el('message').value = drafts[r.id] || '';
    setReply(null);
    feed();
  }

  function feed(silent) {
    if (!room) return;
    if (!silent) closeMessageMenu();
    var mine = ++ticket, before = cursors[cursors.length - 1], count = Number(prefs.count);
    if (!silent) {
      el('feed').textContent = '';
      el('older').disabled = el('newer').disabled = true;
    }
    api('/channels/' + room.id + '/messages?limit=' + count + (before ? '&before=' + before : ''), function (list) {
      if (mine !== ticket || !Array.isArray(list)) return;
      if (!before && list.length) recordDmMessage(room.id, list[0].id);
      var state = JSON.stringify(list);
      if (silent && state === lastMessageState) return;
      closeMessageMenu();
      lastMessageState = state;
      el('feed').textContent = '';
      oldest = list.length ? list[list.length - 1].id : null;
      el('older').disabled = list.length < count;
      el('newer').disabled = !cursors.length;
      list.slice().reverse().forEach(function (m) { draw(m); });
      if (!list.length) el('feed').appendChild(node('p', 'No messages here.'));
    });
  }

  function flagAsset(emoji) {
    if (!/^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(emoji)) return null;
    return '/flags/' + Array.from(emoji).map(function (c) { return c.codePointAt(0).toString(16); }).join('-') + '.svg';
  }

  function formattedMessage(text, message) {
    var fragment = document.createDocumentFragment();
    message = message || {};
    function inline(parent, value) {
      var tokens = value.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>]+|<@!?\d+>|<#\d+>|[\u{1F1E6}-\u{1F1FF}]{2})/u);
      tokens.forEach(function (part) {
        var match, item;
        if (!part) return;
        if (/^\*\*/.test(part)) {
          item = node('strong'); inline(item, part.slice(2, -2));
        } else if (/^`/.test(part)) item = node('code', part.slice(1, -1));
        else if ((match = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part))) {
          item = node('a', match[1]); item.href = match[2]; item.target = '_blank'; item.rel = 'noopener noreferrer';
        } else if (/^https?:\/\//.test(part)) {
          item = node('a', part); item.href = part; item.target = '_blank'; item.rel = 'noopener noreferrer';
        } else if ((match = /^<@!?(\d+)>$/.exec(part))) {
          var user = (message.mentions || []).filter(function (u) { return u.id === match[1]; })[0];
          item = document.createTextNode('@' + (user ? displayName(user) : match[1]));
        } else if ((match = /^<#(\d+)>$/.exec(part))) {
          item = document.createTextNode('#' + (channelNames[match[1]] || match[1]));
        } else if (flagAsset(part)) {
          item = node('img'); item.src = flagAsset(part); item.alt = part; item.className = 'flag';
        } else item = document.createTextNode(part);
        parent.appendChild(item);
      });
    }
    String(text || '').split('\n').forEach(function (line) {
      var block;
      if (/^> /.test(line)) { block = node('blockquote'); inline(block, line.slice(2)); }
      else if (/^#{1,3} /.test(line)) { block = node('strong'); inline(block, line.replace(/^#{1,3} /, '')); }
      else { block = node('span'); inline(block, line); }
      fragment.appendChild(block);
      fragment.appendChild(document.createTextNode('\n'));
    });
    return fragment;
  }

  function appendEmbeds(body, embeds) {
    (embeds || []).forEach(function (embed) {
      var box = node('div', '', 'card embed');
      if (embed.title) box.appendChild(node('strong', embed.title));
      if (embed.description) box.appendChild(formattedMessage(embed.description, {}));
      (embed.fields || []).forEach(function (field) {
        box.appendChild(node('strong', field.name));
        box.appendChild(formattedMessage(field.value, {}));
      });
      if (box.textContent) body.appendChild(box);
    });
  }

  function appendReactions(body, message) {
    if (!(message.reactions || []).length) return;
    var group = node('div', '', 'reactions');
    message.reactions.forEach(function (reaction) {
      var emoji = reaction.emoji || {};
      var key = emoji.id ? (emoji.name || '_') + ':' + emoji.id : emoji.name;
      if (!key) return;
      var button = node('button', '', 'reaction');
      button.type = 'button';
      function label() {
        button.textContent = (emoji.name || 'Emoji') + ' ' + reaction.count;
        button.setAttribute('aria-pressed', String(!!reaction.me));
      }
      label();
      button.onclick = function () {
        if (button.disabled) return;
        button.disabled = true;
        var method = reaction.me ? 'DELETE' : 'PUT';
        api('/channels/' + message.channel_id + '/messages/' + message.id + '/reactions/' + encodeURIComponent(key) + '/@me', function () {
          reaction.count = Math.max(0, reaction.count + (reaction.me ? -1 : 1));
          reaction.me = !reaction.me;
          button.disabled = false;
          label();
          if (!reaction.count) button.hidden = true;
        }, null, method, function () { button.disabled = false; });
      };
      group.appendChild(button);
    });
    body.appendChild(group);
  }

  function appendMessageComponents(body, components) {
    (components || []).forEach(function (component) {
      if (component.type === 2) {
        var label = component.label || (component.emoji && component.emoji.name) || 'Button';
        var link = component.style === 5 && !component.disabled && /^https?:\/\//i.test(component.url || '');
        var item = node(link ? 'a' : 'span', label, 'message-component');
        if (link) { item.href = component.url; item.target = '_blank'; item.rel = 'noopener noreferrer'; }
        else item.setAttribute('aria-disabled', 'true');
        body.appendChild(item);
      } else if (component.components) appendMessageComponents(body, component.components);
    });
  }

  function closeMessageMenu() {
    if (!activeMessageMenu) return;
    activeMessageMenu.panel.hidden = true;
    activeMessageMenu.trigger.setAttribute('aria-expanded', 'false');
    activeMessageMenu = null;
  }

  function messageMenu(row, m, content, edited) {
    var controls = node('div', '', 'message-controls');
    var trigger = node('button', '⋯', 'message-menu-trigger');
    var panel = node('div', '', 'message-menu');
    trigger.type = 'button';
    trigger.setAttribute('aria-label', 'Message actions');
    trigger.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Message actions');
    controls.onclick = function (e) { e.stopPropagation(); };
    function action(label, fn) {
      var b = node('button', label, 'message-menu-item');
      b.type = 'button';
      b.onclick = function () { closeMessageMenu(); fn(); };
      panel.appendChild(b);
      return b;
    }
    function actions() {
      panel.textContent = '';
      if (me && m.author.id === me.id && (m.type === 0 || m.type === 19)) {
        var edit = action('Edit', function () { editor(m, content, edited, edit); });
      }
      action('Reply', function () { setReply(m); el('message').focus(); });
      action('Forward', function () { openForward(m); });
      var react = node('button', 'React', 'message-menu-item');
      react.type = 'button';
      react.onclick = picker;
      panel.appendChild(react);
    }
    function picker() {
      panel.textContent = '';
      var back = node('button', 'Back', 'message-menu-item');
      back.type = 'button'; back.onclick = function () { actions(); panel.firstChild.focus(); };
      var search = node('input');
      search.type = 'search'; search.placeholder = 'Find emoji';
      search.setAttribute('aria-label', 'Find emoji');
      var grid = node('div', '', 'emoji-grid');
      function render() {
        grid.textContent = '';
        var query = search.value.trim().toLowerCase();
        var emojis = typeof unicodeEmojiData !== 'undefined' ? unicodeEmojiData : [['👍', 'thumbs up'], ['❤️', 'heart'], ['😂', 'laugh']];
        emojis.filter(function (item) { return !query || item[1].toLowerCase().indexOf(query) !== -1 || item[0] === query; })
          .slice(0, 100).forEach(function (item) {
            var b = node('button', item[0]);
            b.type = 'button'; b.title = item[1]; b.setAttribute('aria-label', item[1]);
            b.onclick = function () {
              b.disabled = true;
              api('/channels/' + m.channel_id + '/messages/' + m.id + '/reactions/' + encodeURIComponent(item[0]) + '/@me', function () {
                closeMessageMenu();
                if (room && room.id === m.channel_id) feed(true);
              }, null, 'PUT', function () { b.disabled = false; });
            };
            grid.appendChild(b);
          });
      }
      search.oninput = render;
      [back, search, grid].forEach(function (n) { panel.appendChild(n); });
      render(); search.focus();
    }
    trigger.onclick = function () {
      var wasOpen = activeMessageMenu && activeMessageMenu.trigger === trigger;
      closeMessageMenu();
      if (wasOpen) return;
      actions();
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      activeMessageMenu = { panel: panel, trigger: trigger };
      panel.firstChild.focus();
    };
    controls.appendChild(trigger); controls.appendChild(panel); row.appendChild(controls);
  }

  function draw(m, destination) {
    if (!m || !m.author) return;
    var row = node('article', '', 'message'), body = node('div', '', 'body');
    var face = avatar(m.author), name = node('button', displayName(m.author), 'author');
    face.onclick = name.onclick = function () { profile(m.author.id); };
    body.appendChild(name);
    body.appendChild(node('time', new Date(m.timestamp).toLocaleString()));
    if (m.type === 7) body.appendChild(node('p', 'Welcome ' + displayName(m.author) + ' to the server'));
    if (m.referenced_message) {
      var ref = m.referenced_message;
      body.appendChild(node('blockquote', (ref.author ? displayName(ref.author) + ' ' : '') + (ref.content || 'Referenced message')));
    }
    var content = node('div', '', 'content');
    content.appendChild(formattedMessage(m.content, m));
    body.appendChild(content);
    appendEmbeds(body, m.embeds);
    (m.message_snapshots || []).forEach(function (snapshot) {
      var message = snapshot.message || {};
      var box = node('div', '', 'card');
      box.appendChild(node('strong', 'Forwarded message'));
      box.appendChild(formattedMessage(message.content, message));
      appendEmbeds(box, message.embeds);
      body.appendChild(box);
    });
    var edited = node('small', m.edited_timestamp ? '(edited)' : '', 'edited');
    body.appendChild(edited);
    if (m.id && room) messageMenu(row, m, content, edited);
    (m.attachments || []).forEach(function (a) {
      var link = node('a', '[' + a.filename + ']');
      link.href = a.url;
      link.target = '_blank';
      link.rel = 'noopener';
      if (prefs.media === 'thumbs' && /^image\//.test(a.content_type || '')) {
        var img = node('img', undefined, 'thumb');
        img.src = a.url;
        img.alt = a.filename;
        link.textContent = '';
        link.appendChild(img);
      }
      body.appendChild(link);
    });
    appendReactions(body, m);
    appendMessageComponents(body, m.components);
    row.appendChild(face);
    row.appendChild(body);
    (destination || el('feed')).appendChild(row);
  }

  function editor(m, content, edited, edit) {
    var box = node('form', '', 'editor'), input = node('textarea');
    var saveButton = node('button', 'Save'), cancel = node('button', 'Cancel');
    var error = node('p'), channel = room.id;
    input.value = m.content;
    input.rows = 3;
    input.maxLength = 4000;
    input.setAttribute('aria-label', 'Edit message');
    saveButton.type = 'submit';
    cancel.type = 'button';
    error.setAttribute('role', 'alert');
    function close() {
      box.parentNode.removeChild(box);
      content.hidden = edit.hidden = false;
    }
    cancel.onclick = close;
    box.onsubmit = function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text && !(m.attachments || []).length) {
        error.textContent = 'A message can’t be empty.';
        return;
      }
      if (text === m.content) return close();
      saveButton.disabled = cancel.disabled = true;
      error.textContent = '';
      api('/channels/' + channel + '/messages/' + m.id, function (updated) {
        m.content = updated.content;
        content.textContent = '';
        content.appendChild(formattedMessage(updated.content, updated));
        edited.textContent = '(edited)';
        close();
      }, { content: text }, 'PATCH', function (message) {
        saveButton.disabled = cancel.disabled = false;
        error.textContent = message;
      });
    };
    [input, saveButton, cancel, error].forEach(function (n) { box.appendChild(n); });
    content.parentNode.insertBefore(box, content);
    content.hidden = edit.hidden = true;
    input.focus();
  }

  function card(title, text) {
    var c = node('div', '', 'card');
    c.appendChild(node('h3', title));
    if (text) c.appendChild(node('p', text));
    el('profileBody').appendChild(c);
    return c;
  }

  function profile(id) {
    var gid = room && room.guild;
    api('/users/' + id, function (u) {
      var box = el('profileBody'), banner = node('div', '', 'banner');
      box.textContent = '';
      if (u.accent_color !== null && u.accent_color !== undefined)
        banner.style.backgroundColor = '#' + ('000000' + u.accent_color.toString(16)).slice(-6);
      if (u.banner) banner.style.backgroundImage = 'url(' + cdn('banners', u.id, u.banner, 480) + ')';
      box.appendChild(banner);
      box.appendChild(avatar(u, 'big'));
      var title = node('h2', displayName(u));
      box.appendChild(title);
      box.appendChild(node('p', u.username + (u.bot ? ' (bot)' : '')));
      card('Member since', new Date(Number(u.id) / 4194304 + 1420070400000).toLocaleDateString());
      if (me && u.id !== me.id && !u.bot) {
        var b = node('button', 'Message');
        b.onclick = function () {
          api('/users/@me/channels', function (c) {
            var previous = dms.filter(function (x) { return x.id === c.id; })[0];
            var d = { id: c.id, name: displayName(u), icon: u.avatar ? cdn('avatars', u.id, u.avatar, 128) : null,
              lastMessageId: c.last_message_id || (previous && previous.lastMessageId) || null };
            openedDms.push(d.id);
            dms = dms.filter(function (x) { return x.id !== d.id; });
            dms.unshift(d);
            save('inkcord_dms', dms);
            el('profile').hidden = true;
            open(d);
            showDms();
          }, { recipient_id: u.id });
        };
        box.appendChild(b);
      }
      el('profile').hidden = false;
      el('closeProfile').focus();
      if (gid) api('/guilds/' + gid + '/members/' + id, function (member) {
        if (member.nick) title.textContent = member.nick;
        card('Joined this server', new Date(member.joined_at).toLocaleDateString());
        var c = card('Roles', member.roles.length ? '' : 'None');
        member.roles.forEach(function (r) { c.appendChild(node('span', roles[r] || 'Role', 'role')); });
      });
    });
  }

  function apply() {
    document.body.className = (prefs.dark === 'dark' ? 'dark ' : '') + (prefs.font === 'serif' ? 'serif ' : '') +
      ({ Small: 'small', Large: 'large', 'Extra Large': 'extra' }[prefs.size] || '');
  }
  Object.keys(defaults).forEach(function (k) {
    el(k).value = prefs[k];
    el(k).onchange = function () {
      prefs[k] = this.value;
      save('inkcord_preferences', prefs);
      apply();
      cursors = [];
      feed();
    };
  });

  el('home').onclick = showDms;
  el('refreshChat').onclick = function () { feed(); };
  el('older').onclick = function () { if (oldest) { cursors.push(oldest); feed(); } };
  el('newer').onclick = function () { cursors.pop(); feed(); };
  function setReply(message) {
    replyTo = message;
    var bar = el('replyBar');
    bar.hidden = !message;
    bar.textContent = '';
    if (!message) return;
    bar.appendChild(node('span', 'Replying to ' + displayName(message.author) + ': ' + (message.content || 'Attachment')));
    var cancel = node('button', 'Cancel');
    cancel.type = 'button';
    cancel.onclick = function () { setReply(null); };
    bar.appendChild(cancel);
  }
  function option(select, value, label) {
    var item = node('option', label);
    item.value = value;
    select.appendChild(item);
  }
  function openForward(message) {
    forwardMessage = message;
    forwardTarget = null;
    var select = el('forwardDestination');
    select.textContent = '';
    option(select, '', 'Choose a conversation');
    dms.forEach(function (d) { option(select, 'dm:' + d.id, d.name); });
    guilds.forEach(function (g) { option(select, 'guild:' + g.id, g.name); });
    el('forwardChannelLabel').hidden = true;
    el('forwardStatus').textContent = '';
    el('forwardPanel').hidden = false;
    select.focus();
  }
  el('forwardDestination').onchange = function () {
    var value = this.value, mine = ++forwardTicket;
    forwardTarget = null;
    el('forwardChannelLabel').hidden = true;
    el('forwardChannel').textContent = '';
    el('forwardStatus').textContent = '';
    if (value.indexOf('dm:') === 0) forwardTarget = value.slice(3);
    if (value.indexOf('guild:') === 0) {
      el('forwardStatus').textContent = 'Loading channels…';
      api('/guilds/' + value.slice(6) + '/channels', function (channels) {
        if (mine !== forwardTicket) return;
        var select = el('forwardChannel');
        option(select, '', 'Choose a channel');
        channels.filter(function (c) { return c.type === 0 || c.type === 5; })
          .sort(function (a, b) { return a.position - b.position; })
          .forEach(function (c) { option(select, c.id, '# ' + c.name); });
        el('forwardChannelLabel').hidden = false;
        el('forwardStatus').textContent = '';
      }, null, 'GET', function (message) { if (mine === forwardTicket) el('forwardStatus').textContent = message; });
    }
  };
  el('forwardChannel').onchange = function () { forwardTarget = this.value || null; };
  function closeForward() {
    forwardTicket++;
    forwardMessage = forwardTarget = null;
    el('forwardPanel').hidden = true;
  }
  el('cancelForward').onclick = closeForward;
  el('forwardForm').onsubmit = function (e) {
    e.preventDefault();
    if (!forwardMessage || !forwardTarget) {
      el('forwardStatus').textContent = 'Choose a destination first.';
      return;
    }
    var message = forwardMessage, target = forwardTarget, button = e.target.querySelector('button[type="submit"]');
    button.disabled = true;
    api('/channels/' + target + '/messages', function (sent) {
      button.disabled = false;
      if (sent && sent.id) recordDmMessage(target, sent.id);
      closeForward();
      if (room && room.id === target) feed();
    }, { message_reference: { type: 1, message_id: message.id, channel_id: message.channel_id } }, 'POST', function (error) {
      button.disabled = false;
      el('forwardStatus').textContent = error;
    });
  };
  el('composer').onsubmit = function (e) {
    e.preventDefault();
    var text = el('message').value.trim(), target = room;
    if (!text || !target || sending) return;
    var button = e.target.querySelector('button[type="submit"]');
    var reference = replyTo;
    var payload = { content: text, allowed_mentions: { parse: [], replied_user: false } };
    if (reference) payload.message_reference = { message_id: reference.id, channel_id: target.id };
    sending = true;
    button.disabled = true;
    var reset = function () { sending = false; button.disabled = false; };
    api('/channels/' + target.id + '/messages', function (sent) {
      reset();
      if (sent && sent.id) recordDmMessage(target.id, sent.id);
      if (drafts[target.id] && drafts[target.id].trim() === text) drafts[target.id] = '';
      if (room !== target) return;
      if (el('message').value.trim() === text) el('message').value = '';
      if (replyTo === reference) setReply(null);
      cursors = [];
      feed();
    }, payload, 'POST', reset);
  };
  setInterval(function () {
    if (document.hidden) return;
    if (me) loadDms();
    if (room && !cursors.length && !sending && !activeMessageMenu && !document.querySelector('.editor')) feed(true);
  }, 30000);
  el('settingsButton').onclick = function () { el('settings').hidden = false; el('dark').focus(); };
  function hideToken() {
    el('tokenText').value = '';
    el('tokenStatus').textContent = '';
    el('tokenBox').hidden = true;
  }
  function copyToken() {
    var input = el('tokenText');
    function done() { el('tokenStatus').textContent = 'Token copied.'; }
    // Fallback for plain http and older browsers.
    function manual() {
      input.focus();
      input.select();
      input.setSelectionRange(0, input.value.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      if (ok) return done();
      el('tokenStatus').textContent = 'Couldn’t copy. Tap the button again, or copy the selected text yourself.';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(input.value).then(done, manual);
    else manual();
  }
  el('copyToken').onclick = function () {
    // Copy straight away if it is already showing, so the browser counts it as your tap.
    if (el('tokenText').value) return copyToken();
    var x = new XMLHttpRequest();
    x.open('POST', '/token');
    x.setRequestHeader('X-Inkcord', '1');
    x.onload = function () {
      if (x.status === 401) { location.href = '/login'; return; }
      if (el('settings').hidden) return;
      var data;
      try { data = JSON.parse(x.responseText); } catch (e) { data = {}; }
      if (x.status !== 200 || !data.token) {
        el('tokenStatus').textContent = 'Couldn’t get the token. Restart the server and try again.';
        return;
      }
      el('tokenText').value = data.token;
      el('tokenBox').hidden = false;
      copyToken();
    };
    x.onerror = function () { el('tokenStatus').textContent = 'Cannot reach the Inkcord server.'; };
    x.send();
  };
  el('closeSettings').onclick = function () { el('settings').hidden = true; hideToken(); };
  el('closeProfile').onclick = function () { el('profile').hidden = true; };
  el('clear').onclick = function () {
    try { localStorage.removeItem('inkcord_preferences'); localStorage.removeItem('inkcord_dms'); } catch (e) {}
    location.reload();
  };
  el('logout').onclick = function () {
    var x = new XMLHttpRequest();
    x.open('POST', '/logout');
    x.onload = x.onerror = function () { location.href = '/login'; };
    x.send();
  };
  el('refreshScreen').onclick = function () {
    el('flash').style.display = 'block';
    setTimeout(function () { el('flash').style.display = 'none'; }, 300);
  };
  document.onkeydown = function (e) {
    if (e.keyCode === 27) {
      if (activeMessageMenu) {
        var trigger = activeMessageMenu.trigger;
        closeMessageMenu();
        trigger.focus();
        return;
      }
      el('settings').hidden = el('profile').hidden = true;
      closeForward();
      hideToken();
    }
  };
  document.onclick = closeMessageMenu;

  apply();
  showDms();
  api('/users/@me', function (u) { me = u; feed(); loadDms(); });
  api('/users/@me/guilds', function (list) {
    guilds = list;
    list.forEach(function (g) {
      var b = node('button', '', 'server');
      b.title = g.name;
      b.setAttribute('aria-label', g.name);
      picture(b, g.icon && cdn('icons', g.id, g.icon, 128), g.name);
      b.onclick = function () { mark(b); showGuild(g); };
      el('servers').appendChild(b);
    });
  });
})();
