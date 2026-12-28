// Keeps one timeline per X Pro column and the reading position for each.
// It only ever receives data; it never asks X for anything.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});
  const { compareSort, snowflakeMs } = Sweeter.util;
  const N = Sweeter.normalize;

  const MAX_BLOCKS = 600;

  function createStore(opts) {
    const o = opts || {};
    const sources = new Map(); // key -> column state
    const listNames = new Map(); // listId -> name
    const listOwners = new Map(); // listId -> its owner's handle
    const details = new Map(); // focal post id -> { blocks (X’s order), updated }
    let lastPosted = null; // the last post the reader made: shown or why not
    // Single posts X Pro looked up by id, by id: TweetResultByRestId, and
    // TweetResultsByRestIds, which brings the posts an X Article embeds
    // (verified 2026-10-06). The newest POSTS_MAX are kept.
    const posts = new Map();
    const POSTS_MAX = 300;
    // Posts X Pro removed for this person this session (forget): a copy of a
    // conversation into its column leaves them out too.
    const forgotten = new Set();
    // A block without the forgotten posts: the same block, null (drop it), or a thread with the rest.
    function withoutForgotten(b) {
      if (!forgotten.size) return b;
      if (b.kind === 'post') return b.post && forgotten.has(b.post.id) ? null : b;
      if (b.kind !== 'thread' || !(b.posts || []).some((p) => forgotten.has(p.id))) return b;
      const rest = b.posts.filter((p) => !forgotten.has(p.id));
      return rest.length ? Object.assign({}, b, { posts: rest }) : null;
    }
    // Profiles Sweeter asked X Pro to open: the person (by lowercase handle)
    // and their timelines (by user id, then by X’s operation name, one per
    // profile tab). A watched user’s timelines never become columns.
    const DETAILS_MAX = 30;
    const PROFILES_MAX = 300;
    const SPACES_MAX = 100;
    const profiles = new Map();
    let folders = null; // X's last answer to Add to Folder: { id (the post), at (ms, asked), items: [{ name, on }], more }
    const abouts = new Map(); // lowercase handle -> what X says about the account (N.about)
    const profileIds = new Map(); // user id -> lowercase handle
    const handleIds = new Map(); // lowercase handle -> user id (retained across profile eviction)
    const pinnedDetails = new Map(); // focal post id -> open sheet/reader refcount
    const timelines = new Map(); // user id -> Map(op -> { blocks, sorted })
    const watched = new Set();
    const lists = new Map(); // the lists open in Sweeter (normalize listFor), and how often
    let timelineSeq = 0; // which of a person's timelines X Pro loaded last
    const spaces = new Map(); // Space id -> what AudioSpaceById said (N.space)
    const expected = new Set(); // lowercase handles whose id is not known yet
    // X Pro’s decks and columns (lib/decks.js), from X Pro’s own traffic.
    const decks = Sweeter.decks.createDecks();
    // Reading positions, saved by time (ms). X numbers a timeline’s entries
    // (sortIndex) afresh on every page load, so a saved sortIndex means
    // nothing after a reload (verified 2026-09-30, P6). Notifications keep
    // theirs, which is already a time. A pre-0.15 saved sortIndex from a
    // timeline was itself a Snowflake made at fetch time: its time stands in.
    const readPositions = {}; // key -> ms
    for (const [k, v] of Object.entries(o.readPositions || {})) {
      const t = typeof v === 'number' ? v : String(v).length >= 16 ? snowflakeMs(String(v)) : Number(v);
      if (isFinite(t) && t > 0) readPositions[k] = t;
    }
    const listeners = new Set();

    function emit(key) {
      for (const fn of listeners) fn(key);
    }

    function ensure(src) {
      let s = sources.get(src.key);
      if (!s) {
        s = {
          key: src.key,
          kind: src.kind,
          title: src.listId && listNames.has(src.listId) ? listNames.get(src.listId) : src.title,
          listId: src.listId || null,
          blocks: new Map(),
          sorted: [],
          cursors: {},
          readSort: null,
          readAt: readPositions[src.key] || null,
          xUnreadAbove: null,
          updated: 0,
          refreshed: 0, // the last answer that wasn't an older page (column health)
          order: sources.size,
        };
        sources.set(src.key, s);
      }
      return s;
    }

    // The cursor X Pro gets the next older page with: '' once X sent none
    // (the end), undefined while nobody knows. asked: the page's own cursor.
    // Only the first page, and the one after the last, say where that is.
    function noteBottom(d, asked, list) {
      if (asked && asked !== d.bottom) return;
      let at = null;
      for (const ins of list) {
        if (ins.type === 'add' && !ins.replaces) at = String(ins.cursors.bottom || at || '');
        else if (ins.type === 'cursor' && ins.cursorType === 'bottom') at = String(ins.value || '');
      }
      if (at != null) d.bottom = at;
    }

    function resort(s) {
      s.sorted = Array.from(s.blocks.values()).sort((a, b) => compareSort(b.sortIndex, a.sortIndex));
      if (s.sorted.length > MAX_BLOCKS) {
        for (const b of s.sorted.slice(MAX_BLOCKS)) s.blocks.delete(b.key);
        s.sorted.length = MAX_BLOCKS;
      }
    }

    // X's drafts, newest first, as X Pro's Drafts column last listed them
    // (null until one has), and the reader's saves, edits and deletes there
    // since: X Pro asks for the list again only after a new save and on its
    // poll. xSaved: the newest draft X made, for whoever waits on a save.
    let xDrafts = null;
    let xSaved = null;
    const DRAFT_OPS = new Set(['FetchDraftTweets', 'CreateDraftTweet', 'EditDraftTweet', 'DeleteDraftTweet', 'DeleteDraftTweets']);
    function ingestDrafts(msg) {
      const v = msg.vars || {};
      const data = msg.body.data || {};
      switch (msg.op) {
        case 'FetchDraftTweets': {
          const list = N.drafts(msg.body);
          if (!list) return false;
          xDrafts = list;
          return true;
        }
        case 'CreateDraftTweet': {
          const id = data.tweet && data.tweet.rest_id;
          if (!id) return false;
          xSaved = { id: String(id), seq: msg.seq || 0 };
          return true;
        }
        case 'EditDraftTweet': {
          const id = String(v.draft_tweet_id || '');
          const i = xDrafts ? xDrafts.findIndex((d) => d.id === id) : -1;
          if (i < 0 || !data.drafttweet_put) return false;
          const req = Object.assign({}, v.post_tweet_request || {}, { type: 'PostTweetRequest' });
          const old = xDrafts[i];
          const now = (N.drafts({ data: { viewer: { draft_list: { response_data: [{ rest_id: id, tweet_create_request: req }] } } } }) || [])[0];
          if (!now) return false;
          // The media X holds: the same ones while their count is, else as many unseen.
          const n = Array.isArray(req.media_ids) ? req.media_ids.length : old.media.length;
          now.media = n === old.media.length ? old.media : Array.from({ length: n }, () => ({ type: 'photo', url: '', alt: '' }));
          now.replyTo = now.reply === old.reply ? old.replyTo : null;
          xDrafts = xDrafts.slice(0, i).concat([now], xDrafts.slice(i + 1));
          return true;
        }
        default: {
          const ids = new Set((msg.op === 'DeleteDraftTweet' ? [v.draft_tweet_id] : v.draft_tweet_ids || []).map(String));
          if (!xDrafts || !ids.size) return false;
          const left = xDrafts.filter((d) => !ids.has(d.id));
          if (left.length === xDrafts.length) return false;
          xDrafts = left;
          return true;
        }
      }
    }

    // Scheduled posts, the soonest first, as X Pro's Scheduled column last
    // listed them (null until one has), and the reader's edits and deletes
    // there since. A new one shows at the column's next check: Sweeter gets
    // no copy of what was scheduled (the recorder passes a post's id alone).
    let xScheduled = null;
    const SCHEDULED_OPS = new Set(['FetchScheduledTweets', 'EditScheduledTweet', 'DeleteScheduledTweet']);
    function ingestScheduled(msg) {
      const v = msg.vars || {};
      // X answers a refused change with errors and no data.
      if (Array.isArray(msg.body.errors) && msg.body.errors.length && !msg.body.data) return false;
      if (msg.op === 'FetchScheduledTweets') {
        const list = N.scheduled(msg.body);
        if (!list) return false;
        xScheduled = list;
        return true;
      }
      const id = String(v.scheduled_tweet_id || '');
      const i = xScheduled ? xScheduled.findIndex((d) => d.id === id) : -1;
      if (i < 0) return false;
      if (msg.op === 'DeleteScheduledTweet') {
        xScheduled = xScheduled.slice(0, i).concat(xScheduled.slice(i + 1));
        return true;
      }
      const old = xScheduled[i];
      const req = Object.assign({}, v.post_tweet_request || {}, { type: 'PostTweetRequest' });
      // X's writes take seconds; N.scheduled reads either.
      const at = Number(v.execute_at);
      const raw = { rest_id: id, tweet_create_request: req, scheduling_info: { execute_at: isFinite(at) && at > 0 ? at : old.when } };
      const now = (N.scheduled({ data: { viewer: { scheduled_tweet_list: [raw] } } }) || [])[0];
      if (!now) return false;
      const n = Array.isArray(req.media_ids) ? req.media_ids.length : old.media.length;
      now.media = n === old.media.length ? old.media : Array.from({ length: n }, () => ({ type: 'photo', url: '', alt: '' }));
      now.replyTo = now.reply === old.reply ? old.replyTo : null;
      xScheduled = xScheduled.slice(0, i).concat(xScheduled.slice(i + 1)).concat([now]);
      xScheduled.sort((a, b) => (a.when || 0) - (b.when || 0));
      return true;
    }

    // One captured response from the recorder: { op, vars, body }.
    // Following lists as X Pro has loaded them this session, by user id. X
    // Pro keeps the pages it has, and shows them again without asking X, so
    // Sweeter must know them from the first time: { people, end, runs, whole,
    // done }, end once X's last page is in. The last few people's.
    // A run is a read from X's first page down: a page belongs to it when
    // its cursor came with another page of the run. One that got to the end
    // is everyone followed, so who isn't in it is followed no more. `whole`:
    // when that run began; `done`: none has begun since. (A column's refresh asks for the top alone, and
    // the pages after go on from the run before it: so the last few.)
    const followings = new Map();
    const FOLLOWINGS_MAX = 4;
    const RUNS_MAX = 3;
    const noList = () => ({ people: new Map(), end: false, runs: [], whole: 0, done: false });
    // The reader's own list while Sweeter has X Pro show it (gatherFollowing).
    let gather = null;
    function keepFollowing(msg) {
      const id = String(msg.vars.userId);
      const list = followings.get(id) || noList();
      const cursor = msg.vars.cursor ? String(msg.vars.cursor) : '';
      const ours = !!gather && profileIds.get(id) === gather.handle;
      // From the top again: X Pro let its own copy go, so there is an end to
      // reach once more. (The people stay until a run is complete.)
      if (!cursor) {
        list.end = list.done = false;
        list.runs = [{ at: Date.now(), people: new Map(), next: new Set() }].concat(list.runs).slice(0, RUNS_MAX);
      }
      const runs = cursor ? list.runs.filter((r) => r.next.has(cursor)) : list.runs.slice(0, 1);
      let last = false;
      for (const ins of N.timeline(msg.body)) {
        if (ins.type !== 'add') continue;
        for (const b of ins.blocks) {
          if (b.kind !== 'person' || !b.person) continue;
          const hl = b.person.handle.toLowerCase();
          const fp = Sweeter.people.followed(b.person);
          list.people.set(hl, fp);
          for (let i = 0; i < runs.length; i++) runs[i].people.set(hl, fp);
        }
        const bottom = String(ins.cursors.bottom || '');
        if (bottom) for (const r of runs) r.next.add(bottom);
        // The last page's own cursor starts with 0| (seen 2026-12-22).
        if (/^0\|/.test(bottom)) last = list.end = true;
      }
      // As many as are saved count as everyone.
      const run = runs.find((r) => last || r.people.size >= Sweeter.people.FOLLOWS_MAX);
      if (run) {
        // With who came on top since that run began.
        list.people = new Map(list.runs.slice(0, list.runs.indexOf(run) + 1).flatMap((r) => Array.from(r.people)));
        list.whole = run.at;
        list.done = true;
      }
      followings.delete(id);
      followings.set(id, list);
      while (followings.size > FOLLOWINGS_MAX) followings.delete(followings.keys().next().value);
      if (ours) {
        gather.pages++;
        gather.end = list.end;
        gather.done = list.done;
      }
      return ours;
    }

    function ingest(msg) {
      if (!msg || !msg.op || !msg.body) return null;
      if (msg.op === 'AudioSpaceById') {
        if (msg.body.__status) return null;
        const sp = N.space(msg.body);
        if (!sp) return null;
        const was = spaces.get(sp.id);
        // X Pro asks again as a live Space's count changes: only a change is news.
        if (was && JSON.stringify(was) === JSON.stringify(sp)) return null;
        spaces.delete(sp.id);
        spaces.set(sp.id, sp);
        while (spaces.size > SPACES_MAX) spaces.delete(spaces.keys().next().value);
        emit('space:' + sp.id);
        return 'space:' + sp.id;
      }
      // A refused request carries only its status. It touches nothing (no
      // deck or column write X rejected, no profile, no posts): it only lets
      // a column's stale clock say why.
      if (msg.body.__status) {
        const src = N.sourceFor(msg.op, msg.vars);
        const s = src && sources.get(src.key);
        if (s) {
          s.lastError = { status: msg.body.__status, at: Date.now() };
          // Before its first answer a column has nothing else to show.
          if (!s.refreshed) emit(s.key);
        }
        return null;
      }
      if (Sweeter.decks.OPS.has(msg.op)) {
        if (decks.ingest(msg)) emit('decks');
        return 'decks';
      }
      if (DRAFT_OPS.has(msg.op)) {
        if (!ingestDrafts(msg)) return null;
        emit('xdrafts');
        return 'xdrafts';
      }
      if (SCHEDULED_OPS.has(msg.op)) {
        if (!ingestScheduled(msg)) return null;
        emit('xscheduled');
        return 'xscheduled';
      }
      // X Pro's answer when the reader posts (CreateTweet, or CreateNoteTweet
      // for a long post). A reply shows at once in an open conversation of
      // the post it answers, under that post, as on X: X Pro doesn't ask for
      // the conversation again (asked for in a user's report, 2026-10-07).
      // A scheduled post isn't a post until X sends it: nothing to show.
      if (msg.op === 'CreateScheduledTweet') return null;
      if (msg.op === 'CreateTweet' || msg.op === 'CreateNoteTweet') {
        const raw = msg.body && msg.body.post;
        if (!raw) {
          lastPosted = { shown: false, why: msg.body && msg.body.id ? 'no post in X’s answer' : 'X didn’t take the post', shape: 'none' };
          emit('posted');
          return null;
        }
        const p = N.post(typed(raw), 0);
        // An edit: X's answer is the new version, and its edit_control
        // names every version. It takes the old ones' places; it is never
        // a new reply.
        const tw = raw.tweet || raw;
        const ec = tw.edit_control;
        const vids = ec && ((ec.edit_control_initial && ec.edit_control_initial.edit_tweet_ids) || ec.edit_tweet_ids);
        if (p && !p.unavailable && p.id && Array.isArray(vids) && vids.length > 1) {
          swapEdited(new Set(vids.map(String).filter((x) => x !== String(p.id))), p);
          lastPosted = { shown: true, why: '', shape: 'edit' };
          emit('posted');
          return 'edited';
        }
        let hit = null;
        if (p && !p.unavailable && p.id && p.replyToId) {
          for (const [fid, d] of details) {
            if (!addReply(d, fid, p)) continue;
            hit = 'detail:' + fid;
            emit(hit);
            if (sources.has('conv:' + fid)) {
              fillConv(sources.get('conv:' + fid), d);
              emit('conv:' + fid);
            }
          }
        }
        // For the app's log: why a reply didn't show, by field names only.
        lastPosted = {
          shown: !!hit,
          why: hit ? '' : !p ? 'unreadable' : p.unavailable ? 'unavailable' : !p.replyToId ? 'not a reply' : 'no open conversation has its post',
          shape: shapeOf(raw),
        };
        emit('posted');
        return hit;
      }
      if (msg.op === 'TweetResultsByRestIds' || msg.op === 'TweetResultByRestId') {
        const d = (msg.body.data && msg.body.data.tweetResult) || [];
        let n = 0;
        for (const r of Array.isArray(d) ? d : [d]) {
          const p = r && r.result ? N.post(r.result, 0) : null;
          if (!p || p.unavailable || !p.id) continue;
          posts.delete(p.id);
          posts.set(p.id, p);
          n++;
        }
        while (posts.size > POSTS_MAX) posts.delete(posts.keys().next().value);
        if (!n) return null;
        emit('posts');
        return 'posts';
      }
      if (msg.op === 'ListByRestId') {
        const info = N.listInfo(msg.body);
        if (info && info.id) {
          listNames.set(info.id, info.name);
          if (info.owner) listOwners.set(info.id, info.owner);
          for (const s of sources.values()) if (s.listId === info.id) s.title = info.name;
          emit(null);
        }
        return null;
      }
      if (msg.op === 'BookmarkFoldersSlice') {
        const v = msg.vars || {};
        const u = (((((msg.body || {}).data || {}).viewer || {}).user_results || {}).result || {}).bookmark_collections_slice;
        const at = msg.seq || 0;
        if (!v.tweet_id || v.cursor || !u || !Array.isArray(u.items) || (folders && folders.at > at)) return null;
        folders = { id: String(v.tweet_id), at, items: u.items.filter((f) => f && f.name).map((f) => ({ name: String(f.name), on: f.contains_requested_tweet === true })), more: !!(u.slice_info && u.slice_info.next_cursor) };
        return null;
      }
      if (msg.op === 'AboutAccountQuery') {
        const hl = String((msg.vars && msg.vars.screenName) || '').toLowerCase();
        if (!hl) return null;
        abouts.delete(hl);
        abouts.set(hl, N.about(msg.body));
        if (abouts.size > PROFILES_MAX) abouts.delete(abouts.keys().next().value);
        emit('profile:' + hl);
        return 'profile:' + hl;
      }
      if (msg.op === 'UserByScreenName' || msg.op === 'UserByRestId') {
        const pr = N.profile(msg.body);
        if (!pr) return null;
        const hl = pr.handle.toLowerCase();
        const uidStr = pr.id ? String(pr.id) : null;
        profiles.delete(hl);
        profiles.set(hl, pr);
        if (uidStr) {
          profileIds.set(uidStr, hl);
          handleIds.set(hl, uidStr);
        }
        if (expected.has(hl)) {
          expected.delete(hl);
          if (uidStr) watched.add(uidStr);
        }
        if (profiles.size > PROFILES_MAX) {
          for (const oldest of profiles.keys()) {
            if (profiles.size <= PROFILES_MAX) break;
            if (oldest === hl || expected.has(oldest)) continue;
            const oldPr = profiles.get(oldest);
            const oid = oldPr && oldPr.id ? String(oldPr.id) : null;
            if (oid && (watched.has(oid) || sources.has('user:' + oid) || sources.has('likes:' + oid))) continue;
            profiles.delete(oldest);
            if (oid) profileIds.delete(oid);
          }
        }
        emit('profile:' + hl);
        return 'profile:' + hl;
      }
      const uid = msg.vars && msg.vars.userId != null ? String(msg.vars.userId) : null;
      // (A person's followers or following is a column of its own, never a profile tab.)
      if (uid && watched.has(uid) && !N.PEOPLE_OPS.includes(msg.op)) {
        let byOp = timelines.get(uid);
        if (!byOp) timelines.set(uid, (byOp = new Map()));
        let t = byOp.get(msg.op);
        if (!t) byOp.set(msg.op, (t = { blocks: new Map(), sorted: [], pinned: null, seq: 0 }));
        t.seq = ++timelineSeq;
        const page = N.timeline(msg.body);
        noteBottom(t, String(msg.vars.cursor || ''), page);
        for (const ins of page) {
          if (ins.type === 'clear') t.blocks.clear();
          else if (ins.type === 'add') for (const b of ins.blocks) t.blocks.set(b.key, b);
          else if (ins.type === 'remove') for (const k of ins.keys) t.blocks.delete(k);
          else if (ins.type === 'pin') t.pinned = ins.block;
        }
        t.sorted = Array.from(t.blocks.values()).sort((a, b) => compareSort(b.sortIndex, a.sortIndex));
        if (t.sorted.length > MAX_BLOCKS) {
          const pinKey = t.pinned ? t.pinned.key : null;
          for (const b of t.sorted.slice(MAX_BLOCKS)) if (b.key !== pinKey) t.blocks.delete(b.key);
          t.sorted.length = MAX_BLOCKS;
        }
        if (t.pinned) {
          t.blocks.set(t.pinned.key, t.pinned);
          t.sorted = [t.pinned].concat(t.sorted.filter((b) => b.key !== t.pinned.key));
        }
        emit('timeline:' + uid);
        // The reader's own likes: a Likes column takes them as ever, below.
        if (msg.op !== 'Likes') {
          // Their profile column (if the deck has one) keeps getting posts
          // while the sheet is open: only the ones it lacks, so a sheet’s own
          // fetch never renumbers posts the column already shows.
          const src = N.sourceFor(msg.op, msg.vars);
          const cs = src && sources.get(src.key);
          if (cs) {
            let added = false;
            for (const b of t.blocks.values()) {
              if (!cs.blocks.has(b.key)) {
                cs.blocks.set(b.key, b);
                added = true;
              }
            }
            if (added) {
              resort(cs);
              cs.updated = Date.now();
              emit(cs.key);
            }
          }
          return 'timeline:' + uid;
        }
      }
      if (msg.op === 'TweetDetail') {
        // A conversation X Pro opened: the focal post, what it replies to,
        // and reply threads, kept in X’s order (not sorted like a timeline).
        const id = msg.vars && msg.vars.focalTweetId ? String(msg.vars.focalTweetId) : null;
        if (!id) return null;
        let d = details.get(id);
        const asked = String(msg.vars.cursor || '');
        // Sorted another way (X Pro's “Sort replies”): from the start. A
        // later page of the order before is too late.
        const rank = String(msg.vars.rankingMode || 'Relevance');
        if (d && d.rank && d.rank !== rank) {
          if (asked) return null;
          d = null;
        }
        const list = N.timeline(msg.body);
        // The replies X holds back behind a button. Once loaded, their button
        // goes, as in X Pro; so it does when the page that had it comes again
        // whole, without it. Any other page, or a part of one, leaves it.
        const whole = list.some((ins) => ins.type === 'add' && !ins.replaces && ins.blocks.length);
        if (d && d.more && (asked === d.more.cursor || (asked === d.moreOn && whole)) && !list.some((ins) => ins.more)) d.more = null;
        for (const ins of list) {
          if (ins.type === 'clear' || !d) d = { blocks: [], keys: new Set(), updated: 0 };
          d.rank = rank;
          if (ins.more) {
            if (!d.more || d.more.cursor !== ins.more.cursor) d.more = ins.more;
            d.moreOn = asked;
          }
          if (ins.type === 'remove') {
            d.blocks = d.blocks.filter((b) => !ins.keys.includes(b.key));
            for (const k of ins.keys) d.keys.delete(k);
          }
          if (ins.type === 'add') {
            for (const b of ins.blocks) {
              // In the old one's place (or its own, if the old one isn't here),
              // and nowhere else.
              const old = ins.replaces ? d.blocks.find((x) => x.key === ins.replaces) || d.blocks.find((x) => x.key === b.key) : null;
              if (old) {
                d.blocks = d.blocks.filter((x) => x === old || x.key !== b.key).map((x) => (x === old ? b : x));
                d.keys.delete(old.key);
                d.keys.add(b.key);
                continue;
              }
              if (d.keys.has(b.key)) continue;
              // A reply the reader just posted, already shown (addReply).
              if (d.posted && postsOf(b).length && postsOf(b).every((x) => d.posted.has(x.id))) continue;
              d.keys.add(b.key);
              d.blocks.push(b);
            }
          }
        }
        if (!d) return null;
        noteBottom(d, asked, list);
        d.updated = Date.now();
        details.delete(id);
        details.set(id, d);
        if (details.size > DETAILS_MAX) {
          for (const oldest of details.keys()) {
            if (details.size <= DETAILS_MAX) break;
            if (oldest !== id && !sources.has('conv:' + oldest) && !pinnedDetails.has(oldest)) details.delete(oldest);
          }
        }
        emit('detail:' + id);
        // A conversation column (declared by the UI) draws the same blocks.
        if (sources.has('conv:' + id)) {
          fillConv(sources.get('conv:' + id), d);
          emit('conv:' + id);
        }
        return 'detail:' + id;
      }
      const src = N.sourceFor(msg.op, msg.vars);
      if (!src && !lists.size) return null;
      // What Sweeter reads for itself never fills a column, not even the
      // reader's own Following column: it would grow, and lose its place.
      if (msg.op === 'Following' && keepFollowing(msg)) return null;
      // A list open in Sweeter: kept like a conversation, X's highest first.
      // One no column shows is only that.
      const listId = N.listFor(msg.op, msg.vars);
      if (listId && lists.has(listId)) {
        const d = details.get(listId) || { blocks: [], keys: new Set(), updated: 0 };
        // Its first page again replaces an earlier visit's.
        if (!msg.vars.cursor) d.blocks = [];
        const page = N.timeline(msg.body);
        noteBottom(d, String(msg.vars.cursor || ''), page);
        for (const ins of page) {
          if (ins.type === 'clear') d.blocks = [];
          else if (ins.type === 'remove') d.blocks = d.blocks.filter((b) => !ins.keys.includes(b.key));
          else if (ins.type === 'add') d.blocks = d.blocks.filter((b) => !ins.blocks.some((n) => n.key === b.key)).concat(ins.blocks);
        }
        d.blocks.sort((a, b) => compareSort(b.sortIndex, a.sortIndex));
        d.keys = new Set(d.blocks.map((b) => b.key));
        d.updated = Date.now();
        details.delete(listId);
        details.set(listId, d);
        emit('detail:' + listId);
        if (!src || !sources.has(src.key)) return 'detail:' + listId;
      }
      if (!src) return null;
      const isNew = !sources.has(src.key);
      const s = ensure(src);
      s.lastError = null;
      const firstLoad = s.blocks.size === 0;
      const readBefore = s.readSort;
      // An older page the reader scrolled to isn't a refresh.
      const older = !!(msg.vars && msg.vars.cursor && s.cursors.bottom && msg.vars.cursor === s.cursors.bottom);
      // X Pro polls every column every ~30 s, and most answers carry
      // nothing new: only a change redraws (and wakes) anything.
      // (The first answer always does, even an empty one: until it comes, the
      // column says it is loading, or shows what the last session saved.)
      let changed = isNew || !s.refreshed;
      for (const ins of N.timeline(msg.body)) {
        switch (ins.type) {
          case 'clear':
            if (s.blocks.size) changed = true;
            s.blocks.clear();
            break;
          case 'add':
            if (ins.blocks.length) changed = true;
            for (const b of ins.blocks) s.blocks.set(b.key, b);
            if (ins.cursors.top && (!s.cursors.top || firstLoad)) s.cursors.top = ins.cursors.top;
            if (ins.cursors.bottom) s.cursors.bottom = ins.cursors.bottom;
            break;
          case 'remove':
            for (const k of ins.keys) if (s.blocks.delete(k)) changed = true;
            break;
          case 'pin':
            // A profile’s pinned post: shown first, but outside time order.
            ins.block.pinned = true;
            s.blocks.set(ins.block.key, ins.block);
            changed = true;
            break;
          case 'cursor':
            s.cursors[ins.cursorType] = ins.value;
            break;
          case 'unreadAbove':
            s.xUnreadAbove = ins.sortIndex;
            break;
          default:
            break;
        }
      }
      if (changed) resort(s);
      // First sight of a column this session: a saved position (a time)
      // becomes this session’s sortIndex; with none, start “all read”,
      // except notifications, where X tells us what is unread.
      // ('1' means every post loaded so far was newer: look again as older
      // pages arrive, until the reader moves the position themselves.)
      if (s.sorted.length && (!s.readSort || (s.readSort === '1' && s.readAt))) {
        if (s.readAt) s.readSort = sortAt(s, s.readAt);
        else s.readSort = s.kind === 'notifications' && s.xUnreadAbove ? s.xUnreadAbove : s.sorted[0].sortIndex;
      }
      if (s.readSort !== readBefore) changed = true;
      // Always: the stale clock reads it. The last few refreshes give the
      // column's rhythm (cadence).
      s.updated = Date.now();
      if (!older) {
        s.refreshed = s.updated;
        s.refreshes = (s.refreshes || []).concat(s.updated).slice(-6);
      }
      if (changed) emit(s.key);
      return s.key;
    }

    // How often X Pro refreshes a column, in ms: the middle of the gaps
    // between its last refreshes (null until there are two gaps).
    function cadence(key) {
      const s = sources.get(key);
      const t = s && s.refreshes;
      if (!t || t.length < 3) return null;
      const gaps = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
      return gaps[Math.floor(gaps.length / 2)];
    }

    // A block’s own time: a notification’s sortIndex (ms); a post’s id,
    // or the repost’s that put it in the timeline; a thread’s newest post.
    function blockTime(s, b) {
      if (s.kind === 'notifications' || b.kind === 'notification') {
        const n = Number(b.sortIndex);
        return isFinite(n) && n > 1e12 && n < 1e14 ? n : null;
      }
      const ps = b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : [];
      let t = null;
      for (const p of ps) {
        const pt = p ? snowflakeMs(p.repostId || p.id) : NaN;
        if (isFinite(pt) && (t == null || pt > t)) t = pt;
      }
      return t;
    }
    // This session’s sortIndex for a saved time: the newest block at or
    // before it. Everything loaded is newer: all of it is unread.
    function sortAt(s, t) {
      for (const b of s.sorted) {
        const bt = blockTime(s, b);
        if (bt != null && bt <= t) return b.sortIndex;
      }
      return '1';
    }

    // X numbers a conversation in the order it shows it, so newest
    // sortIndex first is X’s own order.
    // X's answer to a new post can leave out the __typename its timelines
    // carry (the post's, and its author's); normalize needs them.
    function typed(raw) {
      const t = Object.assign({ __typename: 'Tweet' }, raw);
      const u = t.core && t.core.user_results && t.core.user_results.result;
      if (u && !u.__typename) t.core = Object.assign({}, t.core, { user_results: Object.assign({}, t.core.user_results, { result: Object.assign({ __typename: 'User' }, u) }) });
      return t;
    }

    function shapeOf(raw) {
      const keys = (o) => (o && typeof o === 'object' ? Object.keys(o).sort().join(',') : String(typeof o));
      const u = raw && raw.core && raw.core.user_results && raw.core.user_results.result;
      return 'post[' + keys(raw) + '] typename=' + (raw && raw.__typename) + ' user[' + keys(u) + '] usertype=' + (u && u.__typename) + ' usercore[' + keys(u && u.core) + '] reply=' + !!(raw && raw.legacy && raw.legacy.in_reply_to_status_id_str);
    }

    // The reader's edit (CreateTweet's answer, the new version np): it takes
    // the old versions' places in every column, conversation, and profile,
    // as itself, a repost of it, or the post another one quotes.
    function swapEdited(oldIds, np) {
      const swap = (p) => {
        if (!p) return p;
        let q = p;
        if (oldIds.has(p.id)) q = Object.assign({}, np, { repostedBy: p.repostedBy, repostId: p.repostId });
        if (q.quote && oldIds.has(q.quote.id)) q = Object.assign({}, q, { quote: Object.assign({}, np, { quote: null }) });
        return q;
      };
      const swapBlock = (b) => {
        if (b.kind === 'post' && b.post) {
          const q = swap(b.post);
          return q === b.post ? b : Object.assign({}, b, { post: q });
        }
        if (b.kind === 'thread' && b.posts) {
          const ps = b.posts.map(swap);
          return ps.every((x, i) => x === b.posts[i]) ? b : Object.assign({}, b, { posts: ps });
        }
        return b;
      };
      const inMap = (map) => {
        let changed = false;
        for (const [k, b] of map) {
          const nb = swapBlock(b);
          if (nb === b) continue;
          map.set(k, nb);
          changed = true;
        }
        return changed;
      };
      for (const src of sources.values()) {
        if (!inMap(src.blocks)) continue;
        resort(src);
        emit(src.key);
      }
      for (const [fid, d] of details) {
        const next = d.blocks.map(swapBlock);
        if (next.every((b, i) => b === d.blocks[i])) continue;
        d.blocks = next;
        d.updated = Date.now();
        emit('detail:' + fid);
      }
      for (const [uid, byOp] of timelines) {
        let changed = false;
        for (const t of byOp.values()) {
          const pin = t.pinned ? swapBlock(t.pinned) : null;
          const pinChanged = !!t.pinned && pin !== t.pinned;
          if (!inMap(t.blocks) && !pinChanged) continue;
          changed = true;
          if (pinChanged) t.pinned = pin;
          t.sorted = Array.from(t.blocks.values()).sort((a, b) => compareSort(b.sortIndex, a.sortIndex));
          if (t.pinned) t.sorted = [t.pinned].concat(t.sorted.filter((b) => b.key !== t.pinned.key));
        }
        if (changed) emit('timeline:' + uid);
      }
      for (const id of oldIds) {
        if (!posts.has(id)) continue;
        posts.delete(id);
        posts.set(np.id, np);
      }
    }

    function postsOf(b) {
      return b.kind === 'thread' ? b.posts || [] : b.kind === 'post' && b.post ? [b.post] : [];
    }

    // Puts the reader's new reply p into conversation d (focal fid): under
    // the focal post, at the top of the replies; at the end of the thread
    // whose last post it answers; or under another reply it answers. A
    // reply to a post above the focal one isn't part of this view.
    function addReply(d, fid, p) {
      if (d.blocks.some((b) => postsOf(b).some((x) => x.id === p.id))) return false;
      const key = 'conversationthread-' + p.id;
      for (let i = 0; i < d.blocks.length; i++) {
        const b = d.blocks[i];
        const posts = postsOf(b);
        const at = posts.findIndex((x) => x.id === p.replyToId);
        if (at < 0) continue;
        if (b.kind === 'post' && p.replyToId !== fid) return false;
        if (b.kind === 'thread' && at === posts.length - 1) {
          d.blocks[i] = Object.assign({}, b, { posts: posts.concat(p) });
        } else {
          // Its sortIndex is one below the post it answers, so a
          // conversation column (sorted) puts it right under it, whatever
          // X Pro's later pages bring: nothing falls between the two.
          let si = b.sortIndex;
          try {
            si = String(BigInt(b.sortIndex) - 1n);
          } catch (e) {}
          d.blocks.splice(i + 1, 0, { key, sortIndex: si, kind: 'thread', posts: [p] });
        }
        d.keys.add(key);
        (d.posted || (d.posted = new Set())).add(p.id);
        d.updated = Date.now();
        return true;
      }
      return false;
    }

    function fillConv(cs, d) {
      cs.blocks = new Map(d.blocks.map(withoutForgotten).filter(Boolean).map((b) => [b.key, b]));
      resort(cs);
      if (!cs.readSort && cs.sorted.length) cs.readSort = cs.sorted[0].sortIndex;
      cs.updated = Date.now();
    }

    function findBySort(sorted, target) {
      let lo = 0;
      let hi = sorted.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const c = compareSort(sorted[mid].sortIndex, target);
        if (c === 0) return sorted[mid];
        // sorted is descending by sortIndex.
        if (c > 0) lo = mid + 1;
        else hi = mid - 1;
      }
      return null;
    }

    function markRead(key, sortIndex) {
      const s = sources.get(key);
      if (!s || !sortIndex) return false;
      if (s.readSort && compareSort(sortIndex, s.readSort) <= 0) return false;
      s.readSort = sortIndex;
      const b = findBySort(s.sorted, String(sortIndex));
      const t = b ? blockTime(s, b) : null;
      if (t != null && (!readPositions[key] || t > readPositions[key])) {
        readPositions[key] = t;
        s.readAt = t;
        if (o.onRead) o.onRead(key, t, Object.assign({}, readPositions));
      }
      return true;
    }

    function markAllRead(key) {
      const s = sources.get(key);
      if (s && s.sorted.length) return markRead(key, s.sorted[0].sortIndex);
      return false;
    }

    function isUnread(s, block) {
      return !!s.readSort && compareSort(block.sortIndex, s.readSort) > 0;
    }

    return {
      ingest,
      decks,
      cadence,
      markRead,
      markAllRead,
      isUnread,
      // A block’s own time (ms), or null: what a saved position compares.
      timeOf: (key, b) => {
        const s = sources.get(key);
        return s && b ? blockTime(s, b) : null;
      },
      get: (key) => sources.get(key),
      // It holds as many posts as Sweeter keeps: older ones would go at once.
      full: (key) => {
        const s = sources.get(key);
        return !!s && s.sorted.length >= MAX_BLOCKS;
      },
      detail(id) {
        const k = String(id);
        const d = details.get(k);
        if (d) {
          details.delete(k);
          details.set(k, d);
        }
        return d || null;
      },
      // A list opens, and closes: what X Pro brings for it is kept meanwhile.
      // What came stays a while after, for X Pro may not ask X again.
      openList(id) {
        lists.set(id, (lists.get(id) || 0) + 1);
        pinnedDetails.set(id, (pinnedDetails.get(id) || 0) + 1);
      },
      closeList(id) {
        const n = (lists.get(id) || 0) - 1;
        if (n > 0) lists.set(id, n);
        else lists.delete(id);
        const pins = (pinnedDetails.get(id) || 0) - 1;
        if (pins > 0) pinnedDetails.set(id, pins);
        else pinnedDetails.delete(id);
      },
      pinDetail(id) {
        if (id == null) return;
        const k = String(id);
        pinnedDetails.set(k, (pinnedDetails.get(k) || 0) + 1);
      },
      unpinDetail(id) {
        if (id == null) return;
        const k = String(id);
        const n = (pinnedDetails.get(k) || 0) - 1;
        if (n > 0) pinnedDetails.set(k, n);
        else pinnedDetails.delete(k);
      },
      lastPosted: () => lastPosted,
      xDrafts: () => xDrafts,
      xSaved: () => xSaved,
      xScheduled: () => xScheduled,
      post: (id) => posts.get(String(id)) || null,
      space(id) {
        const k = String(id);
        const sp = spaces.get(k);
        if (sp) {
          spaces.delete(k);
          spaces.set(k, sp);
        }
        return sp || null;
      },
      profile(handle) {
        const hl = String(handle).toLowerCase();
        const pr = profiles.get(hl);
        if (pr) {
          profiles.delete(hl);
          profiles.set(hl, pr);
        }
        return pr || null;
      },
      // Asked at `from` or later: an earlier answer may come in late.
      folders: (id, from) => (folders && folders.id === String(id) && folders.at >= from ? folders : null),
      about(handle) {
        return abouts.get(String(handle).toLowerCase()) || null;
      },
      // Route this person’s timelines to the profile, by id or (when only
      // the handle is known) once X Pro’s profile response names the id.
      watch(handle, id) {
        if (id) watched.add(String(id));
        else if (handle) expected.add(String(handle).toLowerCase());
      },
      // Counts the pages of this person's Following list from now on, as X
      // Pro loads them for Sweeter: { handle, pages, end, done (all of it was
      // read, from the top) }. null stops.
      gatherFollowing(handle) {
        const hl = String(handle || '').toLowerCase();
        const p = profiles.get(hl);
        const had = p && followings.get(String(p.id));
        gather = handle ? { handle: hl, pages: 0, end: !!had && had.end, done: !!had && had.done } : null;
        return gather;
      },
      // Who this person follows, as far as X Pro has loaded it: { people (by
      // lowercase handle), end (X's last page is in), whole (when a read of
      // all of it began, so nobody else is followed; 0: none yet) }.
      followingOf: (id) => followings.get(String(id)) || noList(),
      // Unfollowed: X Pro's own copy of the page would still name them.
      leaveFollowing(handle) {
        for (const list of followings.values()) for (const x of [list].concat(list.runs)) x.people.delete(String(handle).toLowerCase());
      },
      unwatch(handle, id, keep) {
        if (id) {
          watched.delete(String(id));
          if (!keep) timelines.delete(String(id));
        }
        if (handle) expected.delete(String(handle).toLowerCase());
      },
      // Of a tab's operations, the one X Pro loaded last (a tab X Pro
      // answers with either, as Replies did before and after a change).
      timeline: (id, ops) => {
        const byOp = timelines.get(String(id));
        if (!byOp) return null;
        let best = null;
        for (const op of ops) if (byOp.has(op) && (!best || byOp.get(op).seq > best.seq)) best = byOp.get(op);
        return best;
      },
      all: () => Array.from(sources.values()).sort((a, b) => a.order - b.order),
      listName: (id) => listNames.get(id),
      // Who made the list, by handle, once X Pro has loaded it.
      listOwner: (id) => listOwners.get(id) || null,
      // Every person whose profile X Pro has loaded.
      people: () => Array.from(profiles.values()),
      // The id of a person X Pro has shown, by handle.
      userId: (handle) => {
        const hl = String(handle).toLowerCase();
        const pr = profiles.get(hl);
        if (pr && pr.id) return String(pr.id);
        return handleIds.get(hl) || null;
      },
      // A source Sweeter makes itself (a merged column): its blocks come
      // from the UI, already deduplicated and numbered by post time.
      feed(key, blocks) {
        const s = sources.get(key);
        if (!s) return;
        s.blocks = new Map(blocks.map((b) => [b.key, b]));
        resort(s);
        if (s.sorted.length && (!s.readSort || (s.readSort === '1' && s.readAt))) s.readSort = s.readAt ? sortAt(s, s.readAt) : s.sorted[0].sortIndex;
        s.updated = Date.now();
        emit(key);
      },
      // A post X Pro removed for this person (they deleted it, or chose “Not
      // interested”): out of every column, open conversation and profile now.
      // Later polls don't send it again, but nothing tells what already
      // holds it. A conversation keeps its key, so a later page of the same
      // conversation doesn't bring it back either.
      forget(id) {
        const pid = String(id);
        forgotten.add(pid);
        const without = withoutForgotten;
        const prune = (map) => {
          let changed = false;
          for (const [k, b] of map) {
            const nb = without(b);
            if (nb === b) continue;
            changed = true;
            if (nb) map.set(k, nb);
            else map.delete(k);
          }
          return changed;
        };
        for (const s of sources.values()) {
          if (!prune(s.blocks)) continue;
          resort(s);
          emit(s.key);
        }
        for (const [fid, d] of details) {
          // A conversation of the post itself keeps it, in its place: the UI
          // draws a note there (what it replies to stays above it).
          const next = d.blocks.map((b) => (b.kind === 'post' && b.post && b.post.id === fid ? b : without(b))).filter(Boolean);
          if (next.length === d.blocks.length && next.every((b, i) => b === d.blocks[i])) continue;
          d.blocks = next;
          d.updated = Date.now();
          emit('detail:' + fid);
        }
        for (const [uid, byOp] of timelines) {
          let changed = false;
          for (const t of byOp.values()) {
            const pin = t.pinned ? without(t.pinned) : null;
            const pinChanged = !!t.pinned && pin !== t.pinned;
            if (!prune(t.blocks) && !pinChanged) continue;
            changed = true;
            if (pinChanged) t.pinned = pin;
            t.sorted = Array.from(t.blocks.values()).sort((a, b) => compareSort(b.sortIndex, a.sortIndex));
            if (t.pinned) t.sorted = [t.pinned].concat(t.sorted.filter((b) => b.key !== t.pinned.key));
          }
          if (changed) emit('timeline:' + uid);
        }
        posts.delete(pid);
      },
      // What the last session knew (lib/cache.js): people's ids, by handle,
      // without which a profile's column has no source yet, and lists' names.
      remember(ids, lists) {
        for (const [hl, id] of Object.entries(ids)) if (!handleIds.has(hl)) handleIds.set(hl, String(id));
        for (const [id, name] of Object.entries(lists)) if (!listNames.has(id)) listNames.set(id, String(name));
      },
      // A column whose timeline has not arrived yet (or never will: a
      // placeholder) still needs a source to draw.
      declare(src) {
        if (!src || !src.key || sources.has(src.key)) return;
        const s = ensure(src);
        s.updated = Date.now();
        const conv = /^conv:(\d+)$/.exec(src.key);
        if (conv && details.has(conv[1])) fillConv(s, details.get(conv[1]));
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
  }

  Sweeter.createStore = createStore;
  if (typeof module !== 'undefined' && module.exports) module.exports = createStore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
