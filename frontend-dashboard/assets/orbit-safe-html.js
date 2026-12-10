/* ORBIT_SAFE_HTML_V1 (review H4)
 * The expert-market pages build their lists with innerHTML from data that users
 * typed (names, titles, messages, reasons). This file is loaded first on those
 * pages and cleans every HTML string before it reaches the page:
 *  - removes <script>, <iframe>, <object>, <embed>, <base>, <link>, <meta>, <frame> elements;
 *  - removes event attributes (onerror, onmouseover...); onclick stays only when it is one
 *    of the page's own button actions, like  approve(12)  or  decision(5,'rejected');
 *  - removes javascript:/vbscript:/data: links (data:image is kept for <img src>);
 *  - removes srcdoc.
 * Text that users typed is therefore shown as text, never run as code.
 */
(function () {
  'use strict';
  if (window.__orbitSafeHtml) return;
  window.__orbitSafeHtml = true;

  var BAD_TAGS = { SCRIPT: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, BASE: 1, LINK: 1, META: 1, FRAME: 1, FRAMESET: 1, NOSCRIPT: 1 };
  var URL_ATTRS = { href: 1, src: 1, action: 1, formaction: 1, 'xlink:href': 1, poster: 1, background: 1, data: 1, ping: 1 };
  var ARG = "(?:-?\\d+(?:\\.\\d+)?|'[\\w\\- ]*'|event|this|null|true|false)";
  // Only onclick, and only the page's own button actions with numbers or simple words.
  var ACTIONS = 'decision|activate|pay|resolveDispute|reviewViolation|verifyPayment|approve|deliver|offer|offers|openChat|payment|revision|openPreConversation|oreGoExpert|chatDlg\\.close';
  var SAFE_HANDLER = new RegExp('^\\s*(?:return\\s+)?(?:' + ACTIONS + ')\\(\\s*(?:' + ARG + '\\s*(?:,\\s*' + ARG + '\\s*)*)?\\)\\s*;?\\s*$');

  function badUrl(name, value, tag) {
    var v = String(value || '').replace(/[\u0000- \u007f-\u009f]+/g, '').toLowerCase();
    if (/^(javascript|vbscript):/.test(v)) return true;
    if (/^data:/.test(v)) return !(name === 'src' && tag === 'IMG' && /^data:image\/(png|jpe?g|gif|webp);/.test(v));
    return false;
  }

  function clean(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null);
    var drop = [], el;
    while ((el = walker.nextNode())) {
      if (BAD_TAGS[el.tagName.toUpperCase()]) { drop.push(el); continue; }
      for (var i = el.attributes.length - 1; i >= 0; i--) {
        var a = el.attributes[i], n = a.name.toLowerCase();
        if (n.indexOf('on') === 0) { if (n !== 'onclick' || !SAFE_HANDLER.test(a.value)) el.removeAttribute(a.name); }
        else if (n === 'srcdoc') el.removeAttribute(a.name);
        else if (URL_ATTRS[n] && badUrl(n, a.value, el.tagName.toUpperCase())) el.removeAttribute(a.name);
        else if (n === 'style' && /expression\s*\(|javascript:|url\s*\(\s*['"]?\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
      }
      if (el.tagName.toUpperCase() === 'TEMPLATE' && el.content) clean(el.content);
    }
    for (var j = 0; j < drop.length; j++) if (drop[j].parentNode) drop[j].parentNode.removeChild(drop[j]);
    return root;
  }

  function fragmentFor(html) {
    var t = document.createElement('template');
    innerDesc.set.call(t, String(html == null ? '' : html));
    return clean(t.content);
  }

  var innerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (!innerDesc || !innerDesc.set) return;
  Object.defineProperty(Element.prototype, 'innerHTML', {
    configurable: true, enumerable: innerDesc.enumerable,
    get: innerDesc.get,
    set: function (html) {
      if (this.tagName && this.tagName.toUpperCase() === 'TEMPLATE') return innerDesc.set.call(this, html);
      var frag = fragmentFor(html);
      innerDesc.set.call(this, '');
      this.appendChild(frag);
    }
  });

  var outerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'outerHTML');
  if (outerDesc && outerDesc.set) {
    Object.defineProperty(Element.prototype, 'outerHTML', {
      configurable: true, enumerable: outerDesc.enumerable, get: outerDesc.get,
      set: function (html) { if (this.parentNode) this.parentNode.replaceChild(fragmentFor(html), this); }
    });
  }

  var insertAdj = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (where, html) {
    var frag = fragmentFor(html), w = String(where).toLowerCase();
    if (w === 'beforebegin') this.parentNode && this.parentNode.insertBefore(frag, this);
    else if (w === 'afterbegin') this.insertBefore(frag, this.firstChild);
    else if (w === 'beforeend') this.appendChild(frag);
    else if (w === 'afterend') this.parentNode && this.parentNode.insertBefore(frag, this.nextSibling);
    else insertAdj.call(this, where, '');
  };

  window.orbitSanitizeFragment = fragmentFor;
})();
