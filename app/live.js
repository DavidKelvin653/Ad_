// Player for a film page that has not been rendered: shows any moment on request. The editor calls window.film.seek(t).
window.__timelines = {};
window.film = {
  ready: new Promise((ok, no) => addEventListener("load", async () => {
    try { await Promise.all([document.fonts.ready, ...Object.values(window.__hf?.buildReady || {})]); ok(); } catch (e) { no(e); }
  })),
  seek(t) {
    for (const s of document.querySelectorAll("section[data-start]")) {
      const from = Number(s.dataset.start), on = t >= from - 1e-4 && t < from + Number(s.dataset.duration) - 1e-4;
      s.style.visibility = on ? "visible" : "hidden";
    }
    for (const v of document.querySelectorAll("video[data-start]")) {
      const from = Number(v.dataset.start), on = t >= from - 1e-4 && t < from + Number(v.dataset.duration) - 1e-4, at = Number(v.dataset.mediaStart) + Math.max(0, t - from) * Number(v.dataset.playbackRate);
      v.style.visibility = on ? "visible" : "hidden"; if (on && Math.abs(v.currentTime - at) > 0.02) v.currentTime = at;
    }
    for (const c of document.querySelectorAll(".clip.caption")) { const from = Number(c.dataset.start); c.style.visibility = t >= from && t < from + Number(c.dataset.duration) ? "visible" : "hidden"; }
    window.__timelines.main.time(t);
    dispatchEvent(new CustomEvent("hf-seek", { detail: { time: t } }));
  },
};
