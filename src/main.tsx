import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import { NotificationHost } from './components/Notifications';
import { ThemeModeProvider } from './theme/ThemeModeContext';

const container = document.getElementById('root');
if (!container) {
  throw new Error('#root is missing from index.html');
}

createRoot(container).render(
  <StrictMode>
    <ThemeModeProvider>
      <App />
      <NotificationHost />
    </ThemeModeProvider>
  </StrictMode>,
);
