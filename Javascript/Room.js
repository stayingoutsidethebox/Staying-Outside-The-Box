// Room: a chapter's background follows the story. Each scene's heading says where it happens (data-room), and the
// room behind the words fades to that place as the scene is read. What each room looks like is in rift.css, section 6.
// Rift.js calls enter and leave as pages come and go.
window.Room = (function () {
  "use strict";
  const NOWHERE = "void";     // Before the first scene, and wherever there's nothing: the inside of the rift shows
  const COVERS_AFTER_MS = 2600; // A room's fade in rift.css, and a little more

  let headings = [];
  let rooms = null;
  let shown = NOWHERE;
  let shownSince = 0;
  let isWaiting = false;
  let sizes = null;

  function enter(main) {
    leave();
    headings = [...main.querySelectorAll("[data-room]")];
    if (!headings.length) return;
    rooms = document.createElement("div");
    rooms.id = "rooms";
    rooms.setAttribute("aria-hidden", "true");
    for (const name of new Set(headings.map((heading) => heading.dataset.room))) {
      if (name === NOWHERE) continue;
      const layer = document.createElement("div");
      layer.className = `room ${name}`;
      rooms.append(layer);
    }
    document.getElementById("constellations").before(rooms);
    addEventListener("scroll", followSoon, { passive: true });
    addEventListener("resize", followSoon);
    // Folding a part away moves everything under it
    if (typeof ResizeObserver === "function") {
      sizes = new ResizeObserver(followSoon);
      sizes.observe(main);
    }
    follow();
  }

  function leave() {
    if (!rooms) return;
    removeEventListener("scroll", followSoon);
    removeEventListener("resize", followSoon);
    sizes?.disconnect();
    const old = rooms;
    old.addEventListener("animationend", (event) => { if (event.target === old && !event.pseudoElement) old.remove(); });
    old.classList.add("gone");
    rooms = sizes = null;
    headings = [];
    shown = NOWHERE;
  }

  // The scene being read is the last one whose heading has passed the middle of the screen
  function follow() {
    if (!rooms) return;
    let name = NOWHERE;
    for (const heading of headings) {
      if (!heading.offsetParent) continue; // (Its part is folded away)
      if (heading.getBoundingClientRect().top > innerHeight * .55) break;
      name = heading.dataset.room;
    }
    if (name === shown) return;
    rooms.querySelector(".on")?.classList.remove("on");
    rooms.querySelector("." + name)?.classList.add("on");
    shown = name;
    shownSince = performance.now();
  }

  function followSoon() {
    if (isWaiting) return;
    isWaiting = true;
    requestAnimationFrame(() => { isWaiting = false; follow(); });
  }

  // True once a room hides the rift completely, so nothing behind it has to be drawn
  const isCovering = () => !!rooms && shown !== NOWHERE && performance.now() - shownSince > COVERS_AFTER_MS;

  return { enter, leave, isCovering };
})();
