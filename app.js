// Tiny renderer for the screens: fills {{holes}}, repeats <sc-for> blocks and wires on* handlers.
(function () {
  function get(scope, path) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, scope);
  }
  function fill(str, scope) {
    return str.replace(/\{\{([^}]+)\}\}/g, function (_, p) { var v = get(scope, p); return v == null ? '' : String(v); });
  }
  function build(node, scope, out) {
    if (node.nodeType === 3) { out.appendChild(document.createTextNode(fill(node.nodeValue, scope))); return; }
    if (node.nodeType !== 1) return;
    var tag = node.tagName.toLowerCase();
    if (tag === 'sc-for') {
      var list = get(scope, node.getAttribute('list').replace(/[{}]/g, '')) || [];
      var as = node.getAttribute('as');
      list.forEach(function (item, i) {
        var s = Object.create(scope); s[as] = item; s.$index = i;
        node.childNodes.forEach(function (c) { build(c, s, out); });
      });
      return;
    }
    var el = document.createElementNS(node.namespaceURI, node.localName);
    Array.prototype.forEach.call(node.attributes, function (a) {
      var whole = /^\{\{([^}]+)\}\}$/.exec(a.value);
      if (/^on/i.test(a.name) && whole) {
        var fn = get(scope, whole[1]);
        var ev = a.name.slice(2).toLowerCase();
        if (ev === 'change') ev = 'input';
        if (typeof fn === 'function') el.addEventListener(ev, fn);
        return;
      }
      el.setAttribute(a.name, fill(a.value, scope));
      if (a.name === 'value') el.value = fill(a.value, scope);
    });
    var kids = tag === 'template' ? node.content.childNodes : node.childNodes;
    kids.forEach(function (c) { build(c, scope, el); });
    out.appendChild(el);
  }

  function Logic() { this.props = {}; this.state = {}; }
  Logic.prototype.setState = function (p) { Object.assign(this.state, p); this.render(); };

  var pages = {
    clients: function () {
      this.state = { filter: 'all' };
      this.renderVals = function () {
        var self = this;
        var all = [
          { ini: 'SK', name: 'Sana Kapoor', sub: 'Strength · next: Thu 07:00', streak: '11 workouts', bg: '#FDEBDF', fg: '#8A3B00', nudge: false },
          { ini: 'TV', name: 'Tom de Vries', sub: 'Online · next: today 12:30', streak: '8 workouts', bg: '#E6F4EA', fg: '#1B6B30', nudge: false },
          { ini: 'PN', name: 'Priya Nair', sub: 'New photo to review', streak: '9 workouts', bg: '#F3E8FB', fg: '#6B2A8F', nudge: false },
          { ini: 'EY', name: 'Elif Yilmaz', sub: 'New · first session today', streak: '0 workouts', bg: '#FFF4D6', fg: '#7A5200', nudge: false },
          { ini: 'JL', name: 'Jordan Lee', sub: 'Last workout 6 days ago', streak: '3 workouts', bg: '#E8EEFB', fg: '#2647A8', nudge: true }
        ];
        var f = this.state.filter;
        var shown = all.filter(function (c) { return f === 'all' || (f === 'nudge' ? c.nudge : !c.nudge); });
        return {
          filters: [['all', 'All · 5'], ['active', 'On track'], ['nudge', 'Needs a nudge']].map(function (x) {
            return { label: x[1], on: f === x[0] ? 'true' : 'false',
              style: f === x[0] ? 'background:#FFFFFF;box-shadow:0 1px 3px rgba(0,0,0,.12)' : '',
              pick: function () { self.setState({ filter: x[0] }); } };
          }),
          clients: shown.map(function (c) {
            return Object.assign({}, c, { avStyle: 'background:' + c.bg + ';color:' + c.fg,
              subStyle: c.nudge ? 'color:#D70015;font-weight:500' : '' });
          })
        };
      };
    },
    builder: function () {
      this.state = { sets: [4, 3, 3, 3] };
      this.renderVals = function () {
        var self = this, sets = this.state.sets;
        var base = [
          { name: 'Box squat', reps: 6, load: '50 kg' },
          { name: 'Band-assisted pull-up', reps: 5, load: 'Green band' },
          { name: 'Dumbbell row', reps: 10, load: '12 kg' },
          { name: 'Dead hang', reps: '30 s', load: 'Bodyweight' }
        ];
        function set(i, d) { return function () { var n = sets.slice(); n[i] = Math.max(1, Math.min(8, n[i] + d)); self.setState({ sets: n }); }; }
        var total = sets.reduce(function (a, b) { return a + b; }, 0);
        return { count: base.length, minutes: Math.round(total * 2.5),
          ex: base.map(function (e, i) { return Object.assign({}, e, { n: i + 1, sets: sets[i], dec: set(i, -1), inc: set(i, 1) }); }) };
      };
    },
    workout: function () {
      this.state = { done: [true, true, false, false] };
      this.renderVals = function () {
        var self = this, done = this.state.done;
        var plan = [
          { prev: '47.5 × 6', kg: '50', reps: '6' }, { prev: '47.5 × 6', kg: '50', reps: '6' },
          { prev: '47.5 × 5', kg: '50', reps: '6' }, { prev: '—', kg: '50', reps: '6' }
        ];
        var count = done.filter(Boolean).length;
        return {
          restText: count === 4 ? 'All sets done. Nice work.' : 'Rest 90 s, then set ' + (done.indexOf(false) + 1),
          sets: plan.map(function (p, i) {
            return Object.assign({}, p, { n: i + 1, pressed: done[i] ? 'true' : 'false',
              label: done[i] ? 'Set ' + (i + 1) + ' done, tap to undo' : 'Mark set ' + (i + 1) + ' done',
              rowStyle: done[i] ? 'background:#F7FBF8' : '',
              boxStyle: 'width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;' + (done[i] ? 'background:#1B7F3B' : 'background:#E3E3E8'),
              toggle: function () { var d = done.slice(); d[i] = !d[i]; self.setState({ done: d }); } });
          })
        };
      };
    },
    progress: function () {
      this.state = { m: 'squat' };
      this.renderVals = function () {
        var self = this;
        var data = {
          squat: { label: 'Squat', big: '60 kg', caption: 'Best set, up 7.5 kg in 8 weeks', vals: [52.5, 52.5, 55, 55, 55, 57.5, 57.5, 60], min: 45 },
          work: { label: 'Workouts', big: '3 a week', caption: 'Every planned session for 3 weeks', vals: [1, 2, 2, 3, 2, 3, 3, 3], min: 0 },
          hang: { label: 'Dead hang', big: '42 s', caption: 'Longest hang, up from 20 s', vals: [20, 24, 26, 30, 31, 35, 38, 42], min: 0 }
        };
        var cur = data[this.state.m], max = Math.max.apply(null, cur.vals);
        return {
          tabs: Object.keys(data).map(function (k) {
            return { label: data[k].label, on: k === self.state.m ? 'true' : 'false',
              style: k === self.state.m ? 'background:#FFFFFF;box-shadow:0 1px 3px rgba(0,0,0,.12)' : '',
              pick: function () { self.setState({ m: k }); } };
          }),
          bars: cur.vals.map(function (v, i) {
            return { style: 'flex:1;border-radius:5px;height:' + Math.max(8, Math.round(96 * (v - cur.min) / (max - cur.min))) + 'px;background:' + (i === cur.vals.length - 1 ? '#C4410C' : '#F5C9B0') };
          }),
          big: cur.big, caption: cur.caption, alt: cur.label + ', last 8 weeks: ' + cur.vals.join(', ')
        };
      };
    },
    chat: function () {
      this.state = { draft: '', sent: [] };
      this.renderVals = function () {
        var self = this;
        return {
          draft: this.state.draft,
          sent: this.state.sent.slice(-3).map(function (t) { return { text: t }; }),
          type: function (e) { self.state.draft = e.target.value; },
          send: function (e) {
            e.preventDefault();
            var t = self.state.draft.trim();
            if (t) self.setState({ sent: self.state.sent.concat(t), draft: '' });
            var box = document.querySelector('.ph input');
            if (box) box.focus();
          }
        };
      };
    }
  };

  var page = (location.pathname.split('/').pop() || '').replace('.html', '');
  var make = pages[page];
  var root = document.querySelector('.ph');
  if (!make || !root) return;
  var tpl = document.createElement('template');
  tpl.innerHTML = root.innerHTML;
  var logic = new Logic();
  make.call(logic);
  logic.render = function () {
    var frag = document.createDocumentFragment();
    var scope = this.renderVals();
    tpl.content.childNodes.forEach(function (c) { build(c, scope, frag); });
    root.replaceChildren(frag);
  };
  logic.render();
  root.style.visibility = 'visible';
})();
