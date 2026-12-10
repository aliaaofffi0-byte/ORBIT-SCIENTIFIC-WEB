/* ORBIT_GLOBAL_RUNTIME_LOADING_GUARD_V2 */

(function () {
  'use strict';

  const loadingPatterns = [
    /^\s*جاري التحميل(?:\s*\.*)?\s*$/i,
    /^\s*جارٍ التحميل(?:\s*\.*)?\s*$/i,
    /^\s*جارِ التحميل(?:\s*\.*)?\s*$/i,
    /^\s*جاري تحميل الكورسات(?:\s*\.*)?\s*$/i,
    /^\s*جارٍ تحميل الخدمات(?:\s*\.*)?\s*$/i,
    /^\s*جارٍ تحميل الخبراء(?:\s*\.*)?\s*$/i,
    /^\s*جارِ تحميل صفحة المدرب(?:\s*\.*)?\s*$/i,
    /^\s*Loading(?:\s*\.*)?\s*$/i,
    /^\s*Loading courses(?:\s*\.*)?\s*$/i,
    /^\s*Loading services(?:\s*\.*)?\s*$/i,
    /^\s*Loading experts(?:\s*\.*)?\s*$/i,
    /^\s*Loading instructor profile(?:\s*\.*)?\s*$/i
  ];

  function isLoadingText(value) {
    const text = String(value || '').trim();

    if (!text) return false;

    return loadingPatterns.some(function (rx) {
      return rx.test(text);
    });
  }

  function cleanTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return;

    if (isLoadingText(node.nodeValue)) {
      node.nodeValue = '';
    }
  }

  function cleanElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;

    /*
     * Never touch SCRIPT / STYLE / TEXTAREA / INPUT / OPTION.
     * This guard is VISUAL ONLY.
     */
    if (
      el.matches &&
      el.matches('script,style,textarea,input,select,option')
    ) {
      return;
    }

    for (const node of Array.from(el.childNodes || [])) {
      if (node.nodeType === Node.TEXT_NODE) {
        cleanTextNode(node);
      }
    }

    /*
     * Some loaders are entire placeholder elements.
     * Keep the container so application JS can populate it later;
     * only remove the visible loading text.
     */
    if (
      el.children &&
      el.children.length === 0 &&
      isLoadingText(el.textContent)
    ) {
      el.textContent = '';
    }
  }

  function cleanTree(root) {
    if (!root) return;

    if (root.nodeType === Node.TEXT_NODE) {
      cleanTextNode(root);
      return;
    }

    if (root.nodeType !== Node.ELEMENT_NODE &&
        root.nodeType !== Node.DOCUMENT_NODE &&
        root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
      return;
    }

    if (root.nodeType === Node.ELEMENT_NODE) {
      cleanElement(root);
    }

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT
    );

    let node;

    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) {
        cleanTextNode(node);
      } else {
        cleanElement(node);
      }
    }
  }

  function boot() {
    cleanTree(document.body);

    const observer = new MutationObserver(function (mutations) {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          cleanTextNode(mutation.target);
          continue;
        }

        for (const added of mutation.addedNodes || []) {
          cleanTree(added);
        }

        if (mutation.target) {
          cleanElement(mutation.target);
        }
      }
    });

    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true
    });

    window.OrbitLoadingGuard = {
      clean: function () {
        cleanTree(document.body);
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
