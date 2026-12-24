// Bus-line prototype: all game rules, no DOM. Used by index.html and by tools/balance.js (node).
(function (root) {
  'use strict';

  const C = {
    DAY_SEC: 240,          // one game day (05:00-24:00) in real seconds at 1x
    DAY_START_H: 5, DAY_END_H: 24,
    BUS_SPEED: 118,        // metres per real second at 1x
    BUS_CAP: 40,
    // property: lots (100 m cells) beside your own stops can be bought; they pay rent and gain value as the stop gets busier
    LOT: { BASE: 200000, PER_W: 80000, W_MAX: 100, HEAT: 1.0, PAX: 800, RISE: 0.2, RENT: 0.025, SELL: 0.85 },
    AWAY_SEC: 6,           // seconds an express bus spends beyond the map edge before it comes back with commuters
    DWELL: 0.5,            // seconds a bus stands at a stop
    RADIUS: 300,           // stop catchment in metres
    PATIENCE: 28,          // seconds a passenger waits before giving up
    FARE: 2000,
    STOP_COST: 100000,
    BUS_COST: 600000,
    BUS_RUN: 280000,       // per bus per day = WAGE + FUEL + MAINT
    WAGE: 140000, FUEL: 110000, MAINT: 30000,   // driver's daily wage, fuel and upkeep of one bus
    // city service review at each day's close: share of riders actually carried -> grade and subsidy (or fine)
    GRADES: [[0.75, 'A', 200], [0.55, 'B', 100], [0.35, 'C', 0], [0, 'D', -150000]],   // A/B: won per rider carried, D: flat fine
    // levers the player can move (defaults reproduce the base game exactly)
    WAGE_MIN: 100000, WAGE_MAX: 200000, STRIKE_WAGE: 110000, STRIKE_UNTIL_H: 10,
    WAGE_SPEED: [[100000, 0.82], [120000, 0.93], [140000, 1], [170000, 1.06], [200000, 1.10]],   // driver pay -> bus speed
    MAINT_MIN: 10000, MAINT_MAX: 50000,
    MAINT_BREAK: [[10000, 0.45], [20000, 0.18], [30000, 0]],        // upkeep -> chance a bus breaks down each day
    MAINT_PATIENCE: [[30000, 1], [50000, 1.1]],                      // well-kept buses: riders wait longer
    BREAK_SEC: 90, REPAIR: 300000,                                  // a broken-down bus stands this long and costs this much
    PROMO_MAX: 400000, PROMO_GAIN: 0.15, PROMO_HALF: 200000,         // advertising -> more riders (diminishing)
    FARE_MIN: 1200, FARE_MAX: 3200, FARE_STEP: 100, FARE_REQ_MAX: 300, FARE_ELAST: 1.3,
    SURNAMES: '김이박최정강조윤장임한오서신권황안송류홍', GIVEN: ['민수', '영호', '성진', '지훈', '현우', '동현', '상철', '경수', '미영', '은정', '수진', '정희', '재석', '태호', '병철', '순자', '영숙', '준호', '승민', '기현'],
    START_MONEY: 3000000,
    // difficulty, chosen when a game starts: factors on start money, the rider goal, running costs, patience, time between incidents and fines; rescue = emergency loans before bankruptcy
    DIFF: { easy:   { name: '쉬움',   money: 1.25, goal: 0.9,  cost: 0.85, pat: 1.2, rescue: 2, inc: 1.8,  fine: 0 },
            normal: { name: '보통',   money: 1,    goal: 1,    cost: 1,    pat: 1,   rescue: 1, inc: 1,    fine: 1 },
            hard:   { name: '어려움', money: 0.92, goal: 1.08, cost: 1.03, pat: 0.95, rescue: 1, inc: 0.65, fine: 2 },
            free:   { name: '자유',   money: 1,    goal: 1,    cost: 1,    pat: 1,   rescue: 0, inc: 1e6,  fine: 0, free: true } },   // sandbox: no goal, no bankruptcy, no incidents
    FREE_MONEY: 1e9,       // free mode: the purse is refilled to this
    REFUND: 0.5,           // share of the price returned when a stop or bus is removed
    GOAL: 3000,            // passengers in one day
    MINOR_ROAD_PENALTY: 1.6, // routing prefers main roads
    KC: 0.0225, O0: 400,    // commute: riders per residential weight per peak-second; office saturation
    KH: 0.0055, T0: 500,    // hub trips per hub weight per second; destination saturation
    // bus / line types (Seoul colours). blue = the original bus.
    TYPES: {
      blue:  { name: '간선', cap: 40, speed: 1,    cost: 600000, fuel: 110000,  fare: 1, pen: 1.6, colors: ['#2f7df6', '#6aa8ff', '#1b56c4', '#22c3e6', '#7a6cf0'] },
      green: { name: '지선', cap: 30, speed: 0.95, cost: 300000, fuel: 60000,  fare: 1, pen: 1.0, hw: 0, colors: ['#34c759', '#86e07a', '#1f9e4a', '#b5d334', '#19b394'] },
      red:   { name: '광역', cap: 45, speed: 1.35, cost: 900000, fuel: 170000, fare: 2, pen: 2.5, hw: 1.5, maxStops: 5, colors: ['#ff3b30', '#ff8573', '#c9271d', '#ff8a1f', '#e0457b'] },
      // tram: rails must be laid first (per km of route, never refunded); big, fast and not slowed by rain or snow
      tram:  { name: '트램', cap: 70, speed: 1.1,  cost: 2500000, fuel: 220000, fare: 1, pen: 3.0, track: 1200000, minW: 11, hw: 0, colors: ['#a855f7', '#d08bff', '#7a2fd0', '#f472d0', '#6d5df5'] },
    },
    RED_LOCAL: 0.3,        // share of ordinary in-town riders willing to pay the express fare when red is their only bus
    XFER_FARE: 0.5,        // a transfer rider pays this share of a fare to the second line (the feeder earns its keep)
    // residents' requests: connect a housing area with a named place before the deadline for a reward
    REQ: true, REQ_MAX: 2, REQ_EVERY: 0.45, REQ_DAYS: 2, REQ_BASE: 300000, REQ_KM: 150000, REQ_CAP: 900000,
    // mini events on the map: a lost item at a stop (tap: small reward + goodwill at the review), a packed bus (tap: extra room for a while),
    // a school trip between two landmarks (link them in time), and a stamp for each of the city's top landmarks served by a running line
    MINI: { ON: true, EVERY: 0.36, LOST: 30000, LOST_TTL: 0.2, FULL_TTL: 0.12, BOOST: 1.5, BOOST_T: 0.25, TRIP_N: 40, TRIP_TTL: 1.5, TRIP_REWARD: 100000,
      STAMPS: 5, STAMP: 20000, STAMP_ALL: 200000, GOODWILL: 0.005, GOODWILL_MAX: 0.03 },
    MILES: [[0.25, 200000], [0.5, 300000], [0.75, 500000]],      // share of the goal reached in one day -> one-off bonus
    XFER2: 0.25,           // ... and one that needs two transfers this share
    XFER: 0.5,             // a trip that needs one transfer attracts this share of a direct trip's riders
    GROW: null,
    // ---- deeper game
    SAT: { FULL: 0.9, CROWD: 0.3, DRIFT: 0.4, LO: 0.97, HI: 1.03 },   // satisfaction: a boarding is 'crowded' above FULL of capacity; demand runs LO..HI with it
    SCALE: { FROM: 15, STEP: 0.005, MIN: 0.85 },   // fleet-size saving on running costs
    STAGES: [{ f: 1, bonus: 1000000 }, { f: 1.5, lines: 3, bonus: 1500000 }, { f: 2.2, lines: 4, cover: 0.3 }],   // a city is cleared stage by stage: passengers in one day (x the goal), running lines, share of homes and offices within reach of a served stop
    STARS: { WORTH: 4, STREAK: 3 },        // star 2: company worth >= WORTH x the starting money; star 3: grade A on STREAK days running
    LOAN: 3000000, LOAN_RATE: 0.04,        // one bank loan per game (taken by hand, or automatically instead of going bankrupt); interest per day
    PEAK: [[6, 10], [17, 21]], REST_COST: 0.35,   // 'peak' dispatch: every second bus of the line rests outside these hours at this share of its running cost
    INCIDENTS: true, INC_EVERY: 1.3, INC_WAIT: 30,   // something happens every ~n days; unanswered after n seconds the first option is taken
    GROWTH: { RATE: 0.03, MAX: 1.3 },      // demand beside a busy stop grows by up to RATE a day
    DEV: { COST: 0.6, RENT: 0.5, O: 0.3, MAX: 2 },   // extending an owned building: cost (share of its base value), rent gain, office demand added per level
    AGE: { FREE: 5, P: 0.012, MAX: 0.2, OVERHAUL: 100000 },   // buses older than FREE days break down more; an overhaul makes them new
    DD: { COST: 350000, CAP: 1.6, FUEL: 1.25, TYPES: ['blue', 'red'] },   // a double-decker costs this much more per bus: more seats, a bigger fuel bill; trunk and express lines only, mixed freely with single-deckers
    EV: { COST: 250000, FUEL: 0.45 },      // electric conversion per bus, fuel bill factor
    DEPOT: { COST: 1500000, BREAK: 0.5, REST: 0.15 },   // a depot halves breakdowns and makes resting buses cheap
    SIG: { CYCLE: 18, AMBER: 1, STOP: 9, PRIO: 0.5 },   // PRIO: bus priority, seconds a bus waits before the lights start to change for it   // traffic lights: seconds per cycle (two greens, two ambers), metres from the junction where traffic waits
    SKILL: { MAX: 6, F: 0.01, TRAIN: 50000, GAIN: 2 },   // a driver gains 1 skill a day (speed +1% each); training adds GAIN at once
    SUBWAY: { R: 150, BONUS: 0.25 },       // a stop this close to a station gets its riders plus a transfer bonus
    // places with their own rush hours, made from the named buildings: [share of an all-day hub, top n, weight = a + b x floor area, cap]
    PROF: { sch: [2.5, 20, 15, 1.5, 60], shop: [1.2, 12, 30, 1.2, 150], plant: [2.0, 8, 30, 0.15, 200] },
    SHOP_RE: '백화점|마트|아울렛|스타필드|IKEA|이케아|트레이더스|시장|터미널|병원|몰$|몰 |타임스퀘어|면세점',
    // weather of the day: [name, icon, chance, demand, bus speed, patience]
    WEATHER: { clear: ['맑음', '☀️', 0.50, 1, 1, 1], cloud: ['흐림', '☁️', 0.17, 1, 1, 1], rain: ['비', '🌧️', 0.19, 1.15, 0.93, 0.92],
               snow: ['눈', '❄️', 0.07, 0.9, 0.75, 0.85], heat: ['폭염', '🥵', 0.07, 1.08, 1, 0.75] },
    FEST_NAMES: ['벚꽃축제', '야시장', '거리공연 축제', '먹거리 장터', '등불축제', '불꽃놀이', '플리마켓', '문화제'],
    FEST_EVERY: 3, FEST_BOOST: 4,      // every n-th day one hub holds a festival: its pull is multiplied for that day
    EVENTS: true,            // a city still filling up: [demand share on day 1, added per day, ceiling]
    GATE_W: 450,           // commuters waiting outside the map at each gateway (red lines only)
    GATES: [['서대문 방면', 126.9608, 37.5655], ['마포 방면', 126.9612, 37.5495], ['용산 방면', 126.9725, 37.5412], ['한남 방면', 127.0050, 37.5412],
            ['왕십리 방면', 127.0288, 37.5610], ['혜화 방면', 127.0015, 37.5742], ['광화문 방면', 126.9770, 37.5742]],
    COLORS: ['#ff3b30', '#ffcc00', '#34c759', '#00c7ff', '#ff7ad9', '#ff9500', '#b388ff', '#ffffff'],
  };

  class Heap {
    constructor() { this.a = []; }
    push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
    pop() { const a = this.a, top = a[0], last = a.pop();
      if (a.length) { a[0] = last; let i = 0;
        for (;;) { let l = 2 * i + 1, r = l + 1, m = i;
          if (l < a.length && a[l][0] < a[m][0]) m = l;
          if (r < a.length && a[r][0] < a[m][0]) m = r;
          if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
      return top; }
    get size() { return this.a.length; }
  }

  const tri = (h, a, p, b) => h <= a || h >= b ? 0 : h < p ? (h - a) / (p - a) : (b - h) / (b - p);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** 0, 1/2, 1/4, 3/4, 1/8 ... : spreads the buses of a loop line evenly around it */
  const vdc = k => { let f = 0.5, v = 0; for (; k; k >>= 1, f /= 2) if (k & 1) v += f; return v; };

  const hash01 = n => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

  class Sim {
    constructor(roads, demand, proj) {
      this.C = C; this.proj = proj; this.blds = []; this.all = [];
      const [mx, my] = proj.m_per_flat_px;
      this.mx = mx; this.my = my;
      // ---- road graph
      this.nodes = roads.nodes.map(n => ({ fx: n[0], fy: n[1], x: n[2], y: n[3], adj: [] }));
      this.edges = roads.edges.map((e, i) => {
        const A = this.nodes[e[0]], B = this.nodes[e[1]], q = e[5];
        const fx = [A.fx], fy = [A.fy], x = [A.x], y = [A.y];
        for (let k = 0; k < q.length; k += 4) { fx.push(q[k]); fy.push(q[k + 1]); x.push(q[k + 2]); y.push(q[k + 3]); }
        fx.push(B.fx); fy.push(B.fy); x.push(B.x); y.push(B.y);
        const cm = [0];
        for (let k = 1; k < fx.length; k++) cm.push(cm[k - 1] + Math.hypot((fx[k] - fx[k - 1]) * mx, (fy[k] - fy[k - 1]) * my));
        const s = e[2] / (cm[cm.length - 1] || 1);              // rescale to the true length
        for (let k = 0; k < cm.length; k++) cm[k] *= s;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let k = 0; k < x.length; k++) { x0 = Math.min(x0, x[k]); x1 = Math.max(x1, x[k]); y0 = Math.min(y0, y[k]); y1 = Math.max(y1, y[k]); }
        const ed = { i, a: e[0], b: e[1], len: e[2], major: e[3], tun: e[4], w: e[6] || (e[3] ? 15 : 6), hw: e[7] || 0, fx, fy, x, y, cm, x0, y0, x1, y1,
                     cost: e[2] * (e[3] ? 1 : C.MINOR_ROAD_PENALTY) };
        A.adj.push(ed); B.adj.push(ed);
        return ed;
      });
      // ---- traffic lights where three or more main roads meet: buses, trams and cars all wait at red
      this.signals = []; this.sigAt = new Map();
      this.nodes.forEach((n, ni) => { const arms = n.adj.filter(e => e.major && !e.tun && !e.hw && e.len > 25); if (arms.length < 3 || this.signals.some(s => Math.hypot(s.x - n.x, s.y - n.y) < 34)) return;
        const ang = e => { const atA = this.nodes[e.a] === n, m = e.fx.length, i0 = atA ? 0 : m - 1, i1 = atA ? 1 : m - 2; return Math.atan2((e.fy[i1] - e.fy[i0]) * my, (e.fx[i1] - e.fx[i0]) * mx); };
        const S = { ni, x: n.x, y: n.y, ph: (ni * 7919 % 1800) / 100, ref: ang(arms[0]), arms, ang };
        if (new Set(arms.map(e => this.sigAxis(S, ang(e)))).size > 1) { this.signals.push(S); this.sigAt.set(Math.round(n.x) + ':' + Math.round(n.y), S); } });
      // ---- demand
      this.demand = demand.points.map(p => ({ t: p.t, w: p.w, w0: p.w, fx: p.fx, fy: p.fy, x: p.x, y: p.y, lon: p.lon, lat: p.lat, name: p.name || '', stop: null }));
      // a hub set back from every road (an airport terminal, a campus, a stadium) is pulled to 120 m from the nearest street
      for (const d of this.demand) if (d.t === 'h') { const q = this.snap(d.x, d.y, 3000, true); if (!q) continue;
        const m = Math.hypot((q.fx - d.fx) * this.mx, (q.fy - d.fy) * this.my); if (m <= C.RADIUS * 0.6) continue;
        const k = 120 / m; d.fx = q.fx + (d.fx - q.fx) * k; d.fy = q.fy + (d.fy - q.fy) * k; d.x = q.x + (d.x - q.x) * k; d.y = q.y + (d.y - q.y) * k; }
      // gateways: where commuters from outside the map can be picked up by red (express) lines
      for (const [name, lon, lat, onHw, width] of C.GATES) {
        const p = this.project(lon, lat); let g = null;
        if (onHw === 2) {                                    // a motorway gateway at a named interchange: the motorway nearest the given point
          let bd = 800 / this.mx; for (const e of this.edges) if (e.hw && !e.tun) for (let k = 1; k < e.x.length - 1 || k === 1; k++) { const i = Math.min(k, e.x.length - 1), d = Math.hypot(e.x[i] - p.x, e.y[i] - p.y);
            if (d < bd) { bd = d; const m = clamp(e.cm[i], 1, e.len - 1); g = Object.assign({ e, m }, this.pointOnEdge(e, m)); } }
        } else if (onHw) {                                   // a motorway gateway: where the motorway leaves the map in that direction
          let cx = 0, cy = 0; for (const n of this.nodes) { cx += n.x; cy += n.y; } cx /= this.nodes.length; cy /= this.nodes.length;
          const ux = p.x - cx, uy = (p.y - cy) * 2; let best = null, bs = -Infinity;
          for (const e of this.edges) if (e.hw && !e.tun && e.len > 60) for (const n of [e.a, e.b]) { const q = this.nodes[n], sc = (q.x - cx) * ux + (q.y - cy) * 2 * uy; if (sc > bs) { bs = sc; best = [e, n]; } }
          if (best) { const [e, n] = best, m = clamp(n === e.a ? 120 : e.len - 120, 1, e.len - 1); g = Object.assign({ e, m }, this.pointOnEdge(e, m)); }
        }
        const hw = !!g;
        if (!g && width) {                                   // on the named main road, not on a side street beside it
          let bd = 350; for (const e of this.edges) if (e.w === width && !e.tun && !e.hw) for (let k = 1; k < e.x.length; k++) {
            const ax = e.x[k - 1], ay = e.y[k - 1], dx = e.x[k] - ax, dy = e.y[k] - ay, f = clamp(((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(ax + dx * f - p.x, ay + dy * f - p.y);
            if (d < bd) { bd = d; const m = clamp(e.cm[k - 1] + (e.cm[k] - e.cm[k - 1]) * f, 1, e.len - 1); g = Object.assign({ e, m }, this.pointOnEdge(e, m)); } }
        }
        if (!g) g = this.snap(p.x, p.y, 350);
        if (g) this.demand.push({ t: 'g', w: C.GATE_W, w0: C.GATE_W, fx: g.fx, fy: g.fy, x: g.x, y: g.y, name, stop: null, hw });
      }
      this.reset();
    }

    reset() {
      this.stops = []; this.lines = []; this.buses = [];
      this.money = C.START_MONEY; this.t = 0; this.day = 1; this.today = 0; this.lost = 0;
      this.dayIncome = 0; this.dayCost = 0; this.history = []; this.state = 'play'; this.best = 0;
      this.minis = []; this.miniT = C.DAY_SEC * 0.12; this.miniN = 0; this.stamps = []; this.livery = false; this.goodwill = 0; this.miniDone = { lost: 0, full: 0, trip: 0 };
      this.events = []; this.xfers = 0; this.led = this.newLedger(); this.gov = { grade: null, ratio: 0, subsidy: 0, total: 0, notices: [] }; this.hires = 0;
      this.wage = C.WAGE; this.maint = C.MAINT; this.promo = 0; this.fare = C.FARE; this.fareReq = null; this.strike = false; this.rs = 12345;
      this.seed = this.demand.length * 31 + this.nodes.length;
      this.weather = 'clear'; this.forecast = 'clear'; this.fest = null; this.festNext = null;
      this.tune();
      this.nextStop = 0; this.nextLine = 0; this.byId = new Map();
      this.reqs = []; this.reqN = 0; this.reqT = 40; this.reqTick = 0; this.reqDone = 0; this.mile = 0;
      for (const d of this.demand) { d.stop = null; d.own = null; }
      for (const d of this.blds || []) { d.stop = null; d.own = null; }
      for (const d of this.demand) { d.g = 1; d.w = d.w0; }
      this.endless = false;
      this.stars = [0, 0, 0]; this.stage = 0; this.cov = 0; this.streakA = 0; this.sat = 0.5; this.crowdN = 0; this.boardN = 0; this.crowd = 0; this.loan = 0; this.loanUsed = false; this.loans = 0; if (!this.D) { this.D = C.DIFF.normal; this.diff = 'normal'; } this.maxBuses = 0;
      this.fx = []; this.incident = null; this.incN = 0; this.incT = C.DAY_SEC * 1.15; this.strikeDay = 0;
      this.depot = false;
      this.pairs = [];
    }

    // ---- shared projection (same numbers the renderer exported)
    project(lon, lat) {
      const p = this.proj, L = p.ll2flat, dl = lon - L.lon_c, dp = lat - L.lat_c;
      const f = c => c[0] + c[1] * dl + c[2] * dp + c[3] * dl * dl + c[4] * dl * dp + c[5] * dp * dp;
      const fx = f(L.cx), fy = f(L.cy), h = p.height;
      const u = clamp(fx / h.step, 0, h.cols - 1.001), v = clamp(fy / h.step, 0, h.rows - 1.001);
      const i = u | 0, j = v | 0, a = u - i, b = v - j, g = (jj, ii) => h.data[jj * h.cols + ii];
      const z = g(j, i) * (1 - a) * (1 - b) + g(j, i + 1) * a * (1 - b) + g(j + 1, i) * (1 - a) * b + g(j + 1, i + 1) * a * b;
      return { fx, fy, x: fx - p.crop[0], y: fy + p.top - z - p.crop[1] };
    }

    newLedger() { return { fare: 0, subsidy: 0, refund: 0, rent: 0, wage: 0, fuel: 0, maint: 0, promo: 0, bus: 0, stop: 0, land: 0, fine: 0, interest: 0 }; }
    rand() { return (this.rs = (this.rs * 1664525 + 1013904223) >>> 0) / 4294967296; }

    // ---- management levers
    /** recompute what the levers do: bus speed, patience, breakdown chance, demand */
    tune() {
      const lerp = (T, v) => { if (v <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (v <= T[i][0]) return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (v - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return T[T.length - 1][1]; };
      this.speedF = lerp(C.WAGE_SPEED, this.wage);
      this.breakP = lerp(C.MAINT_BREAK, this.maint);
      this.patienceF = lerp(C.MAINT_PATIENCE, this.maint);
      this.promoF = 1 + C.PROMO_GAIN * (1 - Math.pow(0.5, this.promo / C.PROMO_HALF));
      this.fareF = Math.pow(C.FARE / this.fare, C.FARE_ELAST);
      this.growF = C.GROW ? Math.min(C.GROW[2], C.GROW[0] + C.GROW[1] * (this.day - 1)) : 1;
      const W = C.WEATHER[this.weather] || C.WEATHER.clear;
      this.railF = this.speedF;                      // trams keep their speed whatever the weather
      this.speedF *= W[4]; this.patienceF *= W[5];
      this.satF = C.SAT.LO + (C.SAT.HI - C.SAT.LO) * (this.sat === undefined ? 0.5 : this.sat);   // happy riders tell their neighbours
      this.demandF = this.promoF * this.fareF * this.growF * W[3] * this.satF;
      this.fx = (this.fx || []).filter(f => f.until >= this.day); this.fuelF = 1;                 // what the day's incidents changed
      for (const l of this.lines || []) l.slowF = 1;
      for (const f of this.fx) { if (f.k === 'speed') { this.speedF *= f.f; this.railF *= f.f; } else if (f.k === 'demand') this.demandF *= f.f; else if (f.k === 'patience') this.patienceF *= f.f;
        else if (f.k === 'fuel') this.fuelF *= f.f; else if (f.k === 'line') { const l = (this.lines || []).find(l => l.id === f.line); if (l) l.slowF = f.f; } }
      if (this.wage > C.STRIKE_WAGE && this.strike && this.strikeDay !== this.day && this.strikeDay !== this.day + 1) { this.strike = false; this.notice('임금 인상으로 파업이 끝났습니다', 'good'); }
    }
    weatherOf(day) {
      if (!C.EVENTS || day <= 1) return 'clear';
      let r = hash01(day * 7919 + this.seed), k = 'clear';
      for (const [n, w] of Object.entries(C.WEATHER)) { k = n; if ((r -= w[2]) < 0) break; }
      return k;
    }
    festOf(day) {
      if (!C.EVENTS || day < C.FEST_EVERY || day % C.FEST_EVERY) return null;
      const hubs = this.demand.filter(d => d.t === 'h').sort((a, b) => b.w0 - a.w0).slice(0, 8);
      return hubs.length ? hubs[Math.floor(hash01(day * 104729 + this.seed) * hubs.length)] : null;
    }
    festName(day) { return C.FEST_NAMES[Math.floor(hash01(day * 15485863 + this.seed) * C.FEST_NAMES.length)]; }
    /** set the weather and the festival of the (new) day and announce tomorrow's */
    startDay() {
      this.weather = this.weatherOf(this.day); this.forecast = this.weatherOf(this.day + 1);
      const f = this.festOf(this.day), was = this.fest;
      this.fest = f; this.festNext = this.festOf(this.day + 1);
      for (const d of this.demand) d.w = d.w0 * (d.g || 1); if (f) f.w = f.w0 * C.FEST_BOOST; if (this.stops && this.stops.length) this.assignDemand();
      this.tune();
      const W = C.WEATHER[this.weather];
      if (W[3] !== 1 || W[4] !== 1 || W[5] !== 1) this.notice(`오늘 날씨 ${W[1]} ${W[0]}: ` + { rain: '버스 이용객이 늘지만 오래 기다리지 않습니다', snow: '도로가 미끄러워 버스가 느려집니다', heat: '승객이 정류장에서 오래 버티지 못합니다' }[this.weather], this.weather === 'snow' ? 'bad' : 'info');
      if (f) this.notice(`오늘 ${f.name} ${this.festName(this.day)}: 방문객이 평소의 ${C.FEST_BOOST}배입니다`, 'good');
      if (this.festNext) this.notice(`내일 ${this.festNext.name}에서 ${this.festName(this.day + 1)}이(가) 열립니다. 임시 증차를 검토하세요`, 'info');
    }
    T(line) { return C.TYPES[line.type]; }
    busCap(b) { return Math.round(this.T(b.line).cap * (b.dd ? C.DD.CAP : 1)); }
    ddCount(line) { let n = 0; for (const b of this.buses) if (b.line === line && b.dd) n++; return n; }
    /** average seats per bus on a line (single- and double-deckers may be mixed) */
    capOf(line) { const c = this.T(line).cap; return line.buses ? Math.round(c * (1 + (C.DD.CAP - 1) * this.ddCount(line) / line.buses)) : c; }
    /** laying rails for `len` metres of a line of this type (0 for buses) */
    trackCost(len, type) { const T = C.TYPES[type]; return T.track ? Math.max(1e5, Math.round(len / 1000 * T.track / 1e5) * 1e5) : 0; }
    payTrack(v) { this.money -= v; this.dayCost += v; this.led.stop += v; }
    fuelOf(line, b) { return (line ? this.T(line).fuel * (line.ev ? C.EV.FUEL : 1) * (b && b.dd ? C.DD.FUEL : 1) : C.FUEL) * (this.fuelF || 1); }
    setDiff(k, fresh) {   // the goal, patience and incident pace live in C (one game per page); the rest is read from this.D
      this.diff = C.DIFF[k] ? k : 'normal'; const D = this.D = C.DIFF[this.diff];
      const B = C.BASE || (C.BASE = { GOAL: C.GOAL, PATIENCE: C.PATIENCE, INC_EVERY: C.INC_EVERY });
      C.GOAL = Math.round(B.GOAL * D.goal / 50) * 50; C.PATIENCE = B.PATIENCE * D.pat; C.INC_EVERY = B.INC_EVERY * D.inc;
      if (fresh) this.money = D.free ? C.FREE_MONEY : Math.round(C.START_MONEY * D.money / 1e5) * 1e5;
      if (D.free) this.endless = true;
    }
    /** a big fleet shares its depot, mechanics and spares: from the 16th bus each one trims every bus's running cost by 0.5%, down to -15% */
    scaleF() { const n = this.buses.length; return n <= C.SCALE.FROM ? 1 : Math.max(C.SCALE.MIN, 1 - (n - C.SCALE.FROM) * C.SCALE.STEP); }
    runCost(line) { return (this.wage + this.fuelOf(line) + this.maint) * this.D.cost * this.scaleF(); }   // one bus, one day
    isPeak(h = this.hour) { return C.PEAK.some(p => h >= p[0] && h < p[1]); }
    restF() { return this.depot ? C.DEPOT.REST : C.REST_COST; }
    /** a bus's speed factor from its driver's experience */
    skill(b) { return Math.min(C.SKILL.MAX, this.day - b.driver.hired + (b.driver.tr || 0)); }
    age(b) { return this.day - (b.born || 1); }
    breakOf(b) { return Math.min(0.9, (this.breakP + Math.min(C.AGE.MAX, C.AGE.P * Math.max(0, this.age(b) - C.AGE.FREE))) * (this.depot ? C.DEPOT.BREAK : 1)); }
    // ---- dispatch, fleet and staff decisions
    setPlan(line, plan) { line.plan = plan === 'peak' ? 'peak' : 'all'; return null; }
    setEV(line) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (line.ev) return '이미 전기버스 노선입니다'; if (this.T(line).track) return '트램은 원래 전기로 달립니다';
      const cost = C.EV.COST * Math.max(1, line.buses); if (cost > this.money) return '자금이 부족합니다';
      this.money -= cost; this.dayCost += cost; this.led.bus += cost; line.ev = true;
      this.notice(`${line.no}번 노선 전기버스 전환 (연료비 ${Math.round((1 - C.EV.FUEL) * 100)}% 절감)`, 'good'); return null;
    }
    /** rebuild one of a trunk or express line's single-deck buses as a double-decker (a line may run both kinds) */
    setDD(line) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (!C.DD.TYPES.includes(line.type)) return '2층버스는 간선·광역 노선에만 넣을 수 있습니다';
      const b = this.buses.find(o => o.line === line && !o.dd); if (!b) return line.buses ? '이 노선의 버스는 모두 2층버스입니다' : '이 노선에 버스가 없습니다';
      if (C.DD.COST > this.money) return '자금이 부족합니다';
      this.money -= C.DD.COST; this.dayCost += C.DD.COST; this.led.bus += C.DD.COST; b.dd = true; b.boost = 0; b.cap = this.busCap(b);
      return null;
    }
    /** back to a single deck: half of the conversion price is returned */
    setSD(line) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      const b = this.buses.find(o => o.line === line && o.dd); if (!b) return '이 노선에 2층버스가 없습니다';
      b.dd = false; b.boost = 0; b.cap = this.busCap(b); this.refund(C.DD.COST * C.REFUND);
      return null;
    }
    overhaul(line) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      const bs = this.buses.filter(b => b.line === line && this.age(b) > 0), cost = C.AGE.OVERHAUL * bs.length;
      if (!bs.length) return '정비할 버스가 없습니다'; if (cost > this.money) return '자금이 부족합니다';
      this.money -= cost; this.dayCost += cost; this.led.maint += cost; for (const b of bs) b.born = this.day; return null;
    }
    buyDepot() {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (this.depot) return '이미 차고지가 있습니다'; if (C.DEPOT.COST > this.money) return '자금이 부족합니다';
      this.money -= C.DEPOT.COST; this.dayCost += C.DEPOT.COST; this.led.stop += C.DEPOT.COST; this.depot = true;
      this.notice('차고지 준공: 고장이 절반으로 줄고, 쉬는 버스의 비용이 내려갑니다', 'good'); return null;
    }
    trainAll() {
      if (this.state !== 'play') return '게임이 끝났습니다';
      const bs = this.buses.filter(b => this.skill(b) < C.SKILL.MAX), cost = C.SKILL.TRAIN * bs.length;
      if (!bs.length) return '모든 기사가 이미 숙련되었습니다'; if (cost > this.money) return '자금이 부족합니다';
      this.money -= cost; this.dayCost += cost; this.led.wage += cost; for (const b of bs) b.driver.tr = (b.driver.tr || 0) + C.SKILL.GAIN; return null;
    }
    // ---- bank
    takeLoan(auto) {
      if (this.loans >= (auto ? this.D.rescue : Math.max(1, this.D.rescue))) return '대출 한도를 모두 썼습니다';
      this.loan += C.LOAN; this.loans++; this.loanUsed = true; this.money += C.LOAN;
      this.notice(auto ? `자금이 바닥나 은행이 긴급 대출 ₩${C.LOAN / 1e4}만을 내주었습니다 (하루 이자 ${C.LOAN_RATE * 100}%). ${this.loans < this.D.rescue ? '긴급 대출은 한 번 더 남았습니다' : '다음엔 파산입니다'}` : `은행 대출 ₩${C.LOAN / 1e4}만 실행 (하루 이자 ${C.LOAN_RATE * 100}%)`, auto ? 'bad' : 'info');
      return null;
    }
    repayLoan() {
      if (!this.loan) return '갚을 대출이 없습니다'; if (this.money < this.loan) return '자금이 부족합니다';
      this.money -= this.loan; this.loan = 0; this.notice('은행 대출을 모두 갚았습니다', 'good'); return null;
    }
    star(n) { if (this.stars[n] || this.D.free) return; this.stars[n] = 1; this.events.push({ type: 'star', n }); this.notice(['하루 승객 목표 달성', `회사 가치 ₩${C.START_MONEY * C.STARS.WORTH / 1e4}만 달성`, `서비스 평가 A등급 ${C.STARS.STREAK}일 연속`][n] + ' — ★ 획득', 'good'); }
    get worthGoal() { return C.START_MONEY * C.STARS.WORTH; }
    /** the passenger target of the stage being played */
    get goal() { return Math.round(C.GOAL * (1 + (C.STAGES[Math.min(this.stage, C.STAGES.length - 1)].f - 1) * (C.STAGE_K || 1)) / 50) * 50; }   // STAGE_K: a city can stretch or soften its later stages
    /** share of home and office weight that sits within reach of a stop on a line with buses */
    coverage() { let all = 0, got = 0; for (const d of this.demand) if (d.t === 'r' || d.t === 'o') { all += d.w; if (d.stop && d.stop.lines && d.stop.lines.some(l => l.buses > 0)) got += d.w; } return all ? got / all : 0; }
/** progress on the city's own task. link: listed places on one running line; hub: today's riders at stops beside a named
     *  place; gate: today's riders at gateway stops; type: running lines of one kind */
    questHave(Q) { const live = this.lines.filter(l => l.buses > 0), at = (st, f) => st && st.names && st.names.some(f);
      if (Q.k === 'link') { let best = 0; for (const l of live) { const got = new Set(); for (const id of l.stops) { const st = this.stopOf(id); if (st && st.names) for (const n of st.names) if (Q.names.includes(n)) got.add(n); } best = Math.max(best, got.size); } return best; }
      if (Q.k === 'hub') { let n = 0; for (const st of this.stops) if (at(st, x => x === Q.name)) n += st.use || 0; return n; }
      if (Q.k === 'gate') { let n = 0; for (const st of this.stops) if (st.gate) n += st.use || 0; return n; }
      if (Q.k === 'type') return live.filter(l => (l.type || 'blue') === Q.type).length;
      return 0; }
        get liveLines() { return this.lines.filter(l => l.buses > 0).length; }
    /** what the current stage asks for, and how far along each part is */
    stageInfo() { const S = C.STAGES, st = S[Math.min(this.stage, S.length - 1)], parts = [{ k: 'pax', label: '하루 승객', have: Math.max(this.today, 0), need: this.goal, ok: this.today >= this.goal }];
      if (st.lines) parts.push({ k: 'lines', label: '운행 노선', have: this.liveLines, need: st.lines, ok: this.liveLines >= st.lines });
      if (st.cover) parts.push({ k: 'cover', label: '생활권 연결', have: Math.round(this.cov * 100), need: Math.round(st.cover * 100), pct: true, ok: this.cov >= st.cover });
      const Q = C.QUEST; if (Q && this.stage >= 1) { const have = this.questHave(Q); parts.push({ k: 'quest', label: Q.label, have, need: Q.n, ok: have >= Q.n, quest: true }); }   // the city's own task, from stage 2 on
      return { n: Math.min(this.stage, S.length - 1) + 1, of: S.length, parts, ok: parts.every(p => p.ok), bonus: st.bonus || 0 }; }
    // ---- incidents: something happens, the player picks one of two answers
    addFx(k, f, days, line) { this.fx.push({ k, f, until: this.day + days - 1, line }); this.tune(); }
    newIncident() {
      const n = ++this.incN, kind = Math.floor(this.rand() * 5), nb = this.buses.length, W = v => '₩' + v / 1e4 + '만';
      const L = this.lines.filter(l => l.buses > 0), line = L.length ? L[Math.floor(this.rand() * L.length)] : null;
      const I = [
        line && { title: '🚧 도로 공사', text: `${line.no}번 노선 구간에서 긴급 도로 공사가 시작됐습니다.`, opts: ['그대로 운행 (오늘 이 노선 30% 느려짐)', `임시 우회로 확보 ${W(200000)}`], line: line.id },
        { title: '🚇 지하철 고장', text: '지하철이 멈춰 시민들이 버스 정류장으로 몰립니다. 오늘 승객이 30% 늘어납니다.', opts: ['평소대로 운행', `안내요원·임시 증차 ${W(300000)} (오늘 승객이 40% 더 기다려 줌)`] },
        nb && { title: '✊ 노조 요구', text: '기사들이 격려금을 요구합니다.', opts: ['요구 거절 (내일 오전 파업 확률 40%)', `격려금 지급 ${W(100000 * nb)} (이틀간 운행 속도 +4%)`] },
        { title: '⛽ 유가 급등', text: '국제 유가가 뛰어 이틀간 연료비가 30% 오릅니다.', opts: ['시세대로 구매', `연료 선구매 계약 ${W(250000)} (인상 없음)`] },
        { title: '📺 방송 취재', text: `지역 방송이 ${'우리 회사'}를 취재하고 싶어 합니다.`, opts: ['정중히 사양', `적극 협조 ${W(200000)} (이틀간 승객 +10%)`] },
      ][kind];
      if (!I) return;
      this.incident = Object.assign(I, { id: n, kind, due: this.t + C.INC_WAIT, cost: [0, [200000, 300000, 100000 * nb, 250000, 200000][kind]] });
      this.events.push({ type: 'incident', inc: this.incident });
    }
    /** answer the open incident with option 0 or 1 */
    answer(i) {
      const I = this.incident; if (!I) return '진행 중인 사건이 없습니다';
      if (i === 1 && I.cost[1] > this.money) return '자금이 부족합니다';
      this.incident = null;
      if (i === 1) { this.money -= I.cost[1]; this.dayCost += I.cost[1]; this.led.promo += I.cost[1]; }
      const k = I.kind;
      if (k === 0 && i === 0) this.addFx('line', 0.7, 1, I.line);
      if (k === 1) { this.addFx('demand', 1.3, 1); if (i === 1) this.addFx('patience', 1.4, 1); }
      if (k === 2) { if (i === 1) this.addFx('speed', 1.04, 2); else if (this.rand() < 0.4) { this.strikeDay = this.day + 1; this.notice('기사들이 내일 오전 파업을 예고했습니다', 'bad'); } }
      if (k === 3 && i === 0) this.addFx('fuel', 1.3, 2);
      if (k === 4 && i === 1) this.addFx('demand', 1.1, 2);
      this.notice(`${I.title.slice(2).trim()}: ${I.opts[i].replace(/ \(.*$/, '')}`, i === 1 ? 'good' : 'info');
      return null;
    }
    // ---- property development
    devCost(d) { return Math.round((C.LOT.BASE + Math.min(d.w0, C.LOT.W_MAX) * C.LOT.PER_W) * C.DEV.COST / 1e4) * 1e4; }
    devLot(d) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (!d.own) return '보유한 빌딩만 증축할 수 있습니다'; if ((d.own.lv || 0) >= C.DEV.MAX) return '더 증축할 수 없습니다';
      const c = this.devCost(d); if (c > this.money) return '자금이 부족합니다';
      this.money -= c; this.dayCost += c; this.led.land += c; d.own.lv = (d.own.lv || 0) + 1; d.own.paid += c; this.assignDemand(); return null;
    }
    dailyRun() { let v = this.promo; for (const b of this.buses) v += this.runCost(b.line); return v; }
    setWage(v) { this.wage = clamp(Math.round(v / 1e4) * 1e4, C.WAGE_MIN, C.WAGE_MAX); this.tune(); }
    setMaint(v) { this.maint = clamp(Math.round(v / 1e4) * 1e4, C.MAINT_MIN, C.MAINT_MAX); this.tune(); }
    setPromo(v) { this.promo = clamp(Math.round(v / 1e5) * 1e5, 0, C.PROMO_MAX); this.tune(); }
    /** ask the city for a new fare; decided at the day's close (a rise needs grade A or B) */
    requestFare(v) {
      v = clamp(Math.round(v / C.FARE_STEP) * C.FARE_STEP, Math.max(C.FARE_MIN, this.fare - C.FARE_REQ_MAX), Math.min(C.FARE_MAX, this.fare + C.FARE_REQ_MAX));
      this.fareReq = v === this.fare ? null : v;
    }
    notice(text, kind) { this.gov.notices.unshift({ day: this.day, text, kind: kind || 'info' }); this.gov.notices.length = Math.min(this.gov.notices.length, 20); }
    refund(v) { this.money += v; this.led.refund += v; this.dayIncome += v; }

    stopOf(id) { return this.byId.get(id); }

    get hour() { return C.DAY_START_H + (this.t % C.DAY_SEC) / C.DAY_SEC * (C.DAY_END_H - C.DAY_START_H); }

    // ---- roads
    pointOnEdge(e, m) {
      const cm = e.cm; let k = 1;
      while (k < cm.length - 1 && cm[k] < m) k++;
      const f = clamp((m - cm[k - 1]) / ((cm[k] - cm[k - 1]) || 1), 0, 1);
      return { x: e.x[k - 1] + (e.x[k] - e.x[k - 1]) * f, y: e.y[k - 1] + (e.y[k] - e.y[k - 1]) * f,
               fx: e.fx[k - 1] + (e.fx[k] - e.fx[k - 1]) * f, fy: e.fy[k - 1] + (e.fy[k] - e.fy[k - 1]) * f };
    }

    /** nearest point on a (non-tunnel) road to a screen position */
    snap(x, y, maxDist, noHw) {
      let best = null, bd = maxDist * maxDist;
      for (const e of this.edges) {
        if (e.tun || (noHw && e.hw) || x < e.x0 - maxDist || x > e.x1 + maxDist || y < e.y0 - maxDist || y > e.y1 + maxDist) continue;
        for (let k = 1; k < e.x.length; k++) {
          const ax = e.x[k - 1], ay = e.y[k - 1], dx = e.x[k] - ax, dy = e.y[k] - ay, l2 = dx * dx + dy * dy || 1;
          const f = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
          const d = (ax + dx * f - x) ** 2 + (ay + dy * f - y) ** 2;
          if (d < bd) { bd = d; best = { e, m: e.cm[k - 1] + (e.cm[k] - e.cm[k - 1]) * f }; }
        }
      }
      if (!best) return null;
      best.m = clamp(best.m, 1, best.e.len - 1);
      return Object.assign(best, this.pointOnEdge(best.e, best.m), { dist: Math.sqrt(bd) });
    }

    /** piece of an edge from m0 to m1 (either direction) as [{x,y,d,tun}] with d = metres from the piece start */
    slice(e, m0, m1) {
      const out = [], rev = m1 < m0, lo = Math.min(m0, m1), hi = Math.max(m0, m1);
      const P = m => { const p = this.pointOnEdge(e, m); return { x: p.x, y: p.y, fy: p.fy, m }; };
      out.push(P(lo));
      for (let k = 1; k < e.cm.length - 1; k++) if (e.cm[k] > lo + 0.01 && e.cm[k] < hi - 0.01) out.push({ x: e.x[k], y: e.y[k], fy: e.fy[k], m: e.cm[k] });
      out.push(P(hi));
      if (rev) out.reverse();
      return out.map(p => ({ x: p.x, y: p.y, fy: p.fy, d: Math.abs(p.m - m0), tun: e.tun, hw: e.hw }));
    }

    /** shortest road path between two stops -> {pts:[{x,y,d,tun}], len} or null */
    route(A, B, pen = C.MINOR_ROAD_PENALTY, minW = 0, hw = 1) {              // hw: speed on motorways (0 = may not use them)
      const k = e => e.hw ? 1 / (hw || 1) : e.major ? 1 : pen;
      if (A.e.w < minW || B.e.w < minW) return null;                    // rails are only laid on designated (wide) roads
      let best = Infinity, plan = null;
      if (A.e === B.e) { best = Math.abs(A.m - B.m) * k(A.e); plan = { same: true }; }
      const dist = new Float64Array(this.nodes.length).fill(Infinity), prev = new Array(this.nodes.length).fill(null);
      const h = new Heap();
      const seed = (n, c) => { if (c < dist[n]) { dist[n] = c; prev[n] = null; h.push(c, n); } };
      seed(A.e.a, A.m * k(A.e)); seed(A.e.b, (A.e.len - A.m) * k(A.e));
      const done = new Uint8Array(this.nodes.length);
      let need = 2;
      while (h.size && need) {
        const [c, n] = h.pop();
        if (done[n]) continue;
        done[n] = 1;
        if (n === B.e.a || n === B.e.b) need--;
        for (const e of this.nodes[n].adj) {
          if (e.w < minW || (e.hw && !hw)) continue;
          const o = e.a === n ? e.b : e.a, nc = c + e.len * k(e);
          if (nc < dist[o]) { dist[o] = nc; prev[o] = { e, from: n }; h.push(nc, o); }
        }
      }
      for (const [n, tail] of [[B.e.a, B.m], [B.e.b, B.e.len - B.m]]) {
        const c = dist[n] + tail * k(B.e);
        if (c < best) { best = c; plan = { end: n }; }
      }
      if (!plan) return null;
      let pieces = [], narrow = 0;
      const nar = (e, m) => { if (e.w < minW) narrow += Math.abs(m); };
      if (plan.same) { pieces.push(this.slice(A.e, A.m, B.m)); nar(A.e, A.m - B.m); }
      else {
        const chain = [];
        let n = plan.end;
        while (prev[n]) { chain.push(prev[n]); n = prev[n].from; }
        chain.reverse();
        pieces.push(this.slice(A.e, A.m, n === A.e.a ? 0 : A.e.len)); nar(A.e, n === A.e.a ? A.m : A.e.len - A.m);
        for (const s of chain) { pieces.push(s.from === s.e.a ? this.slice(s.e, 0, s.e.len) : this.slice(s.e, s.e.len, 0)); nar(s.e, s.e.len); }
        pieces.push(this.slice(B.e, plan.end === B.e.a ? 0 : B.e.len, B.m)); nar(B.e, plan.end === B.e.a ? B.m : B.e.len - B.m);
      }
      const pts = []; let off = 0;
      for (const pc of pieces) {
        for (let i = pts.length ? 1 : 0; i < pc.length; i++) pts.push({ x: pc[i].x, y: pc[i].y, fy: pc[i].fy, d: off + pc[i].d, tun: pc[i].tun, hw: pc[i].hw });
        off += pc[pc.length - 1].d;
      }
      return { pts, len: off };
    }

    // ---- player actions (return an error string or null)
    /** where a tapped stop goes: an ordinary road, or the motorway next to a motorway gateway (an expressway bus stop) */
    stopSnap(x, y, maxDist) {
      const s = this.snap(x, y, maxDist);
      if (!s || !s.e.hw) return s;
      for (const d of this.demand) if (d.t === 'g' && d.hw && Math.hypot((d.fx - s.fx) * this.mx, (d.fy - s.fy) * this.my) < C.RADIUS) return s;
      return this.snap(x, y, maxDist, true);
    }
    hwStop(ids, type) { return type !== 'red' && ids.some(id => this.stopOf(id).e.hw) ? '고속도로 정류장에는 광역버스만 설 수 있습니다' : null; }
    // ---- property
    lotHeat(d) { return 1 + C.LOT.HEAT * ((d.stop && d.stop.heat) || 0); }                 // a stop's heat creeps towards how busy it was yesterday
    lotValue(d) { return Math.round((C.LOT.BASE + Math.min(d.w0, C.LOT.W_MAX) * C.LOT.PER_W) * this.lotHeat(d) * (1 + C.DEV.RENT * ((d.own && d.own.lv) || 0)) / 1e4) * 1e4; }
    lotRent(d) { return Math.round(this.lotValue(d) * C.LOT.RENT / 1e3) * 1e3; }
    /** the buyable buildings, one by one (index = value in the building map - 1) */
    setBuildings(j) {
      const N = j.names || [];
      this.all = j.list.map((r, i) => ({ i, t: 'o', x: r[0], y: r[1], fx: r[2], fy: r[3], w0: r[4], floors: r[5], vis: r[6], buy: r.length > 7 ? r[7] : 1, k: r[8] || 'c',
        name: r[9] >= 0 ? N[r[9]] : '', zone: r[10] >= 0 ? N[r[10]] : '', stop: null, own: null }));
      this.blds = this.all.filter(d => d.buy);                       // the ones a company can buy: offices, shops, plants
      this.demand = this.demand.filter(d => !d.prof); this._reqR = this._reqD = null;
      const G = { sch: new Map(), plant: new Map() }, shops = [], re = new RegExp(C.SHOP_RE);
      const put = (M, key, d) => { let g = M.get(key); if (!g) M.set(key, g = { name: key, w: 0, x: 0, y: 0, fx: 0, fy: 0 }); g.w += d.w0; g.x += d.x * d.w0; g.y += d.y * d.w0; g.fx += d.fx * d.w0; g.fy += d.fy * d.w0; };
      for (const d of this.all) {
        if (d.k === 'e' && (d.zone || d.name)) put(G.sch, d.zone || d.name, d);
        else if (d.k === 'i' && (d.zone || d.name)) put(G.plant, d.zone || d.name, d);
        else if (d.name && d.w0 >= 5 && re.test(d.name) && !/^[0-9A-Za-z]{1,4}동?$/.test(d.name)) shops.push({ name: d.name, w: d.w0, x: d.x * d.w0, y: d.y * d.w0, fx: d.fx * d.w0, fy: d.fy * d.w0 });
      }
      const hubs = this.demand.filter(d => d.t === 'h');
      for (const [prof, list] of [['sch', [...G.sch.values()]], ['shop', shops], ['plant', [...G.plant.values()].filter(g => g.w >= 20)]]) {
        const [, top, a, b, cap] = C.PROF[prof]; let n = 0;
        for (const g of list.sort((p, q) => q.w - p.w)) { if (n >= top) break;
          const fx = g.fx / g.w, fy = g.fy / g.w;
          if (hubs.some(h => Math.hypot((h.fx - fx) * this.mx, (h.fy - fy) * this.my) < 200)) continue;       // already a hand-placed hub here
          const w = Math.round(Math.min(cap, a + b * g.w)), d = { t: 'h', prof, w, w0: w, g: 1, fx, fy, x: g.x / g.w, y: g.y / g.w, name: g.name, stop: null };
          this.demand.push(d); hubs.push(d); n++; }
      }
      for (const q of this._lots || []) if (this.all[q.i] && this.all[q.i].buy) this.all[q.i].own = { paid: q.paid, day: q.day, lv: q.lv || 0 }; this._lots = null;   // a save resumed before the list arrived
      if (this.stops && this.stops.length) this.assignDemand(); }
    lotsOf(stop) { return this.blds.filter(d => d.stop === stop && (d.vis || d.own)).sort((a, b) => b.w0 - a.w0); }
    get lots() { return this.blds.filter(d => d.own); }
    rentAll() { let r = 0; for (const d of this.blds) if (d.own) r += this.lotRent(d); return r; }
    get worth() { let v = this.money; for (const d of this.blds) if (d.own) v += this.lotValue(d); for (const b of this.buses) v += (this.T(b.line).cost + (b.dd ? C.DD.COST : 0)) * C.REFUND; return v - (this.loan || 0); }
    buyLot(d) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (d.own) return '이미 보유한 부동산입니다';
      if (!d.buy) return '업무용 빌딩만 살 수 있습니다';
      if (!d.stop) return '내 정류장 300m 안의 빌딩만 살 수 있습니다';
      const v = this.lotValue(d); if (v > this.money) return '자금이 부족합니다';
      this.money -= v; this.dayCost += v; this.led.land += v; d.own = { paid: v, day: this.day };
      return null;
    }
    sellLot(d) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (!d.own) return '보유하지 않은 부동산입니다';
      const v = Math.round(this.lotValue(d) * C.LOT.SELL / 1e4) * 1e4;
      this.money += v; this.dayIncome += v; this.led.refund += v; d.own = null;
      return null;
    }
    /** keep running the company after the passenger goal has been met */
    keepPlaying() { if (this.state !== 'win') return; this.endless = true; this.state = 'play'; }
    addStop(x, y, maxDist) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      const s = this.stopSnap(x, y, maxDist);
      if (!s) return '도로 가까이를 탭하세요';
      for (const o of this.stops) if (Math.hypot((o.fx - s.fx) * this.mx, (o.fy - s.fy) * this.my) < 60) return '다른 정류장과 너무 가깝습니다';
      if (this.money < C.STOP_COST) return '자금이 부족합니다';
      this.money -= C.STOP_COST; this.dayCost += C.STOP_COST; this.led.stop += C.STOP_COST;
      const st = { id: this.nextStop++, e: s.e, m: s.m, x: s.x, y: s.y, fx: s.fx, fy: s.fy, wait: new Map(), waiting: 0, lostDay: 0, lines: [], G: 0, R: 0, O: 0, H: 0, names: [] };
      this.stops.push(st); this.byId.set(st.id, st);
      this.assignDemand(); this.undoable = { kind: 'stop', st, cost: C.STOP_COST, led: 'stop' };
      return null;
    }
    /** take back the last stop, line or bus just bought, for its full price. The page limits how long this stays on offer. */
    undo() {
      const u = this.undoable; this.undoable = null;
      if (!u || this.state !== 'play') return '되돌릴 것이 없습니다';
      if (u.kind === 'stop') { if (!this.stops.includes(u.st)) return '되돌릴 것이 없습니다'; if (u.st.lines.length) return '이미 노선에 넣은 정류장입니다';
        this.stops.splice(this.stops.indexOf(u.st), 1); this.byId.delete(u.st.id); this.assignDemand(); }
      else if (u.kind === 'bus') { const i = this.buses.indexOf(u.b); if (i < 0) return '되돌릴 것이 없습니다'; this.buses.splice(i, 1); u.b.line.buses--; }
      else if (u.kind === 'line') { if (!this.lines.includes(u.line)) return '되돌릴 것이 없습니다'; if (u.line.buses) return '이미 버스를 넣은 노선입니다';
        for (const id of u.line.stops) { const s = this.stopOf(id); s.lines = s.lines.filter(l => l !== u.line); } this.lines.splice(this.lines.indexOf(u.line), 1); this.rebuildPairs(); }
      this.money += u.cost; this.dayCost -= u.cost; this.led[u.led] -= u.cost;
      return null;
    }

    /** what a stop tapped at (x, y) would catch: {x,y,fx,fy,R,O,H,names,score,err} or null off-road.
     *  Counts only demand this stop would win (nearer than any existing stop). */
    previewStop(x, y, maxDist) {
      const s = this.stopSnap(x, y, maxDist);
      if (!s) return null;
      const pv = { x: s.x, y: s.y, fx: s.fx, fy: s.fy, R: 0, O: 0, H: 0, G: 0, names: [], err: null, hw: !!s.e.hw };
      for (const o of this.stops) if (Math.hypot((o.fx - s.fx) * this.mx, (o.fy - s.fy) * this.my) < 60) pv.err = '다른 정류장과 너무 가깝습니다';
      const R2 = C.RADIUS * C.RADIUS;
      for (const d of this.demand) {
        const q = ((s.fx - d.fx) * this.mx) ** 2 + ((s.fy - d.fy) * this.my) ** 2;
        if (q >= R2) continue;
        if (d.stop && ((d.stop.fx - d.fx) * this.mx) ** 2 + ((d.stop.fy - d.fy) * this.my) ** 2 <= q) continue;
        if (d.t === 'r') pv.R += d.w; else if (d.t === 'o') pv.O += d.w; else if (d.t === 'g') { pv.G += d.w; pv.names.push(d.name); } else { pv.H += d.w; pv.names.push(d.name); }
      }
      pv.score = pv.R + pv.O + 4 * pv.H;
      return pv;
    }

    removeStop(st) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      for (const l of st.lines.slice()) {
        const ids = l.stops.filter(id => id !== st.id);
        if (l.loop && ids.length >= 3) ids.push(ids[0]);
        if (ids.length < 2 || this.setLineStops(l, ids)) this.removeLine(l);
      }
      this.stops.splice(this.stops.indexOf(st), 1); this.byId.delete(st.id);
      this.refund(C.STOP_COST * C.REFUND);
      this.assignDemand();
      return null;
    }

    /** path through the given stop ids, or null if two of them are not connected */
    hwOf(type) { const h = C.TYPES[type].hw; return h === undefined ? 1 : h; }
    noPath(type) { const w = C.TYPES[type].minW; return w ? `${C.TYPES[type].name} 궤도는 보라색으로 표시된 큰길(폭 ${w}m 이상)에만 놓을 수 있습니다` : '도로로 연결할 수 없습니다'; }
    /** can a line of this type stop here / run along this road? */
    fits(e, type) { return e.w >= (C.TYPES[type].minW || 0) && !(e.hw && type !== 'red'); }
    /** which of a junction's two directions a bearing belongs to, and that direction's light now: 2 green, 1 amber, 0 red */
    sigAxis(S, a) { return Math.abs(Math.cos(a - S.ref)) > 0.707 ? 0 : 1; }
    sigState(S, axis) { const G = (C.SIG.CYCLE - 2 * C.SIG.AMBER) / 2, p = (this.t + S.ph) % C.SIG.CYCLE, on = p < G + C.SIG.AMBER ? 0 : 1, q = on ? p - G - C.SIG.AMBER : p; return on !== axis ? 0 : q < G ? 2 : 1; }
    buildPath(ids, type = 'blue') {
      const pts = [], stopD = [0]; let off = 0;
      for (let i = 1; i < ids.length; i++) {
        const r = this.route(this.stopOf(ids[i - 1]), this.stopOf(ids[i]), C.TYPES[type].pen, C.TYPES[type].minW || 0, this.hwOf(type));
        if (!r) return null;
        for (let k = pts.length ? 1 : 0; k < r.pts.length; k++) pts.push({ x: r.pts[k].x, y: r.pts[k].y, fy: r.pts[k].fy, d: off + r.pts[k].d, tun: r.pts[k].tun, hw: r.pts[k].hw });
        off += r.len; stopD.push(off);
      }
      const sig = [], A = (S, p, q) => this.sigAxis(S, Math.atan2((q.fy - p.fy) * this.my, (q.x - p.x) * this.mx));       // the lights this path drives through
      for (let k = 1; k < pts.length - 1; k++) { const S = this.sigAt.get(Math.round(pts[k].x) + ':' + Math.round(pts[k].y)); if (!S || pts[k].tun || (sig.length && sig[sig.length - 1].d === pts[k].d)) continue;
        if (pts[k - 1].d === pts[k].d || pts[k + 1].d === pts[k].d) continue; sig.push({ d: pts[k].d, S, fwd: A(S, pts[k - 1], pts[k]), back: A(S, pts[k + 1], pts[k]) }); }
      return { pts, stopD, len: off, sig };
    }

    /** a stop list that ends on its first stop again is a loop line: buses keep circling one way */
    loopOf(ids) { const loop = ids.length > 3 && ids[0] === ids[ids.length - 1]; return { loop, ids: loop ? ids.slice(0, -1) : ids.slice() }; }

    addLine(ids0, type = 'blue') {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (ids0.length < 2) return '정류장을 2개 이상 고르세요';
      const T = C.TYPES[type], { loop, ids } = this.loopOf(ids0);
      if (new Set(ids).size !== ids.length) return '같은 정류장을 두 번 넣을 수 없습니다';
      if (T.maxStops && ids.length > T.maxStops) return `${T.name}버스는 정류장 ${T.maxStops}개까지만 섭니다`;
      if (this.hwStop(ids, type)) return this.hwStop(ids, type);
      const path = this.buildPath(ids0, type);
      if (!path) return this.noPath(type);
      const rails = this.trackCost(path.len, type);
      if (rails > this.money) return `궤도 건설비 ₩${rails / 1e4}만이 부족합니다`;
      if (rails) this.payTrack(rails);
      const id = this.nextLine++, same = this.lines.filter(l => l.type === type);
      const color = T.colors.find(c => !same.some(l => l.color === c)) || T.colors[same.length % T.colors.length];
      const line = { id, type, color, loop, stops: ids.slice(), path, buses: 0, pax: 0, income: 0, cost: 0, last: null };
      this.lines.push(line); line.no = id + 1;
      this.notice(`${line.no}번 ${T.name}${loop ? ' 순환' : ''} 노선 운행 인가 (정류장 ${ids.length}개, ${(path.len / 1000).toFixed(1)}km${rails ? ', 궤도 건설비 ₩' + rails / 1e4 + '만' : ''})`);
      for (const id of ids) this.stopOf(id).lines.push(line);
      this.rebuildPairs(); this.undoable = { kind: 'line', line, cost: rails, led: 'stop' };
      return null;
    }

    /** change the stops of an existing line; its buses restart empty from the terminals */
    setLineStops(line, ids0) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (ids0.length < 2) return '정류장을 2개 이상 고르세요';
      const T = this.T(line), { loop, ids } = this.loopOf(ids0);
      if (new Set(ids).size !== ids.length) return '같은 정류장을 두 번 넣을 수 없습니다';
      if (T.maxStops && ids.length > T.maxStops) return `${T.name}버스는 정류장 ${T.maxStops}개까지만 섭니다`;
      if (this.hwStop(ids, line.type)) return this.hwStop(ids, line.type);
      const path = this.buildPath(ids0, line.type);
      if (!path) return this.noPath(line.type);
      if (T.track && !line._retype && path.len > line.path.len + 50) {                   // new rails for the extra length
        const rails = this.trackCost(path.len - line.path.len, line.type);
        if (rails > this.money) return `궤도 연장비 ₩${rails / 1e4}만이 부족합니다`;
        this.payTrack(rails); this.notice(`${line.no}번 트램 궤도 연장 ₩${rails / 1e4}만`);
      }
      for (const id of line.stops) { const s = this.stopOf(id); s.lines = s.lines.filter(l => l !== line); }
      line.stops = ids.slice(); line.path = path; line.loop = loop; if (!loop) line.both = false;
      for (const id of ids) this.stopOf(id).lines.push(line);
      const keep = new Set(ids); let k = 0;
      for (const b of this.buses) if (b.line === line) {
        const kk = k++;
        if (loop && !line.both) b.dir = 1;
        if (!b.out && !b.rest && b.fy !== undefined && this.rejoin(b, path)) {                       // carries on from where it is, with its riders
          for (const [dest, n] of b.pax) if (!keep.has(dest)) { b.load -= n; b.pax.delete(dest); }   // riders for a stop that left the line get off
          b.xfer = b.xfer.filter(g => keep.has(g.at) || ((b.load -= g.n), false));
          continue;
        }
        const atEnd = !loop && kk % 2 === 1, at = loop ? Math.floor(vdc(line.both ? kk >> 1 : kk) * ids.length) : atEnd ? ids.length - 1 : 0;
        b.idx = at; b.dir = (atEnd || (loop && line.both && kk % 2 === 1)) ? -1 : 1; b.d = path.stopD[at]; b.dwell = C.DWELL; b.pax.clear(); b.xfer = []; b.load = 0; b.out = null; b.rest = false;
      }
      this.rebuildPairs();
      return null;
    }

    /** put a bus on the nearest point of its line's new path, still heading the way it was; false when the new path is nowhere near it */
    rejoin(b, path) {
      const P = path.pts, D = path.stopD; let best = 1e12, bd = 0;
      for (let i = 1; i < P.length; i++) { const A = P[i - 1], B = P[i], ax = (B.x - A.x) * this.mx, ay = (B.fy - A.fy) * this.my, px = (b.x - A.x) * this.mx, py = (b.fy - A.fy) * this.my, L2 = ax * ax + ay * ay;
        const f = L2 ? clamp((px * ax + py * ay) / L2, 0, 1) : 0, q = (px - ax * f) ** 2 + (py - ay * f) ** 2; if (q < best) { best = q; bd = A.d + (B.d - A.d) * f; } }
      if (best > 120 * 120) return false;
      let i;
      if (b.dir > 0) { i = 0; while (i + 1 < D.length && D[i + 1] <= bd) i++; i = Math.min(i, D.length - 2); }
      else { i = D.length - 1; while (i > 0 && D[i - 1] >= bd) i--; i = Math.max(i, 1); }
      b.idx = i; b.d = bd; b.dwell = 0; return true;
    }
    /** what the line gains from one more stop at each position: extra road length (first entry = before the first stop) */
    insertCosts(ids, id, type, closed) {
      const S = i => this.stopOf(i), T = C.TYPES[type], len = (a, b) => { const r = this.route(S(a), S(b), T.pen, T.minW || 0, this.hwOf(type)); return r ? r.len : Infinity; }, out = [];
      for (let i = 0; i <= ids.length; i++) {
        const a = i ? ids[i - 1] : closed ? ids[ids.length - 1] : null, b = i < ids.length ? ids[i] : closed ? ids[0] : null;
        if (closed && i === 0) { out.push(Infinity); continue; }
        out.push(a === null ? len(id, b) : b === null ? len(a, id) : len(a, id) + len(id, b) - len(a, b));
      }
      return out;
    }
    /** move one bus (the newest) from a line to another line of the same kind: no sale, no purchase */
    moveBus(from, to, dd) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      if (from === to || from.type !== to.type) return '같은 종류의 노선으로만 옮길 수 있습니다';
      if (!!from.ev !== !!to.ev) return '전기버스 노선과 일반 노선 사이에는 옮길 수 없습니다';
      const i = this.pickBus(from, dd);
      if (i < 0) return dd === undefined ? '이 노선에 버스가 없습니다' : dd ? '이 노선에 2층버스가 없습니다' : '이 노선에 1층버스가 없습니다';
      const b = this.buses[i], n = to.stops.length, atEnd = !to.loop && to.buses % 2 === 1, at = to.loop ? Math.floor(vdc(to.both ? to.buses >> 1 : to.buses) * n) : atEnd ? n - 1 : 0;
      b.line = to; b.idx = at; b.dir = (atEnd || (to.both && to.buses % 2 === 1)) ? -1 : 1; b.d = to.path.stopD[at]; b.dwell = C.DWELL; b.pax.clear(); b.xfer = []; b.load = 0; b.out = null; b.rest = false; b.k = to.buses;
      from.buses--; to.buses++;
      return null;
    }

    /** 'open' = there and back, 'loop' = round one way, 'both' = round in both directions */
    setRun(line, run) {
      if (run !== 'open' && line.stops.length < 3) return '순환 노선은 정류장이 3개 이상 필요합니다';
      line.both = run === 'both';
      return this.setLineStops(line, run === 'open' ? line.stops.slice() : line.stops.concat(line.stops[0]));
    }
    /** what changing a line to another bus type costs (negative = money back) */
    typeCost(line, type) { const d = (C.TYPES[type].cost - this.T(line).cost) * line.buses; return (d > 0 ? d : d * C.REFUND) + this.trackCost(line.path.len, type); }
    setLineType(line, type) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      const T = C.TYPES[type];
      if (!T || type === line.type) return null;
      if (T.maxStops && line.stops.length > T.maxStops) return `${T.name}버스는 정류장 ${T.maxStops}개까지만 섭니다`;
      if (this.hwStop(line.stops, type)) return this.hwStop(line.stops, type);
      const ids0 = line.loop ? line.stops.concat(line.stops[0]) : line.stops, path = this.buildPath(ids0, type);
      if (!path) return this.noPath(type);
      const cost = this.typeCost(line, type);
      if (cost > this.money) return '자금이 부족합니다';
      if (cost > 0) { this.money -= cost; this.dayCost += cost; this.led.bus += cost; } else if (cost < 0) this.refund(-cost);
      const same = this.lines.filter(l => l.type === type);
      line.type = type; line.color = T.colors.find(c => !same.some(l => l.color === c)) || T.colors[same.length % T.colors.length];
      for (const b of this.buses) if (b.line === line) { if (!C.DD.TYPES.includes(type)) b.dd = false; b.boost = 0; b.cap = this.busCap(b); }
      this.notice(`${line.no}번 노선을 ${T.name}${T.track ? '으로' : '버스로'} 변경`);
      line._retype = true; const err = this.setLineStops(line, ids0); line._retype = false;
      return err;
    }
    removeLine(line) {
      for (const id of line.stops) { const s = this.stopOf(id); s.lines = s.lines.filter(l => l !== line); }
      this.refund(line.buses * this.T(line).cost * C.REFUND);
      this.buses = this.buses.filter(b => b.line !== line);
      this.lines.splice(this.lines.indexOf(line), 1);
      this.rebuildPairs();
      return null;
    }

    /** sell one bus of the line */
    /** index of the newest bus of a line; dd true/false asks for a double- or single-decker, undefined takes a single-decker first */
    pickBus(line, dd) {
      let any = -1, want = -1;
      for (let i = this.buses.length - 1; i >= 0; i--) { const b = this.buses[i]; if (b.line !== line) continue; if (any < 0) any = i; if (want < 0 && !!b.dd === !!dd) want = i; }
      return dd === undefined ? (want >= 0 ? want : any) : want;
    }
    removeBus(line, dd) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      const i = this.pickBus(line, dd);
      if (i < 0) return dd === undefined ? '이 노선에 버스가 없습니다' : dd ? '이 노선에 2층버스가 없습니다' : '이 노선에 1층버스가 없습니다';
      const was = this.buses[i].dd; this.buses.splice(i, 1); line.buses--;
      this.refund((this.T(line).cost + (was ? C.DD.COST : 0)) * C.REFUND);
      return null;
    }

    addBus(line, dd) {
      if (this.state !== 'play') return '게임이 끝났습니다';
      dd = !!dd && C.DD.TYPES.includes(line.type);
      const cost = this.T(line).cost + (line.ev ? C.EV.COST : 0) + (dd ? C.DD.COST : 0);
      if (this.money < cost) return '자금이 부족합니다';
      this.money -= cost; this.dayCost += cost; this.led.bus += cost;
      // spread new buses over the terminals / directions
      const n = line.stops.length, atEnd = !line.loop && line.buses % 2 === 1, at = line.loop ? Math.floor(vdc(line.both ? line.buses >> 1 : line.buses) * n) : atEnd ? n - 1 : 0;
      this.buses.push({ line, idx: at, dir: (atEnd || (line.both && line.buses % 2 === 1)) ? -1 : 1, d: line.path.stopD[at], dwell: C.DWELL, pax: new Map(), xfer: [], dd, cap: Math.round(this.T(line).cap * (dd ? C.DD.CAP : 1)), load: 0, x: 0, y: 0, tun: 0, face: 1, k: line.buses, born: this.day, no: ++this.hires,
        driver: { name: C.SURNAMES[(this.hires * 7 + 3) % C.SURNAMES.length] + C.GIVEN[(this.hires * 11 + 5) % C.GIVEN.length], hired: this.day, pax: 0, today: 0 } });
      line.buses++; this.maxBuses = Math.max(this.maxBuses, this.buses.length); this.undoable = { kind: 'bus', b: this.buses[this.buses.length - 1], cost, led: 'bus' };
      return null;
    }

    // ---- residents' requests
    /** both ends lie within reach of a stop and a running line (or lines with transfers) joins those stops */
    linked(from, to) {
      const a = from.stop, b = to.stop;
      if (!a || !b || a === b || !a.reach) return false;
      if (!(a.reach.includes(b) || a.via.has(b) || a.via2.has(b))) return false;
      return a.lines.some(l => l.buses > 0) && b.lines.some(l => l.buses > 0);
    }
    newRequest() {
      if (!this._reqR) { this._reqR = this.demand.filter(d => d.t === 'r').sort((a, b) => b.w0 - a.w0).slice(0, 80); this._reqD = this.demand.filter(d => d.t === 'h' && d.name); }
      const R = this._reqR, D = this._reqD, n = ++this.reqN;
      if (!R.length || !D.length) return null;
      for (let k = 0; k < 40; k++) {
        const from = R[Math.floor(hash01(this.seed + n * 7919 + k * 131 + 1) * R.length)], to = D[Math.floor(hash01(this.seed + n * 104729 + k * 137 + 2) * D.length)];
        const dist = Math.hypot((from.fx - to.fx) * this.mx, (from.fy - to.fy) * this.my);
        if (dist < 700 || dist > 3500 || this.reqs.some(q => q.from === from || q.to === to) || this.linked(from, to)) continue;
        const q = { id: n, from, to, dist, due: this.day + C.REQ_DAYS, reward: Math.min(C.REQ_CAP, Math.round((C.REQ_BASE + C.REQ_KM * dist / 1000) / 1e5) * 1e5) };
        this.reqs.push(q);
        this.notice(`주민 요청 ${q.id}호: 주거지 ↔ ${to.name} 버스 연결 (보상 ₩${q.reward / 1e4}만, ${q.due}일차까지)`, 'info');
        this.events.push({ type: 'req', q });
        return q;
      }
      return null;
    }
    stepRequests(dt) {
      if (this.t >= this.reqT) { this.reqT = this.t + C.DAY_SEC * C.REQ_EVERY; if (this.reqs.length < C.REQ_MAX && this.stops.length) this.newRequest(); }
      if ((this.reqTick += dt) < 1) return;
      this.reqTick = 0;
      this.stepMini(); this.cov = this.coverage();
      if (!this.stars[1] && this.worth >= this.worthGoal) this.star(1);
      if (C.INCIDENTS && C.EVENTS) {
        if (this.incident && this.t >= this.incident.due) this.answer(0);
        if (!this.incident && this.t >= this.incT && this.buses.length) { this.incT = this.t + C.DAY_SEC * C.INC_EVERY * (0.7 + 0.6 * this.rand()); this.newIncident(); }
      }
      for (const q of this.reqs.slice()) if (this.linked(q.from, q.to)) {
        this.reqs.splice(this.reqs.indexOf(q), 1); this.reqDone++;
        this.money += q.reward; this.dayIncome += q.reward; this.led.subsidy += q.reward;
        this.notice(`주민 요청 ${q.id}호 해결: ${q.to.name} 연결 — 보상 ₩${q.reward / 1e4}만`, 'good');
        this.events.push({ type: 'reqDone', q });
      }
      while (this.mile < C.MILES.length && this.today >= C.GOAL * C.MILES[this.mile][0]) {
        const [f, bonus] = C.MILES[this.mile++];
        this.money += bonus; this.dayIncome += bonus; this.led.subsidy += bonus;
        this.notice(`하루 승객 ${Math.round(C.GOAL * f).toLocaleString()}명 돌파 — 시 장려금 ₩${bonus / 1e4}만`, 'good');
        this.events.push({ type: 'mile', n: Math.round(C.GOAL * f), bonus, next: this.mile < C.MILES.length ? Math.round(C.GOAL * C.MILES[this.mile][0]) : C.GOAL });
      }
    }
    // ---- mini events
    /** the city's stamp landmarks: its biggest named places */
    landmarks() {
      if (!this._lm) { const seen = new Set(); this._lm = this.demand.filter(d => d.t === 'h' && d.name).sort((a, b) => b.w0 - a.w0).filter(d => !seen.has(d.name) && seen.add(d.name)).slice(0, C.MINI.STAMPS); }
      return this._lm;
    }
    bonus(v) { this.money += v; this.dayIncome += v; this.led.subsidy += v; }
    stepMini() {
      const M = C.MINI; if (!M || !M.ON || this.miniOff) return;
      const L = this.landmarks();
      L.forEach((d, i) => {
        if (this.stamps.includes(i) || !d.stop || !d.stop.lines.some(l => l.buses > 0)) return;
        this.stamps.push(i); this.bonus(M.STAMP); this.events.push({ type: 'stamp', d, n: this.stamps.length, of: L.length, reward: M.STAMP });
        if (this.stamps.length === L.length) { this.bonus(M.STAMP_ALL); this.livery = true; this.events.push({ type: 'stampAll', reward: M.STAMP_ALL }); }
      });
      for (const b of this.buses) if (b.boost && this.t >= b.boost) { b.boost = 0; b.cap = this.busCap(b); }
      for (const m of this.minis.slice()) {
        if (m.kind === 'trip' && this.linked(m.from, m.to)) {
          this.minis.splice(this.minis.indexOf(m), 1); this.miniDone.trip++;
          const fare = M.TRIP_N * this.fare; this.today += M.TRIP_N; this.money += fare; this.dayIncome += fare; this.led.fare += fare; this.bonus(m.reward);
          this.events.push({ type: 'miniDone', m });
        } else if (this.t >= m.until || (m.stop && !this.stops.includes(m.stop)) || (m.bus && !this.buses.includes(m.bus))) {
          this.minis.splice(this.minis.indexOf(m), 1); if (m.kind === 'trip') this.events.push({ type: 'miniFail', m });
        }
      }
      if (this.t < this.miniT || !this.buses.length) return;
      const n = ++this.miniN, h = k => hash01(this.seed + n * 7723 + k * 911);
      this.miniT = this.t + C.DAY_SEC * M.EVERY * (0.7 + 0.6 * h(1));
      const r = h(2), mk = m => { m.id = n; m.born = this.t; this.minis.push(m); this.events.push({ type: 'miniNew', m }); return m; };
      if (r < 0.2 && !this.minis.some(m => m.kind === 'trip')) {
        const H = this.demand.filter(d => d.t === 'h' && d.name);
        for (let k = 0; k < 30 && H.length > 1; k++) {
          const from = H[Math.floor(h(10 + k) * H.length)], to = H[Math.floor(h(50 + k) * H.length)];
          const dist = Math.hypot((from.fx - to.fx) * this.mx, (from.fy - to.fy) * this.my);
          if (from === to || from.name === to.name || dist < 500 || dist > 3500 || this.linked(from, to)) continue;
          if (k < 20 && !from.stop && !to.stop) continue;                       // prefer a trip that starts or ends where the player already has a stop
          return mk({ kind: 'trip', from, to, until: this.t + C.DAY_SEC * M.TRIP_TTL, reward: M.TRIP_REWARD, n: M.TRIP_N });
        }
      }
      const full = this.buses.filter(b => !b.boost && !b.out && !b.rest && b.load >= b.cap * 0.9 && !this.minis.some(m => m.bus === b));
      if (r < 0.55 && full.length) return mk({ kind: 'full', bus: full[Math.floor(h(3) * full.length)], until: this.t + C.DAY_SEC * M.FULL_TTL });
      const S = this.stops.filter(s => s.lines.some(l => l.buses > 0) && !this.minis.some(m => m.stop === s));
      if (S.length) return mk({ kind: 'lost', stop: S[Math.floor(h(4) * S.length)], item: Math.floor(h(5) * 4), until: this.t + C.DAY_SEC * M.LOST_TTL });
      return null;
    }
    /** the player tapped a mini event's marker */
    miniTap(m) {
      const M = C.MINI, at = this.minis.indexOf(m); if (at < 0 || m.kind === 'trip') return false;
      this.minis.splice(at, 1);
      if (m.kind === 'lost') { this.bonus(M.LOST); this.goodwill = Math.min(M.GOODWILL_MAX, this.goodwill + M.GOODWILL); this.miniDone.lost++; m.reward = M.LOST; }
      else { const b = m.bus; b.cap = Math.round(this.busCap(b) * M.BOOST); b.boost = this.t + C.DAY_SEC * M.BOOST_T; this.miniDone.full++; }
      this.events.push({ type: 'miniDone', m }); return true;
    }
    expireRequests() {
      for (const q of this.reqs.slice()) if (q.due < this.day) {
        this.reqs.splice(this.reqs.indexOf(q), 1);
        this.notice(`주민 요청 ${q.id}호 기한 만료: ${q.to.name} 연결이 이루어지지 않았습니다`, 'bad');
        this.events.push({ type: 'reqFail', q });
      }
    }

    // ---- save / resume
    /** a plain-JSON snapshot. Waiting riders and bus positions are not kept: on load the buses
     *  restart empty from their terminals at the saved time of day. */
    save() {
      const lineOut = l => ({ id: l.id, type: l.type, color: l.color, loop: l.loop, both: !!l.both, plan: l.plan || 'all', ev: !!l.ev, stops: l.stops, pax: l.pax, income: l.income, cost: l.cost, last: l.last });
      return { v: 1, seed: this.seed, money: this.money, t: this.t, day: this.day, today: this.today, lost: this.lost, dayIncome: this.dayIncome, dayCost: this.dayCost,
        history: this.history, best: this.best, xfers: this.xfers, led: this.led, gov: this.gov, hires: this.hires, wage: this.wage, maint: this.maint, promo: this.promo,
        fare: this.fare, fareReq: this.fareReq, strike: this.strike, rs: this.rs, reqN: this.reqN, reqT: this.reqT, reqDone: this.reqDone, mile: this.mile, stamps: this.stamps, livery: this.livery, miniN: this.miniN, goodwill: this.goodwill, miniDone: this.miniDone,
        reqs: this.reqs.map(q => ({ id: q.id, from: this.demand.indexOf(q.from), to: this.demand.indexOf(q.to), dist: q.dist, due: q.due, reward: q.reward })), nextStop: this.nextStop, nextLine: this.nextLine, pendingCost: this.pendingCost || 0, repairDue: this.repairDue || 0,
        stops: this.stops.map(s => ({ id: s.id, e: this.edges.indexOf(s.e), m: s.m, lostDay: s.lostDay, use: s.use || 0, useY: s.useY || 0, heat: s.heat || 0 })),
        endless: !!this.endless, lotsV: 3, lots: this._lots || this.blds.filter(d => d.own).map(d => ({ i: d.i, paid: d.own.paid, day: d.own.day, lv: d.own.lv || 0 })),
        stars: this.stars, stage: this.stage, streakA: this.streakA, sat: this.sat, crowd: this.crowd, scaleTold: !!this.scaleTold, loan: this.loan, loanUsed: this.loanUsed, loans: this.loans, diff: this.diff, maxBuses: this.maxBuses, fx: this.fx, incN: this.incN, incT: this.incT, strikeDay: this.strikeDay, depot: this.depot,
        grow: this.demand.map((d, i) => d.g > 1 ? [i, Math.round(d.g * 1000) / 1000] : null).filter(Boolean),
        lines: this.lines.map(lineOut),
        buses: this.buses.map(b => ({ line: b.line.id, no: b.no, driver: b.driver, born: b.born || 1, dd: b.dd ? 1 : undefined })) };
    }
    /** restore a snapshot from save(); returns false (and leaves a fresh game) if it does not fit this map */
    load(o) {
      try {
        if (!o || o.v !== 1) return false;
        this.reset();
        for (const q of o.stops) {
          const e = this.edges[q.e]; if (!e) throw 0;
          const p = this.pointOnEdge(e, q.m);
          const st = { id: q.id, e, m: q.m, x: p.x, y: p.y, fx: p.fx, fy: p.fy, wait: new Map(), waiting: 0, lostDay: q.lostDay || 0, use: q.use || 0, useY: q.useY || 0, heat: q.heat || 0, lines: [], G: 0, R: 0, O: 0, H: 0, names: [] };
          this.stops.push(st); this.byId.set(st.id, st);
        }
        for (const q of o.lines) {
          const ids0 = q.loop ? q.stops.concat(q.stops[0]) : q.stops, path = this.buildPath(ids0, q.type);
          if (!path) throw 0;
          const line = { id: q.id, no: q.id + 1, type: q.type, color: q.color, loop: !!q.loop, both: !!q.both, plan: q.plan || 'all', ev: !!q.ev, stops: q.stops.slice(), path, buses: 0, pax: q.pax || 0, income: q.income || 0, cost: q.cost || 0, last: q.last || null };
          this.lines.push(line);
          for (const id of line.stops) this.stopOf(id).lines.push(line);
        }
        for (const q of o.buses) {
          const line = this.lines.find(l => l.id === q.line); if (!line) throw 0;
          const n = line.stops.length, atEnd = !line.loop && line.buses % 2 === 1, at = line.loop ? Math.floor(vdc(line.both ? line.buses >> 1 : line.buses) * n) : atEnd ? n - 1 : 0;
          this.buses.push({ line, idx: at, dir: (atEnd || (line.both && line.buses % 2 === 1)) ? -1 : 1, d: line.path.stopD[at], dwell: C.DWELL, pax: new Map(), xfer: [], dd: !!q.dd && C.DD.TYPES.includes(line.type), cap: Math.round(this.T(line).cap * (q.dd && C.DD.TYPES.includes(line.type) ? C.DD.CAP : 1)), load: 0, x: 0, y: 0, tun: 0, face: 1, k: line.buses, born: q.born || 1, no: q.no, driver: q.driver });
          line.buses++;
        }
        for (const k of ['seed', 'money', 't', 'day', 'today', 'lost', 'dayIncome', 'dayCost', 'history', 'best', 'xfers', 'led', 'gov', 'hires', 'wage', 'maint', 'promo', 'fare', 'fareReq', 'rs', 'nextStop', 'nextLine', 'pendingCost', 'repairDue', 'reqN', 'reqT', 'reqDone', 'mile']) if (o[k] !== undefined) this[k] = o[k];
        this.led = Object.assign(this.newLedger(), this.led);
        this.setDiff(o.diff || 'normal'); this.loans = o.loans != null ? o.loans : (this.loanUsed ? 1 : 0);
        for (const [k, d] of [['sat', 0.5], ['crowd', 0], ['scaleTold', false], ['stars', [0, 0, 0]], ['stage', 0], ['streakA', 0], ['loan', 0], ['loanUsed', false], ['maxBuses', this.buses.length], ['fx', []], ['incN', 0], ['incT', this.t + C.DAY_SEC], ['strikeDay', 0], ['depot', false], ['stamps', []], ['livery', false], ['miniN', 0], ['goodwill', 0], ['miniDone', { lost: 0, full: 0, trip: 0 }]]) this[k] = o[k] !== undefined ? o[k] : d;
        for (const [i, g] of o.grow || []) if (this.demand[i]) this.demand[i].g = g;
        this.endless = !!o.endless; if (o.lotsV === 3 && !this.all.length) this._lots = o.lots; else for (const q of o.lots || []) { const d = o.lotsV === 3 ? this.all[q.i] : null; if (d && d.buy) d.own = { paid: q.paid, day: q.day, lv: q.lv || 0 }; else this.money += q.paid; }   // older saves counted property differently: refunded
        this.reqs = (o.reqs || []).map(q => Object.assign({}, q, { from: this.demand[q.from], to: this.demand[q.to] })).filter(q => q.from && q.to);
        const keep = this.gov.notices.slice(); this.strike = !!o.strike; this.startDay(); this.gov.notices = keep;      // weather and festival of the saved day, without repeating its notices
        this.assignDemand(); this.rebuildPairs(); this.minis = []; this.miniT = this.t + C.DAY_SEC * 0.1;
        for (const b of this.buses) this.place(b);
        this.events = [];
        return true;
      } catch (err) { this.reset(); return false; }
    }

    // ---- demand model
    assignDemand() {
      const R2 = C.RADIUS * C.RADIUS;
      for (const s of this.stops) { s.R = s.O = s.H = s.G = s.Hsch = s.Hshop = s.Hplant = 0; s.names = []; s.gate = null; s.subway = ''; }
      for (const d of this.demand) {
        let best = null, bd = R2;
        for (const s of this.stops) {
          const q = ((s.fx - d.fx) * this.mx) ** 2 + ((s.fy - d.fy) * this.my) ** 2;
          if (q < bd) { bd = q; best = s; }
        }
        d.stop = best;
        if (best) { if (d.t === 'r') best.R += d.w; else if (d.t === 'o') best.O += d.w; else if (d.t === 'g') { best.G += d.w; best.names.push(d.name); best.gate = d; }
          else if (d.prof) { best['H' + d.prof] += d.w; best.names.push(d.name); }
          else { best.H += d.w; best.names.push(d.name);
            if (/역$/.test(d.name) && bd < C.SUBWAY.R * C.SUBWAY.R) { best.H += d.w * C.SUBWAY.BONUS; best.subway = d.name; } } }   // right at the station: transfer riders too
      }
      for (const d of this.blds) {                       // every buyable building belongs to its nearest stop within reach
        let best = null, bd = R2;
        for (const s of this.stops) { const q = ((s.fx - d.fx) * this.mx) ** 2 + ((s.fy - d.fy) * this.my) ** 2; if (q < bd) { bd = q; best = s; } }
        d.stop = best;
        if (best && d.own && d.own.lv) best.O += Math.min(40, d.w0 * C.DEV.O * d.own.lv);       // an extended building brings more office workers
      }
      this.rebuildPairs();
    }

    /** every ordered pair of stops joined by one line, or by two lines that meet at a transfer stop */
    rebuildPairs() {
      const old = new Map(this.pairs.map(p => [p.a.id + '>' + p.b.id, p.acc]));
      this.pairs = [];
      const T = s => s.O + s.R + 0.5 * (s.H + s.Hsch + s.Hshop + s.Hplant);
      for (const a of this.stops) {
        const reach = new Set(), via = new Map();
        for (const l of a.lines) for (const id of l.stops) if (id !== a.id) reach.add(this.stopOf(id));
        for (const x of reach) for (const l of x.lines) if (!a.lines.includes(l)) for (const id of l.stops) {
          const b = this.stopOf(id);
          if (b !== a && !reach.has(b) && !via.has(b)) via.set(b, x);       // a -> x on one line, x -> b on another
        }
        for (const [dest, q] of a.wait) if (!this.byId.has(dest) || !reach.has(this.stopOf(dest))) {   // nobody can take them any more
          for (const g of q) a.waiting -= g.n;
          a.wait.delete(dest);
        }
        a.reach = [...reach]; a.via = via; a.via2 = new Map();
        a.Oreach = a.reach.reduce((s, b) => s + b.O, 0); a.Treach = a.reach.reduce((s, b) => s + T(b), 0);
        for (const b of via.keys()) { a.Oreach += C.XFER * b.O; a.Treach += C.XFER * T(b); }
      }
      for (const a of this.stops) {                                             // a -> x, then x's own one-transfer trips
        const rs = new Set(a.reach);
        for (const x of a.reach) for (const b of x.via.keys()) if (b !== a && !rs.has(b) && !a.via.has(b) && !a.via2.has(b)) a.via2.set(b, x);
      }
      const prof = (a, b, k, f) => k * C.KH * C.PROF[f][0] * (a['H' + f] * T(b) / (a.Treach + C.T0) + b['H' + f] * T(a) / (b.Treach + C.T0));
      const rate = (a, b, k0, aG, bG, k = k0) => ({
        a, b, acc: old.get(a.id + '>' + b.id) || 0, sch: prof(a, b, k, 'sch'), shop: prof(a, b, k, 'shop'), plant: prof(a, b, k, 'plant'),
        am: C.KC * (k * a.R + aG) * b.O / (a.Oreach + C.O0),            // residents of a (and commuters from outside) going to work at b
        pm: C.KC * (k * b.R + bG) * a.O / (b.Oreach + C.O0),            // ... and coming home from a to b
        hub: k * C.KH * (a.H * T(b) / (a.Treach + C.T0) + b.H * T(a) / (b.Treach + C.T0)),
      });
      for (const a of this.stops) {
        for (const b of a.reach) {
          const sh = a.lines.filter(l => l.stops.includes(b.id)), red = sh.some(l => l.type === 'red');   // commuters from outside the map ride red lines only
          this.pairs.push(rate(a, b, sh.every(l => l.type === 'red') ? C.RED_LOCAL : 1, red ? a.G : 0, red ? b.G : 0));
        }
        for (const [b, x] of a.via) this.pairs.push(Object.assign(rate(a, b, C.XFER, 0, 0), { via: x }));
        for (const [b, x] of a.via2) this.pairs.push(Object.assign(rate(a, b, C.XFER2, 0, 0), { via: x }));
      }
    }

    // ---- simulation
    update(dt) {
      while (dt > 0 && this.state === 'play') { const s = Math.min(dt, 0.1); this.step(s); dt -= s; }
    }

    step(dt) {
      const h = this.hour;
      const fm = tri(h, 6, 8, 10), fe = tri(h, 17, 19, 21);
      const fd = clamp(Math.min((h - 6) / 2, (23.5 - h) / 2.5), 0, 1);
      const fs = Math.max(tri(h, 7, 8.2, 9.5), tri(h, 14.5, 16, 17.5)), fp = clamp(Math.min((h - 10) / 1.5, (21.5 - h) / 1.5), 0, 1), ff = Math.max(tri(h, 5.5, 6.5, 8), tri(h, 13.5, 14.5, 16), tri(h, 21, 22, 23.5));
      // passengers appear
      for (const p of this.pairs) {
        p.acc += (p.am * fm + p.pm * fe + p.hub * fd + p.sch * fs + p.shop * fp + p.plant * ff) * dt * this.demandF;
        if (p.acc >= 1) {
          const n = Math.floor(p.acc); p.acc -= n;
          const key = p.via ? p.via.id : p.b.id, fin = p.via ? p.b.id : undefined;   // transfer riders first queue for the transfer stop
          let q = p.a.wait.get(key);
          if (!q) p.a.wait.set(key, q = []);
          const last = q[q.length - 1];
          if (last && !last.free && last.fin === fin && this.t - last.t < 1) last.n += n; else q.push({ n, t: this.t, fin });
          p.a.waiting += n;
        }
      }
      // ... and give up
      for (const s of this.stops) if (s.waiting) for (const q of s.wait.values())
        while (q.length && this.t - q[0].t > C.PATIENCE * this.patienceF) {
          s.waiting -= q[0].n; this.lost += q[0].n; s.lostDay += q[0].n;
          if (s.gone && this.t - s.gone.t < 1.5) s.gone.n += q[0].n; else s.gone = { n: q[0].n, t: this.t };
          q.shift();
        }
      // buses
      for (const b of this.buses) {
        const L = b.line, P = L.path;
        if (b.rest) { if (L.plan === 'peak' && b.k % 2 === 1 && !this.isPeak(h)) { b.halt = true; this.place(b); continue; } b.rest = false; }
        const sk = 1 + C.SKILL.F * this.skill(b), slow = L.slowF || 1;
        if ((this.strike && h < C.STRIKE_UNTIL_H) || (b.down !== undefined && this.t >= b.down && this.t < b.down + C.BREAK_SEC)) b.halt = true;
        else if (b.dwell > 0) { b.halt = false; b.dwell -= dt; }
        else if (b.out) {                                                             // an express bus beyond its gateway: out of the map, away a while, back in
          const o = b.out, v = C.BUS_SPEED * this.T(L).speed * this.speedF * sk * slow * (b.hw ? this.hwOf(L.type) || 1 : 1) * dt; b.halt = false;
          if (o.ph > 0) { o.d += v; if (o.d >= o.len) { o.d = o.len; o.ph = 0; o.wait = C.AWAY_SEC; } }
          else if (o.ph === 0) { o.wait -= dt; if (o.wait <= 0) o.ph = -1; }
          else { o.d -= v; if (o.d <= 0) { b.out = null; this.arrive(b, true); } }
        }
        else {
          b.halt = false;
          if (L.loop && b.dir < 0 && b.idx === 0) { b.idx = L.stops.length; b.d = P.len; }      // a loop run backwards: wrap to the far end
          const target = P.stopD[b.idx + b.dir];
          const step = C.BUS_SPEED * this.T(L).speed * (this.T(L).track ? this.railF : this.speedF) * sk * slow * (b.hw ? this.hwOf(L.type) || 1 : 1) * dt;
          b.sig = false;
          if (P.sig) for (const g of P.sig) { const gap = (g.d - b.d) * b.dir - C.SIG.STOP;            // metres to this light's stop line
            if (gap < -0.05 || gap >= step || gap > (target - b.d) * b.dir) continue;                         // already past it, not reached this step, or the next stop comes first
            if (this.sigState(g.S, b.dir > 0 ? g.fwd : g.back) !== 2) { b.d += b.dir * Math.max(0, gap); b.sig = true; const ax = b.dir > 0 ? g.fwd : g.back, G = (C.SIG.CYCLE - 2 * C.SIG.AMBER) / 2;
              b.sigW = (b.sigW || 0) + dt;                                                                 // bus priority: the cross traffic gets its amber early
              if (b.sigW > C.SIG.PRIO && this.sigState(g.S, 1 - ax) === 2) g.S.ph = ((((ax ? G : 2 * G + C.SIG.AMBER) - this.t) % C.SIG.CYCLE) + C.SIG.CYCLE) % C.SIG.CYCLE; } break; }
          if (!b.sig) { b.d += b.dir * step; b.sigW = 0; }
          if ((b.dir > 0 && b.d >= target) || (b.dir < 0 && b.d <= target)) { b.d = target; b.idx += b.dir; if (L.loop && b.idx >= L.stops.length) { b.idx = 0; b.d = 0; } this.arrive(b); }
        }
        this.place(b);
      }
      // money and clock
      const u = dt / C.DAY_SEC, ad = this.promo * u; let run = ad;
      for (const b of this.buses) { const f = b.rest ? this.restF() : 1, one = this.runCost(b.line) * u * f; b.line.cost += one; run += one;
        const g = u * f * this.D.cost * this.scaleF(); this.led.fuel += this.fuelOf(b.line, b) * g; this.led.wage += this.wage * g; this.led.maint += this.maint * g; }
      this.led.promo += ad;
      this.money -= run; this.dayCost += run;
      this.t += dt;
      if (this.today > this.best) this.best = this.today;
      if (C.REQ) this.stepRequests(dt);
      if (this.today >= C.GOAL && !this.stars[0]) this.star(0);
      if (!this.endless && this.today >= this.goal) { const I = this.stageInfo();
        if (I.ok) { if (this.stage >= C.STAGES.length - 1) { this.state = 'win'; this.events.push({ type: 'win' }); return; }
          this.stage++; this.money += I.bonus; this.dayIncome += I.bonus; this.led.subsidy += I.bonus;
          this.notice(`${I.n}단계 통과 — 시 지원금 ₩${I.bonus / 1e4}만`, 'good'); this.events.push({ type: 'stage', n: I.n, bonus: I.bonus }); } }
      if (this.D.free && this.money < C.FREE_MONEY / 2) this.money = C.FREE_MONEY;                 // the sandbox never runs dry
      if (this.money < 0 && C.LOAN && this.loans < this.D.rescue) { this.takeLoan(true); this.events.push({ type: 'rescue' }); }
      if (this.money < 0) { this.state = 'lose'; this.events.push({ type: 'lose' }); return; }
      if (this.t >= this.day * C.DAY_SEC) {
        // city review of the day: grade, subsidy or fine, complaints
        const g = this.gov, tot = this.today + this.lost;
        if (tot >= 50) {
          g.ratio = Math.min(1, this.today / tot + (this.goodwill || 0)); this.goodwill = 0;   // returned lost items count for a little
          const [, grade, rate] = C.GRADES.find(r => g.ratio >= r[0]), amt = rate > 0 ? Math.round(rate * this.today / 1e4) * 1e4 : rate * this.D.fine;
          g.grade = grade; g.subsidy = amt; g.total += amt;
          this.money += amt;
          if (amt > 0) { this.led.subsidy += amt; this.dayIncome += amt; } else if (amt < 0) { this.led.fine -= amt; this.dayCost -= amt; }
          this.notice(`${this.day}일차 서비스 평가 ${grade}등급 (수송률 ${Math.round(g.ratio * 100)}%) — ` + (amt > 0 ? `재정지원금 ₩${amt / 1e4}만 지급` : amt < 0 ? `과징금 ₩${-amt / 1e4}만 부과` : '지원금 없음'), amt > 0 ? 'good' : amt < 0 ? 'bad' : 'info');
          let worst = null;
          for (const st of this.stops) if (st.lostDay >= 40 && (!worst || st.lostDay > worst.lostDay)) worst = st;
          if (worst) this.notice(`민원 접수: ${worst.names[0] ? worst.names[0] + ' 인근' : '한'} 정류장에서 ${worst.lostDay}명이 버스를 타지 못했습니다`, 'bad');
        } else { g.grade = null; g.subsidy = 0; }
        if (tot >= 50) { this.crowd = this.boardN ? this.crowdN / this.boardN : 0;                // satisfaction drifts towards how the day went
          this.sat += (Math.max(0, Math.min(1, g.ratio * (1 - C.SAT.CROWD * this.crowd))) - this.sat) * C.SAT.DRIFT; }
        this.crowdN = this.boardN = 0;
        this.streakA = g.grade === 'A' ? this.streakA + 1 : 0; if (this.streakA >= C.STARS.STREAK) this.star(2);
        if (this.loan) { const it = Math.round(this.loan * C.LOAN_RATE / 1e3) * 1e3; this.money -= it; this.dayCost += it; this.led.interest += it; }
        if (this.fareReq !== null) {                                  // the city answers the fare request
          const up = this.fareReq > this.fare, ok = !up || g.grade === 'A' || g.grade === 'B';
          if (ok) { this.notice(`요금 ${up ? '인상' : '인하'} 승인: ₩${this.fare.toLocaleString()} → ₩${this.fareReq.toLocaleString()}`, 'good'); this.fare = this.fareReq; }
          else this.notice(`요금 인상 반려: 서비스 평가 ${g.grade || '없음'} (B등급 이상 필요)`, 'bad');
          this.fareReq = null;
        }
        this.strike = (this.wage <= C.STRIKE_WAGE || this.strikeDay === this.day + 1) && this.buses.length > 0;
        if (this.strike) this.notice(this.wage > C.STRIKE_WAGE ? `기사 파업: 격려금 거절에 반발해 오전 ${C.STRIKE_UNTIL_H}시까지 운행 중단` : `기사 파업: 임금 ₩${this.wage / 1e4}만에 반발해 오전 ${C.STRIKE_UNTIL_H}시까지 운행 중단`, 'bad');
        this.tune();
        let broke = 0;
        for (const b of this.buses) { if (this.rand() < this.breakOf(b)) { b.down = this.t + dt + (0.1 + 0.5 * this.rand()) * C.DAY_SEC; broke++; } else b.down = undefined; }
        if (broke) { const r = broke * C.REPAIR; this.money -= r;
          this.notice(`${this.breakP ? '정비 부족' : '차량 노후'}으로 버스 ${broke}대 고장 — 수리비 ₩${r / 1e4}만, 오늘 운행 중 멈춥니다`, 'bad'); this.repairDue = r; }
        for (const st of this.stops) { st.lostPrev = st.lostDay; st.lostDay = 0; st.useY = st.use || 0; st.use = 0; st.heat = (st.heat || 0) + (Math.min(1, st.useY / C.LOT.PAX) - (st.heat || 0)) * C.LOT.RISE; }
        for (const d of this.demand) if (d.stop && (d.t === 'r' || d.t === 'o') && d.stop.heat) d.g = Math.min(C.GROWTH.MAX, (d.g || 1) + C.GROWTH.RATE * d.stop.heat);   // busy stops draw people in
        { const rent = this.rentAll(); if (rent) { this.money += rent; this.dayIncome += rent; this.led.rent += rent; } }
        for (const b of this.buses) b.driver.today = 0;
        this.xfersPrev = this.xfers; this.xfers = 0;
        const rec = { day: this.day, pax: this.today, income: this.dayIncome, cost: this.dayCost, lost: this.lost, led: this.led, grade: g.grade, subsidy: g.subsidy, buses: this.buses.length };
        this.led = this.newLedger();
        if (this.repairDue) { this.led.maint += this.repairDue; this.pendingCost = this.repairDue; this.repairDue = 0; }
        this.history.push(rec); this.events.push({ type: 'day', rec });
        if (!this.scaleTold && this.buses.length > C.SCALE.FROM) { this.scaleTold = true; this.notice('버스가 15대를 넘어 대당 운영비가 줄기 시작합니다 (1대마다 −0.5%, 최대 −15%)', 'good'); }
        for (const l of this.lines) { l.last = { pax: l.pax, net: l.income - l.cost }; l.pax = l.income = l.cost = 0; }
        this.day++; if (C.REQ) this.expireRequests(); const g0 = this.growF; this.startDay(); if (C.GROW) { if (this.growF > g0) this.notice(`새 아파트 입주로 승객 수요가 늘었습니다 (입주율 ${Math.round(this.growF * 100)}%)`, 'good'); }
        this.today = 0; this.dayIncome = 0; this.dayCost = this.pendingCost || 0; this.pendingCost = 0; this.lost = 0;
      }
    }

    /** the road from a gateway stop out to the map edge, for express buses that leave the map */
    outPath(stop) {
      const g = stop.gate; if (!g) return null;
      if (stop._out && stop._out.g === g) return stop._out;
      if (this.cx === undefined) { let x = 0, y = 0; for (const n of this.nodes) { x += n.x; y += n.y; } this.cx = x / this.nodes.length; this.cy = y / this.nodes.length; }
      const far = n => (this.nodes[n].x - this.cx) ** 2 + ((this.nodes[n].y - this.cy) * 2) ** 2;
      const pts = [], add = pc => { const off = pts.length ? pts[pts.length - 1].d : 0; for (let i = pts.length ? 1 : 0; i < pc.length; i++) pts.push({ x: pc[i].x, y: pc[i].y, fy: pc[i].fy, d: off + pc[i].d, tun: pc[i].tun, hw: pc[i].hw }); };
      const q = this.snap(g.x, g.y, 60), r = q && this.route(stop, q, 1);
      if (r) { add(r.pts);
        let cur = far(q.e.a) > far(q.e.b) ? q.e.a : q.e.b, prev = q.e;
        add(this.slice(q.e, q.m, cur === q.e.a ? 0 : q.e.len));
        for (let i = 0; i < 80 && pts[pts.length - 1].d < 500; i++) {                 // keep driving away from the middle of the map until the road ends
          let best = null, bs = far(cur);
          for (const e of this.nodes[cur].adj) { if (e === prev) continue; const o = e.a === cur ? e.b : e.a, f = far(o) * (e.major ? 1.15 : 1) * (g.hw && e.hw ? 3 : 1); if (f > bs) { bs = f; best = e; } }
          if (!best || best.len > 700) break;
          add(cur === best.a ? this.slice(best, 0, best.len) : this.slice(best, best.len, 0)); prev = best; cur = best.a === cur ? best.b : best.a;
        }
      }
      if (pts.length < 2) { pts.length = 0; pts.push({ x: stop.x, y: stop.y, fy: stop.fy, d: 0 }, { x: stop.x, y: stop.y, fy: stop.fy, d: 1 }); }
      return stop._out = { g, pts, len: pts[pts.length - 1].d };
    }
    arrive(b, back) {
      const L = b.line, n = L.stops.length, here = this.stopOf(L.stops[b.idx]), T = this.T(L);
      const off = b.pax.get(here.id);
      if (off) { b.load -= off; b.pax.delete(here.id); here.use = (here.use || 0) + off; }
      // transfer riders get off here and queue for their second bus (no second fare)
      if (b.xfer.length) b.xfer = b.xfer.filter(g => {
        if (g.at !== here.id) return true;
        b.load -= g.n;
        const fin = this.byId.get(g.fin);
        if (fin && here.reach.includes(fin)) {
          let q = here.wait.get(g.fin);
          if (!q) here.wait.set(g.fin, q = []);
          q.push({ n: g.n, t: this.t, free: true }); here.waiting += g.n; this.xfers += g.n;
        } else if (fin && here.via.has(fin)) {                                  // a second change still to come
          const x = here.via.get(fin); let q = here.wait.get(x.id);
          if (!q) here.wait.set(x.id, q = []);
          q.push({ n: g.n, t: this.t, free: true, fin: g.fin }); here.waiting += g.n; this.xfers += g.n;
        }
        return false;
      });
      if (L.loop) { if (!L.both) b.dir = 1; } else if (b.idx === 0) b.dir = 1; else if (b.idx === n - 1) b.dir = -1;
      if (L.plan === 'peak' && b.k % 2 === 1 && !this.isPeak()) { if (!b.load) b.rest = true; b.dwell = C.DWELL; return; }   // off-peak: every second bus empties and rests
      if (!back && L.type === 'red' && !L.loop && (b.idx === 0 || b.idx === n - 1) && here.gate) {     // carry on out of the map; commuters board when it is back
        const o = this.outPath(here); if (o) { b.out = { pts: o.pts, len: o.len, d: 0, ph: 1, wait: 0, name: here.gate.name }; return; } }
      const half = L.loop && L.both && this.buses.some(o => o.line === L && o.dir !== b.dir);   // riders take the shorter way round
      // board everybody whose (next) destination lies ahead on this line (a loop reaches every other stop)
      for (let k = 1; k < n && b.load < b.cap; k++) {
        if (half && k > n / 2) break;
        const i = L.loop ? ((b.idx + k * b.dir) % n + n) % n : b.idx + k * b.dir;
        if (i < 0 || i >= n) break;
        const dest = L.stops[i], q = here.wait.get(dest);
        // in-town riders with a cheaper bus to the same stop let the express pass
        if (T.fare > 1 && !here.G && !this.stopOf(dest).G && here.lines.some(l => l.type !== 'red' && l.stops.includes(dest))) continue;
        while (q && q.length && b.load < b.cap) {
          const g = q[0], take = Math.min(g.n, b.cap - b.load);
          g.n -= take; if (!g.n) q.shift();
          here.waiting -= take; b.load += take; here.use = (here.use || 0) + take;
          this.boardN += take; if (b.load > b.cap * C.SAT.FULL) this.crowdN += take;                // riders who had to squeeze in
          if (g.fin !== undefined) b.xfer.push({ at: dest, fin: g.fin, n: take }); else b.pax.set(dest, (b.pax.get(dest) || 0) + take);
          L.pax += take; b.driver.pax += take; b.driver.today += take;
          const f = take * this.fare * T.fare * (g.free ? C.XFER_FARE : 1);
          if (!g.free) this.today += take;
          this.money += f; this.dayIncome += f; L.income += f; this.led.fare += f;
        }
      }
      b.dwell = C.DWELL;
    }

    place(b) {
      const o = b.out, pts = o ? o.pts : b.line.path.pts, d = o ? o.d : b.d, dir = o ? (o.ph || 1) : b.dir; let lo = 0, hi = pts.length - 1;
      if (pts.length < 2) return;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
      const A = pts[lo], B = pts[hi], f = clamp((d - A.d) / ((B.d - A.d) || 1), 0, 1);
      b.x = A.x + (B.x - A.x) * f; b.y = A.y + (B.y - A.y) * f; b.fy = A.fy + (B.fy - A.fy) * f; b.tun = B.tun; b.hw = B.hw;
      const dx = (B.x - A.x) * dir;
      if (Math.abs(dx) > 0.5) b.face = dx > 0 ? 1 : -1;
      const gx = (B.x - A.x) * dir * this.mx, gy = (B.y - A.y) * dir * this.my;   // heading on the ground
      if (gx * gx + gy * gy > 0.25) b.ang = Math.atan2(gy, gx);
    }
  }

  root.BusSim = { Sim, C };
  if (typeof module !== 'undefined') module.exports = root.BusSim;
})(typeof window !== 'undefined' ? window : globalThis);
