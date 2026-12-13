'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, LoaderCircle, X } from 'lucide-react';
import { categoryPaths, paths, type Purchase, type Result, type StoreState, type Tab } from '@/lib/model';
import { StoreContext, type AppServices } from './shared';
import Navigation from './navigation';
import Shop from './shop';
import { AuthDialog, BuyDialog, OrderDialog } from './dialogs';
import AccountPages from './account';
import { Information } from './information';

const Management = dynamic(() => import('./management'), {
  loading: () => (
    <div className="empty">
      <LoaderCircle className="spin" />
    </div>
  ),
});

type Selection = { id: string; duration: string };
type Popup =
  | { type: 'auth'; mode: 'login' | 'register'; next?: Tab; selection?: Selection }
  | { type: 'buy'; selection: Selection }
  | { type: 'order'; order: Purchase }
  | null;
function route(segment: string) {
  const tab = (Object.keys(paths) as Tab[]).find((tab) => paths[tab] === segment) || 'shop';
  const category = Object.keys(categoryPaths).find((k) => categoryPaths[k] === segment) || 'all';
  return { tab, category };
}
export default function Storefront({ initial, initialPath }: { initial: StoreState; initialPath: string }) {
  const [state, setState] = useState(initial);
  const [view, setView] = useState(() => route(initialPath));
  const [popup, setPopup] = useState<Popup>(
    !initial.user && ['login', 'signup'].includes(initialPath)
      ? { type: 'auth', mode: initialPath === 'login' ? 'login' : 'register' }
      : null,
  );
  const [shopMode, setShopMode] = useState(false);
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error' } | null>(null);
  const toastTime = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sequence = useRef(0);
  const userRef = useRef(initial.user?.id);
  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    clearTimeout(toastTime.current);
    setToast({ message, kind });
    toastTime.current = setTimeout(() => setToast(null), 3700);
  }, []);
  const refresh = useCallback(async () => {
    const seq = ++sequence.current;
    const res = await fetch('/api/store', { cache: 'no-store' });
    if (!res.ok) throw Error('Could not refresh the store. Check your connection.');
    const current: StoreState = await res.json();
    if (seq !== sequence.current) return;
    if (userRef.current && current.user?.id !== userRef.current) {
      setPopup(null);
      setShopMode(false);
    }
    userRef.current = current.user?.id;
    setState(current);
  }, []);
  // Pushed updates replace just the data model. Never change navigation, scroll, or focused fields here.
  useEffect(() => {
    const update = () => {
      void refresh().catch(() => {});
    };
    const source = new EventSource('/api/live');
    let opened = false;
    source.onmessage = update;
    source.onopen = () => {
      if (opened) update();
      opened = true;
    };
    const check = () => {
      if (!document.hidden) update();
    };
    document.addEventListener('visibilitychange', check);
    const fallback = setInterval(() => {
      if (source.readyState !== 1) check();
    }, 12000);
    return () => {
      source.close();
      document.removeEventListener('visibilitychange', check);
      clearInterval(fallback);
    };
  }, [state.user?.id, refresh]);
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get('ref');
    try {
      if (ref && /^[a-zA-Z0-9]{1,32}$/.test(ref)) sessionStorage.setItem('ff-ref', ref.toUpperCase());
    } catch {
      /* Storage may be unavailable in a private iframe. */
    }
    const pop = () => {
      setPopup(null);
      setView(route(location.pathname.split('/')[1]));
    };
    window.addEventListener('popstate', pop);
    return () => {
      window.removeEventListener('popstate', pop);
      clearTimeout(toastTime.current);
    };
  }, []);
  function go(tab: Tab, category = 'all') {
    setView({ tab, category });
    setPopup(null);
    const path = '/' + ((tab === 'shop' && categoryPaths[category]) || paths[tab]);
    if (location.pathname !== path) window.history.pushState(null, '', path);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  async function request(action: string, data: object = {}): Promise<Result> {
    let res: Response;
    try {
      res = await fetch('/api/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, data }),
      });
    } catch {
      throw Error(
        action === 'buy'
          ? 'Connection interrupted. Check My Keys before ordering again.'
          : 'Cannot reach the store. Check your connection.',
      );
    }
    const result = await res.json().catch(() => ({ message: 'Invalid response. Please try again.' }));
    if (!res.ok) {
      if (res.status === 409 || res.status === 401) void refresh().catch(() => {});
      throw Error(result.message || 'Unable to proceed.');
    }
    await refresh().catch(() => notify('Saved. Reconnecting to the store…', 'error'));
    if ((action === 'login' || action === 'register') && !userRef.current)
      throw Error(
        'Your browser did not save the session. Open this store in a new tab and allow cookies, then sign in.',
      );
    if (action === 'register') {
      try {
        sessionStorage.removeItem('ff-ref');
      } catch {}
    }
    if (action === 'logout') {
      setShopMode(false);
      go('shop');
    }
    if (result.message) notify(result.message);
    return result;
  }
  const services: AppServices = {
    state,
    tab: view.tab,
    go,
    notify,
    request,
    refresh,
    sign: (mode, next) => setPopup({ type: 'auth', mode, next }),
    buy: (product, plan) => {
      const selection = { id: product.id, duration: plan.duration };
      setPopup(state.user ? { type: 'buy', selection } : { type: 'auth', mode: 'login', selection });
    },
    details: (order) => setPopup({ type: 'order', order }),
  };
  function close() {
    setPopup(null);
    if (['/login', '/signup'].includes(location.pathname)) window.history.replaceState(null, '', '/shop');
  }
  const managing = !!state.management && !shopMode;
  return (
    <StoreContext.Provider value={services}>
      <div className="atmosphere" aria-hidden="true" />
      {managing ? (
        <Management
          viewShop={() => {
            setShopMode(true);
            go('shop');
          }}
        />
      ) : (
        <>
          <Navigation
            category={view.category}
            openOffice={() => {
              setPopup(null);
              setShopMode(false);
              window.scrollTo(0, 0);
            }}
          />
          <main className="wrap main-content">
            {view.tab === 'shop' ? (
              <Shop selected={view.category} select={(category) => setView({ tab: 'shop', category })} />
            ) : ['vip', 'api', 'support'].includes(view.tab) ? (
              <Information />
            ) : (
              <AccountPages key={view.tab} />
            )}
          </main>
          {popup?.type === 'auth' && (
            <AuthDialog
              initialMode={popup.mode}
              close={close}
              onSuccess={() => {
                close();
                if (popup.next) go(popup.next);
                else if (popup.selection) setPopup({ type: 'buy', selection: popup.selection });
              }}
            />
          )}
          {popup?.type === 'buy' && state.user && <BuyDialog {...popup.selection} close={close} />}
          {popup?.type === 'order' && state.user && (
            <OrderDialog
              order={state.orders.find((o) => o.id === popup.order.id) || popup.order}
              close={close}
            />
          )}
        </>
      )}
      {toast && (
        <div
          className={'toast ' + toast.kind}
          role="status"
          popover="manual"
          ref={(el) => {
            if (el?.showPopover && !el.matches(':popover-open')) el.showPopover();
          }}
        >
          {toast.kind === 'ok' ? <CheckCircle2 size={19} /> : <CircleAlert size={19} />}
          <span>{toast.message}</span>
          <button aria-label="Dismiss" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
    </StoreContext.Provider>
  );
}
