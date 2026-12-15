(function () {
  'use strict';

  document.addEventListener('keydown', function (event) {
    if (event.keyCode === 123) {
      event.preventDefault();
      return false;
    }

    if (event.ctrlKey && event.shiftKey && event.keyCode === 73) {
      event.preventDefault();
      return false;
    }

    if (event.ctrlKey && event.shiftKey && event.keyCode === 74) {
      event.preventDefault();
      return false;
    }

    if (event.ctrlKey && event.shiftKey && event.keyCode === 67) {
      event.preventDefault();
      return false;
    }

    if (event.ctrlKey && event.keyCode === 85) {
      event.preventDefault();
      return false;
    }

    if (event.metaKey && event.altKey && event.keyCode === 73) {
      event.preventDefault();
      return false;
    }

    if (event.metaKey && event.keyCode === 85) {
      event.preventDefault();
      return false;
    }
  }, false);

  document.addEventListener('contextmenu', function (event) {
    event.preventDefault();
    return false;
  }, false);

  function detectDevTools() {
    var devtools = { open: false };
    var threshold = 160;

    setInterval(function () {
      if (window.outerWidth - window.innerWidth > threshold ||
          window.outerHeight - window.innerHeight > threshold) {
        if (!devtools.open) {
          devtools.open = true;
          console.clear = function () {};
          if (typeof console !== 'undefined' && typeof console.log === 'function') {
            console.log('%c⚠️ SEGURANÇA', 'background: red; color: white; padding: 10px; font-weight: bold;');
          }
        }
      } else {
        devtools.open = false;
      }
    }, 500);
  }

  detectDevTools();

  window.console = {
    log: function () {},
    debug: function () {},
    info: function () {},
    warn: function () {},
    error: function () {},
    assert: function () {},
    clear: function () {},
    count: function () {},
    group: function () {},
    groupEnd: function () {},
    table: function () {},
    time: function () {},
    timeEnd: function () {},
    trace: function () {},
    groupCollapsed: function () {}
  };

  Object.defineProperty(window, 'chrome', {
    get: function () {
      return undefined;
    }
  });

  if (typeof window.__REACT_DEVTOOLS_GLOBAL_HOOK__ !== 'undefined') {
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__.inject = function () {};
  }
})();
