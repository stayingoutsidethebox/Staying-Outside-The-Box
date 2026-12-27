// Room: a chapter's background follows the story. Each scene's heading says where it happens (data-room), and the
// room behind the words fades to that place as the scene is read. What each room looks like is in stylesheet.css,
// section 13.
(function room() {
  "use strict";
  const headings = [...document.querySelectorAll("h3[data-room]")];
  if (!headings.length) return;
  const START = "void";       // Before the first scene, and wherever there's nothing

  const rooms = document.createElement("div");
  rooms.id = "rooms";
  rooms.setAttribute("aria-hidden", "true");
  const layers = new Map();
  for (const name of new Set([START, ...headings.map((heading) => heading.dataset.room)])) {
    const layer = document.createElement("div");
    layer.className = `room ${name}`;
    layers.set(name, layer);
    rooms.append(layer);
  }
  document.body.prepend(rooms);
  document.documentElement.classList.add("hasRooms");

  // The scene being read is the last one whose heading has passed the middle of the screen
  let shown = "";
  function follow() {
    let name = START;
    for (const heading of headings) {
      if (!heading.offsetParent) continue; // (Its part is folded away)
      if (heading.getBoundingClientRect().top > innerHeight * .55) break;
      name = heading.dataset.room;
    }
    if (name === shown) return;
    layers.get(shown)?.classList.remove("on");
    layers.get(name).classList.add("on");
    shown = name;
  }

  let isWaiting = false;
  function followSoon() {
    if (isWaiting) return;
    isWaiting = true;
    requestAnimationFrame(() => { isWaiting = false; follow(); });
  }
  addEventListener("scroll", followSoon, { passive: true });
  addEventListener("resize", followSoon);
  // Folding a part away moves everything under it
  if (typeof ResizeObserver === "function") new ResizeObserver(followSoon).observe(document.querySelector("main"));
  follow();
})();
