import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import medium from '@yomu/core/assets/fonts/DMSans_500Medium.ttf?url';
import semibold from '@yomu/core/assets/fonts/DMSans_600SemiBold.ttf?url';
import bold from '@yomu/core/assets/fonts/DMSans_700Bold.ttf?url';
import { App } from './App';
import './styles.css';

// DM Sans ships with the shared core package so both apps use the same files.
for (const [url, weight] of [
  [medium, '500'],
  [semibold, '600'],
  [bold, '700'],
] as const) {
  const face = new FontFace('DM Sans', `url(${url})`, { weight });
  document.fonts.add(face);
  void face.load();
}

document.body.dataset.platform = window.yomu.platform;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
