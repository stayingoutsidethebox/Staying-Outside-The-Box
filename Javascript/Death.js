// Death: getting lost is dying. The 404 page goes black, counts it, and wakes you at the spark on the homepage.
// Staying shows the ordinary 404 page underneath, with its star controls.
(function death() {
  "use strict";
  const page = document.querySelector("main");
  if (!page) return;
  const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const WAKE_AFTER_MS = 9000;

  // The count is kept in this browser only. When storage is blocked there's just no number
  let deaths = 0;
  try {
    deaths = (parseInt(localStorage.getItem("deaths"), 10) || 0) + 1;
    localStorage.setItem("deaths", String(deaths));
  } catch { deaths = 0; }

  const make = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text) element.textContent = text;
    return element;
  };
  const dark = make("section");
  dark.id = "death";
  dark.setAttribute("aria-label", "404 Page Not Found");
  const words = make("p", "deathWords", "You died.");
  const count = make("p", "deathCount", deaths ? `Deaths: ${deaths}` : "");
  const wake = make("a", "deathWake");
  wake.href = "/";
  wake.append(make("span", "deathSpark"), make("span", "", "Wake up"));
  const stay = make("button", "tool deathStay", "Stay");
  stay.type = "button";
  dark.append(words, count, wake, stay);
  document.body.append(dark);
  // Nothing under the dark can be reached until it's gone
  const under = [...document.body.children].filter((element) => element !== dark);
  under.forEach((element) => { element.inert = true; });

  // It wakes by itself, unless somebody touches anything first: then it waits for them
  let waking = 0;
  const letThemChoose = () => clearTimeout(waking);
  function wakeUp(event) {
    event?.preventDefault();
    letThemChoose();
    dark.classList.add("waking");
    // Once the spark has come close. The time limit is only for an animation that never ends
    Promise.race([
      Promise.allSettled((dark.querySelector(".deathSpark").getAnimations?.() || []).map((animation) => animation.finished)),
      new Promise((done) => setTimeout(done, 1500))
    ]).then(() => { location.href = "/"; });
  }
  if (!STILL) waking = setTimeout(wakeUp, WAKE_AFTER_MS);
  for (const sign of ["pointerdown", "keydown", "wheel", "touchstart"]) {
    addEventListener(sign, letThemChoose, { passive: true });
  }
  wake.addEventListener("click", (event) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey) wakeUp(event);
  });
  stay.addEventListener("click", () => {
    letThemChoose();
    under.forEach((element) => { element.inert = false; });
    dark.remove();
    page.querySelector("a")?.focus({ preventScroll: true });
  });

  // Coming back to this page with the browser's Back shows it as it was, not half awake
  addEventListener("pageshow", (event) => { if (event.persisted) dark.classList.remove("waking"); });
})();
