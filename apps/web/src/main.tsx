import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { refreshSession } from './features/auth/refresh';
import { currentAccessToken } from './features/auth/session-store';
import { initI18n } from './i18n';
import { setTokenSource } from './lib/api-client';
import { initAppIcon } from './shell/app-icon';
import { initPageZoom } from './shell/page-zoom';
import { initPalette } from './shell/palette';
import { initTheme } from './shell/theme';
import './styles/global.css';

setTokenSource({ read: currentAccessToken, refresh: refreshSession });

initTheme();
initPalette();
initAppIcon();
initPageZoom();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The realtime channel keeps boards current, so a refetch on focus would only flicker.
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const mount = async (): Promise<void> => {
  await initI18n();

  const rootElement = document.getElementById('root');
  if (rootElement === null) throw new Error('Missing #root element in index.html');

  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
};

void mount();
