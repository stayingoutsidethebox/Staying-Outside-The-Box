// Rift: the homepage's tear in space, and everything behind it. <html data-rift> says which kind of page it is:
// "home" (the stops), "wheel" (a menu page's links), or "page" (something to read).
// Each one is a real page of its own. Going between them swaps only the <main>, so the rift, the stars,
// and the sound never stop. If a swap can't happen, the link opens the ordinary way.

/*======================================================================
 *  MENU
 *----------------------------------------------------------------------
 *  1) SETUP
 *  2) THE PAGE ON SCREEN (home's stops, or a wheel's rows)
 *  3) GOING BETWEEN PAGES
 *  4) POINTER, KEYS, AND THE MAGNETS
 *  5) SOUND
 *  6) SEALS (how to open a sealed page)
 *  7) DRAWING THE RIFT (the shader)
 *  8) THE OTHER SIDE (what shows up when nobody moves)
 *  9) EVERY FRAME
 *====================================================================*/

(function rift() {
  "use strict";

  /*====================================================================
   * #region 1) SETUP
   *==================================================================*/
  const ROOT = document.documentElement;
  const STILL = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
  const ease = (n) => n * n * (3 - 2 * n);
  const make = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text) element.textContent = text;
    return element;
  };

  // Once an element's animations have finished. The time limit is only for ones that never do (a hidden tab)
  const whenFaded = (element) => Promise.race([
    Promise.allSettled((element.getAnimations?.({ subtree: true }) || []).map((animation) => animation.finished)),
    new Promise((done) => setTimeout(done, 1200))
  ]);

  // The rift's canvas goes behind the stars' canvas
  const canvas = make("canvas");
  canvas.id = "space";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);

  // How far down the homepage the first stop is, in screens
  const APPROACH = 1.6;

  // Every value that glides instead of jumping. "into" is how far through the rift we are
  const now = { into: 0, shift: 0, thin: 1, pic: 0, x: 0, y: 0, watch: 0, crack: 0 };
  let inCell = -1;      // The picture behind the wheel (its number on the sheet), -1 for none

  // A path in plain letters. One that can't be read (/%E0) stays as it is
  const plain = (path) => { try { return decodeURI(path); } catch { return path; } };
  /* #endregion 1) SETUP */


  /*====================================================================
   * #region 2) THE PAGE ON SCREEN
   *==================================================================*/
  let main = document.querySelector("main");
  let kind = ROOT.dataset.rift;
  let isHome = kind === "home";
  let stops = [];       // Home: { element, link, art }
  let lines = [];       // Home: the three opening lines
  let title = null;     // Home: the title at the top
  let rows = [];        // Wheel: { element, art, middle, height }
  let list = null;      // Wheel: what scrolls
  let screenHeight = 1; // One screen of the homepage's scrolling, in px
  let stopWidth = 1;    // Home: how wide a stop is
  let listHeight = 1;   // Wheel: how tall its window is
  let furthest = 0;     // As far as the page (or list) scrolls
  let magnets = [];     // Every place it can rest, from the top
  let drawnAs = "";     // What the stops or rows were last placed for, so they're only moved when something changed
  let view = { width: 1, height: 1 };

  function setUp() {
    ROOT.classList.toggle("inside", kind === "wheel");
    ROOT.classList.toggle("reading", kind === "page");
    stops = []; lines = []; rows = []; list = title = finger = null;

    if (isHome) {
      title = main.querySelector(".over header");
      lines = [...main.querySelectorAll(".line")];
      const track = main.querySelector(".track");
      track.replaceChildren(make("div", "approach"));
      // (Safari only sends taps here if it listens for them itself)
      track.addEventListener("click", () => {});
      stops = [...main.querySelectorAll(".stop")].map((element, i) => {
        track.append(make("div"));
        // Tabbing to a stop rolls the wheel to it
        element.addEventListener("focus", () => {
          if (element.matches(":focus-visible") && Math.abs(homeAt() - i) > .5) rollTo((APPROACH + i) * screenHeight);
        });
        return { element, link: element.matches("a") ? element : null, art: cellFor(element.querySelector("img")?.getAttribute("src")), seal: sealOn(element) };
      });
    } else if (kind === "wheel") {
      list = main.querySelector(".list");
      list.scrollTop = 0;
      rows = [...list.children].map((item) => {
        const element = item.firstElementChild;
        const row = { item, element, art: cellFor(element.dataset.art), seal: sealOn(element), middle: 0, height: 1 };
        // (Listened for on the row, since a line of fine print has its links further in)
        item.addEventListener("focusin", (event) => { if (event.target.matches(":focus-visible")) rollTo(row.middle - listHeight / 2); });
        return row;
      });
    } else {
      for (const button of main.querySelectorAll("[data-toggle]")) {
        button.setAttribute("aria-controls", button.dataset.toggle);
        button.setAttribute("aria-expanded", !document.getElementById(button.dataset.toggle)?.hidden);
      }
    }
    if (kind !== "page") {
      // (Not passive, or the browser would scroll as well)
      main.addEventListener("touchmove", dragPage, { passive: false });
      main.addEventListener("touchend", liftFinger);
    }
    window.Room?.enter(main);
    measure();
  }

  // Sizes are read once here, not every frame
  function measure() {
    const box = canvas.getBoundingClientRect();
    view = { width: box.width || innerWidth, height: box.height || innerHeight };
    if (isHome) {
      screenHeight = main.querySelector(".track").lastElementChild.offsetHeight || view.height;
      stopWidth = stops[0].element.offsetWidth;
    }
    for (const row of rows) {
      row.height = row.item.offsetHeight;
      row.middle = row.item.offsetTop + row.height / 2;
    }
    listHeight = list?.clientHeight || view.height;
    furthest = Math.max(0, list ? list.scrollHeight - listHeight : ROOT.scrollHeight - innerHeight);
    magnets = (isHome ? stops.map((stop, i) => (APPROACH + i) * screenHeight)
      // (Headings on a wheel are passed over)
      : rows.filter(({ element }) => !element.matches("h2")).map(({ middle }) => middle - listHeight / 2)).map((spot) => clamp(spot, 0, furthest));
    drawnAs = "";
  }
  // Turning a phone or resizing the window changes how tall everything is, so what was in the middle (or on its way
  // there) is put back there
  let middleRow = null;       // Wheel: the row in the middle, kept every frame
  addEventListener("resize", () => {
    const wasTall = screenHeight, screens = scrollSpot() / wasTall;
    const row = rows.includes(middleRow) ? middleRow : null, wasAt = row?.middle;
    measure();
    if (isHome && screenHeight !== wasTall) goTo(screens * screenHeight);
    else if (row && row.middle !== wasAt) goTo(row.middle - listHeight / 2);
  });
  document.fonts?.ready.then(() => {
    const wasFirst = list && Math.abs(seen - firstSpot()) < 2;
    measure();
    if (wasFirst) goTo(firstSpot());
  });

  // Which stop is in the middle, as a number that slides between them (below 0 on the way in)
  const homeAt = () => seen / screenHeight - APPROACH;
  const currentStop = () => clamp(Math.round(homeAt()), 0, stops.length - 1);
  const riftIsOpen = () => isHome && homeAt() > -.5;
  /* #endregion 2) THE PAGE ON SCREEN */


  /*====================================================================
   * #region 3) GOING BETWEEN PAGES
   *==================================================================*/
  const pages = new Map();   // Pages already read, by address
  const spots = new Map();   // Where each page was scrolled to, by address
  let turn = 0;              // The newest trip, so a slow one can't land on top of it
  let isLeaving = false;     // Going to a page that isn't a rift page
  const SLOW_MS = 2500;      // Longer than this and the browser opens the page itself, so it shows that it's loading
  const STALE_MS = 6 * 3600000; // A tab open this long may be older than the site: its next link loads everything afresh
  const openedAt = Date.now();
  let here = plain(location.pathname);

  // Where this page is, or the stop (or row) it's still rolling to
  const scrollSpot = () => (kind === "page" ? scrollY : sentTo ?? (magnets.length ? nextMagnet(gapAt(seen)) : null) ?? seen);
  const isPage = (path) => !/\.(jpe?g|png|webp|svg|mp3)$/i.test(path); // (Pictures open the ordinary way)

  function readPage(path) {
    if (!pages.has(path)) {
      const reading = fetch(path).then(async (answer) => {
        if (!answer.ok) throw Error(answer.status);
        const page = new DOMParser().parseFromString(await answer.text(), "text/html");
        const itsKind = page.documentElement.dataset.rift;
        if (!itsKind || !page.querySelector("main")) throw Error("not a rift page");
        return { kind: itsKind, title: page.title, main: page.querySelector("main") };
      });
      // A failed try isn't kept, so the next one starts over
      reading.catch(() => pages.delete(path));
      pages.set(path, reading);
    }
    return pages.get(path);
  }

  // Reads the pages this one links to while nothing else is happening, so a click opens at once
  function readAhead() {
    if (navigator.connection?.saveData) return; // (Someone is saving their data)
    const wait = window.requestIdleCallback || ((run) => setTimeout(run, 600));
    wait(() => main.querySelectorAll("a[href]").forEach((link) => {
      if (link.origin === location.origin && isPage(link.pathname)) readPage(link.pathname).catch(() => {});
    }));
  }

  // Goes to a page of this site: a rift page is swapped in, anything else is opened once this one has faded
  async function go(address, { isBack = false } = {}) {
    const next = new URL(address, location.href);
    if (isLeaving) return;
    // The 404 page's own scripts stay with it
    if (!isPage(next.pathname) || ROOT.dataset.page === "notfound" || Date.now() - openedAt > STALE_MS) return leaveFor(next.href);
    if (plain(next.pathname) === here && !isBack) return;

    const mine = ++turn;
    let page;
    try {
      page = await Promise.race([readPage(next.pathname), new Promise((done, tooSlow) => setTimeout(tooSlow, SLOW_MS))]);
    } catch { if (mine === turn) leaveFor(next.href); return; }
    if (mine !== turn) return;

    spots.set(here, scrollSpot());
    const from = here;
    here = plain(next.pathname);
    if (!isBack) {
      history.replaceState({ ...history.state, spot: spots.get(from) }, "");
      history.pushState({ hasBack: true }, "", next.pathname);
    }
    swapIn(page, from, isBack || isUnder(from, here));
  }

  // Is this page somewhere below that one in the menu?
  const isUnder = (path, parent) => path.startsWith(parent.endsWith("/") ? parent : parent + "/");

  function swapIn(page, from, isReturning) {
    const old = main;
    const wasHome = isHome;
    // A page that scrolls is held where it was on the screen while it fades
    if (kind === "page") {
      old.style.top = `${-scrollY}px`;
      old.classList.add("held");
    }
    old.classList.add("gone");
    old.inert = true;
    whenFaded(old).then(() => old.remove());

    kind = page.kind;
    isHome = kind === "home";
    main = document.importNode(page.main, true);
    // The page being left stays in the flow until it has faded, so the new one goes above it
    document.body.insertBefore(main, old);
    document.title = page.title;
    setUp();
    readAhead();

    // Coming back lands on the stop the page belongs to, or where it was left
    const stop = stops.findIndex(({ link }) => link && from.startsWith(plain(link.pathname)));
    goTo(stop >= 0 ? magnets[stop] : (isReturning ? spots.get(here) : undefined) ?? firstSpot());

    const cameFrom = isReturning && [...main.querySelectorAll("a[href]")].find((link) => from.startsWith(plain(link.pathname)) && link.origin === location.origin && !link.matches(".tool") && link.pathname !== "/");
    (cameFrom || main.querySelector("h1[tabindex]"))?.focus({ preventScroll: true });

    // The stars are pulled toward the rift on the way in, and pushed away on the way out
    if (wasHome !== isHome) window.STARFIELD?.sendRing?.(view.width / 2, view.height / 2, !isHome);
  }

  function leaveFor(address) {
    if (isLeaving) return;
    isLeaving = true;
    ROOT.classList.add("leaving");
    whenFaded(main).then(() => {
      window.STARFIELD?.keepForNextPage?.();
      location.href = address;
    });
  }

  history.scrollRestoration = "manual";
  addEventListener("popstate", () => go(location.href, { isBack: true }));

  // The stars stop, and are kept, while the page can't be seen
  function restStars(isResting) {
    const stars = window.STARFIELD;
    stars?.setFrozen?.(isResting);
    if (isResting) stars?.saveStarfieldToStorage?.();
  }
  document.addEventListener("visibilitychange", () => {
    restStars(document.hidden);
    if (sound?.isOn) sound.audio[document.hidden ? "suspend" : "resume"]();
  });
  addEventListener("pagehide", () => {
    history.replaceState({ ...history.state, spot: scrollSpot() }, "");
    restStars(true);
  });
  addEventListener("pageshow", () => {
    isLeaving = isTouched = isPressed = false;
    ROOT.classList.remove("leaving");
    restStars(false);
  });
  /* #endregion 3) GOING BETWEEN PAGES */


  /*====================================================================
   * #region 4) POINTER, KEYS, AND THE MAGNETS
   *==================================================================*/
  const aim = { x: 0, y: 0 };
  let lastMoved = performance.now(); // The last sign of anyone

  // Is this spot on the screen inside the rift? The same shape the shader draws, without its ragged edge
  function isInRift(clientX, clientY) {
    if (!riftIsOpen()) return false;
    const x = (clientX - view.width / 2) / view.height;
    const y = (view.height / 2 - clientY) / view.height;
    const taper = Math.pow(clamp(1 - Math.pow(Math.abs(y) / .49, 2)), .85);
    return Math.abs(x - now.shift) < halfWidth() * now.thin * taper;
  }
  const halfWidth = () => Math.min(.155, view.width / view.height * .25);

  // Clicking what's inside the rift is the same as clicking the stop beside it
  function openFromRift() {
    const { element, link, seal } = stops[currentStop()];
    if (link && !seal) return go(link.href);
    if (seal) return;
    now.crack = .35;
    element.classList.remove("knocked");
    void element.offsetWidth; // (Lets the knock play again)
    element.classList.add("knocked");
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const fold = event.target.closest("[data-toggle]");
    if (fold) return foldPart(fold);
    const link = event.target.closest("a[href]");
    if (!link) {
      if (!event.target.closest("button, footer") && isInRift(event.clientX, event.clientY)) openFromRift();
      return;
    }
    // New tabs, email, and other sites open the ordinary way
    if (link.target || link.origin !== location.origin) return;
    event.preventDefault();
    // The policy is reached from everywhere, so its Back goes to wherever that was
    if ("back" in link.dataset && history.state?.hasBack) history.back();
    else go(link.href);
  });

  // Folds a part of a chapter away, or opens it. Folded from its end, the page goes back to its start
  function foldPart(button) {
    const part = document.getElementById(button.dataset.toggle);
    if (!part) return;
    part.hidden = !part.hidden;
    const buttons = [...main.querySelectorAll(`[data-toggle="${part.id}"]`)];
    buttons.forEach((one) => one.setAttribute("aria-expanded", !part.hidden));
    if (part.hidden && button !== buttons[0]) {
      buttons[0].scrollIntoView({ block: "center" });
      buttons[0].focus({ preventScroll: true });
    }
  }

  addEventListener("pointermove", (event) => {
    aim.x = event.clientX / view.width - .5;
    aim.y = .5 - event.clientY / view.height;
    if (event.pointerType === "touch") return;
    mouse = event.target.closest?.("a, button, footer") ? null : { x: event.clientX, y: event.clientY };
    if (!event.buttons) isPressed = false;
  }, { passive: true });

  // The stop beside the rift lights up while the mouse is over it. Looked at every frame, since the stops can roll by
  // under a mouse that isn't moving
  let mouse = null;           // Where it is, unless it's on something of its own
  let hotStop = null;
  function warmStop() {
    const hot = mouse && isInRift(mouse.x, mouse.y) ? stops[currentStop()].element : null;
    if (hot === hotStop) return;
    hotStop?.classList.remove("hot");
    hot?.classList.add("hot");
    ROOT.classList.toggle("onRift", !!hot);
    hotStop = hot;
  }

  for (const sign of ["pointermove", "pointerdown", "touchmove", "wheel", "keydown"]) {
    addEventListener(sign, () => { lastMoved = performance.now(); }, { passive: true });
  }
  addEventListener("keydown", (event) => {
    if (event.key === "Escape") main.querySelector(".up")?.click();
    if (list) rollByKey(event);
  });

  // On a wheel only the list scrolls, and the browser's own keys don't reach it, so they're handled here
  const KEY_ROWS = { ArrowDown: 1, ArrowUp: -1, PageDown: 4, " ": 4, PageUp: -4, End: Infinity, Home: -Infinity };
  function rollByKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || !(event.key in KEY_ROWS) || !magnets.length) return;
    if (event.key === " " && event.target.closest?.("button")) return;
    event.preventDefault();
    // Counted from where it's going, so a held key keeps rolling
    const spot = sentTo ?? seen;
    const nearest = magnets.reduce((best, one, i) => (Math.abs(one - spot) < Math.abs(magnets[best] - spot) ? i : best), 0);
    const step = event.key === " " && event.shiftKey ? -4 : KEY_ROWS[event.key];
    rollTo(magnets[clamp(nearest + step, 0, magnets.length - 1)]);
  }

  // Every stop (or row) is a magnet. It's always pulling: hardly at all from halfway, harder the closer it is, and
  // softly at the end. Someone scrolling fast goes straight past them.
  // The browser's own scrolling is left alone while it moves, because setting it stops it dead. The pull is added to
  // what's seen instead ("lead"), and becomes the browser's own place once nothing has moved for a moment.
  const REACH = .4;           // Home: the first stop starts pulling this far down, in screens. Above that, it stays put
  const GENTLE = .35;         // How hard it pulls from there, as a part of its full strength
  const PULL = .7;            // How hard it pulls,
  const NEAR = .2;            // and how close it's strongest, both as parts of the way between two magnets
  const CLOSE = .03;          // This close to one counts as being there
  const CENTRE_MS = 600;      // Left a little off a magnet for this long, it's centred
  const STILL_MS = 120;       // Nothing has scrolled for this long: the browser's own place can be set
  let own = 0;                // Where the browser's scrolling is
  let lead = 0;               // How far the magnets have pulled what's seen from there
  let seen = 0;               // The two together
  let rest = 0;               // The last magnet it came to rest on
  let isArriving = false;     // Close enough to that one to count, and still settling onto it
  let caught = null;          // It landed there while the page was still coasting: { pace, soaked, faster }
  let heading = 0;            // Which way it's being scrolled: 1 down, -1 up
  let turnedBack = 0;         // How far it has gone the other way since
  let pace = 0;               // How fast it's being scrolled, in px a second
  let pacedAt = 0;            // When that was last worked out
  let pull = 0;               // How fast the magnet is moving it
  let sentTo = null;          // A key, the Tab key, or a flick sent it to this spot
  let sentRate = 14;          // How quickly it closes in on it
  let movedAt = 0;            // When it was last scrolled, or touched
  let wheeledAt = 0;          // When a wheel (or a trackpad) last turned
  let stillFrames = 0;        // Frames drawn since then: on a slow device, one can take longer than the wait
  let isTouched = false;      // A finger is on it
  let isPressed = false;      // A mouse button is down on it. A link mustn't slide out from under a click

  const firstSpot = () => (kind === "wheel" ? magnets[0] ?? 0 : 0);
  const ownSpot = () => (list ? list.scrollTop : scrollY);
  const setOwn = (spot) => { if (list) list.scrollTop = spot; else scrollTo(0, spot); };

  // Straight there, at rest
  function goTo(spot) {
    setOwn(spot);
    own = seen = rest = clamp(ownSpot(), 0, furthest);
    lead = pull = pace = heading = turnedBack = dragged = coast = 0;
    sentTo = caught = null;
    isArriving = false;
  }
  // Rolls there
  function rollTo(spot, rate = 14) {
    if (STILL.matches) return goTo(spot);
    sentTo = clamp(spot, 0, furthest);
    sentRate = rate;
    coast = 0;
  }

  // One finger's scrolling is done here instead of by the browser. The browser's coasting can't be stopped once it has
  // started, and a fast flick coasted past every stop.
  // On the homepage a fast flick goes one stop, however fast it is. Anything slower goes by its speed
  const FLICK = 1.4;          // This fast is a fast flick, in screens a second
  const FLICK_RATE = 6;       // How quickly a flick closes in on its stop
  const DRAG = 2;             // How quickly coasting dies away. It goes its speed divided by this
  const TAP = 5;              // A finger that has moved less than this, in px, may still be tapping
  let finger = null;          // The finger on the page: { x, y, top, landedAt, trail, start, goal, hasStopped, isOurs }
  let dragged = 0;            // How far it has moved the page since the last frame
  let coast = 0;              // How fast the page is coasting since it was lifted, in px a second

  addEventListener("touchstart", (event) => {
    // Two fingers, or one on a page that's zoomed in, are the browser's
    const isAlone = event.touches.length === 1 && !(window.visualViewport?.scale > 1.01);
    const { clientX: x, clientY: y } = event.touches[0];
    finger = !isAlone || kind === "page" || STILL.matches || !magnets.length || !furthest ? null : {
      x, y, top: y,
      landedAt: event.timeStamp,
      trail: [{ y, ms: event.timeStamp }],
      start: seen,
      goal: sentTo ?? (isArriving ? rest : seen),
      hasStopped: (sentTo !== null || coast !== 0) && Math.abs(pull + coast) > gapAt(seen) * .5,
      isOurs: false
    };
    dragged = coast = 0;
  }, { passive: true, capture: true });
  addEventListener("touchcancel", () => { finger = null; }, { passive: true, capture: true });
  for (const sign of ["wheel", "keydown"]) addEventListener(sign, () => { coast = 0; }, { passive: true, capture: true });

  function dragPage(event) {
    if (!finger) return;
    const { clientX: x, clientY: y } = event.touches[0];
    if (!finger.isOurs) {
      const across = Math.abs(x - finger.x), along = finger.y - y;
      if (across < TAP && Math.abs(along) < TAP) return;
      // Sideways, and pulling down from the very top, stay the browser's: they go back a page, and reload it
      if (!event.cancelable || across > Math.abs(along) || (isHome && seen < 1 && along < 0)) { finger = null; return; }
      finger.isOurs = true;
      finger.y -= clamp(along, -12, 12); // (What it took to be sure isn't jumped)
    }
    if (event.cancelable) event.preventDefault();
    dragged += finger.y - y;
    finger.y = y;
    finger.trail.push({ y, ms: event.timeStamp });
    if (finger.trail.length > 24) finger.trail.shift();
  }

  // How fast it was moving over its last tenth of a second, or 0 if it stopped before it was lifted
  function fingerSpeed(trail, liftedAt) {
    const end = trail[trail.length - 1];
    if (liftedAt - end.ms > 60) return 0;
    const first = Math.min(trail.findIndex((one) => end.ms - one.ms <= 100), trail.length - 2);
    return first < 0 ? 0 : (trail[first].y - end.y) / Math.max(8, end.ms - trail[first].ms) * 1000;
  }

  function liftFinger(event) {
    const lifted = finger;
    finger = null;
    if (!lifted || event.touches.length) return;
    // One that dragged the page, or only stopped it from moving, wasn't tapping a link
    if (event.cancelable && (lifted.isOurs || lifted.hasStopped)) event.preventDefault();
    if (!lifted.isOurs) return;
    const speed = fingerSpeed(lifted.trail, event.timeStamp);
    const way = Math.sign(speed);
    if (isHome && Math.abs(speed) > FLICK * screenHeight && Math.abs(lifted.top - lifted.y) > 24) {
      // Counted from where it was already going, so quick flicks add up
      const spot = seen + dragged;
      const from = event.timeStamp - lifted.landedAt < 300 ? lifted.goal : lifted.start;
      const places = [0, ...magnets, furthest];
      const next = (way > 0 ? places : places.reverse()).find((one) => (one - spot) * way > 1 && (one - from) * way > 1);
      if (next === undefined) return;
      rollTo(next, FLICK_RATE);
      pull = speed;
    } else {
      // On a menu, no further than about one screen
      const most = isHome ? FLICK * screenHeight : listHeight * DRAG;
      coast = clamp(speed, -most, most);
    }
  }

  function noticeHand() {
    movedAt = performance.now();
    stillFrames = 0;
  }
  for (const sign of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(sign, noticeHand, { passive: true, capture: true });
  for (const sign of ["touchstart", "pointerdown", "keydown"]) addEventListener(sign, () => { caught = null; }, { passive: true, capture: true });
  addEventListener("wheel", () => { wheeledAt = performance.now(); }, { passive: true, capture: true });
  // A roll that's interrupted carries on to the next magnet that way
  function letGo() {
    if (sentTo === null) return;
    heading = Math.sign(sentTo - seen) || heading;
    sentTo = null;
  }
  for (const sign of ["wheel", "touchstart"]) addEventListener(sign, letGo, { passive: true, capture: true });
  // (A finger's pointerdown comes before its touchstart, which still needs to know where it was going)
  addEventListener("pointerdown", (event) => { if (event.pointerType !== "touch") letGo(); }, { passive: true, capture: true });
  addEventListener("keydown", (event) => { if (isHome && event.key in KEY_ROWS) letGo(); }, { passive: true, capture: true }); // (There the browser scrolls)
  for (const sign of ["touchstart", "touchend", "touchcancel"]) addEventListener(sign, (event) => { isTouched = event.touches.length > 0; }, { passive: true, capture: true });
  addEventListener("pointerdown", (event) => { isPressed = event.pointerType === "mouse" && event.button === 0; }, { passive: true, capture: true });
  for (const sign of ["pointerup", "pointercancel", "blur"]) addEventListener(sign, () => { isPressed = false; }, { passive: true });

  // How far apart the magnets on either side of this spot are
  function gapAt(spot) {
    const next = magnets.findIndex((one) => one > spot);
    return next > 0 ? magnets[next] - magnets[next - 1] : isHome ? screenHeight : view.height * .2;
  }

  // The magnet it's being pulled to, or null. Always the next one the way it's going, never back the way it came:
  // pulling back every small turn of a mouse wheel would leave it stuck. Only one that's just been passed pulls back
  function nextMagnet(gap) {
    // The way in is left alone at the top, and going back up. So is the very end (the last words may be there)
    const isOnWayIn = seen < magnets[0] - gap * .3;
    if (isOnWayIn && isHome && heading > 0 && seen > REACH * screenHeight) return magnets[0];
    if (isOnWayIn || seen > furthest - 1) rest = seen;
    const moved = seen - rest;
    // Hardly moved: left there a moment, so small moves can add up until they count, and then centred again
    if (Math.abs(moved) < gap * CLOSE) return isArriving || performance.now() - movedAt > CENTRE_MS ? rest : null;
    if (!heading) return null;
    const slack = gap * .1;
    const isAhead = (one) => (one - seen) * heading >= -slack && !(Math.abs(one - rest) < 1 && moved * heading > 0);
    return (heading > 0 ? magnets : [...magnets].reverse()).find(isAhead) ?? null;
  }

  // A flick coasts for a second or two. Once a magnet has caught it, the rest of that is soaked up, or it would be
  // carried off to the next one. Anything that speeds up again is someone scrolling, and gets through. So does half the
  // way to the next (or a little of it, while a wheel is still turning)
  function isCoasting(ms, moved, gap, passed) {
    if (!caught) return false;
    caught.soaked += Math.abs(moved);
    // (For a few frames, since one slow frame looks like speeding up too)
    caught.faster = pace > caught.pace * 1.3 + 40 ? caught.faster + passed : 0;
    const most = gap * (ms - wheeledAt < 100 ? .1 : .5);
    const hasStopped = !moved && ms - movedAt > STILL_MS;
    if (caught.faster > .06 + passed || caught.soaked > most || hasStopped) caught = null;
    return !!caught;
  }

  function followScroll(ms, passed) {
    const spot = clamp(ownSpot(), 0, furthest); // (Safari scrolls past the ends and springs back)
    let moved = spot - own;
    own = spot;
    if (STILL.matches || !magnets.length) { seen = rest = own; lead = 0; return; }
    const gap = gapAt(seen);
    const isByHand = coast !== 0 || !!finger?.isOurs;
    const slowed = Math.exp(-passed * DRAG);
    const byHand = dragged + coast * (1 - slowed) / DRAG;
    dragged = 0;
    coast = Math.abs(coast) < 10 ? 0 : coast * slowed;
    moved += byHand;
    lead += byHand;
    // (By the clock: "passed" is never more than a tenth of a second, and a slow device takes longer over a frame)
    const sincePaced = Math.max(1, ms - pacedAt) / 1000;
    pacedAt = ms;
    pace += (Math.min(Math.abs(moved) / sincePaced, gap * 12) - pace) * (1 - Math.exp(-passed * 25));
    if (isCoasting(ms, moved, gap, passed)) {
      if (moved) movedAt = ms;
      lead -= moved;
      moved = 0;
    }
    if (moved) {
      movedAt = ms;
      stillFrames = 0;
      isArriving = false;
      // A pixel or two the other way is only a shaky finger
      turnedBack = moved * heading < 0 ? turnedBack + Math.abs(moved) : 0;
      if (!heading || turnedBack > 2) { heading = Math.sign(moved); turnedBack = 0; }
    }
    seen = clamp(own + lead, 0, furthest);
    if (seen !== own + lead) coast = 0;
    lead = seen - own;

    const isStill = ms - movedAt > STILL_MS && ++stillFrames >= 4 && !isTouched && !isPressed;
    const to = sentTo ?? (isTouched || isPressed ? null : nextMagnet(gap));
    let wanted = 0;
    if (to !== null) {
      const away = to - seen, far = Math.abs(away) / gap;
      if (sentTo !== null) wanted = sentRate === FLICK_RATE ? clamp(away * sentRate, -gap * 4, gap * 4) : away * sentRate;
      else {
        wanted = Math.sign(away) * gap * PULL * far / (far * far + NEAR * NEAR) / (1 + (pace / gap) ** 2);
        if (isHome && to === magnets[0] && away > 0) wanted *= GENTLE + (1 - GENTLE) * ease(clamp(1 - away / (to - REACH * screenHeight)));
        // One just passed is a brake while it's still being scrolled, and only pulls back after that
        if (away * heading < 0 && !isStill) wanted = clamp(wanted, -pace * .4, pace * .4);
      }
    } else if (!isStill && !isByHand && (own === 0 || own === furthest)) wanted = -lead * 6; // (The browser is at its end, so what's seen goes there too)
    // It gathers speed gently, and slows as fast as it has to
    pull += (wanted - pull) * (1 - Math.exp(-passed * (Math.abs(wanted) > Math.abs(pull) ? 9 : 60)));

    const step = pull * passed;
    const isReached = to !== null && (Math.abs(to - seen) < .5 || (step * (to - seen) > 0 && Math.abs(step) >= Math.abs(to - seen)));

    // Counted as there before it has quite settled, or small slow turns of a wheel would each be pulled back, and
    // coasting would push it across and out the other side. (A slow device can reach it in one step from further away)
    if (to !== null && sentTo === null && !isArriving && pace < gap * .6 && (isReached || Math.abs(to - seen) < gap * CLOSE)) {
      rest = to;
      isArriving = true;
      if (!coast && ms - movedAt < STILL_MS) caught = { pace, soaked: 0, faster: 0 };
      coast = 0;
    }

    if (isReached) {
      seen = rest = to;
      pull = 0;
      sentTo = null;
    } else seen = clamp(seen + step, 0, furthest);
    lead = seen - own;

    if (lead && (isStill || isByHand || sentTo !== null)) {
      setOwn(seen);
      own = clamp(ownSpot(), 0, furthest);
      lead = seen - own;
    }
  }
  /* #endregion 4) POINTER, KEYS, AND THE MAGNETS */


  /*====================================================================
   * #region 5) SOUND
   *==================================================================*/
  // A low hum that swells closer to the rift. It never starts by itself
  let sound = null;
  const soundButton = make("button", "tool", "Sound: off");
  soundButton.id = "sound";
  soundButton.type = "button";
  soundButton.setAttribute("aria-pressed", "false");
  soundButton.addEventListener("click", () => {
    if (!sound) {
      const audio = new (window.AudioContext || window.webkitAudioContext)();
      const volume = audio.createGain();
      const low = audio.createBiquadFilter();
      volume.gain.value = 0;
      low.type = "lowpass";
      low.frequency.value = 180;
      low.connect(volume).connect(audio.destination);
      for (const pitch of [41, 41.6, 61.8, 82.7]) {
        const tone = audio.createOscillator();
        tone.type = "sawtooth";
        tone.frequency.value = pitch;
        tone.connect(low);
        tone.start();
      }
      sound = { audio, volume, low, isOn: false };
    }
    sound.isOn = !sound.isOn;
    sound.audio.resume();
    soundButton.textContent = sound.isOn ? "Sound: on" : "Sound: off";
    soundButton.setAttribute("aria-pressed", sound.isOn);
  });
  if (window.AudioContext || window.webkitAudioContext) document.body.append(soundButton);
  /* #endregion 5) SOUND */


  /*====================================================================
   * #region 6) SEALS
   *==================================================================*/
  // To open a sealed page: on the homepage, turn its <div class="stop dead"> into an <a class="stop" href="...">
  // like the ones beside it (on a wheel, its <span class="dead"> into an <a href="...">), and give it the day it
  // opens: data-opened="2027-01-31". For two weeks from that day it rolls in still sealed, and the seal breaks when
  // it reaches the middle. After that it's an ordinary link, and the date can come off.
  const SEAL_DAYS = 14;

  function sealOn(element) {
    const opened = Date.parse(element.dataset.opened);
    const days = (Date.now() - opened) / 86400000;
    if (!(days >= 0 && days < SEAL_DAYS) || STILL.matches) return false;
    const label = element.querySelector("b") || element;
    // The real name stays there for screen readers, which are never told it's sealed
    const name = make("span", "name", label.textContent);
    const seal = make("span", "seal", "(Redacted)");
    element.setAttribute("aria-label", label.textContent);
    seal.setAttribute("aria-hidden", "true");
    label.replaceChildren(name, seal);
    element.classList.add("sealed");
    return true;
  }

  function breakSeal(one) {
    one.seal = false;
    one.element.classList.add("breaking");
    now.crack = 1;
    whenFaded(one.element.querySelector(".seal")).then(() => {
      one.element.classList.remove("sealed", "breaking");
      one.element.classList.add("opened");
      one.element.querySelector(".seal").remove();
      now.crack = 1;
    });
  }

  // Breaks the seal on the one in the middle, once it has stayed there a moment
  let waitingOn = null, waitingSince = 0;
  function watchSeal(one, ms) {
    if (!one?.seal) { waitingOn = null; return; }
    if (waitingOn !== one) { waitingOn = one; waitingSince = ms; }
    if (ms - waitingSince > 900) { waitingOn = null; breakSeal(one); }
  }
  /* #endregion 6) SEALS */


  /*====================================================================
   * #region 7) DRAWING THE RIFT
   *==================================================================*/
  const SHADER = `precision highp float;
uniform vec2 res, aim; uniform vec3 cells;
uniform float time, grow, page, into, shift, thin, inPic, inCell, beat, across, watch, walk, crack;
uniform sampler2D art, bg;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n1(float x){ float i=floor(x), f=fract(x); return mix(h1(i),h1(i+1.),f); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+1.),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }
float ragged(float y, float s){ return .55+.5*n1(y*8.+s+time*.05)+.3*n1(y*23.+s)+.12*n1(y*61.+s-time*.4); }
// The pictures are on one sheet, "across" of them to a row
vec3 cellArt(float c, vec2 uv){ uv=clamp(uv,.004,.996); vec2 o=vec2(mod(c,across), floor(c/across+.001)); return texture2D(art,(o+uv)/across).rgb; }
vec3 stain(vec3 c){ float l=dot(c,vec3(.3,.55,.15)); c=mix(l*vec3(1.15,.72,1.6), c, .5)*1.5; return c/(1.+max(l-.12,0.)*2.1); }
// Two eyes, slanted, with round pupils that follow you
vec3 eyes(vec3 c, vec2 q){
  float side=q.x<0.?-1.:1.; vec2 e=vec2(abs(q.x)-.038, q.y-.1); e.y-=e.x*.28;
  float lid=.0115*watch*(1.-pow(min(abs(e.x)/.025,1.),2.));
  float open=smoothstep(-.0004,.0022,lid-abs(e.y))*step(.02,watch);
  vec2 iris=vec2(e.x*side,e.y)-aim*vec2(.011,.005); float r=length(iris);
  float pupil=smoothstep(.0054,.0040,r);
  vec3 lit=vec3(.09,.03,.2)+smoothstep(.0145,.002,r)*vec3(.72,.36,1.5)+smoothstep(.006,.0,abs(r-.0085))*vec3(.2,.1,.4);
  c*=1.-.6*watch*smoothstep(.085,.02,length(e*vec2(.8,1.2)));
  c+=exp(-length(e)*48.)*watch*vec3(.16,.06,.34);
  return mix(c, lit*(1.-pupil), open);
}
// Someone too tall, walking past
float figure(vec2 q){
  q.x-=walk; q.y+=.006*sin(walk*60.);
  float head=length((q-vec2(.006,.232))*vec2(1.3,1.))-.036;
  float neck=max(abs(q.x)-.012, abs(q.y-.185)-.03);
  float wide=mix(.034,.066,smoothstep(-.35,.13,q.y))*smoothstep(.178,.135,q.y+abs(q.x)*.35);
  return min(min(head,neck), max(abs(q.x)-wide, q.y-.172));
}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*res)/res.y; float aspect=res.x/res.y;
  // Its shape: a jagged slit, ragged differently on each side
  float H=mix(.012,.49,grow), W=min(.155,aspect*.25)*grow*thin*(1.+.05*beat+.12*crack)+.003;
  float mid=shift+.05*grow*(n1(p.y*5.+3.)-.5)+.02*grow*(n1(p.y*17.)-.5)+.006*sin(p.y*9.+time*.8)+crack*.012*(n1(p.y*30.+time*40.)-.5);
  float x=p.x-mid, side=x<0.?0.:40.;
  float taper=pow(clamp(1.-pow(abs(p.y)/H,2.),0.,1.),.85);
  float rag=mix(ragged(p.y,0.),ragged(p.y,40.),smoothstep(-.05,.05,x));
  float d=abs(x)-W*taper*rag-into*into*1.6*max(aspect,1.);
  d+=max(0.,abs(p.y)-H)*(1.-into);
  d=max(d,-1.);
  // Each side is only worked out where it shows: that's most of the work saved
  vec3 dark=vec3(0.), inner=vec3(0.);
  // Outside: the dark. The dust that falls in is the stars' (Active Starfield.js)
  if(d>-.003){
  float halo=exp(-max(d,0.)*mix(30.,5.5,grow)), near=exp(-max(d,0.)*26.);
  dark=texture2D(bg, p/max(1.,aspect)*.94+.5+aim*.01).rgb*(.55+halo*vec3(1.6,.9,2.6));
  if(grow>0.){
    float vein=abs(fbm(p*5.+vec2(side,time*.03))-.5);
    dark+=smoothstep(.022,.0,vein)*exp(-max(d,0.)*11.)*grow*vec3(.75,.3,1.3)*(1.+crack);
  }
  dark+=halo*vec3(.2,.05,.42)*(.8+.25*beat)+near*vec3(.45,.18,.95);
  }
  if(d<.003){
  // Inside: a void that moves, with the pages' pictures rolling up through it
  vec2 q=p-vec2(mid*(1.-into),0.)+aim*.03; vec2 w=vec2(fbm(q*3.+time*.06),fbm(q*3.-time*.05+9.));
  float neb=fbm(q*2.6+w*1.8+vec2(0.,-page*.7-time*.04));
  vec3 deep=mix(vec3(.02,.004,.05),vec3(.36,.1,.75),smoothstep(.3,.85,neb))+pow(neb,5.)*vec3(1.3,.8,1.7);
  // cells: the pictures of the stop before the middle one, the middle one, and the one after (-1 static, -2 nothing)
  float s=page-q.y/.95, k=floor(s+.5), e=s-k, o=k-floor(page+.5);
  float cell=o<-.5?cells.x:o>.5?cells.z:cells.y;
  vec2 uv=vec2((q.x+(w.x-.5)*.05)/.8+.5, .5-e*.95/.8+(w.y-.5)*.03);
  float frame=smoothstep(.5,.34,abs(e))*smoothstep(.56,.4,abs(uv.x-.5))*(1.-into);
  inner=deep;
  if(cell>=0.) inner=mix(inner,stain(cellArt(cell,vec2(uv.x,1.-uv.y)))+deep*.3,frame*.92);
  else if(cell>-1.5) inner=mix(inner,vec3(.55,.1,.2)*h2(floor(gl_FragCoord.xy/3.)+floor(time*14.))+deep*.2,frame*.55);
  // Through the rift, the picture behind the middle link
  vec2 big=q/max(1.,aspect*.75)+.5; vec3 back=deep*.42;
  if(inCell>=0.) back=mix(back,stain(cellArt(inCell,vec2(big.x,1.-big.y)))*.42+deep*.18,inPic*smoothstep(.52,.25,abs(big.x-.5))*smoothstep(.52,.3,abs(big.y-.5)));
  inner=mix(inner,back*(1.-.35*smoothstep(.2,.8,length(p))),into);
  // What's on the other side
  if(walk>-5.) inner*=1.-.9*smoothstep(.012,-.012,figure(q/mix(1.,1.5,into)));
  if(watch>.004) inner=eyes(inner,q/mix(1.,1.7,into));
  inner+=exp(d*55.)*vec3(.5,.18,.95)*(1.-into);
  inner+=crack*crack*vec3(.55,.35,.8)*exp(-abs(d)*9.);
  }
  vec3 c=mix(dark,inner,smoothstep(.003,-.003,d));
  float edge=.0035/(abs(d)+.0035); c+=edge*edge*vec3(1.1,.85,1.35)*(1.-into*.8)*(.8+.35*beat+crack)+edge*vec3(.35,.08,.75)*.55;
  // Before it opens, it's only a spark
  float spark=length(p-vec2(mid,0.)); c+=(1.-smoothstep(0.,.35,grow))*(.0012/(spark*spark+.0004)*vec3(.6,.42,.8)*(.75+.35*beat));
  c*=1.-.45*smoothstep(.45,1.1,length(p));
  gl_FragColor=vec4(c+(h2(gl_FragCoord.xy+time)-.5)*.02,1.);
}`;
  const UNIFORMS = ["res", "aim", "cells", "time", "grow", "page", "into", "shift", "thin", "inPic", "inCell", "beat", "across", "watch", "walk", "crack", "art", "bg"];
  const BACKGROUND = "/Resources/Background.webp";

  const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  const isSmall = Math.min(screen.width, screen.height) < 700;
  const SHEET_SIDE = 3;                      // Pictures to a row on the sheet: room for nine
  const CELL_PX = isSmall ? 512 : 1024;      // Sharper on a computer, lighter on a phone
  let at = null;                             // Where each uniform is, once it's ready to draw
  let sheet = null;

  // Each picture's number on the sheet. A new one is drawn onto it when a page first asks for it
  const cells = new Map();
  function cellFor(address) {
    if (!address) return -1;
    if (!cells.has(address)) {
      cells.set(address, { number: cells.size, isReady: false });
      if (at) addPicture(address);
    }
    return address;
  }
  const cellNumber = (address) => { const cell = cells.get(address); return cell?.isReady ? cell.number : -2; };

  async function loadPicture(address) {
    const picture = new Image();
    picture.src = address;
    await picture.decode();
    return picture;
  }

  // A picture's middle, as a square this many px wide. Most browsers can do it away from the page, so nothing stops
  // for it. The canvas is for the rest
  async function squareOf(address, px) {
    try {
      const whole = await createImageBitmap(await (await fetch(address)).blob());
      const side = Math.min(whole.width, whole.height);
      const square = await createImageBitmap(whole, (whole.width - side) / 2, (whole.height - side) / 2, side, side, { resizeWidth: px, resizeHeight: px, resizeQuality: "high" });
      whole.close();
      if (square.width === px) return square;
    } catch { /* (The canvas, then) */ }
    const picture = await loadPicture(address);
    const square = make("canvas");
    square.width = square.height = px;
    const side = Math.min(picture.width, picture.height);
    square.getContext("2d").drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, px, px);
    return square;
  }

  async function addPicture(address) {
    const cell = cells.get(address);
    if (cell.number >= SHEET_SIDE * SHEET_SIDE) return console.warn("No room on the rift's sheet for", address);
    try {
      const square = await squareOf(address, CELL_PX);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sheet);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, cell.number % SHEET_SIDE * CELL_PX, Math.floor(cell.number / SHEET_SIDE) * CELL_PX, gl.RGB, gl.UNSIGNED_BYTE, square);
      square.close?.();
      cell.isReady = true;
    } catch (error) {
      console.warn("Couldn't load a picture for the rift:", address, error);
    }
  }

  function newTexture(unit) {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [["MIN_FILTER", gl.LINEAR], ["MAG_FILTER", gl.LINEAR], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + name], value);
    }
    return texture;
  }

  async function startDrawing() {
    if (!gl) throw Error("no WebGL");
    // The site's background, no larger than this screen can use
    const background = squareOf(BACKGROUND, isSmall ? 1024 : 2048);
    background.catch(() => {}); // (Waited for below)
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram();
    const drawing = compile(gl.FRAGMENT_SHADER, SHADER);
    gl.attachShader(program, compile(gl.VERTEX_SHADER, "attribute vec2 a; void main(){ gl_Position=vec4(a,0,1); }"));
    gl.attachShader(program, drawing);
    gl.linkProgram(program);
    // Asking how it went stops the page until the graphics card is done, so where the browser can say when that is, it's
    // asked then
    const progress = gl.getExtension("KHR_parallel_shader_compile");
    while (progress && !gl.isContextLost() && !gl.getProgramParameter(program, progress.COMPLETION_STATUS_KHR)) await new Promise((done) => setTimeout(done, 20));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getShaderInfoLog(drawing) || gl.getProgramInfoLog(program) || "the drawing was taken away");
    gl.useProgram(program);

    // One triangle that covers the screen
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    sheet = newTexture(0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, SHEET_SIDE * CELL_PX, SHEET_SIDE * CELL_PX, 0, gl.RGB, gl.UNSIGNED_BYTE, null);

    const behind = await background;
    if (gl.isContextLost()) throw Error("the drawing was taken away");
    newTexture(1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, behind);
    behind.close?.();

    const found = {};
    for (const name of UNIFORMS) found[name] = gl.getUniformLocation(program, name);
    gl.uniform1i(found.art, 0);
    gl.uniform1i(found.bg, 1);
    gl.uniform1f(found.across, SHEET_SIDE);
    at = found;
    ROOT.classList.remove("noGl");
    cells.forEach((cell, address) => { cell.isReady = false; addPicture(address); });
  }

  function cannotDraw(error) {
    at = null;
    ROOT.classList.add("noGl");
    if (error?.message) console.warn("The rift can't be drawn here:", error.message);
  }
  // A phone can take the drawing away to save memory, and give it back
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); cannotDraw(); });
  canvas.addEventListener("webglcontextrestored", () => startDrawing().catch(cannotDraw));
  /* #endregion 7) DRAWING THE RIFT */


  /*====================================================================
   * #region 8) THE OTHER SIDE
   *==================================================================*/
  // Nobody has moved for a while and the rift is open: something passes behind the pictures, or looks back.
  // Any movement and it's gone.
  const QUIET_MS = 20000;
  const WALK_MS = 9000;
  let visitor = null;         // { isWalking, start, end }
  let nextVisit = 0;
  let wasWalking = Math.random() < .5;

  function watchForVisitor(ms) {
    if (visitor && (ms > visitor.end || lastMoved > visitor.start)) {
      visitor = null;
      nextVisit = ms + 14000 + Math.random() * 16000;
    }
    const isQuiet = ms - lastMoved > QUIET_MS && ms > nextVisit;
    if (!visitor && isQuiet && !STILL.matches && !isLeaving && (!isHome || homeAt() > -.35)) {
      wasWalking = !wasWalking;
      visitor = { isWalking: wasWalking, start: ms, end: ms + (wasWalking ? WALK_MS : 7500) };
    }
  }

  // How open the eyes are: slowly up, one blink, then shut
  function eyesOpen(ms) {
    if (!visitor || visitor.isWalking) return 0;
    const seconds = (ms - visitor.start) / 1000;
    const blink = 1 - clamp(1 - Math.abs(seconds - 4.2) / .13);
    return ease(clamp(seconds / 2.2)) * blink * clamp((7.4 - seconds) / .25);
  }

  // Where the figure is, side to side (-9 when there isn't one)
  function walkerAt(ms) {
    if (!visitor?.isWalking) return -9;
    const reach = isHome ? halfWidth() + .12 : view.width / view.height / 3 + .12;
    return (1 - 2 * (ms - visitor.start) / WALK_MS) * reach;
  }
  /* #endregion 8) THE OTHER SIDE */


  /*====================================================================
   * #region 9) EVERY FRAME
   *==================================================================*/
  let last = 0, slowness = 0, quality = 1;
  let tries = [];             // How slow it was before each of the last three softer pictures
  let slowSince = 0;          // When it was last quick enough, or made softer
  let isHeldBack = false;     // The browser is what's slow, not the drawing

  function placeStops(y, stopAt) {
    if (drawnAs === (drawnAs = "home " + y)) return;
    title.style.opacity = clamp(1 - y * 1.6);
    lines[0].style.opacity = clamp(1 - Math.abs(y - .1) * 3.2);
    lines[1].style.opacity = clamp(1.25 - Math.abs(y - .72) * 4);
    lines[2].style.opacity = clamp(1.25 - Math.abs(y - 1.2) * 4.6);

    const width = stopWidth;
    const half = halfWidth() * view.height;
    // Beside the rift, or as far over as the screen goes
    const out = Math.min(half + width * .62, view.width * .5 - width * .5 - 6);
    stops.forEach((stop, i) => {
      const { element } = stop, turned = (i - stopAt) * 1.05;
      const angle = clamp(turned, -1.7, 1.7);
      // Turned as far as it goes and out of view: placed once, on that side, and left alone
      const away = turned === angle ? "" : `${angle} ${out}`;
      if (away && stop.away === away) return;
      stop.away = away;
      const depth = Math.cos(angle);
      const side = i % 2 ? 1 : -1;
      // One that's out of view is only see-through, never hidden, so the Tab key can still reach it
      const seen = clamp(depth * 1.3 - .1) * clamp((y - .9) * 3);
      element.style.opacity = seen;
      element.style.pointerEvents = seen > .15 ? "" : "none";
      element.style.transform = `translate(${side * (out + (1 - depth) * width * .5)}px, ${Math.sin(angle) * view.height * .56}px) scale(${.45 + .55 * depth}) rotate(${side * angle * 9}deg)`;
    });
  }

  // Big in the middle, smaller and tipped away toward the edges. Returns the row in the middle
  function placeRows() {
    if (drawnAs === (drawnAs = `wheel ${seen} ${lead}`)) return middleRow;
    const middle = seen + listHeight / 2;
    let nearest = null, best = Infinity;
    for (const row of rows) {
      // (Headings have shorter rows, but turn at the same rate)
      const turning = Math.max(row.height, view.height * .2);
      const away = (row.middle - middle) / turning;
      const far = Math.abs(away);
      if (far < best) { best = far; nearest = row; }
      // (Off the screen by then, so it's hidden once and left alone)
      if (far > 3.2) {
        if (!row.isAway) row.element.style.opacity = 0;
        row.isAway = true;
        continue;
      }
      row.isAway = false;
      row.element.style.transform = `translateY(${-lead - away * far * turning * .11}px) rotateX(${clamp(-away * 24, -70, 70)}deg) scale(${clamp(1.08 - far * .3, .2, 1.08)})`;
      row.element.style.opacity = clamp(1.12 - far * .36);
    }
    return nearest;
  }

  function frame(ms) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const passed = Math.min(.1, (ms - last) / 1000);
    last = ms;
    const time = STILL.matches ? 8 : ms / 1000;
    const follow = (key, to, speed) => { now[key] += (to - now[key]) * (STILL.matches ? 1 : 1 - Math.exp(-passed * speed)); };

    if (kind !== "page") followScroll(ms, passed);
    const y = isHome ? seen / screenHeight : APPROACH;
    const stopAt = isHome ? y - APPROACH : 0;
    const grow = ease(clamp((y - .15) / 1.15));
    const n = isHome ? currentStop() : 0;
    const isNarrow = view.width < 700;
    // (On a page to read, the picture behind it is the page's own: main data-art)
    const middleOne = isHome ? stops[n] : list ? placeRows() : { art: cellFor(main.dataset.art) };
    middleRow = middleOne;
    if (isHome) placeStops(y, stopAt);
    warmStop();

    const isSealed = isHome && (!stops[n].link || stops[n].seal);
    follow("shift", riftIsOpen() ? (n % 2 ? -1 : 1) * (isNarrow ? view.width / view.height * .15 : .035) : 0, 4);
    follow("thin", riftIsOpen() && isSealed ? .4 : 1, 5);
    follow("into", isHome ? 0 : 1, 2.6);
    follow("crack", 0, 2.4);
    follow("x", aim.x, 3);
    follow("y", aim.y, 3);

    // The picture behind the wheel fades out before the next one fades in
    const wanted = isHome ? -1 : middleOne?.art ?? -1;
    if (wanted === inCell) follow("pic", wanted === -1 || cellNumber(wanted) < 0 ? 0 : 1, 3);
    else { follow("pic", 0, 7); if (now.pic < .04) inCell = wanted; }

    watchSeal(isHome && Math.abs(stopAt - n) > .3 ? null : middleOne, ms);
    watchForVisitor(ms);
    // Eyes open slowly and shut at once
    const open = eyesOpen(ms);
    now.watch = open < now.watch ? now.watch + (open - now.watch) * (1 - Math.exp(-passed * 28)) : open;

    const pulse = (time * .9) % 1;
    const beat = STILL.matches ? .3 : Math.exp(-pulse * 9) + .6 * Math.exp(-Math.abs(pulse - .22) * 16);
    if (sound) {
      const moment = sound.audio.currentTime;
      sound.volume.gain.setTargetAtTime(sound.isOn ? .03 + .1 * grow : 0, moment, .3);
      sound.low.frequency.setTargetAtTime(110 + 200 * grow + 260 * now.into + beat * 60, moment, .08);
    }
    const near = (number) => Math.round(number * 1000) / 1000;
    window.STARFIELD?.sendRift?.({ mid: near(now.shift), half: near(halfWidth() * grow * now.thin), tall: near(.012 + .478 * grow), into: near(now.into) });
    // (A very fast screen draws every other frame while nobody is doing anything)
    const isResting = ms - Math.max(movedAt, lastMoved) > 1000 && ms - drawnAt < 10;
    if (at && !isResting && !window.Room?.isCovering()) draw({ ms, passed, time, grow, stopAt, beat });
  }

  let drawnAt = 0;
  function draw({ ms, passed, time, grow, stopAt, beat }) {
    drawnAt = ms;
    // A slow device gets a softer picture, not a slower page
    slowness = slowness * .95 + passed * .05;
    if (slowness < .024) slowSince = ms;
    if (!isHeldBack && quality > .3 && ms > 3000 && ms - slowSince > 1000) {
      // Three steps that changed nothing: it's held to a slow pace (a phone saving power), so it can be sharp again
      isHeldBack = tries.length === 3 && slowness > tries[0] * .92;
      quality = isHeldBack ? 1 : quality * .85;
      tries = [...tries.slice(-2), slowness];
      slowSince = ms;
    }
    const scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(3.7e6 / (view.width * view.height))) * quality;
    const width = Math.round(view.width * scale), height = Math.round(view.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    const picture = (i) => {
      const stop = stops[i];
      if (!stop) return -2;
      return !stop.link || stop.element.classList.contains("sealed") ? -1 : cellNumber(stop.art);
    };
    gl.uniform2f(at.res, width, height);
    gl.uniform2f(at.aim, now.x, now.y);
    // (Before the first stop and after the last one there's no picture, only the void)
    const middle = Math.floor(stopAt + .5);
    gl.uniform3f(at.cells, picture(middle - 1), picture(middle), picture(middle + 1));
    gl.uniform1f(at.time, time % 1000);
    gl.uniform1f(at.grow, grow);
    gl.uniform1f(at.page, stopAt);
    gl.uniform1f(at.into, now.into);
    gl.uniform1f(at.shift, now.shift);
    gl.uniform1f(at.thin, now.thin);
    gl.uniform1f(at.inPic, now.pic);
    gl.uniform1f(at.inCell, cellNumber(inCell));
    gl.uniform1f(at.beat, beat);
    gl.uniform1f(at.watch, now.watch);
    gl.uniform1f(at.walk, walkerAt(ms));
    gl.uniform1f(at.crack, now.crack);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* #endregion 9) EVERY FRAME */


  // A page opened by itself starts on its own side of the rift
  now.into = isHome ? 0 : 1;
  setUp();
  goTo(history.state?.spot ?? firstSpot());
  readAhead();
  requestAnimationFrame(frame);
  startDrawing().catch(cannotDraw);
  window.isRiftReady = true;  // (Boot.js looks for this)
})();
