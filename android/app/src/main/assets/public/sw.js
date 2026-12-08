/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-bcb628bb'], (function (workbox) { 'use strict';

  workbox.setCacheNameDetails({
    prefix: "pallettick-pwa-v8"
  });
  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "pwa-512x512.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "pwa-192x192.png",
    "revision": "04a560851648a62af029035ace6593ba"
  }, {
    "url": "pallettick-splash.png",
    "revision": "bc524ac4aff17637ba1dd51920112fe0"
  }, {
    "url": "pallettick-logo-pdf.png",
    "revision": "531917551d1237e8e1895c4dfa89f0a3"
  }, {
    "url": "pallettick-icon.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "pallettick-horizontal-logo.png",
    "revision": "2bcb64235165b3210901824fb041ced5"
  }, {
    "url": "index.html",
    "revision": "52f47f23b7d55f2be8a6c5623e5503a2"
  }, {
    "url": "icon.svg",
    "revision": "dd788c0c2f7959e244db8fe2ea8b496f"
  }, {
    "url": "icon-maskable-512.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "icon-512.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "icon-192.png",
    "revision": "04a560851648a62af029035ace6593ba"
  }, {
    "url": "favicon.png",
    "revision": "a92d96feb41a4200fd102aeb5b0e8486"
  }, {
    "url": "favicon.ico",
    "revision": "4221d62ce018dd00f1c978397a1db038"
  }, {
    "url": "favicon-32x32.png",
    "revision": "d809dd55498ac69f355ad358ea5c1b9e"
  }, {
    "url": "favicon-16x16.png",
    "revision": "624c072df85a560482bff36278ac81da"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "d7b735d25024c25fc8e217c9ec33b14a"
  }, {
    "url": "assets/zxing_reader-DphUacma.wasm",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime-COiEfhsA.js",
    "revision": null
  }, {
    "url": "assets/purify.es-Dqk5qvad.js",
    "revision": null
  }, {
    "url": "assets/pdf-YwugTw7Y.js",
    "revision": null
  }, {
    "url": "assets/index.es-CDYBR6IW.js",
    "revision": null
  }, {
    "url": "assets/index-DbKTcGXo.css",
    "revision": null
  }, {
    "url": "assets/index-C7OFYaPd.js",
    "revision": null
  }, {
    "url": "assets/html2canvas-BTnHhQlH.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "d7b735d25024c25fc8e217c9ec33b14a"
  }, {
    "url": "favicon-16x16.png",
    "revision": "624c072df85a560482bff36278ac81da"
  }, {
    "url": "favicon-32x32.png",
    "revision": "d809dd55498ac69f355ad358ea5c1b9e"
  }, {
    "url": "favicon.ico",
    "revision": "4221d62ce018dd00f1c978397a1db038"
  }, {
    "url": "icon-192.png",
    "revision": "04a560851648a62af029035ace6593ba"
  }, {
    "url": "icon-512.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "icon-maskable-512.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "icon.svg",
    "revision": "dd788c0c2f7959e244db8fe2ea8b496f"
  }, {
    "url": "pallettick-horizontal-logo.png",
    "revision": "2bcb64235165b3210901824fb041ced5"
  }, {
    "url": "pallettick-icon.png",
    "revision": "6343330892527cd3c0f063ac8defc01c"
  }, {
    "url": "manifest.webmanifest",
    "revision": "807108f4be90d9151e9009f3026255e6"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /pdf\.worker/i, /\.(?:wasm|gz|mjs|zip)$/i]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
