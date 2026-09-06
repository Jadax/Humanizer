/* Humanizer web engine.
 * Implements the 35 patterns from SKILL.md (Wikipedia "Signs of AI writing").
 *
 * Design:
 *  - Phase A: structural fixes (safe on any text).
 *  - Phase B: sentence-clause removals (announcements, chatbot text) first,
 *    so later word swaps cannot re-introduce them.
 *  - Phase C: verb and importance collocations, which consume big phrases
 *    before single-word rules can break their grammar.
 *  - Phase D: word-level replacements, case-preserving.
 *  - Phase E: detector-only rules that flag semantic patterns for a human.
 *
 * Returns { text, changes, stats }.
 */
(function (global) {
  "use strict";

  function esc(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function any(words) {
    return new RegExp(words.map(esc).join("|"), "gi");
  }

  var rules = [];

  function addRule(id, name, opts) {
    if (opts.pattern) {
      var re = opts.pattern;
      var rep = opts.replace;
      opts.run = function (text) {
        var m = text.match(re);
        if (!m) return null;
        return {
          text: text.replace(re, rep),
          count: m.length,
          note: opts.note || "Flagged for review",
        };
      };
    }
    rules.push({
      id: id,
      name: name,
      run: opts.run,
      note: opts.note,
      detect: !!opts.detect,
    });
  }

  // Case-aware phrase replacement. If the phrase in text starts with an
  // uppercase letter, the replacement does too ("Moreover" -> "Also").
  function replRule(id, name, pairs, note) {
    var re = any(pairs.map(function (p) { return p[0]; }));
    addRule(id, name, {
      pattern: re,
      note: note || "Auto-fixed",
      replace: function (m) {
        for (var i = 0; i < pairs.length; i++) {
          if (pairs[i][0].toLowerCase() === m.toLowerCase()) {
            var rep = pairs[i][1];
            if (/^[A-Z]/.test(m) && /^[a-z]/.test(rep)) {
              rep = rep.charAt(0).toUpperCase() + rep.slice(1);
            }
            return rep;
          }
        }
        return m;
      },
    });
  }

  // ==========================================================================
  // Phase A - structural fixes
  // ==========================================================================

  addRule(14, "Em and en dashes", {
    note: "Auto-fixed (replaced with commas)",
    pattern: /\s[—–]\s|[—–]/g,
    replace: function (m) {
      return /^\s/.test(m) ? ", " : ",";
    },
  });
  addRule(14, "Em and en dashes (double hyphens)", {
    note: "Auto-fixed",
    pattern: /\s--(?:--)?\s|\s--\s/g,
    replace: ", ",
  });

  addRule(15, "Excessive bold text", {
    note: "Auto-fixed (kept the words, dropped the emphasis)",
    pattern: /\*\*([^*]+)\*\*/g,
    replace: function (m, inner) { return inner; },
  });

  addRule(18, "Emojis and decorative symbols", {
    note: "Auto-fixed (removed)",
    pattern: /([\ud83c-\udbff][\udc00-\udfff]|[✀-➿]|[\u2600-\u27BF])/g,
    replace: " ",
  });

  addRule(19, "Curly quotation marks", {
    note: "Auto-fixed to straight quotes",
    pattern: /[\u2018\u2019\u201c\u201d]/g,
    replace: function (m) {
      return m === "\u201c" || m === "\u201d" ? '"' : "'";
    },
  });

  addRule(17, "Title case in headings", {
    note: "Auto-fixed to sentence case",
    pattern: /^(#{1,6})\s+([A-Z][^\n]+)$/gm,
    replace: function (m, hashes, heading) {
      return hashes + " " + heading.charAt(0) + heading.toLowerCase().slice(1);
    },
  });

  // ==========================================================================
  // Phase B - clause removals (announcements, chatbot text) before word swaps
  // ==========================================================================

  replRule(28, "Announcing the next point", [
    ["let's dive into", ""],
    ["let's dive in", ""],
    ["let's delve into", ""],
    ["let's explore", ""],
    ["let's break this down", ""],
    ["here's what you need to know", ""],
    ["here is what you need to know", ""],
    ["now let's look at", ""],
    ["now let's take a look at", ""],
    ["without further ado", ""],
    ["heads up", ""],
    ["quick note", ""],
    ["before i forget", ""],
    ["one thing that bit me", ""],
    ["let's unpack", ""],
    ["let's talk about", ""],
  ]);

  replRule(20, "Chatbot text left in the answer", [
    ["i hope this helps!", ""],
    ["i hope this helps.", ""],
    ["hope this helps!", ""],
    ["let me know if you'd like me to expand on any section", ""],
    ["let me know if you would like me to expand on any section", ""],
    ["let me know if you have any questions", ""],
    ["would you like me to", "i can"],
    ["want me to give examples", ""],
    ["want me to", "i can"],
    ["should i continue", ""],
    ["of course!", ""],
    ["certainly!", ""],
    ["absolutely!", ""],
    ["here is a detailed overview", ""],
    ["here's a detailed overview", ""],
  ]);

  replRule(33, "Fake-candid openings", [
    ["honestly?", ""],
    ["let's be honest,", ""],
    ["let's be honest.", ""],
    ["here's the thing", ""],
    ["here is the thing", ""],
    ["the thing is,", ""],
    ["real talk,", ""],
    ["real talk.", ""],
  ]);

  replRule(34, "Answering objections no one raised", [
    ["this isn't mainly about", ""],
    ["this is not mainly about", ""],
    ["i'm not saying", ""],
    ["i'm not arguing", ""],
    ["i am not saying", ""],
    ["i am not arguing", ""],
    ["to be clear,", ""],
    ["don't get me wrong,", ""],
    ["this is not to say", ""],
    ["some might say that", ""],
    ["you could argue,", ""],
  ]);

  // ==========================================================================
  // Phase C - verb and importance collocations
  // ==========================================================================

  replRule(8, "Verbs hiding 'is' and 'are'", [
    ["stands as a vibrant testament to", "is a strong example of"],
    ["stands as a living testament to", "is a strong example of"],
    ["serves as a vibrant testament to", "is a strong example of"],
    ["a vibrant testament to", "a strong example of"],
    ["stands as a testament to", "is proof of"],
    ["serves as a testament to", "is proof of"],
    ["testament to", "proof of"],
    ["serves as a", "is a"],
    ["serves as an", "is an"],
    ["serves as", "is"],
    ["stands as a", "is a"],
    ["stands as an", "is an"],
    ["stands as", "is"],
    ["boasts a", "has a"],
    ["boasts an", "has an"],
    ["features a", "has a"],
    ["features an", "has an"],
    ["offers a", "has a"],
    ["offers an", "has an"],
  ]);

  replRule(1, "Inflated claims about importance", [
    ["marking a pivotal moment in", "part of"],
    ["a key turning point", "an important change"],
    ["indelible mark", "lasting effect"],
    ["enduring legacy", "legacy"],
    ["rapidly evolving landscape", "rapidly changing world"],
    ["evolving landscape", "changing world"],
    ["reflects broader", "is part of"],
    ["symbolizing ongoing", "representing the"],
  ]);

  // ==========================================================================
  // Phase D - word-level replacements
  // ==========================================================================

  replRule(4, "Sales language", [
    ["breathtaking", "impressive"],
    ["nestled", "located"],
    ["in the heart of", "in"],
    ["must-visit", "popular"],
    ["must visit", "popular"],
    ["groundbreaking", "important"],
    ["unparalleled", "exceptional"],
    ["picturesque", "pretty"],
    ["stunning views", "views"],
    ["stunning", "striking"],
    ["renowned", "well known"],
    ["vibrant", "lively"],
    ["exemplifies", "shows"],
    ["exemplify", "show"],
    ["profound", "deep"],
    ["deeply rooted", "rooted"],
    ["rich history", "history"],
    ["rich cultural heritage", "cultural heritage"],
    ["the deep commitment to excellence", "a strong focus on quality"],
    ["deep commitment to excellence", "a strong focus on quality"],
    ["commitment to excellence", "emphasis on excellence"],
    ["a treasure trove", "a large collection"],
    ["hidden gem", "little-known place"],
    ["set the stage for", "led to"],
    ["sets the stage for", "leads to"],
  ]);

  replRule(7, "Overused AI words", [
    ["additionally,", "also,"],
    ["additionally", "also"],
    ["moreover,", "also,"],
    ["moreover", "also"],
    ["furthermore,", "also,"],
    ["furthermore", "also"],
    ["crucial", "major"],
    ["crucially", "importantly"],
    ["vital", "key"],
    ["pivotal", "significant"],
    ["utilize", "use"],
    ["utilizing", "using"],
    ["utilization", "use"],
    ["leverage", "use"],
    ["leveraging", "using"],
    ["elevate", "raise"],
    ["elevating", "raising"],
    ["garner", "gain"],
    ["garnering", "gaining"],
    ["fostering", "encouraging"],
    ["fosters", "encourages"],
    ["underscore", "emphasize"],
    ["underscores", "emphasizes"],
    ["underscoring", "emphasizing"],
    ["showcase", "feature"],
    ["showcases", "features"],
    ["showcasing", "featuring"],
    ["seamless", "smooth"],
    ["seamlessly", "smoothly"],
    ["intricate", "complex"],
    ["intricacies", "complications"],
    ["delve", "go into"],
    ["delves", "goes into"],
    ["delved", "went into"],
    ["delving", "going into"],
    ["tapestry", "range"],
  ]);

  replRule(23, "Filler phrases", [
    ["in order to achieve this goal", "to achieve this"],
    ["in order to", "to"],
    ["due to the fact that", "because"],
    ["owing to the fact that", "because"],
    ["at this point in time", "now"],
    ["at the present time", "now"],
    ["in the event that", "if"],
    ["has the ability to", "can"],
    ["have the ability to", "can"],
    ["is able to", "can"],
    ["are able to", "can"],
    ["it is important to note that", ""],
    ["it is worth noting that", ""],
    ["it should be noted that", ""],
    ["in a timely manner", "on time"],
    ["for the purpose of", "to"],
    ["with regard to", "about"],
    ["in regard to", "about"],
    ["on a daily basis", "daily"],
    ["on a regular basis", "regularly"],
    ["a wide range of", "a range of"],
  ]);

  replRule(5, "Vague sources", [
    ["experts believe", "some say"],
    ["experts argue", "some argue"],
    ["experts claim", "some claim"],
    ["some critics argue", "some disagree"],
    ["observers have cited", "reporters noted"],
    ["industry insiders say", "people in the field say"],
    ["several industry reports", "a few industry reports"],
    ["researchers agree", "many researchers say"],
  ]);

  replRule(6, "Formulaic challenges and outlook", [
    ["despite these challenges", "even so"],
    ["despite this challenge", "even so"],
    ["future outlook", "outlook"],
    ["faces several challenges", "faces challenges"],
    ["continues to thrive", "is growing"],
  ]);

  replRule(13, "Passive voice and missing subjects", [
    ["it can be seen that", "shows that"],
    ["it was found that", "we found that"],
    ["it should be noted", "note"],
    ["it is understood that", "we understand that"],
    ["no configuration file needed", "you do not need a configuration file"],
    ["the results are preserved automatically", "the system preserves the results automatically"],
  ]);

  replRule(21, "Knowledge-limit disclaimers and guesses", [
    ["as of my last knowledge update", "recently"],
    ["as of my last training update", "recently"],
    ["up to my last training update", "recently"],
    ["based on available information", "from what is known"],
    ["it is believed that he", "he may have"],
    ["it is believed that she", "she may have"],
    ["it is believed that", ""],
  ]);

  replRule(22, "Overly agreeable tone", [
    ["great question!", ""],
    ["excellent question!", ""],
    ["that's a great question", ""],
    ["that is a great question", ""],
    ["that's an excellent question", ""],
    ["you're absolutely right", "correct"],
    ["you are absolutely right", "correct"],
    ["that's an excellent point", "that point is worth noting"],
    ["i completely agree", "i agree"],
    ["good point!", ""],
  ]);

  replRule(24, "Too many qualifiers", [
    ["could potentially possibly", "may"],
    ["could potentially", "could"],
    ["might arguably", "might"],
    ["possibly might", "might"],
    ["potentially possible", "possible"],
    ["it is also possible that", "it may be that"],
    ["in some cases it may", "sometimes it may"],
    ["it may possibly be", "it may be"],
  ]);

  replRule(25, "Generic positive endings", [
    ["the future looks bright for the", ""],
    ["the future looks bright", ""],
    ["exciting times lie ahead", ""],
    ["the journey toward excellence", ""],
    ["a major step in the right direction", "a step forward"],
    ["endless possibilities", "many options"],
    ["represents a major milestone", "is a milestone"],
  ]);

  addRule(26, "Over-hyphenated word pairs", {
    note: "Auto-fixed (predicate position)",
    pattern:
      /\b(is|are|was|were|remain|remains|feel|feels|looks|look|seems|seem|becomes?)\s+(high-quality|data-driven|real-time|client-facing|cross-functional|well-known|long-term|third-party|end-to-end|decision-making)\b/g,
    replace: function (m, verb, word) {
      return verb + " " + word.split("-").join(" ");
    },
  });

  replRule(27, "Pretending to reveal a deeper truth", [
    ["the real question is", "the question is"],
    ["at its core,", ""],
    ["at its core", ""],
    ["in reality", "in practice"],
    ["what really matters", "what matters"],
    ["the deeper issue", "the issue"],
    ["the heart of the matter", "the key point"],
    ["fundamentally,", "basically,"],
    ["fundamentally", "basically"],
    ["the bottom line is", "the key point is"],
  ]);

  replRule(32, "Formulaic sayings", [
    ["becomes a trap", "can be harmful"],
    ["become a trap", "can be harmful"],
    ["is not a tool but a mirror", "reflects"],
    ["the language of trust", "a sign of trust"],
    ["is the language of", "communicates"],
    ["the currency of", "is central to"],
    ["the architecture of", "the structure of"],
  ]);

  replRule(35, "Rejecting fake alternatives", [
    ["some would suggest that", ""],
    ["some would suggest", ""],
    ["you might think that", ""],
    ["you might think", ""],
    ["a common misconception is", ""],
  ]);
  addRule(35, "Rejecting fake alternatives (full clause)", {
    note: "Auto-fixed (the rejected option was removed)",
    pattern: /\b(?:a tempting option would be to|a tempting approach would be to|an obvious approach would be to|one might be tempted to|it would be easy to just)\b[^.\n]*\.?/gi,
    replace: "",
  });

  // ==========================================================================
  // Phase E - detector-only rules (flag for a human pass)
  // ==========================================================================

  addRule(9, "Not X but Y constructions", {
    note: "Flagged for review",
    detect: true,
    pattern: /\bnot\s+(?:just|merely|only)\b[^.\n]*?\b(?:but\s+(?:rather|instead)?|it'?s\s+)\b/gi,
  });

  addRule(10, "Forced groups of three", {
    note: "Flagged for review: check whether the third item adds anything",
    detect: true,
    pattern: any([
      "inspiration, and",
      "innovation, and",
      "excellence, and",
      "collaboration, and",
      "transformation, and",
      "efficiency, and",
      "growth, and",
      "opportunity, and",
      "value, and",
      "vision, and",
    ]),
  });

  addRule(2, "Name-dropping to prove importance", {
    note: "Flagged for review: keep only useful, sourced context",
    detect: true,
    pattern: /(?:cited in|featured in|appeared in|mentioned in|covered by|interviewed by)[^.\n]{0,160}(?:The New York Times|BBC|Reuters|Forbes|CNBC|CNN|The Guardian|Financial Times|TechCrunch|Wired|Bloomberg|TIME)/gi,
  });

  addRule(3, "Shallow '-ing' analysis clauses", {
    note: "Flagged for review: keep only what the source supports",
    detect: true,
    pattern: /,\s+(highlighting|underscoring|emphasizing|symbolizing|reflecting|showcasing|contributing to|fostering)\s+[^.\n]{1,140}/gi,
  });

  addRule(12, "False 'from X to Y' ranges", {
    note: "Flagged for review",
    detect: true,
    pattern: /from\s+[a-z0-9][^.\n]{0,60}\s+to\s+(?:\w+, )?(?:the )?(?:vast|grand|intricate|enigmatic|complex|ever-evolving)[^.\n]{0,80}/gi,
  });

  addRule(16, "Lists with bold mini-headings", {
    note: "Flagged for review: convert to prose when the list adds no value",
    detect: true,
    pattern: /(?:^|\n)(?:[-*+]|\d+\.)\s*\*\*[^*]+\*\*:\s*[^\n]+/g,
  });

  addRule(29, "Heading repeated below itself", {
    note: "Flagged for review",
    detect: true,
    pattern: /\n(#{1,6})\s+([^\n]+)\n\s*\n?\s*([^\n]{1,60}?)\s*\2\b/gi,
  });

  addRule(30, "Writing about the previous version", {
    note: "Flagged for review",
    detect: true,
    pattern: /\b(was added to replace|previously it used|in the old version|in previous versions|the previous approach was|to fix the previous)\b/gi,
  });

  addRule(31, "Forced dramatic fragments", {
    note: "Flagged for review",
    detect: true,
    pattern: /(?:^|[.!?]\s+)(No [A-Z][^.!?]{2,28}\.|Not [A-Z][^.!?]{2,28}\.|Every [A-Z][^.!?]{2,28}\.)/g,
  });

  addRule(6, "Formulaic outlook headings", {
    note: "Flagged for review",
    detect: true,
    pattern: /#{1,6}\s*(Challenges and Legacy|Future Outlook|Challenges Ahead|Looking Ahead|The Road Ahead|Key Takeaways)\s*$/gim,
  });

  addRule(13, "Missing-subject phrases", {
    note: "Flagged for review: name the actor",
    detect: true,
    pattern: /\b(No setup required|No configuration needed|No installation required|No experience needed|No prior knowledge required)\b/gi,
  });

  addRule(13, "Passive voice candidates", {
    note: "Flagged for review: prefer active voice",
    detect: true,
    pattern: /\b(was|were|is|are)\s+(\w+ed)\b(?!\s+by\b)/gi,
  });

  addRule(21, "Speculative gap-filling", {
    note: "Flagged for review: do not present a guess as a fact",
    detect: true,
    pattern: /\b(?:is|are)\s+not\s+publicly\s+available[^.\n]{0,80}\b(suggesting|indicating|likely|probably)\b/gi,
  });

  addRule(11, "Repeated sentence openings", {
    note: "Flagged for review",
    detect: true,
    run: function (text) {
      var sentences = text.split(/(?<=[.!?])\s+|\n+/);
      var counts = {};
      sentences.forEach(function (s) {
        var m = s.match(/^(It|She|He|They|This|That|The system|The platform|The tool|There)\b/i);
        if (m && s.trim().length > 3) {
          var key = m[1].toLowerCase();
          counts[key] = (counts[key] || 0) + 1;
        }
      });
      var found = 0;
      Object.keys(counts).forEach(function (k) {
        if (counts[k] >= 3) found += counts[k] - 2;
      });
      if (!found) return null;
      return {
        text: text,
        count: found,
        note: "Flagged for review: the same opener repeats in " + found + " places",
      };
    },
  });

  // ==========================================================================
  // Cleanup pass
  // ==========================================================================

  function cleanup(text) {
    return text
      .replace(/[ \t]+/g, " ")
      .replace(/\.{3,}/g, "\u2026")
      .replace(/\s+([,;:!?])/g, "$1")
      .replace(/ ,/g, ",")
      .replace(/ \./g, ".")
      .replace(/\.\s*[!?]+/g, ".")
      .replace(/\u2026\s*[.!?]+/g, "\u2026")
      .replace(/[.!?]+[)]?[.,;:]+/g, ".")
      .replace(/\b(?:and|but|or|so)\s*([.!?]|$)/gi, "$1")
      .replace(/([.!?])\s*\./g, "$1")
      .replace(/^[\s.!?,;:\-\u2022]+/gm, "")
      .replace(/^\s*$/gm, "")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")")
      .replace(/\s+\n/g, "\n")
      .replace(/^[ \t]+/gm, "")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/(^|[.!?]\s+)([a-z])/g, function (m, p, c) {
        return p + c.toUpperCase();
      })
      .replace(/\s+([.,;:!?])/g, "$1");
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  function humanize(text, opts) {
    opts = opts || {};
    var original = text;
    var current = text;
    var changes = [];
    var seen = {};

    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      var res = rule.run(rule.detect ? original : current);
      if (res && res.count > 0) {
        var key = rule.id + "|" + rule.name;
        if (seen[key]) continue;
        seen[key] = true;
        if (!rule.detect && res.text !== current) current = res.text;
        changes.push({
          id: rule.id,
          name: rule.name,
          count: res.count,
          note: res.note,
          mechanical: !rule.detect && /auto-fixed/i.test(res.note),
        });
      }
    }

    var cleaned = cleanup(current);
    if (cleaned !== current) {
      current = cleaned;
      changes.push({
        id: 0,
        name: "Formatting cleanup",
        count: 1,
        note: "Auto-fixed (spacing and punctuation)",
        mechanical: true,
      });
    }

    changes.sort(function (a, b) {
      return a.id - b.id;
    });
    var total = changes
      .filter(function (c) { return c.mechanical; })
      .reduce(function (s, c) { return s + c.count; }, 0);

    return {
      text: current,
      changes: changes,
      stats: { totalFixes: total, patterns: changes.length },
    };
  }

  // Pattern catalog for the UI grid: [id, name, before, after, mechanical]
  var CATALOG = [
    [1,  "Inflated claims about importance", "marking a pivotal moment in", "part of / an important moment", true],
    [2,  "Name-dropping to prove importance", "cited in NYT, BBC, FT and The Hindu", "Keep only useful, sourced context", false],
    [3,  "Shallow '-ing' analysis", "focus, symbolizing, reflecting", "Keep only what the source supports", false],
    [4,  "Sales language", "nestled within the breathtaking region", "located in the region", true],
    [5,  "Vague sources", "Experts believe it plays a crucial role", "Name a real source or drop the claim", true],
    [6,  "Formulaic challenges and outlook", "Despite challenges, continues to thrive", "Keep facts, drop the sales pitch", false],
    [7,  "Overused AI words", "additionally, showcase, seamless", "also, feature, smooth", true],
    [8,  "Verbs hiding 'is' and 'are'", "serves as / boasts / features", "is / has", true],
    [9,  "Not X but Y", "It's not just a song, it's a statement", "State the point directly", false],
    [10, "Forced groups of three", "innovation, inspiration, and insights", "Use as many items as needed", false],
    [11, "Repeated sentence openings", "She noted - She noted - She filed", "Vary the openings or merge", false],
    [12, "False 'from X to Y' ranges", "from the Big Bang to dark matter", "List the topics directly", false],
    [13, "Passive voice and missing subjects", "No configuration file needed", "Name the actor", false],
    [14, "Em and en dashes", "institutions-not the people-yet this", "Cut them, use commas", true],
    [15, "Too much bold text", "**OKRs**, **KPIs**, **BMC**", "Plain text", true],
    [16, "Lists with bold mini-headings", "**Performance:** Performance improved", "Prose when a list adds nothing", false],
    [17, "Title case in headings", "Strategic Negotiations And Partnerships", "Sentence case", true],
    [18, "Emojis", "🚀 Launch Phase", "None in prose", true],
    [19, "Curly quotation marks", "said \u201cthe project\u201d", "said \u0022the project\u0022", true],
    [20, "Chatbot text left in the answer", "I hope this helps! Let me know...", "Cut it", true],
    [21, "Knowledge-limit disclaimers and guesses", "While specific details are limited...", "State what is known or stop", false],
    [22, "Overly agreeable tone", "Great question! You're absolutely right!", "Answer directly", true],
    [23, "Filler phrases", "in order to / due to the fact that", "to / because", true],
    [24, "Too many qualifiers", "could potentially possibly", "may", true],
    [25, "Generic positive endings", "The future looks bright", "End on the last fact", false],
    [26, "Over-hyphenated pairs", "the report is high-quality", "the report is high quality", true],
    [27, "Fake deeper truths", "At its core, what matters is...", "Say it plainly", true],
    [28, "Announcing the next point", "Let's dive into how caching works", "Just start", true],
    [29, "Heading repeated below itself", "## Performance" + "\n\n" + "Speed matters.", "Let the heading carry it", false],
    [30, "Writing about the old version", "This function was added to replace...", "Describe what it does now", false],
    [31, "Forced dramatic fragments", "No prior. No nostalgia. No rules.", "Natural sentence lengths", false],
    [32, "Formulaic sayings", "Symmetry is the language of trust", "State the specific claim", true],
    [33, "Fake-candid openings", "Honestly? It depends...", "Answer directly", true],
    [34, "Answering objections no one raised", "This isn't mainly about prompt length...", "Drop the unsupported defense", true],
    [35, "Rejecting fake alternatives", "A tempting option would be to..., but", "Drop the fake option", true],
  ];

  global.Humanizer = {
    humanize: humanize,
    catalog: CATALOG.map(function (c) {
      return { id: c[0], name: c[1], before: c[2], after: c[3], mechanical: c[4] };
    }),
  };
})(typeof window !== "undefined" ? window : this);