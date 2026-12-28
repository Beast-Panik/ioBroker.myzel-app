"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var bilder_exports = {};
__export(bilder_exports, {
  Bildholer: () => Bildholer,
  bildadresse: () => bildadresse,
  istBild: () => istBild
});
module.exports = __toCommonJS(bilder_exports);
const BYTES_HOECHSTENS = 384 * 1024;
const FRIST_MS = 8e3;
const GILT_MS = 60 * 6e4;
const GEMERKT = 12;
const EMBY = /\/Items\/[^/]+\/Images\/[A-Za-z]+$/;
function bildadresse(roh) {
  const url = URL.canParse(roh) ? new URL(roh) : void 0;
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    return void 0;
  }
  if (EMBY.test(url.pathname) && !url.searchParams.has("maxWidth")) {
    url.searchParams.set("maxWidth", "480");
    url.searchParams.set("quality", "80");
  }
  return url;
}
function istBild(b) {
  return b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) || b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
}
class Bildholer {
  constructor(log, fristMs = FRIST_MS) {
    this.log = log;
    this.fristMs = fristMs;
  }
  // Zuletzt gebrauchte am Ende
  gemerkt = /* @__PURE__ */ new Map();
  // In base64; undefined, wenn es keines gibt
  async hole(roh) {
    const url = bildadresse(roh);
    if (!url) {
      return void 0;
    }
    const da = this.gemerkt.get(url.href);
    this.gemerkt.delete(url.href);
    const eintrag = da && da.bis > Date.now() ? da : { bis: Date.now() + GILT_MS, bild: this.lade(url) };
    this.gemerkt.set(url.href, eintrag);
    for (const alt of [...this.gemerkt.keys()].slice(0, -GEMERKT)) {
      this.gemerkt.delete(alt);
    }
    const bild = await eintrag.bild;
    if (bild === void 0 && this.gemerkt.get(url.href) === eintrag) {
      this.gemerkt.delete(url.href);
    }
    return bild;
  }
  async lade(url) {
    var _a;
    try {
      const antwort = await fetch(url, { signal: AbortSignal.timeout(this.fristMs) });
      if (!antwort.ok || !antwort.body) {
        await ((_a = antwort.body) == null ? void 0 : _a.cancel());
        throw new Error(`Status ${antwort.status}`);
      }
      const teile = [];
      let bytes = 0;
      for await (const teil of antwort.body) {
        bytes += teil.length;
        if (bytes > BYTES_HOECHSTENS) {
          throw new Error("zu gro\xDF");
        }
        teile.push(teil);
      }
      const bild = Buffer.concat(teile);
      if (!istBild(bild)) {
        throw new Error("kein JPEG, PNG oder WebP");
      }
      return bild.toString("base64");
    } catch (fehler) {
      this.log.debug(`Bild von ${url.host} nicht geladen: ${fehler.message}`);
      return void 0;
    }
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Bildholer,
  bildadresse,
  istBild
});
//# sourceMappingURL=bilder.js.map
