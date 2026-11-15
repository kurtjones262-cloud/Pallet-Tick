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
    prefix: "parttrack-pwa-v6"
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
    "revision": "e723b1bb417fd0567550f43ebdb1e616"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e12ae8248d5080e19dd877ef1a601853"
  }, {
    "url": "pwa-192x192.png",
    "revision": "7a52e160f50991f044063a9ffcdfc711"
  }, {
    "url": "parttrack-splash.png",
    "revision": "82040bf6cb1b2e4ba6e4d9ee876df38e"
  }, {
    "url": "parttrack-icon.png",
    "revision": "a97e529fb3248c9efe257394280d1822"
  }, {
    "url": "parttrack-horizontal-logo.png",
    "revision": "eab660acc4ef544407ebe10513263b77"
  }, {
    "url": "pallettrack-icon.png",
    "revision": "4dd7a5c27e821555e550582f98e87587"
  }, {
    "url": "pallettrack-horizontal-logo.png",
    "revision": "174df71c72e77628a56252fa6013464f"
  }, {
    "url": "pallettick-logo-pdf.png",
    "revision": "cce7e7339bb17bdb58c8ad7a2441b5c2"
  }, {
    "url": "pallettick-icon.png",
    "revision": "4dd7a5c27e821555e550582f98e87587"
  }, {
    "url": "pallettick-horizontal-logo.png",
    "revision": "4dd7a5c27e821555e550582f98e87587"
  }, {
    "url": "index.html",
    "revision": "5ebef0ace207f067a36f1af55ea027e3"
  }, {
    "url": "icon.svg",
    "revision": "a14a21b049c428373d02178a3ff3ac7d"
  }, {
    "url": "icon-maskable-512.png",
    "revision": "e12ae8248d5080e19dd877ef1a601853"
  }, {
    "url": "icon-512.png",
    "revision": "e12ae8248d5080e19dd877ef1a601853"
  }, {
    "url": "icon-192.png",
    "revision": "7a52e160f50991f044063a9ffcdfc711"
  }, {
    "url": "favicon.png",
    "revision": "9e2e206eccd6fa00ea29ec7e166fb5e5"
  }, {
    "url": "favicon.ico",
    "revision": "608c5948e4c46e53bcc64f647464b042"
  }, {
    "url": "favicon-32x32.png",
    "revision": "47145c93d2db74f1d087a5265ab18be0"
  }, {
    "url": "favicon-16x16.png",
    "revision": "b524afd209c50f26de52c60da18be6aa"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "3241818148c1334ebd6a2d6be5eafd9a"
  }, {
    "url": "assets/purify.es-Dqk5qvad.js",
    "revision": null
  }, {
    "url": "assets/pdf-YwugTw7Y.js",
    "revision": null
  }, {
    "url": "assets/index.es-BGlkpso7.js",
    "revision": null
  }, {
    "url": "assets/index-DDw9fm_k.js",
    "revision": null
  }, {
    "url": "assets/index-B7oGaH1R.css",
    "revision": null
  }, {
    "url": "assets/html2canvas-B_8U3SDi.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "3241818148c1334ebd6a2d6be5eafd9a"
  }, {
    "url": "favicon-16x16.png",
    "revision": "b524afd209c50f26de52c60da18be6aa"
  }, {
    "url": "favicon-32x32.png",
    "revision": "47145c93d2db74f1d087a5265ab18be0"
  }, {
    "url": "favicon.ico",
    "revision": "608c5948e4c46e53bcc64f647464b042"
  }, {
    "url": "icon-192.png",
    "revision": "7a52e160f50991f044063a9ffcdfc711"
  }, {
    "url": "icon-512.png",
    "revision": "e12ae8248d5080e19dd877ef1a601853"
  }, {
    "url": "icon-maskable-512.png",
    "revision": "e12ae8248d5080e19dd877ef1a601853"
  }, {
    "url": "icon.svg",
    "revision": "a14a21b049c428373d02178a3ff3ac7d"
  }, {
    "url": "parttrack-horizontal-logo.png",
    "revision": "eab660acc4ef544407ebe10513263b77"
  }, {
    "url": "parttrack-icon.png",
    "revision": "a97e529fb3248c9efe257394280d1822"
  }, {
    "url": "manifest.webmanifest",
    "revision": "2ec1c852d72acb7f57a8fe96cdec5b5e"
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
