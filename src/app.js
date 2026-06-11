const root = document.getElementById("app");

async function boot() {
  const isAdmin = window.location.hash.replace(/^#/, "") === "admin";
  try {
    if (isAdmin) {
      const { startAdmin } = await import("./admin.js");
      startAdmin(root);
    } else {
      const { startPlayer } = await import("./player.js");
      startPlayer(root);
    }
  } catch (err) {
    root.innerHTML = `<div class="card"><h2>Couldn't start</h2>
      <p class="muted">${err.message}</p>
      <p class="muted">If this mentions Firebase config, fill in
      <code>src/firebase-config.js</code> (see README).</p></div>`;
    console.error(err);
  }
}

window.addEventListener("hashchange", () => window.location.reload());
boot();
