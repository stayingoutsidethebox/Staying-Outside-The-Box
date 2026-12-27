(function boot(){
  "use strict";

  /* ===============================
   * 0) SITE VERSION (bump per deploy)
   * =============================== */
  const SITE_VERSION = "12.27.2026.A";
  window.SITE_VERSION = SITE_VERSION;

  /* ===============================
   * 0.5) HTML CACHE BUSTER
   * =============================== */
  // A browser that blocks storage can't remember the version, so it's treated as up to date.
  // Otherwise it would reload forever.
  function isNewVersion(){
    try {
      if (localStorage.getItem("LOCAL_SITE_VERSION") === SITE_VERSION) return false;
      // 1. Update local storage so we don't get stuck in an infinite reload loop
      localStorage.setItem("LOCAL_SITE_VERSION", SITE_VERSION);
      return localStorage.getItem("LOCAL_SITE_VERSION") === SITE_VERSION;
    } catch {
      return false;
    }
  }

  if (isNewVersion()) {
    // 2. Force the browser to fetch a fresh HTML file by appending the version to the URL
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.set('v', SITE_VERSION);
    
    // 3. Replace the current URL and stop executing the rest of this script
    window.location.replace(currentUrl.toString());
    return; 
  }

  function v(url){
    const joiner = url.includes("?") ? "&" : "?";
    return `${url}${joiner}v=${encodeURIComponent(SITE_VERSION)}`;
  }
  window.versionedUrl = v; // The starfield asks for its own files (Starfield Setup.js)

  /* ===============================
   *  1) PAGE DETECTION
   * =============================== */
  // The rift pages (the homepage and the menu pages) say so on their <html>, and so does the 404 page:
  // its own address is whatever was typed, so the address can't tell.
  const html = document.documentElement;
  const IS_RIFT = !!html.dataset.rift;
  const IS_NOT_FOUND = html.dataset.page === "notfound";

  /* ===============================
   *  2) CSP-safe GA init (no inline)
   * =============================== */
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function(){ window.dataLayer.push(arguments); };

  const ga = document.createElement("script");
  ga.async = true;
  ga.src = "https://www.googletagmanager.com/gtag/js?id=G-LXE5T2K4ZT";
  document.head.appendChild(ga);

  window.gtag("js", new Date());
  window.gtag("config", "G-LXE5T2K4ZT");

  /* ===============================
   *  3) CSS mode flip
   * =============================== */
  html.classList.remove("noJs");
  if (!IS_RIFT) html.classList.add("otherJs");

  /* ===============================
   *  4) Inject versioned CSS
   * =============================== */
  document.write(`<link id="pageStyles" rel="stylesheet" href="${v(IS_RIFT ? "/rift.css" : "/stylesheet.css")}">`);

  /* ===============================
   *  5) Append page scripts at END
   * =============================== */
  // Starfield Setup starts Active Starfield itself, away from the page
  const PAGE_SCRIPTS = [
    "/Javascript/Starfield Setup.js",
    IS_RIFT ? "/Javascript/Rift.js" : "/Javascript/Layout.js",
    "/Javascript/Keyboard Starfield.js"
  ];
  if (IS_NOT_FOUND) PAGE_SCRIPTS.push("/Javascript/Debug.js", "/Javascript/Death.js");
  if (html.dataset.page === "chapter") PAGE_SCRIPTS.push("/Javascript/Room.js");

  function appendScript(src){
    const s = document.createElement("script");
    s.src = v(src);
    s.async = false; // preserve order
    document.body.appendChild(s);
  }

  // The scripts measure the page, so they wait for its styles. Firefox can get here before they're in.
  // Styles that fail to load don't hold the scripts back.
  function loadPageScripts(){
    const styles = document.getElementById("pageStyles");
    const start = () => PAGE_SCRIPTS.forEach(appendScript);
    if (!styles || styles.sheet) {
      start();
    } else {
      styles.addEventListener("load", start, { once: true });
      styles.addEventListener("error", start, { once: true });
    }
  }
  
    /* ===============================
   *  6) Add version badge
   * =============================== */

  const badgeHTML = `<div id="versionBadge">v${SITE_VERSION}</div>`;

  function addVersionBadge(){
    if (document.getElementById("versionBadge")) return; // prevent duplicates
    document.body.insertAdjacentHTML("beforeend", badgeHTML);
  }

    /* ===============================
   *  7) Init
   * =============================== */
  
  function onDOMReady(fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fn, { once: true });
    } else {
      fn();
    }
  }
  
  onDOMReady(() => {
    // The rift pages scroll on their own. The rest hold still until they've slid in (Layout.js)
    const CONTAINER = document.getElementById("transitionContainer");
    if (CONTAINER) {
      html.style.overflowY = "hidden";
      document.body.style.overflowY = "hidden";
      CONTAINER.style.overflowY = "visible";
    }
    loadPageScripts();
    addVersionBadge();
  });
})();