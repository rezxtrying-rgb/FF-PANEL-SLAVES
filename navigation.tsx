'use client';

import Image from 'next/image';

import { useState, useEffect, useRef } from 'react';
import {
  CodeXml,
  Crown,
  Headset,
  History,
  KeyRound,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Store,
  UserRound,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
} from 'lucide-react';
import { money } from '@/lib/catalog-types';
import { useStore } from './shared';

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="brand" onClick={onClick} aria-label="FF PANEL SLAVES home">
      <Image unoptimized src="/ff.svg" alt="" width={40} height={40} />
      <span>
        FF PANEL <b>SLAVES</b>
      </span>
    </button>
  );
}
function Sync() {
  const { refresh, notify } = useStore();
  const [seconds, setSeconds] = useState(120);
  const [syncing, setSyncing] = useState(false);
  const deadline = useRef(0);
  useEffect(() => {
    deadline.current = Date.now() + 120000;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      if (left === 0) {
        deadline.current = Date.now() + 120000;
        if (!document.hidden) void refresh().catch(() => {});
      }
      setSeconds(left || 120);
    }, 1000);
    return () => clearInterval(tick);
  }, [refresh]);
  async function sync() {
    setSyncing(true);
    try {
      await refresh();
      deadline.current = Date.now() + 120000;
      setSeconds(120);
      notify('Catalog refreshed.');
    } catch {
      notify('Could not sync. Please try again.', 'error');
    } finally {
      setSyncing(false);
    }
  }
  return (
    <button
      className="sync"
      type="button"
      title="Refresh catalog now · Automatic sync every 2 minutes"
      aria-label="Sync catalog"
      disabled={syncing}
      onClick={sync}
    >
      <i />
      {syncing ? <RefreshCw size={13} className="spin" /> : <Zap size={13} fill="currentColor" />}
      <span>Sync:</span> {String(Math.floor(seconds / 60)).padStart(2, '0')}:
      {String(seconds % 60).padStart(2, '0')}
    </button>
  );
}
function Music() {
  const [on, setOn] = useState(false);
  const player = useRef<{ context: AudioContext; timer: ReturnType<typeof setInterval> } | null>(null);
  function stop() {
    if (player.current) {
      clearInterval(player.current.timer);
      void player.current.context.close();
      player.current = null;
    }
  }
  useEffect(() => () => stop(), []);
  const { notify } = useStore();
  function toggle() {
    if (player.current) {
      stop();
      setOn(false);
      return;
    }
    try {
      const context = new AudioContext();
      let bar = 0;
      const pattern = [
        110, 164.81, 220, 329.63, 146.83, 220, 293.66, 369.99, 130.81, 196, 261.63, 392, 98, 146.83, 196,
        293.66,
      ];
      function play() {
        const osc = context.createOscillator();
        const gain = context.createGain();
        const t = context.currentTime;
        osc.type = 'sine';
        osc.frequency.value = pattern[bar++ % pattern.length];
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.055, t + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.15);
        osc.connect(gain);
        gain.connect(context.destination);
        osc.start();
        osc.stop(t + 2.2);
      }
      play();
      player.current = { context, timer: setInterval(play, 400) };
      setOn(true);
    } catch {
      notify('Audio playback is unavailable on this device.', 'error');
    }
  }
  return (
    <button
      type="button"
      className={'sound ' + (on ? 'playing' : '')}
      title={on ? 'Music ON' : 'Music OFF'}
      aria-label="Toggle music"
      aria-pressed={on}
      onClick={toggle}
    >
      {on ? <Volume2 size={17} /> : <VolumeX size={17} />}
    </button>
  );
}
export default function Navigation({ category, openOffice }: { category: string; openOffice: () => void }) {
  const {
    state: { user, categories },
    go,
    tab,
    sign,
  } = useStore();
  return (
    <>
      <header className="top-nav">
        <div className="wrap nav-content">
          <Brand onClick={() => go('shop')} />
          <nav className="desktop-nav" aria-label="Main navigation">
            <button className={tab === 'shop' ? 'active' : ''} onClick={() => go('shop')}>
              <Store />
              Shop
            </button>
            {categories
              .filter((s) => ['vip', 'root', 'non_root', 'ios'].includes(s.id))
              .map((c) => (
                <button
                  key={c.id}
                  className={'nav-category ' + (tab === 'shop' && category === c.id ? 'selected' : '')}
                  onClick={() => go('shop', c.id)}
                >
                  {c.id === 'non_root' && c.name === 'Non-Root Panels' ? 'Non-Root' : c.name}
                </button>
              ))}
            <button className={tab === 'keys' ? 'active' : ''} onClick={() => go('keys')}>
              <KeyRound />
              My Keys
            </button>
            <button
              className={'nav-wallet ' + (tab === 'wallet' ? 'active' : '')}
              onClick={() => go('wallet')}
            >
              <Wallet />
              Wallet
            </button>
            <button className={tab === 'history' ? 'active' : ''} onClick={() => go('history')}>
              <History />
              History
            </button>
            <button className={'nav-api ' + (tab === 'api' ? 'active' : '')} onClick={() => go('api')}>
              <CodeXml />
              API
            </button>
            <button className={'nav-vip ' + (tab === 'vip' ? 'active' : '')} onClick={() => go('vip')}>
              <Crown />
              Reseller VIP
            </button>
            <button
              className={'nav-help ' + (tab === 'support' ? 'active' : '')}
              onClick={() => go('support')}
            >
              <Headset />
              Support
            </button>
          </nav>
          <div className={`nav-actions${user ? ' signed' : ''}`}>
            <Sync />
            <Music />
            {user ? (
              <>
                {user.admin ? (
                  <button className="balance" onClick={openOffice}>
                    <LayoutDashboard size={16} />
                    Dashboard
                  </button>
                ) : (
                  <button className="balance" title="Recharge Wallet" onClick={() => go('wallet')}>
                    <Wallet size={16} />
                    {money(user.balance)}
                  </button>
                )}
                <button
                  className="profile-btn"
                  aria-label="Profile"
                  title="Profile"
                  onClick={() => go('profile')}
                >
                  <UserRound size={17} />
                </button>
              </>
            ) : (
              <button className="login-btn" onClick={() => sign('login')}>
                <UserRound size={17} strokeWidth={2.3} />
                Login
              </button>
            )}
          </div>
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <button className={tab === 'shop' ? 'active' : ''} onClick={() => go('shop')}>
          <Store />
          Shop
        </button>
        <button className={tab === 'keys' ? 'active' : ''} onClick={() => go('keys')}>
          <KeyRound />
          Keys
        </button>
        <button className="wallet-fab" aria-label="Add funds" title="Add funds" onClick={() => go('wallet')}>
          <Plus strokeWidth={2.7} />
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => go('history')}>
          <History />
          History
        </button>
        <button className={tab === 'profile' ? 'active' : ''} onClick={() => go('profile')}>
          <UserRound />
          Profile
        </button>
      </nav>
    </>
  );
}
