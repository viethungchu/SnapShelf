import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/fraunces/full.css';
import './styles/base.css';
import './styles/workspace.css';
import './styles/settings.css';
import './styles/editor.css';
import './styles/special.css';
import { MainApp } from './App';
import { parseHash } from './lib/router';
import { OverlayPage } from './pages/OverlayPage';
import { PickerPage } from './pages/PickerPage';
import { ScrollingPage } from './pages/ScrollingPage';
import { CountdownPage } from './pages/CountdownPage';

function Root() {
  const { path } = parseHash();
  if (path === '/overlay') return <OverlayPage />;
  if (path === '/picker') return <PickerPage />;
  if (path === '/scroll') return <ScrollingPage />;
  if (path === '/countdown') return <CountdownPage />;
  return <MainApp />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
