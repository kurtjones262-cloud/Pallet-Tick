import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { getStoredThemePreferences, applyThemeToDocument } from './config/theme';
import { getStoredUser } from './services/palletTrackApi';
import { isCapacitorNativeRuntime } from './utils/apiConfig';

// Apply saved theme & Dark/Light mode immediately before first paint
if (typeof window !== 'undefined') {
  const initialUser = getStoredUser();
  const initialPrefs = getStoredThemePreferences(
    initialUser?.id || initialUser?.employeeCode || null
  );
  applyThemeToDocument(initialPrefs.themeId, initialPrefs.mode);
}

// Proactively evict any legacy PalletTick / PalletCheck Service Worker caches
if (typeof window !== 'undefined' && 'caches' in window) {
  caches
    .keys()
    .then((keys) => {
      for (const key of keys) {
        if (key.toLowerCase().includes('pallet')) {
          caches.delete(key).catch(() => {});
        }
      }
    })
    .catch(() => {});
}

// Register offline Service Worker in production web browsers (PWA),
// while skipping Service Worker inside Capacitor native WebView where assets are bundled locally in the APK.
if (import.meta.env.PROD && !isCapacitorNativeRuntime()) {
  let refreshing = false;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registration.update();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update();
          }
        });
      }
    },
  });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister();
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
