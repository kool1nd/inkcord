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

  var defaults = { dark: 'dark', font: 'sans', size: 'Medium', media: 'click', count: '25' };
  var prefs = load('inkcord_preferences', {});
  Object.keys(defaults).forEach(function (k) { prefs[k] = prefs[k] || defaults[k]; });
  if (prefs.media === 'thumbs' || prefs.media === 'links') prefs.media = 'click';
  var dms = load('inkcord_dms', []);
  var openedDms = [];
  var guild = null, room = null, cursors = [], oldest = null, roles = {}, me = null, ticket = 0;
  var renderedMessages = {};
  var channelNames = {}, lastMessageState = '', sending = false, replyTo = null, drafts = {}, editing = null;
  var channelNameLoads = {};
  var feedRequests = 0, nextFeedPoll = 0;
  var guilds = [], forwardMessage = null, forwardTarget = null, forwardTicket = 0;
  var activeMessageMenu = null;
  var olderControl = el('olderControl');
  var newerControl = el('newerControl');
  var layout = [], expanded = load('inkcord_expanded', {}), folderSettings = null;
  var loadedImages = {}, selectedServer = null, localProfiles = load('inkcord_profile_details', {});
  var pendingRoom = load('inkcord_last_room', null), guildsLoaded = false, navigation = 0;
  var dmRead = {};
  var channelRead = {}, refreshChannels = null;
  var activeBoard = null, boardTicket = 0, boardCursor = null, boardLoading = false;
  var sidebarCollapsed = load('inkcord_sidebar_collapsed', { servers: false, directMessages: false, channels: {} });
  sidebarCollapsed.channels = sidebarCollapsed.channels || {};

  el('backToDirectory').onclick = function () {
    el('app').className = '';
    el('sideTitle').focus();
  };

  function updateSidebarToggles() {
    var channels = el('toggleChannels');
    var channelsHidden = guild ? !!sidebarCollapsed.channels[guild.id] : !!sidebarCollapsed.directMessages;
    el('sidebar').className = channelsHidden ? 'sidebar-is-collapsed' : '';
    var sectionName = guild ? 'Channels' : 'Direct messages';
    channels.textContent = '';
    channels.appendChild(node('span', channelsHidden ? '›' : '‹', 'toggle-arrow'));
    channels.appendChild(node('span', sectionName, 'toggle-label'));
    channels.setAttribute('aria-label', (channelsHidden ? 'Expand ' : 'Collapse ') + sectionName.toLowerCase());
    channels.title = (channelsHidden ? 'Expand ' : 'Collapse ') + sectionName.toLowerCase();
    channels.setAttribute('aria-expanded', String(!channelsHidden));
    el('directory').hidden = channelsHidden;
  }
  el('toggleChannels').onclick = function () {
    if (guild) sidebarCollapsed.channels[guild.id] = !sidebarCollapsed.channels[guild.id];
    else sidebarCollapsed.directMessages = !sidebarCollapsed.directMessages;
    save('inkcord_sidebar_collapsed', sidebarCollapsed);
    updateSidebarToggles();
  };

  function dmUnread(d) {
    return !!(d.lastMessageId && dmRead[d.id] && compareMessageIds(d.lastMessageId, dmRead[d.id]) > 0);
  }
  function updateDmBadge() {
    var home = el('home'), unread = dms.some(dmUnread);
    home.className = 'server' + (!guild ? ' on' : '') + (unread ? ' has-unread' : '');
    home.setAttribute('aria-label', unread ? 'Direct messages, unread' : 'Direct messages');
  }
  function readDm(id, messageId) {
    if (!me || !messageId || !dms.some(function (d) { return d.id === id; })) return;
    if (!dmRead[id] || compareMessageIds(messageId, dmRead[id]) > 0) {
      dmRead[id] = messageId;
      save('inkcord_dm_read_' + me.id, dmRead);
      if (!guild) showDms();
    }
    updateDmBadge();
  }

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
      if (fail) fail(el('status').textContent, x.status, data);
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
    return b;
  }
  function mark(button) {
    var all = document.querySelectorAll('.server'), i;
    for (i = 0; i < all.length; i++) all[i].classList.remove('on');
    button.classList.add('on');
  }

  // Discord supplies an ordered list of folders and standalone guild entries.
  function discordLayout(settings, servers) {
    var available = {}, seen = {}, result = [];
    servers.forEach(function (g) { available[g.id] = true; });
    function take(id) {
      id = String(id);
      if (!available[id] || seen[id]) return false;
      seen[id] = true;
      return true;
    }
    (Array.isArray(settings.guild_folders) ? settings.guild_folders : []).forEach(function (folder, index) {
      if (!folder || !Array.isArray(folder.guild_ids)) return;
      var ids = folder.guild_ids.map(String).filter(take);
      if (!ids.length) return;
      if (folder.id == null && ids.length === 1) result.push({ id: ids[0] });
      else result.push({
        id: 'discord-folder-' + (folder.id == null ? 'index-' + index : folder.id),
        name: folder.name || 'Server folder', color: folder.color, servers: ids
      });
    });
    (Array.isArray(settings.guild_positions) ? settings.guild_positions : []).forEach(function (id) {
      if (take(id)) result.push({ id: String(id) });
    });
    servers.forEach(function (g) { if (take(g.id)) result.push({ id: g.id }); });
    return result;
  }
  function updateServerLayout() {
    layout = discordLayout(folderSettings || {}, guilds);
    if (selectedServer) layout.forEach(function (item) {
      if (item.servers && item.servers.indexOf(selectedServer) !== -1) expanded[item.id] = true;
    });
    renderServers();
  }
  function renderServers() {
    var rail = el('servers');
    rail.textContent = '';
    function pingCount(g) {
      var count = Number(g && g.mention_count);
      return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
    }
    function pingBadge(parent, count) {
      if (!count) return;
      parent.appendChild(node('span', String(count), 'ping-badge'));
    }
    function serverById(id) {
      return guilds.filter(function (item) { return item.id === id; })[0];
    }
    function serverButton(id, parent) {
      var g = serverById(id);
      if (!g) return;
      var b = node('button', '', 'server' + (g.icon ? ' has-image' : ' no-image') + (selectedServer === id ? ' on' : ''));
      var count = pingCount(g);
      b.title = g.name; b.setAttribute('aria-label', g.name + (count ? ', ' + count + ' direct pings' : ''));
      picture(b, g.icon && cdn('icons', g.id, g.icon, 128), g.name);
      pingBadge(b, count);
      b.onclick = function () { pendingRoom = null; selectedServer = id; mark(b); showGuild(g); };
      parent.appendChild(b);
    }
    layout.forEach(function (item) {
      if (!item.servers) return serverButton(item.id, rail);
      var group = node('div', '', 'server-folder');
      var toggle = node('button', '', 'folder-toggle');
      toggle.setAttribute('aria-expanded', String(!!expanded[item.id]));
      toggle.appendChild(node('span', item.name, 'folder-name'));
      var count = item.servers.reduce(function (total, id) { return total + pingCount(serverById(id)); }, 0);
      pingBadge(toggle, count);
      toggle.setAttribute('aria-label', item.name + (count ? ', ' + count + ' direct pings' : ''));
      toggle.onclick = function () {
        expanded[item.id] = !expanded[item.id];
        save('inkcord_expanded', expanded); renderServers();
      };
      group.appendChild(toggle);
      if (expanded[item.id]) {
        var children = node('div', '', 'folder-servers');
        item.servers.forEach(function (id) { serverButton(id, children); });
        group.appendChild(children);
      }
      rail.appendChild(group);
    });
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
        // Establish a baseline for conversations with no local read history.
        if (!dmRead[d.id] && d.lastMessageId) dmRead[d.id] = d.lastMessageId;
      });
      if (me) save('inkcord_dm_read_' + me.id, dmRead);
      updateDmBadge();
      openedDms = [];
      save('inkcord_dms', dms);
      if (!guild) showDms();
      if (me && pendingRoom && pendingRoom.user === me.id && !pendingRoom.guild) {
        var previous = dms.filter(function (d) { return d.id === pendingRoom.id; })[0];
        pendingRoom = null;
        if (previous) { open(previous); showDms(); }
      }
    });
  }

  function showDms() {
    closeComposePicker();
    guild = null;
    refreshChannels = null;
    updateSidebarToggles();
    selectedServer = null;
    mark(el('home'));
    updateDmBadge();
    el('sideTitle').textContent = 'Direct messages';
    el('directory').textContent = '';
    if (!dms.length) el('directory').appendChild(node('p', 'Open someone’s profile in a server and choose Message.'));
    dms.slice().sort(function (a, b) { return compareMessageIds(b.lastMessageId, a.lastMessageId); }).forEach(function (d) {
      var button = node('button', '', 'entry dm-entry' + (room && room.id === d.id ? ' on' : ''));
      var icon = node('span', '', 'dm-icon' + (dmUnread(d) ? ' has-unread' : ''));
      if (dmUnread(d)) button.setAttribute('aria-label', d.name + ', unread');
      icon.setAttribute('aria-hidden', 'true');
      picture(icon, d.icon, d.name || 'Direct message');
      button.appendChild(icon);
      button.appendChild(node('span', d.name, 'dm-name'));
      button.onclick = function () { open(d); showDms(); };
      el('directory').appendChild(button);
    });
  }

  function channelSections(channels) {
    function order(a, b) {
      return (a.position || 0) - (b.position || 0) || compareMessageIds(a.id, b.id);
    }
    var categories = channels.filter(function (c) { return c.type === 4; }).sort(order);
    var sections = categories.map(function (c) { return { category: c, channels: [] }; });
    var root = { category: null, channels: [] };
    channels.filter(function (c) { return c.type === 0 || c.type === 5 || c.type === 15; }).sort(order).forEach(function (c) {
      var section = sections.filter(function (s) { return s.category.id === c.parent_id; })[0] || root;
      section.channels.push(c);
    });
    return (root.channels.length ? [root] : []).concat(sections);
  }
  function showGuild(g, restoreId) {
    closeComposePicker();
    var currentNavigation = ++navigation;
    guild = g;
    if (!restoreId) el('app').className = '';
    refreshChannels = null;
    updateSidebarToggles();
    el('sideTitle').textContent = g.name;
    el('directory').textContent = '';
    api('/guilds/' + g.id + '/roles', function (list) {
      list.forEach(function (r) { roles[r.id] = r.name; });
    });
    api('/guilds/' + g.id + '/channels', function (list) {
      if (guild !== g) return;
      list.forEach(function (c) { channelNames[c.id] = c.name; });
      function updateChannelReads(channels) {
        channels.forEach(function (c) {
          if (c.type === 0 || c.type === 5 || c.type === 15) {
            if (!Object.prototype.hasOwnProperty.call(channelRead, c.id)) {
              channelRead[c.id] = c.last_message_id || '';
            } else if (c.last_message_id && room && room.id === c.id && !document.hidden &&
                       compareMessageIds(c.last_message_id, channelRead[c.id]) > 0) {
              channelRead[c.id] = c.last_message_id;
            }
          }
        });
        if (me) save('inkcord_channel_read_' + me.id, channelRead);
      }
      updateChannelReads(list);
      if (restoreId && currentNavigation === navigation) {
        var previous = list.filter(function (c) { return c.id === restoreId && (c.type === 0 || c.type === 5); })[0];
        if (previous) open({ id: previous.id, name: '# ' + previous.name, guild: g.id });
        else {
          var saved = load('inkcord_last_room', null);
          var parent = saved && list.filter(function (c) {
            return c.type === 15 && (c.id === restoreId || c.id === saved.parentBoard);
          })[0];
          if (parent) {
            openBoard(parent, g.id);
            if (saved.parentBoard && saved.id === restoreId) {
              open({ id: restoreId, name: saved.name || 'Post', guild: g.id, parentBoard: parent.id });
            }
          }
        }
      }
      function draw() {
        el('directory').textContent = '';
        channelSections(list).forEach(function (section) {
          if (section.category) el('directory').appendChild(node('h2', section.category.name, 'channel-category'));
          section.channels.forEach(function (c) {
            var unread = !!(c.last_message_id && compareMessageIds(c.last_message_id, channelRead[c.id]) > 0);
            var button = entry((c.type === 15 ? '▤ ' : '# ') + c.name, (room && room.id === c.id) || (activeBoard && activeBoard.id === c.id), function () {
              if (c.type === 15) { openBoard(c, g.id); draw(); return; }
              if (c.last_message_id) {
                channelRead[c.id] = c.last_message_id;
                if (me) save('inkcord_channel_read_' + me.id, channelRead);
              }
              open({ id: c.id, name: '# ' + c.name, guild: g.id });
              draw();
            });
            button.className += ' channel-entry' + (unread ? ' has-channel-unread' : '');
            if (unread) button.setAttribute('aria-label', c.name + ', unread messages');
          });
        });
      }
      refreshChannels = function () {
        api('/guilds/' + g.id + '/channels', function (fresh) {
          if (guild !== g || !Array.isArray(fresh)) return;
          if (JSON.stringify(fresh) === JSON.stringify(list)) return;
          list = fresh;
          updateChannelReads(list);
          draw();
        });
      };
      draw();
    });
  }

  function boardMode(enabled) {
    el('postBoard').hidden = !enabled;
    el('feed').hidden = enabled;
    el('composer').hidden = enabled;
    el('backToBoard').hidden = enabled || !activeBoard;
  }

  function openBoard(channel, guildId) {
    if (room) drafts[room.id] = el('message').value;
    closeComposePicker();
    closeMessageMenu();
    if (editing) finishEdit();
    navigation++;
    ticket++;
    room = null;
    activeBoard = { id: channel.id, name: channel.name, guild: guildId, channel: channel };
    el('app').className = 'conversation-open';
    el('chatTitle').textContent = channel.name;
    el('boardTopic').textContent = channel.topic || '';
    el('boardTopic').hidden = !channel.topic;
    el('postForm').hidden = true;
    boardMode(true);
    if (me) save('inkcord_last_room', { id: channel.id, guild: guildId, user: me.id });
    loadBoard();
  }

  function renderPosts(target, posts, channel) {
    posts.forEach(function (post) {
      var card = node('button', '', 'board-post');
      card.type = 'button';
      card.appendChild(node('strong', post.name || 'Untitled post'));
      var tags = (post.applied_tags || []).map(function (id) {
        var tag = (channel.available_tags || []).filter(function (t) { return t.id === id; })[0];
        return tag && tag.name;
      }).filter(Boolean);
      var details = [];
      if (tags.length) details.push(tags.join(', '));
      if (typeof post.message_count === 'number') details.push(post.message_count + ' messages');
      if (post.thread_metadata && post.thread_metadata.archived) details.push('Archived');
      if (details.length) card.appendChild(node('span', details.join(' · '), 'board-meta'));
      card.onclick = function () {
        open({ id: post.id, name: post.name || 'Post', guild: activeBoard.guild, parentBoard: activeBoard.id });
      };
      target.appendChild(card);
    });
  }

  function loadBoard() {
    if (!activeBoard) return;
    var board = activeBoard, mine = ++boardTicket;
    boardCursor = null;
    boardLoading = true;
    el('activePosts').textContent = '';
    el('archivedPosts').textContent = '';
    el('morePosts').hidden = true;
    el('boardStatus').textContent = 'Loading posts…';
    api('/guilds/' + board.guild + '/threads/active', function (data) {
      if (mine !== boardTicket || activeBoard !== board) return;
      var posts = (data.threads || []).filter(function (t) { return t.parent_id === board.id; });
      renderPosts(el('activePosts'), posts, board.channel);
      if (!posts.length) el('activePosts').appendChild(node('p', 'No active posts.'));
      el('boardStatus').textContent = '';
    }, null, 'GET', function (error) {
      if (mine === boardTicket) el('boardStatus').textContent = error;
    });
    loadArchived(board, mine);
  }

  function loadArchived(board, mine) {
    var path = '/channels/' + board.id + '/threads/archived/public?limit=50' +
      (boardCursor ? '&before=' + encodeURIComponent(boardCursor) : '');
    boardLoading = true;
    el('morePosts').disabled = true;
    api(path, function (data) {
      if (mine !== boardTicket || activeBoard !== board) return;
      boardLoading = false;
      var posts = data.threads || [];
      renderPosts(el('archivedPosts'), posts, board.channel);
      if (!posts.length && !boardCursor) el('archivedPosts').appendChild(node('p', 'No archived posts.'));
      var last = posts[posts.length - 1];
      boardCursor = last && last.thread_metadata && last.thread_metadata.archive_timestamp;
      el('morePosts').hidden = !(data.has_more && boardCursor);
      el('morePosts').disabled = false;
    }, null, 'GET', function (error) {
      if (mine !== boardTicket) return;
      boardLoading = false;
      el('morePosts').disabled = false;
      el('boardStatus').textContent = error;
    });
  }

  el('refreshBoard').onclick = loadBoard;
  el('morePosts').onclick = function () { if (activeBoard && boardCursor && !boardLoading) loadArchived(activeBoard, boardTicket); };
  el('backToBoard').onclick = function () {
    if (activeBoard) openBoard(activeBoard.channel, activeBoard.guild);
  };
  el('newPost').onclick = function () {
    if (!activeBoard) return;
    var tags = activeBoard.channel.available_tags || [], select = el('postTag');
    select.textContent = '';
    option(select, '', 'No tag');
    tags.forEach(function (tag) { option(select, tag.id, tag.name); });
    select.value = '';
    el('postTagLabel').hidden = !tags.length;
    el('postForm').hidden = false;
    el('postTitle').focus();
  };
  el('cancelPost').onclick = function () { el('postForm').hidden = true; };
  el('postForm').onsubmit = function (e) {
    e.preventDefault();
    var board = activeBoard, title = el('postTitle').value.trim(), content = el('postContent').value.trim();
    if (!board || !title || !content) return;
    var button = e.target.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    var payload = { name: title, message: { content: content, allowed_mentions: allowedRoleMentions(content) } };
    if (el('postTag').value) payload.applied_tags = [el('postTag').value];
    api('/channels/' + board.id + '/threads', function (post) {
      button.disabled = false;
      if (activeBoard !== board || room) return;
      el('postTitle').value = el('postContent').value = '';
      el('postForm').hidden = true;
      if (!post.id) return;
      open({ id: post.id, name: post.name || title, guild: board.guild, parentBoard: board.id });
    }, payload, 'POST', function (error) {
      button.disabled = false;
      el('boardStatus').textContent = error;
    });
  };

  function open(r, messageId) {
    if (editing) finishEdit();
    closeComposePicker();
    navigation++;
    pendingRoom = null;
    if (me) {
      var savedRoom = { id: r.id, guild: r.guild || null, user: me.id };
      if (r.parentBoard) { savedRoom.parentBoard = r.parentBoard; savedRoom.name = r.name; }
      save('inkcord_last_room', savedRoom);
    }
    if (room) drafts[room.id] = el('message').value;
    room = r;
    if (!r.parentBoard) activeBoard = null;
    boardMode(false);
    el('app').className = 'conversation-open';
    renderedMessages = {};
    cursors = [];
    el('chatTitle').textContent = r.name;
    el('composer').hidden = false;
    el('message').value = drafts[r.id] || '';
    setReply(null);
    el('feed').textContent = '';
    if (messageId) cursors.push((BigInt(messageId) + 1n).toString());
    feed(false, messageId ? { messageId: messageId } : undefined);
  }

  function feed(silent, position) {
    if (!room) return;
    if (!silent) closeMessageMenu();
    var mine = ++ticket, before = cursors[cursors.length - 1], count = Number(prefs.count);
    feedRequests++;
    function finishFeed() { feedRequests--; }
    if (!silent) {
      olderControl.hidden = newerControl.hidden = true;
    }
    api('/channels/' + room.id + '/messages?limit=' + count + (before ? '&before=' + before : ''), function (list) {
      finishFeed();
      if (mine !== ticket || !Array.isArray(list)) return;
      if (!before && list.length) {
        recordDmMessage(room.id, list[0].id);
        if (!document.hidden) readDm(room.id, list[0].id);
      }
      var state = JSON.stringify(list);
      if (silent && state === lastMessageState) return;
      var viewport = el('feed'), previousTop = viewport.scrollTop;
      var nearBottom = viewport.scrollHeight - viewport.clientHeight - previousTop <= 40;
      closeMessageMenu();
      lastMessageState = state;
      el('feed').textContent = '';
      renderedMessages = {};
      oldest = list.length ? list[list.length - 1].id : null;
      olderControl.hidden = list.length < count;
      if (!olderControl.hidden) viewport.appendChild(olderControl);
      newerControl.hidden = !cursors.length;
      list.slice().reverse().forEach(function (m) { draw(m); });
      if (!list.length) el('feed').appendChild(node('p', 'No messages here.'));
      if (!newerControl.hidden) viewport.appendChild(newerControl);
      if (position && position.messageId) {
        if (!focusMessage(position.messageId)) el('status').textContent = 'Original message unavailable.';
      } else if (silent) viewport.scrollTop = nearBottom ? viewport.scrollHeight : previousTop;
      else viewport.scrollTop = position === 'top' ? 0 : viewport.scrollHeight;
    }, null, 'GET', function (message, status, data) {
      finishFeed();
      if (status === 429) nextFeedPoll = Date.now() + Math.max(2, Number(data.retry_after) || 5) * 1000;
      else if (!status || status >= 500) nextFeedPoll = Date.now() + 10000;
    });
  }

  function flagAsset(emoji) {
    if (!/^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(emoji)) return null;
    return '/flags/' + Array.from(emoji).map(function (c) { return c.codePointAt(0).toString(16); }).join('-') + '.svg';
  }

  // Match complete emoji sequences, including joined emoji and skin tones.
  var emojiTrie = {};
  (typeof emojiArtNames !== 'undefined' ? emojiArtNames : []).forEach(function (name) {
    var branch = emojiTrie;
    name.split('-').filter(function (hex) { return hex !== 'fe0f'; }).forEach(function (hex) {
      var char = String.fromCodePoint(parseInt(hex, 16));
      branch = branch[char] || (branch[char] = {});
    });
    branch.asset = name;
  });
  (typeof unicodeEmojiData !== 'undefined' ? unicodeEmojiData : []).forEach(function (entry) {
    var branch = emojiTrie;
    Array.from(entry[0].replace(/\uFE0F/g, '')).forEach(function (char) {
      branch = branch[char] || (branch[char] = {});
    });
    if (!branch.asset) branch.label = entry[1];
  });
  function emojiMatch(chars, start) {
    if (!emojiTrie[chars[start]]) return null;
    var branch = emojiTrie, best = null, i = start;
    while (i < chars.length) {
      if (chars[i] === '\uFE0F') {
        if (!branch['\uFE0F']) { if (best && best.end === i) best.end++; i++; continue; }
      }
      branch = branch[chars[i]];
      if (!branch) break;
      i++;
      if (branch.asset || branch.label) best = { asset: branch.asset, label: branch.label, end: i };
    }
    return best;
  }
  function emojiImage(src, label, cls) {
    var img = node('img', undefined, cls || 'inline-emoji');
    img.src = src; img.alt = label; img.title = label;
    img.decoding = 'async';
    return img;
  }
  function unicodeImage(emoji) {
    var chars = Array.from(emoji), match = emojiMatch(chars, 0);
    return match && match.asset && match.end === chars.length ? '/emoji-art/' + match.asset + '.svg' : null;
  }
  function customEmojiUrl(id, animated) {
    return 'https://cdn.discordapp.com/emojis/' + id + '.' + (animated ? 'gif' : 'png') + '?size=48';
  }
  function appendEmojiText(parent, text) {
    var chars = Array.from(text), plain = '';
    function flush() {
      if (plain) { parent.appendChild(document.createTextNode(plain)); plain = ''; }
    }
    for (var i = 0; i < chars.length;) {
      var match = emojiMatch(chars, i);
      if (match) {
        flush();
        // Keep an unsupported joined or modified sequence together as native text.
        var end = match.end;
        while (end < chars.length) {
          if (/^[\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]$/u.test(chars[end])) end++;
          else if (chars[end] === '\u200d' && end + 1 < chars.length) {
            end += 2;
            if (chars[end] === '\ufe0f') end++;
          } else break;
        }
        if (end !== match.end) parent.appendChild(document.createTextNode(chars.slice(i, end).join('')));
        else if (match.asset) parent.appendChild(emojiImage('/emoji-art/' + match.asset + '.svg', chars.slice(i, match.end).join('')));
        else parent.appendChild(document.createTextNode(chars.slice(i, match.end).join('')));
        i = end;
      } else plain += chars[i++];
    }
    flush();
  }

  function formattedMessage(text, message, inlineOnly) {
    var fragment = document.createDocumentFragment();
    if (!text) return fragment;
    message = message || {};
    function inline(parent, value) {
      var tokens = value.split(/(\*\*\*[^\n]+?\*\*\*|\*\*[^\n]+?\*\*|__[^\n]+?__|~~[^\n]+?~~|\|\|[^\n]+?\|\||\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>]+|<a?:\w+:\d+>|<@&\d+>|<@!?\d+>|<#\d+>|<t:-?\d+(?::[tTdDfFR])?>)/u);
      tokens.forEach(function (part) {
        var match, item;
        if (!part) return;
        if (/^\*\*\*[\s\S]+\*\*\*$/.test(part)) {
          item = node('strong');
          var emphasis = node('em'); inline(emphasis, part.slice(3, -3)); item.appendChild(emphasis);
        } else if (/^(\*\*|__|~~|\|\|)[\s\S]+\1$/.test(part)) {
          var marker = part.slice(0, 2);
          item = node(({ '**': 'strong', '__': 'u', '~~': 's', '||': 'span' })[marker]);
          if (marker === '||') {
            item.className = 'spoiler'; item.tabIndex = 0;
            item.setAttribute('role', 'button'); item.setAttribute('aria-label', 'Reveal spoiler');
            item.onclick = function () { item.className = 'spoiler revealed'; item.setAttribute('aria-label', 'Spoiler revealed'); };
            item.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.onclick(); } };
          }
          inline(item, part.slice(2, -2));
        } else if (/^([*_])[^\n]+\1$/.test(part)) {
          item = node('em'); inline(item, part.slice(1, -1));
        } else if (/^`/.test(part)) item = node('code', part.slice(1, -1));
        else if ((match = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part))) {
          item = node('a', match[1]); item.href = match[2]; item.target = '_blank'; item.rel = 'noopener noreferrer';
        } else if (/^https?:\/\//.test(part)) {
          item = node('a', part); item.href = part; item.target = '_blank'; item.rel = 'noopener noreferrer';
          var channelLink = /^https?:\/\/(?:www\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)(?:\/\d+)?\/?$/.exec(part);
          if (channelLink && channelNames[channelLink[2]]) {
            item.textContent = '#' + channelNames[channelLink[2]];
            item.className = 'channel-mention';
          } else if (channelLink) {
            resolveChannelLink(item, channelLink[1], channelLink[2]);
          }
        } else if ((match = /^<(a?):(\w+):(\d+)>$/.exec(part))) {
          item = emojiImage(customEmojiUrl(match[3], !!match[1]), ':' + match[2] + ':');
        } else if ((match = /^<t:(-?\d+)(?::([tTdDfFR]))?>$/.exec(part))) {
          var date = new Date(Number(match[1]) * 1000);
          if (isNaN(date.getTime())) item = document.createTextNode(part);
          else {
            var style = match[2] || 'f', options = {
              t: { hour: 'numeric', minute: '2-digit' },
              T: { hour: 'numeric', minute: '2-digit', second: '2-digit' },
              d: { year: 'numeric', month: '2-digit', day: '2-digit' },
              D: { year: 'numeric', month: 'long', day: 'numeric' },
              f: { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' },
              F: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }
            };
            var label;
            if (style === 'R') {
              var seconds = Math.round((date.getTime() - Date.now()) / 1000);
              var units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
              var unit = units.filter(function (u) { return Math.abs(seconds) >= u[1]; })[0] || units[5];
              var amount = Math.round(Math.abs(seconds) / unit[1]);
              label = amount === 0 ? 'now' : seconds < 0 ? amount + ' ' + unit[0] + (amount === 1 ? '' : 's') + ' ago' : 'in ' + amount + ' ' + unit[0] + (amount === 1 ? '' : 's');
            } else label = date.toLocaleString(undefined, options[style]);
            item = node('time', label, 'message-timestamp');
            item.dateTime = date.toISOString(); item.title = date.toLocaleString();
          }
        } else if ((match = /^<@&(\d+)>$/.exec(part))) {
          item = node('span', '@' + (roles[match[1]] || match[1]), 'message-mention');
        } else if ((match = /^<@!?(\d+)>$/.exec(part))) {
          var user = (message.mentions || []).filter(function (u) { return u.id === match[1]; })[0];
          item = node('span', '@' + (user ? displayName(user) : match[1]), 'message-mention');
        } else if ((match = /^<#(\d+)>$/.exec(part))) {
          item = node('span', '#' + (channelNames[match[1]] || match[1]), 'channel-mention');
          var channelId = match[1];
          if (guild && channelNames[channelId]) {
            item.setAttribute('role', 'button'); item.tabIndex = 0;
            item.onclick = function () {
              var currentGuild = guild;
              if (!currentGuild) return;
              api('/guilds/' + currentGuild.id + '/channels', function (channels) {
                if (guild !== currentGuild || !Array.isArray(channels)) return;
                var channel = channels.filter(function (c) { return c.id === channelId && (c.type === 0 || c.type === 5); })[0];
                if (channel) open({ id: channel.id, name: '# ' + channel.name, guild: currentGuild.id });
              });
            };
            item.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.onclick(); } };
          }
        } else {
          appendEmojiText(parent, part);
          return;
        }
        parent.appendChild(item);
      });
    }
    if (inlineOnly) {
      inline(fragment, String(text).replace(/\s+/g, ' ').trim());
      return fragment;
    }
    var lines = String(text || '').split('\n'), list = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], block, match;
      if (/^\s*\x60\x60\x60/.test(line)) {
        list = null;
        var code = [];
        while (++i < lines.length && !/^\s*\x60\x60\x60/.test(lines[i])) code.push(lines[i]);
        block = node('pre'); block.appendChild(node('code', code.join('\n'))); fragment.appendChild(block);
      } else if ((match = /^\s*([-*]|\d+\.)\s+(.+)$/.exec(line))) {
        var kind = /\d/.test(match[1]) ? 'ol' : 'ul';
        if (!list || list.kind !== kind) {
          list = { kind: kind, element: node(kind) };
          if (kind === 'ol') list.element.start = parseInt(match[1], 10);
          fragment.appendChild(list.element);
        }
        block = node('li'); inline(block, match[2]); list.element.appendChild(block);
      } else {
        list = null;
        if (/^> /.test(line)) { block = node('blockquote'); inline(block, line.slice(2)); }
        else if ((match = /^(#{1,3}) (.*)$/.exec(line))) {
          block = node('h' + (match[1].length + 2)); inline(block, match[2]);
        } else { block = node('span'); inline(block, line); }
        fragment.appendChild(block);
        fragment.appendChild(document.createTextNode('\n'));
      }
    }
    return fragment;
  }

  function resolveChannelLink(link, guildId, channelId) {
    if (!guilds.some(function (g) { return g.id === guildId; })) return;
    if (channelNameLoads[guildId] === true) return;
    if (channelNameLoads[guildId]) {
      channelNameLoads[guildId].push({ link: link, id: channelId });
      return;
    }
    channelNameLoads[guildId] = [{ link: link, id: channelId }];
    api('/guilds/' + guildId + '/channels', function (channels) {
      var waiting = channelNameLoads[guildId] || [];
      channelNameLoads[guildId] = true;
      if (!Array.isArray(channels)) return;
      channels.forEach(function (c) { if (c.name) channelNames[c.id] = c.name; });
      waiting.forEach(function (entry) {
        if (channelNames[entry.id]) {
          entry.link.textContent = '#' + channelNames[entry.id];
          entry.link.className = 'channel-mention';
        }
      });
    }, null, 'GET', function () { delete channelNameLoads[guildId]; });
  }

  function formattingTools(input) {
    var tools = node('div', '', 'format-tools');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Text formatting');
    var more = node('button', 'More formatting', 'format-more');
    var extra = node('div', '', 'format-extra');
    more.type = 'button';
    more.setAttribute('aria-expanded', 'false');
    extra.hidden = true;
    extra.setAttribute('role', 'group');
    extra.setAttribute('aria-label', 'More formatting');
    more.onclick = function () {
      extra.hidden = !extra.hidden;
      more.setAttribute('aria-expanded', String(!extra.hidden));
    };
    function apply(before, after, linePrefix) {
      var start = input.selectionStart, end = input.selectionEnd, value = input.value;
      var selected = value.slice(start, end), replacement, selectionStart, selectionEnd;
      if (linePrefix) {
        start = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        var next = value.indexOf('\n', end);
        end = next < 0 ? value.length : next;
        selected = value.slice(start, end);
        replacement = selected.split('\n').map(function (line, index) {
          return (before === '1. ' ? (index + 1) + '. ' : before) + line;
        }).join('\n');
        selectionStart = start; selectionEnd = start + replacement.length;
      } else {
        replacement = before + selected + after;
        selectionStart = start + before.length; selectionEnd = selectionStart + selected.length;
      }
      if (input.maxLength > 0 && value.length - (end - start) + replacement.length > input.maxLength) return;
      input.setRangeText(replacement, start, end, 'preserve');
      input.focus(); input.setSelectionRange(selectionStart, selectionEnd);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    [
      ['Bold', 'Bold', '**', '**'], ['Italic', 'Italic', '*', '*'],
      ['Underline', 'Underline', '__', '__'], ['S', 'Strikethrough', '~~', '~~'],
      ['Code', 'Inline code', '`', '`'], ['Spoiler', 'Spoiler', '||', '||'],
      ['• List', 'Bulleted list', '- ', '', true], ['1. List', 'Numbered list', '1. ', '', true],
      ['Quote', 'Block quote', '> ', '', true]
    ].forEach(function (tool, index) {
      var button = node('button', tool[0]);
      button.type = 'button'; button.title = tool[1]; button.setAttribute('aria-label', tool[1]);
      button.onclick = function () { apply(tool[2], tool[3], tool[4]); };
      (index < 3 ? tools : extra).appendChild(button);
    });
    tools.appendChild(more);
    tools.appendChild(extra);
    input.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      var key = e.key.toLowerCase(), marker = { b: '**', i: '*', u: '__' }[key];
      if (marker) { e.preventDefault(); apply(marker, marker, false); }
    });
    return tools;
  }

  function showDialog(id) {
    el(id).hidden = false;
    el('dialogBackdrop').hidden = false;
  }
  function closeDialog(id) {
    el(id).hidden = true;
    el('dialogBackdrop').hidden = el('settings').hidden && el('profile').hidden &&
      el('imageViewer').hidden && el('forwardPanel').hidden;
    if (id === 'settings') hideToken();
    if (id === 'imageViewer') {
      el('largeImage').removeAttribute('src');
      el('largeImage').alt = '';
    }
  }
  function viewImage(url, name) {
    el('largeImage').src = url;
    el('largeImage').alt = name || 'Image';
    showDialog('imageViewer');
    el('closeImage').focus();
  }
  function imageAttachment(a) {
    var name = a.filename || 'Image', url = a.url;
    var box = node('div', '', 'image-attachment');
    var width = Math.min(400, Math.max(100, Number(a.width) || 300));
    var ratio = Number(a.width) > 0 && Number(a.height) > 0 ? a.width + ' / ' + a.height : '4 / 3';
    box.style.width = width + 'px';
    // Older Kindle browsers do not support CSS aspect-ratio.
    if ('aspectRatio' in box.style) box.style.aspectRatio = ratio;
    else {
      var height = Number(a.width) > 0 && Number(a.height) > 0 ? width * Number(a.height) / Number(a.width) : width * 0.75;
      box.style.height = Math.min(400, Math.max(80, height)) + 'px';
    }
    function loaded() {
      box.textContent = '';
      var preview = node('button', '', 'image-preview');
      preview.type = 'button'; preview.setAttribute('aria-label', 'Expand ' + name);
      var img = node('img'); img.src = url; img.alt = name;
      preview.appendChild(img);
      preview.onclick = function () { viewImage(url, name); };
      box.appendChild(preview);
    }
    if (loadedImages[url]) loaded();
    else {
      var button = node('button', 'Load image', 'load-image');
      button.type = 'button';
      button.onclick = function () { loadedImages[url] = true; loaded(); };
      box.appendChild(button);
    }
    return box;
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
      if (prefs.media !== 'files') {
        var image = embed.image || embed.thumbnail;
        if (image && image.url) body.appendChild(imageAttachment(image));
      }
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
        var label = emoji.name || 'Emoji';
        var src = emoji.id ? customEmojiUrl(emoji.id, !!emoji.animated) : unicodeImage(label);
        button.textContent = '';
        if (src) {
          button.appendChild(emojiImage(src, label));
          button.appendChild(document.createTextNode(' ' + reaction.count));
        } else button.textContent = label + ' ' + reaction.count;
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

  function positionMessageMenu(panel, trigger) {
    var anchor = trigger.getBoundingClientRect();
    var width = panel.offsetWidth, height = panel.offsetHeight;
    var left = Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8));
    var top = anchor.bottom + 4;
    if (top + height > window.innerHeight - 8) top = Math.max(8, anchor.top - height - 4);
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
  }

  var serverEmojiCache = {};
  function serverEmojiGroups(done) {
    if (!guild || !room || room.guild !== guild.id) { done([]); return; }
    var current = guild.id;
    var servers = me && Number(me.premium_type) > 0 ? guilds.slice() : [guild];
    if (!servers.length) { done([]); return; }
    var remaining = servers.length, groups = [], next = 0, active = 0;
    function finish(server, list) {
      if (Array.isArray(list)) groups.push({ server: server, emojis: list });
      active--;
      if (--remaining === 0) {
        if (!guild || guild.id !== current || !room || room.guild !== current) return done([]);
        done(groups);
      } else if (!pumping) pump();
    }
    var pumping = false;
    function pump() {
      pumping = true;
      while (active < 4 && next < servers.length) {
        var server = servers[next++];
        active++;
        if (serverEmojiCache[server.id]) finish(server, serverEmojiCache[server.id]);
        else (function (server) {
          api('/guilds/' + server.id + '/emojis', function (list) {
            if (Array.isArray(list)) serverEmojiCache[server.id] = list;
            finish(server, list);
          }, null, 'GET', function () { finish(server, []); });
        })(server);
      }
      pumping = false;
    }
    pump();
  }
  function makeEmojiPicker(choose, target) {
    var element = target || node('div', '', 'emoji-picker');
    var search = node('input');
    search.type = 'search'; search.placeholder = 'Find emoji';
    search.setAttribute('aria-label', 'Find emoji');
    var categoriesNav = node('div', '', 'emoji-categories');
    categoriesNav.setAttribute('aria-label', 'Emoji categories');
    var grid = node('div', '', 'emoji-grid');
    var layout = node('div', '', 'emoji-layout');
    var unicode = typeof unicodeEmojiData !== 'undefined' ? unicodeEmojiData : [['👍', 'thumbs up', 'Emoji'], ['❤️', 'heart', 'Emoji'], ['😂', 'laugh', 'Emoji']];
    var emojis = unicode.slice(), matches = [], shown = 0, category = '';
    function categories() {
      categoriesNav.textContent = '';
      var names = ['All categories'];
      emojis.forEach(function (item) {
        if (item[2] && names.indexOf(item[2]) < 0) names.push(item[2]);
      });
      names.forEach(function (name, index) {
        var button = node('button', name);
        var value = index ? name : '';
        button.type = 'button';
        button.setAttribute('aria-pressed', String(category === value));
        button.onclick = function () {
          category = value; categories(); render();
        };
        categoriesNav.appendChild(button);
      });
    }
    function more() {
      matches.slice(shown, shown + 160).forEach(function (item) {
        var b = node('button');
        b.type = 'button'; b.title = item[1]; b.setAttribute('aria-label', item[1]);
        var src = item[3] ? customEmojiUrl(item[3].id, item[3].animated) : unicodeImage(item[0]);
        if (src) {
          var image = emojiImage(src, item[1], 'picker-emoji');
          image.loading = 'lazy';
          b.appendChild(image);
        } else b.textContent = item[0];
        b.onclick = function () { choose(item, b); };
        grid.appendChild(b);
      });
      shown = Math.min(shown + 160, matches.length);
    }
    function render() {
      grid.textContent = ''; grid.scrollTop = 0; shown = 0;
      var query = search.value.trim().toLowerCase().replace(/^:|:$/g, '');
      matches = emojis.filter(function (item) {
        return (!category || item[2] === category) &&
          (!query || item[1].toLowerCase().indexOf(query) !== -1 || item[0] === query);
      });
      more();
      if (!matches.length) grid.appendChild(node('p', 'No emoji found.'));
    }
    grid.onscroll = function () {
      if (grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 60 && shown < matches.length) more();
    };
    search.oninput = render;
    layout.appendChild(categoriesNav); layout.appendChild(grid);
    element.appendChild(search); element.appendChild(layout);
    categories(); render();
    serverEmojiGroups(function (groups) {
      groups.sort(function (a, b) { return a.server.name.localeCompare(b.server.name); });
      var custom = [];
      groups.forEach(function (group) {
        group.emojis.forEach(function (e) {
          if (!e.id || !e.name || e.available === false) return;
          custom.push([e.name, e.name, 'Server: ' + group.server.name, { id: e.id, animated: !!e.animated }]);
        });
      });
      if (custom.length) { emojis = custom.concat(unicode); categories(); render(); }
    });
    return { element: element, search: search };
  }
  function messageMenu(row, m, content, edited) {
    var controls = node('div', '', 'message-controls');
    var trigger = node('button', '', 'message-menu-trigger');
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
      panel.className = 'message-menu';
      panel.textContent = '';
      if (me && m.author.id === me.id && (m.type === 0 || m.type === 19)) {
        var edit = action('Edit', function () { editor(m, content, edited, edit); });
      }
      action('Reply', function () { if (editing) finishEdit(); setReply(m); el('message').focus(); });
      action('Forward', function () { openForward(m); });
      var react = node('button', 'React', 'message-menu-item');
      react.type = 'button';
      react.onclick = picker;
      panel.appendChild(react);
    }
    function picker() {
      panel.className = 'message-menu reaction-picker emoji-picker';
      panel.style.left = ''; panel.style.top = '';
      panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Choose a reaction');
      panel.textContent = '';
      var back = node('button', 'Back', 'message-menu-item');
      back.type = 'button'; back.onclick = function () {
        panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', 'Message actions');
        actions(); positionMessageMenu(panel, trigger); panel.firstChild.focus();
      };
      panel.appendChild(back);
      var picker = makeEmojiPicker(function (item, button) {
        var key = item[3] ? item[1] + ':' + item[3].id : item[0];
        button.disabled = true;
        api('/channels/' + m.channel_id + '/messages/' + m.id + '/reactions/' + encodeURIComponent(key) + '/@me', function () {
          closeMessageMenu();
          if (room && room.id === m.channel_id) feed(true);
        }, null, 'PUT', function () { button.disabled = false; });
      }, panel);
      picker.search.focus();
    }
    trigger.onclick = function () {
      var wasOpen = activeMessageMenu && activeMessageMenu.trigger === trigger;
      closeMessageMenu();
      if (wasOpen) return;
      actions();
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      activeMessageMenu = { panel: panel, trigger: trigger };
      positionMessageMenu(panel, trigger);
      panel.firstChild.focus();
    };
    controls.appendChild(trigger); controls.appendChild(panel); row.appendChild(controls);
  }

  function appendAttachments(body, attachments) {
    (attachments || []).forEach(function (a) {
      var link = node('a', '[' + a.filename + ']');
      link.href = a.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      if (/^image\//i.test(a.content_type || '') || /\.(png|jpe?g|gif|webp|avif)$/i.test(a.filename || '')) {
        if (prefs.media !== 'files') {
          body.appendChild(imageAttachment(a));
          return;
        }
      }
      body.appendChild(link);
    });
  }

  function focusMessage(id) {
    var row = renderedMessages[id];
    if (!row) return false;
    row.scrollIntoView({ block: 'center' });
    row.focus({ preventScroll: true });
    row.classList.remove('message-highlight');
    void row.offsetWidth;
    row.classList.add('message-highlight');
    return true;
  }

  function jumpToReply(reference, ref) {
    var id = reference && reference.message_id || ref && ref.id;
    var channel = reference && reference.channel_id || ref && ref.channel_id || room && room.id;
    if (!room || !id || !/^\d+$/.test(id) || !channel) return;
    if (channel === room.id && focusMessage(id)) return;
    if (channel !== room.id) {
      open({ id: channel, name: channelNames[channel] ? '# ' + channelNames[channel] : 'Referenced channel',
        guild: reference && reference.guild_id || room.guild }, id);
      return;
    }
    cursors.push((BigInt(id) + 1n).toString());
    feed(false, { messageId: id });
  }

  function draw(m, destination) {
    if (!m || !m.author) return;
    var row = node('article', '', 'message'), body = node('div', '', 'body');
    if (m.id && !destination) {
      renderedMessages[m.id] = row;
      row.tabIndex = -1;
    }
    var face = avatar(m.author), name = node('span', displayName(m.author), 'author');
    face.onclick = function () { profile(m.author.id); };
    if (m.referenced_message || (m.message_reference && !m.message_reference.type && m.type === 19)) {
      var ref = m.referenced_message;
      var quote = node('div', '', 'reply-preview');
      var reference = m.message_reference;
      if (reference && reference.message_id || ref && ref.id) {
        quote.setAttribute('role', 'button');
        quote.tabIndex = 0;
        quote.setAttribute('aria-label', 'Go to replied-to message');
        quote.onclick = function (e) {
          if (e && e.target && e.target.closest && e.target.closest('a, .spoiler')) return;
          jumpToReply(reference, ref);
        };
        quote.onkeydown = function (e) {
          if (e.target && e.target !== quote) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jumpToReply(reference, ref); }
        };
      }
      var line = node('span', '↳', 'reply-branch');
      line.setAttribute('aria-hidden', 'true');
      quote.appendChild(line);
      if (ref && ref.author) quote.appendChild(node('span', displayName(ref.author), 'reply-author'));
      var preview = ref ? (ref.content || ((ref.attachments || []).length ? 'Attachment' :
        (ref.embeds || []).length ? 'Embed' : 'Message')) : 'Original message unavailable';
      var excerpt = node('span', '', 'reply-excerpt');
      excerpt.appendChild(formattedMessage(preview, ref, true));
      quote.appendChild(excerpt);
      body.appendChild(quote);
    }
    body.appendChild(name);
    body.appendChild(node('time', new Date(m.timestamp).toLocaleString()));
    if (m.type === 7) body.appendChild(node('p', 'Welcome ' + displayName(m.author) + ' to the server', 'welcome-notice'));
    var content = node('div', '', 'content');
    content.appendChild(formattedMessage(m.content, m));
    body.appendChild(content);
    appendEmbeds(body, m.embeds);
    (m.message_snapshots || []).forEach(function (snapshot) {
      var message = snapshot.message || {};
      var box = node('div', '', 'forwarded-message');
      box.appendChild(node('div', '↪ Forwarded message', 'forwarded-label'));
      if (message.author) box.appendChild(node('p', displayName(message.author), 'forwarded-author'));
      var forwarded = node('div', '', 'content');
      forwarded.appendChild(formattedMessage(message.content, message));
      box.appendChild(forwarded);
      appendEmbeds(box, message.embeds);
      appendAttachments(box, message.attachments);
      body.appendChild(box);
    });
    var edited = node('small', m.edited_timestamp ? '(edited)' : '', 'edited');
    body.appendChild(edited);
    if (editing && room && editing.channel === room.id && editing.message.id === m.id && !destination) {
      content.hidden = true;
      editing.content = content;
      editing.edited = edited;
    }
    if (m.id && room) messageMenu(row, m, content, edited);
    appendAttachments(body, m.attachments);
    appendReactions(body, m);
    appendMessageComponents(body, m.components);
    row.appendChild(face);
    row.appendChild(body);
    (destination || el('feed')).appendChild(row);
  }

  function editor(m, content, edited, edit) {
    if (sending) return;
    if (editing) finishEdit();
    var input = el('message'), bar = el('editBar');
    editing = { message: m, channel: room.id, content: content, edited: edited,
      draft: input.value, reply: replyTo };
    content.hidden = true;
    setReply(null);
    bar.textContent = '';
    bar.hidden = false;
    bar.appendChild(node('strong', 'Editing message'));
    var original = node('div', '', 'original-message');
    original.appendChild(formattedMessage(m.content || 'Attachment', m));
    bar.appendChild(original);
    var cancel = node('button', 'Cancel');
    cancel.type = 'button';
    cancel.onclick = function () { if (!sending) finishEdit(); };
    bar.appendChild(cancel);
    var error = node('p', '', 'edit-error');
    error.setAttribute('role', 'alert');
    bar.appendChild(error);
    editing.error = error;
    input.value = m.content || '';
    input.required = false;
    input.setAttribute('aria-label', 'Edit message');
    el('composer').querySelector('button[type="submit"]').textContent = 'Save';
    input.focus();
  }

  function finishEdit() {
    if (!editing) return;
    var previous = editing;
    editing = null;
    previous.content.hidden = false;
    el('message').value = previous.draft;
    el('message').required = true;
    el('message').setAttribute('aria-label', 'Message');
    el('editBar').hidden = true;
    el('editBar').textContent = '';
    el('composer').querySelector('button[type="submit"]').textContent = 'Send';
    setReply(previous.reply);
  }

  function allowedRoleMentions(text) {
    var roles = [], match, pattern = /<@&(\d+)>/g;
    while ((match = pattern.exec(text)) && roles.length < 100) {
      if (roles.indexOf(match[1]) < 0) roles.push(match[1]);
    }
    return { parse: [], roles: roles, replied_user: false };
  }

  function saveEdit(text) {
    var current = editing, m = current.message;
    var error = current.error;
    if (!text && !(m.attachments || []).length) {
      error.textContent = 'A message can’t be empty.';
      return;
    }
    if (text === (m.content || '')) return finishEdit();
    var button = el('composer').querySelector('button[type="submit"]');
    sending = true;
    button.disabled = true;
    error.textContent = '';
    api('/channels/' + current.channel + '/messages/' + m.id, function (updated) {
      sending = false;
      button.disabled = false;
      m.content = updated.content;
      current.content.textContent = '';
      current.content.appendChild(formattedMessage(updated.content, updated));
      current.edited.textContent = '(edited)';
      if (editing === current) finishEdit();
    }, { content: text, allowed_mentions: allowedRoleMentions(text) }, 'PATCH', function (message) {
      sending = false;
      button.disabled = false;
      error.textContent = message;
    });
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
    api('/users/' + id + '/profile?with_mutual_guilds=true&with_mutual_friends=true', function (data) {
      var u = data.user ? Object.assign({}, data, data.user, data.user_profile || {}) : data;
      var box = el('profileBody'), banner = node('div', '', 'profile-banner');
      box.textContent = '';
      var sheet = node('div', '', 'profile-sheet');
      var sidebar = node('section', '', 'profile-summary');
      var details = node('section', '', 'profile-details');
      if (u.accent_color != null) banner.style.backgroundColor = '#' + ('000000' + u.accent_color.toString(16)).slice(-6);
      if (u.banner) banner.style.backgroundImage = 'url(' + cdn('banners', u.id, u.banner, 480) + ')';
      sidebar.appendChild(banner);
      var face = avatar(u, 'profile-avatar');
      if (u.avatar) face.onclick = function () { viewImage(cdn('avatars', u.id, u.avatar, 1024), displayName(u)); };
      sidebar.appendChild(face);
      var local = localProfiles[id] || {};
      var thought = local.thought || u.custom_status || u.status_text;
      if (thought && typeof thought === 'object') thought = thought.text;
      sidebar.appendChild(node('p', thought || 'No status available', 'thought-bubble'));
      var title = node('h2', displayName(u));
      sidebar.appendChild(title);
      sidebar.appendChild(node('p', '@' + u.username + (u.bot ? ' · Bot' : ''), 'profile-handle'));
      if (u.pronouns) sidebar.appendChild(node('p', u.pronouns));
      var badges = node('div', '', 'profile-badges');
      function badge(label, value) {
        var b = node('button', label, 'profile-badge');
        b.type = 'button'; b.setAttribute('aria-expanded', 'false');
        var stat = node('span', '', 'badge-stat'); stat.hidden = true;
        b.onclick = function () {
          stat.hidden = !stat.hidden;
          stat.textContent = value;
          b.setAttribute('aria-expanded', String(!stat.hidden));
        };
        badges.appendChild(b); badges.appendChild(stat);
      }
      badge('Member since', new Date(Number(u.id) / 4194304 + 1420070400000).toLocaleDateString());
      var games = local.games ? local.games.split('\n').filter(Boolean) : Array.isArray(u.games) ? u.games : [];
      if (games.length) badge('Games played', games.length + ' played');
      sidebar.appendChild(badges);
      var bio = local.bio || u.bio;
      if (bio) sidebar.appendChild(node('p', bio, 'profile-bio'));
      var memberInfo = node('div', '', 'profile-membership');
      sidebar.appendChild(memberInfo);
      if (me && u.id !== me.id && !u.bot) {
        var b = node('button', 'Message');
        b.onclick = function () {
          api('/users/@me/channels', function (c) {
            var previous = dms.filter(function (x) { return x.id === c.id; })[0];
            var d = { id: c.id, name: displayName(u), icon: u.avatar ? cdn('avatars', u.id, u.avatar, 128) : null,
              lastMessageId: c.last_message_id || (previous && previous.lastMessageId) || null };
            openedDms.push(d.id);
            dms = dms.filter(function (x) { return x.id !== d.id; });
            dms.unshift(d); save('inkcord_dms', dms);
            closeDialog('profile'); open(d); showDms();
          }, { recipient_id: u.id });
        };
        sidebar.appendChild(b);
      }
      var edit = node('button', 'Edit local details');
      var form = node('form', '', 'profile-edit');
      form.hidden = true;
      function field(label, value, multiline) {
        var wrapper = node('label', label), input = node(multiline ? 'textarea' : 'input');
        input.value = value || ''; wrapper.appendChild(input); form.appendChild(wrapper);
        return input;
      }
      var thoughtInput = field('Thought', local.thought);
      var bioInput = field('About me', local.bio, true);
      var favoriteInput = field('Favorite game', local.favorite);
      var gamesInput = field('Games in rotation (one per line)', local.games, true);
      var activityInput = field('Activity (one per line)', local.activity, true);
      var friendsInput = field('Shared friends (one per line)', local.friends, true);
      var serversInput = field('Shared servers (one per line)', local.servers, true);
      var saveDetails = node('button', 'Save local details');
      saveDetails.type = 'submit'; form.appendChild(saveDetails);
      form.appendChild(node('small', 'These details are saved on this device only.'));
      edit.onclick = function () { form.hidden = !form.hidden; };
      form.onsubmit = function (e) {
        e.preventDefault();
        localProfiles[id] = { thought: thoughtInput.value.trim(), bio: bioInput.value.trim(),
          favorite: favoriteInput.value.trim(), games: gamesInput.value.trim(), activity: activityInput.value.trim(),
          friends: friendsInput.value.trim(), servers: serversInput.value.trim() };
        save('inkcord_profile_details', localProfiles);
        profile(id);
      };
      sidebar.appendChild(edit); sidebar.appendChild(form);
      var tabs = node('div', '', 'profile-tabs'), panel = node('div', '', 'profile-panel');
      function lines(value, fallback) { return value ? value.split('\n').filter(Boolean) : fallback || []; }
      var activity = lines(local.activity, u.activities);
      var friends = lines(local.friends, u.mutual_friends);
      var servers = lines(local.servers, u.mutual_guilds);
      var sections = ['Board', 'Activity', 'Shared friends', 'Shared servers'];
      if (friends.length) sections[2] += ' · ' + friends.length;
      if (servers.length) sections[3] += ' · ' + servers.length;
      function section(titleText, values, empty) {
        var c = node('div', '', 'card profile-card');
        c.appendChild(node('h3', titleText));
        if (!values || !values.length) c.appendChild(node('p', empty));
        else values.forEach(function (v) {
          c.appendChild(node('p', typeof v === 'string' ? v : v.name || v.game_name || 'Unknown'));
        });
        panel.appendChild(c);
      }
      function tab(index) {
        panel.textContent = ''; tabs.textContent = '';
        sections.forEach(function (label, i) {
          var t = node('button', label, i === index ? 'active' : '');
          t.setAttribute('aria-pressed', String(i === index));
          t.onclick = function () { tab(i); }; tabs.appendChild(t);
        });
        if (index === 0) {
          section('About me', bio ? [bio] : [], 'No bio available.');
          var favorite = local.favorite || u.favorite_game;
          section('Favorite game', favorite ? [favorite] : [], 'No favorite game available.');
          section('Games in rotation', games, 'Game history is unavailable.');
        } else if (index === 1) section('Activity', activity, 'No activity available.');
        else if (index === 2) section('Shared friends', friends, 'Shared friends are unavailable.');
        else section('Shared servers', servers, 'Shared servers are unavailable.');
      }
      details.appendChild(tabs); details.appendChild(panel); tab(0);
      sheet.appendChild(sidebar); sheet.appendChild(details); box.appendChild(sheet);
      showDialog('profile'); el('closeProfile').focus();
      if (gid) api('/guilds/' + gid + '/members/' + id, function (member) {
        if (member.nick) title.textContent = member.nick;
        if (member.joined_at) memberInfo.appendChild(node('p', 'Joined this server ' + new Date(member.joined_at).toLocaleDateString()));
        (member.roles || []).forEach(function (r) { memberInfo.appendChild(node('span', roles[r] || 'Role', 'role')); });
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

  // Offer visible choices on small screens while retaining native selects on desktop.
  Object.keys(defaults).forEach(function (k) {
    var select = el(k), label = select.parentNode;
    if (!select.options || !label || !label.parentNode) return;
    var group = node('fieldset', undefined, 'setting-choices');
    var names = { dark: 'Theme', font: 'Font', size: 'Font size', media: 'Media', count: 'Messages per page' };
    group.appendChild(node('legend', names[k]));
    var buttons = [];
    function sync() {
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.value === select.value));
      });
    }
    Array.prototype.forEach.call(select.options, function (option) {
      var b = node('button', option.textContent);
      b.type = 'button';
      b.value = option.value;
      b.onclick = function () {
        select.value = b.value;
        select.onchange();
        sync();
      };
      buttons.push(b);
      group.appendChild(b);
    });
    label.className = 'native-setting';
    label.parentNode.insertBefore(group, label);
    sync();
  });

  el('home').onclick = function () { navigation++; pendingRoom = null; el('app').className = ''; showDms(); };
  el('refreshChat').onclick = function () { feed(); };
  el('older').onclick = function () { if (oldest) { cursors.push(oldest); feed(false, 'top'); } };
  el('newer').onclick = function () { cursors.pop(); feed(); };
  function setReply(message) {
    replyTo = message;
    var bar = el('replyBar');
    bar.hidden = !message;
    bar.textContent = '';
    if (!message) return;
    bar.appendChild(node('span', 'Replying to ' + displayName(message.author) + ': '));
    var excerpt = node('span', '', 'reply-excerpt');
    excerpt.appendChild(formattedMessage(message.content || 'Attachment', message, true));
    bar.appendChild(excerpt);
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
    showDialog('forwardPanel');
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
    closeDialog('forwardPanel');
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
    if (editing) { if (!sending) saveEdit(text); return; }
    if (!text || !target || sending) return;
    var button = e.target.querySelector('button[type="submit"]');
    var reference = replyTo;
    var payload = { content: text, allowed_mentions: allowedRoleMentions(text) };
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
      if (sent && sent.id && sent.author && !renderedMessages[sent.id] && Object.keys(renderedMessages).length) {
        draw(sent);
        el('feed').scrollTop = el('feed').scrollHeight;
      }
      feed();
    }, payload, 'POST', reset);
  };
  setInterval(function () {
    if (document.hidden || Date.now() < nextFeedPoll) return;
    if (room && !feedRequests && !cursors.length && !sending && !editing && !activeMessageMenu) {
      nextFeedPoll = Date.now() + 2000;
      feed(true);
    }
  }, 2000);
  setInterval(function () {
    if (!document.hidden && me) loadDms();
  }, 30000);
  setInterval(function () {
    if (!document.hidden && refreshChannels) refreshChannels();
  }, 30000);
  el('settingsButton').onclick = function () { showDialog('settings'); el('closeSettings').focus(); };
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
  el('closeSettings').onclick = function () { closeDialog('settings'); };
  el('closeProfile').onclick = function () { closeDialog('profile'); };
  el('closeImage').onclick = function () { closeDialog('imageViewer'); };
  el('imageViewer').onclick = function (e) { if (e.target === el('imageViewer')) closeDialog('imageViewer'); };
  el('dialogBackdrop').onclick = function () {
    if (!el('imageViewer').hidden) closeDialog('imageViewer');
    else if (!el('profile').hidden) closeDialog('profile');
    else if (!el('settings').hidden) closeDialog('settings');
    else if (!el('forwardPanel').hidden) closeForward();
  };
  el('clear').onclick = function () {
    try {
      ['inkcord_preferences', 'inkcord_dms', 'inkcord_expanded', 'inkcord_profile_details', 'inkcord_last_room', 'inkcord_sidebar_collapsed'].forEach(function (key) {
        localStorage.removeItem(key);
      });
    } catch (e) {}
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
      if (!el('imageViewer').hidden) { closeDialog('imageViewer'); return; }
      if (!el('composePicker').hidden) {
        closeComposePicker(); el('composeEmoji').focus(); return;
      }
      if (activeMessageMenu) {
        var trigger = activeMessageMenu.trigger;
        closeMessageMenu();
        trigger.focus();
        return;
      }
      if (!el('profile').hidden) closeDialog('profile');
      else if (!el('settings').hidden) closeDialog('settings');
      else if (!el('forwardPanel').hidden) closeForward();
    }
  };
  document.onclick = closeMessageMenu;

  function closeComposePicker() {
    el('composePicker').hidden = true;
    el('composePicker').textContent = '';
    el('composeEmoji').setAttribute('aria-expanded', 'false');
  }
  el('composeEmoji').onclick = function () {
    var panel = el('composePicker');
    if (!panel.hidden) { closeComposePicker(); return; }
    var picker = makeEmojiPicker(function (item) {
      var input = el('message'), start = input.selectionStart || 0;
      var end = typeof input.selectionEnd === 'number' ? input.selectionEnd : start;
      var value = item[3] ? '<' + (item[3].animated ? 'a' : '') + ':' + item[1] + ':' + item[3].id + '>' : item[0];
      if (input.value.length - (end - start) + value.length > 2000) return;
      input.value = input.value.slice(0, start) + value + input.value.slice(end);
      input.focus();
      input.selectionStart = input.selectionEnd = start + value.length;
      closeComposePicker();
    });
    panel.textContent = '';
    var close = node('button', 'Close emoji picker', 'emoji-close');
    close.type = 'button'; close.onclick = function () { closeComposePicker(); el('composeEmoji').focus(); };
    panel.appendChild(close); panel.appendChild(picker.element);
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Choose emoji');
    panel.hidden = false;
    el('composeEmoji').setAttribute('aria-expanded', 'true');
    picker.search.focus();
  };
  el('formatTools').appendChild(formattingTools(el('message')));
  apply();
  showDms();
  function restoreGuild() {
    if (!me || !guildsLoaded || !pendingRoom || !pendingRoom.guild) return;
    if (pendingRoom.user !== me.id) { pendingRoom = null; return; }
    var saved = pendingRoom;
    pendingRoom = null;
    var g = guilds.filter(function (item) { return item.id === saved.guild; })[0];
    if (g) {
      selectedServer = g.id;
      expanded = expanded || {};
      layout.forEach(function (item) {
        if (item.servers && item.servers.indexOf(g.id) !== -1) expanded[item.id] = true;
      });
      renderServers();
      showGuild(g, saved.id);
    }
  }
  api('/users/@me', function (u) {
    me = u;
    dmRead = load('inkcord_dm_read_' + u.id, {});
    channelRead = load('inkcord_channel_read_' + u.id, {});
    if (pendingRoom && pendingRoom.user !== me.id) pendingRoom = null;
    restoreGuild(); feed(); loadDms();
  });
  api('/users/@me/settings', function (settings) {
    folderSettings = settings || {};
    updateServerLayout();
  });
  api('/users/@me/guilds', function (list) {
    if (!Array.isArray(list)) return;
    guilds = list;
    guildsLoaded = true;
    updateServerLayout();
    restoreGuild();
  });
})();
