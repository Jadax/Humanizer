/* Humanizer file text extraction.
 * Reads Word (.docx) and OpenDocument (.odt) files in the browser by
 * unzipping their package and pulling the text out of the main XML part.
 * Works without any external library.
 */
(function (global) {
  "use strict";

  var WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var ODT_NS = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";

  function utf8(u8) {
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8").decode(u8);
    }
    var out = "";
    for (var i = 0; i < u8.length; i++) {
      out += String.fromCharCode(u8[i]);
    }
    return decodeURIComponent(escape(out));
  }

  function findEOCD(buf) {
    var dv = new DataView(buf);
    var len = buf.byteLength;
    var min = Math.max(0, len - 0x20000);
    for (var i = len - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        return {
          count: dv.getUint16(i + 10, true),
          size: dv.getUint32(i + 12, true),
          offset: dv.getUint32(i + 16, true),
        };
      }
    }
    return null;
  }

  function listEntries(buf, eocd) {
    var dv = new DataView(buf);
    var entries = {};
    var pos = eocd.offset;
    var end = eocd.offset + eocd.size;
    var found = 0;
    var guard = 0;
    while (pos + 46 <= end && found < eocd.count && guard++ < 100000) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      var nameLen = dv.getUint16(pos + 28, true);
      var extraLen = dv.getUint16(pos + 30, true);
      var commentLen = dv.getUint16(pos + 32, true);
      var localOffset = dv.getUint32(pos + 42, true);
      var name = utf8(new Uint8Array(buf, pos + 46, nameLen));
      entries[name] = {
        method: dv.getUint16(pos + 10, true),
        compSize: dv.getUint32(pos + 20, true),
        uncompSize: dv.getUint32(pos + 24, true),
        localOffset: localOffset,
      };
      pos += 46 + nameLen + extraLen + commentLen;
      found++;
    }
    return entries;
  }

  function entryData(buf, entry) {
    var dv = new DataView(buf);
    var pos = entry.localOffset;
    if (dv.getUint32(pos, true) !== 0x04034b50) {
      throw new Error("Broken zip entry");
    }
    var nameLen = dv.getUint16(pos + 26, true);
    var extraLen = dv.getUint16(pos + 28, true);
    return new Uint8Array(buf, pos + 30 + nameLen + extraLen, entry.compSize);
  }

  function inflateRaw(u8) {
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(
        new Error("This browser cannot open compressed Word files. Use Chrome, Edge, Firefox, or Safari.")
      );
    }
    var ds = new DecompressionStream("deflate-raw");
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) {
      return new Uint8Array(ab);
    });
  }

  function getEntry(buf, wanted) {
    var eocd = findEOCD(buf);
    if (!eocd) {
      return Promise.reject(new Error("The file is not a .docx or .odt package"));
    }
    var entries = listEntries(buf, eocd);
    var entry = entries[wanted];
    if (!entry) {
      return Promise.reject(new Error("The package has no " + wanted));
    }
    var data = entryData(buf, entry);
    if (entry.method === 0) {
      return Promise.resolve(data);
    }
    if (entry.method === 8) {
      return inflateRaw(data);
    }
    return Promise.reject(new Error("Unsupported zip compression in the file"));
  }

  function xmlFromBytes(u8) {
    return new DOMParser().parseFromString(utf8(u8), "application/xml");
  }

  // Walk a paragraph and collect its text: "t" tags, tabs, breaks.
  function subText(el, ns) {
    var out = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3) {
        out.push(n.data);
        continue;
      }
      if (n.nodeType !== 1) continue;
      var ln = n.localName;
      if (n.namespaceURI === ns && ln === "t") {
        out.push(n.textContent);
      } else if (n.namespaceURI === ns && ln === "tab") {
        out.push("\t");
      } else if (ns === ODT_NS && n.namespaceURI === ns && ln === "s") {
        var times = parseInt(n.getAttribute("c"), 10) || 1;
        for (var s = 0; s < times; s++) out.push(" ");
      } else if (n.namespaceURI === ns && (ln === "br" || ln === "cr" || ln === "line-break")) {
        out.push("\n");
      } else {
        out.push(subText(n, ns));
      }
    }
    return out.join("");
  }

  function tidy(text) {
    return text
      .split("\n")
      .map(function (line) { return line.replace(/[ \t]+$/, ""); })
      .join("\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\n+/, "");
  }

  function docxText(xmlDoc) {
    var ps = xmlDoc.getElementsByTagNameNS(WORD_NS, "p");
    var paras = [];
    for (var i = 0; i < ps.length; i++) {
      paras.push(subText(ps[i], WORD_NS));
    }
    return tidy(paras.join("\n\n"));
  }

  function odtText(xmlDoc) {
    var ps = xmlDoc.getElementsByTagNameNS(ODT_NS, "p");
    var paras = [];
    for (var i = 0; i < ps.length; i++) {
      paras.push(subText(ps[i], ODT_NS).trim());
    }
    return tidy(paras.filter(Boolean).join("\n\n"));
  }

  function textFromDocx(blob) {
    return blob
      .arrayBuffer()
      .then(function (buf) { return getEntry(buf, "word/document.xml"); })
      .then(function (u8) { return docxText(xmlFromBytes(u8)); });
  }

  function textFromOdt(blob) {
    return blob
      .arrayBuffer()
      .then(function (buf) { return getEntry(buf, "content.xml"); })
      .then(function (u8) { return odtText(xmlFromBytes(u8)); });
  }

  global.HumanizerFile = {
    textFromDocx: textFromDocx,
    textFromOdt: textFromOdt,
  };
})(window);