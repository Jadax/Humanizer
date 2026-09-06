/* Humanizer pattern sync.
 * Fetches SKILL.md from the same site and reads the skill version plus the
 * numbered pattern headings and their "Words to watch" lists, so the pattern
 * grid always matches the skill's rules. If SKILL.md can't be fetched (for
 * example when the page is opened from disk), the app uses the built-in catalog.
 */
(function (global) {
  "use strict";

  function extVersion(md) {
    var m = md.match(/metadata:[\s\S]*?version:\s*"?([\w.]+)"?/);
    return m ? m[1] : null;
  }

  function extractPatterns(md) {
    var patterns = [];
    var re = /^###\s+(\d+)\.\s+(.+)$/gm;
    var m;
    while ((m = re.exec(md)) !== null) {
      var id = parseInt(m[1], 10);
      var title = m[2].trim();
      var watch = "";
      var rest = md.slice(re.lastIndex);
      var wm = rest.match(/^\s*\*\*Words to watch:\*\*\s*(.*)$/m);
      if (wm) {
        watch = wm[1].trim();
      }
      patterns.push({ id: id, title: title, watch: watch });
    }
    patterns.sort(function (a, b) { return a.id - b.id; });
    return patterns;
  }

  var synced = null;

  function load(onDone) {
    fetch("SKILL.md", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) {
          throw new Error("HTTP " + r.status);
        }
        return r.text();
      })
      .then(function (md) {
        synced = {
          version: extVersion(md) || "unknown",
          patterns: extractPatterns(md),
        };
        if (onDone) onDone(synced);
      })
      .catch(function () {
        synced = null;
        if (onDone) onDone(null);
      });
  }

  global.HumanizerSync = {
    load: load,
    get: function () { return synced; },
  };
})(window);