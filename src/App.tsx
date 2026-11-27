/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { refreshFirebaseConnection, subscribePublicSite } from './lib/firebaseStore';
import {
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageConfig,
  MenuCategory,
  MenuItem,
  PublishConfig,
  RestaurantSettings,
} from './types/menu';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ToastProvider';
import { LandingHomepage } from './components/LandingHomepage';
import { PublicMenu } from './components/PublicMenu';
import { AdminDashboard } from './components/admin/AdminDashboard';

type AppRoute = 'home' | 'menu' | 'admin';

function detectRoute(): AppRoute {
  const path = window.location.pathname;
  const hash = window.location.hash;
  const mode = new URLSearchParams(window.location.search).get('mode');

  if (path.startsWith('/admin') || hash.startsWith('#/admin') || mode === 'admin') {
    return 'admin';
  }
  if (path.startsWith('/menu') || hash.startsWith('#/menu')) {
    return 'menu';
  }
  return 'home';
}

function AppContent() {
  const [route, setRoute] = useState<AppRoute>(detectRoute);
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [config, setConfig] = useState<PublishConfig | null>(null);
  const [homepage, setHomepage] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loadingPublic, setLoadingPublic] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState<number>(0);

  useEffect(() => {
    const onPopState = () => setRoute(detectRoute());
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  useEffect(() => {
    if (route === 'admin') return;

    setLoadingPublic(true);
    setLoadError(null);

    const unsubscribe = subscribePublicSite(
      (data) => {
        setSettings(data.settings);
        setConfig(data.config);
        if (data.homepage) setHomepage(data.homepage);
        setCategories(data.categories);
        setItems(data.items);
        setLoadError(null);
        setLoadingPublic(false);
      },
      (err) => {
        setLoadingPublic(false);
        setLoadError((prev) => prev || err.message || 'Unable to connect to restaurant database.');
      }
    );

    return () => {
      unsubscribe();
    };
  }, [route, retryCounter]);

  const handleRetryConnection = async () => {
    setLoadError(null);
    setLoadingPublic(true);
    await refreshFirebaseConnection().catch(() => false);
    setRetryCounter((c) => c + 1);
  };

  const navigateToPath = (rawTarget: string) => {
    const [rawPath, hashPart] = rawTarget.split('#');
    const normalizedPath = rawPath || '/';
    const targetUrl = hashPart ? `${normalizedPath}#${hashPart}` : normalizedPath;

    if (window.location.pathname + window.location.hash !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }

    const nextRoute = detectRoute();
    setRoute(nextRoute);

    if (hashPart) {
      setTimeout(() => {
        const el = document.getElementById(hashPart);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 80);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (route !== 'admin' && loadError && !settings) {
    return (
      <div className="min-h-screen bg-[#0D0D0C] text-[#F2ECE1] flex items-center justify-center p-6">
        <div className="max-w-md border border-[#C8B89A]/30 bg-[#141311] p-8 text-center space-y-4">
          <h1 className="font-editorial text-2xl font-semibold">Website Temporarily Unavailable</h1>
          <p className="text-sm text-[#9D9281]">
            {loadError || 'Unable to connect to the restaurant database. Please try reloading the page.'}
          </p>
          <button
            type="button"
            onClick={() => void handleRetryConnection()}
            className="px-5 py-2 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (route === 'admin') {
    return <AdminDashboard onExitToPublicMenu={() => navigateToPath('/')} />;
  }

  if (route === 'menu') {
    return (
      <PublicMenu
        settings={settings}
        config={config}
        categories={categories}
        items={items}
        loading={loadingPublic}
        onNavigateHome={() => navigateToPath('/')}
        onNavigateAdmin={() => navigateToPath('/admin')}
      />
    );
  }

  return (
    <LandingHomepage
      settings={settings}
      homepage={homepage}
      loading={loadingPublic}
      onNavigateInternal={navigateToPath}
      onNavigateAdmin={() => navigateToPath('/admin')}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </ErrorBoundary>
  );
}
