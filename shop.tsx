'use client';

import Image from 'next/image';

import { useState } from 'react';
import {
  Apple,
  CircleCheck,
  Crown,
  Gamepad2,
  Layers3,
  LayoutGrid,
  LockKeyhole,
  Monitor,
  SearchX,
  Shield,
  ShieldCheck,
  Smartphone,
  Store,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Product } from '@/lib/catalog-types';
import { money } from '@/lib/catalog-types';
import { Button, Empty, SearchBox, Title, useStore } from './shared';

const icons: Record<string, LucideIcon> = {
  all: LayoutGrid,
  vip: Zap,
  root: Shield,
  non_root: Smartphone,
  ios: Apple,
  pc: Monitor,
  pubg: Gamepad2,
};
export function UpgradeBanner() {
  const {
    state: { user },
    sign,
    go,
  } = useStore();
  return (
    <aside className="upgrade">
      <div className="crown-art">
        <Image unoptimized src="/images/crown.webp" width={125} height={125} alt="" />
      </div>
      <div className="upgrade-body">
        <div className="upgrade-tags">
          <span>
            <Zap size={13} fill="currentColor" /> VIP RESELLER {user?.vip ? 'ACTIVE' : 'UPGRADE'}
          </span>
          <small>
            <i />
            {user?.vip ? 'Wholesale Access' : 'Instant Activation'}
          </small>
        </div>
        {user?.vip ? (
          <>
            <h2>
              Your <em>VIP Reseller</em> account is active!
            </h2>
            <p>Manage your API key and order at reseller rates.</p>
          </>
        ) : (
          <>
            <h2>
              Add <em>₹50</em> to your wallet to become a <em>VIP Reseller!</em>
            </h2>
            <p>Unlock wholesale panel prices and instant access to the reseller API.</p>
          </>
        )}
      </div>
      <div className="upgrade-actions">
        <Button
          tone="gold"
          onClick={() => (!user ? sign('register', 'wallet') : go(user.vip ? 'api' : 'wallet'))}
        >
          <Zap size={16} fill="currentColor" />
          {user ? (user.vip ? 'API ACCESS' : 'ADD ₹50') : 'REGISTER & ADD ₹50'}
        </Button>
        <Button tone="goldline" onClick={() => go('vip')}>
          <Crown size={16} /> Reseller Benefits
        </Button>
      </div>
    </aside>
  );
}
export function ProductImage({ product, eager = false }: { product: Product; eager?: boolean }) {
  const [bad, setBad] = useState('');
  return product.image && bad !== product.image ? (
    <Image
      unoptimized
      width={820}
      height={400}
      alt={product.name}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      src={product.image}
      onError={() => setBad(product.image)}
    />
  ) : (
    <div className="cover-default">
      <Layers3 />
      <strong>{product.name}</strong>
    </div>
  );
}
function Card({ product, eager }: { product: Product; eager: boolean }) {
  const {
    state: { user },
    buy,
  } = useStore();
  const [chosen, setChosen] = useState('');
  const plan = product.plans.find((p) => p.duration === chosen) || product.plans[0];
  if (!plan) return null;
  const paused = product.maintenance || plan.maintenance;
  const disabled = paused || !plan.stock;
  function open() {
    if (!disabled) buy(product, plan);
  }
  return (
    <article className={`product${paused ? ' paused' : ''}`} aria-label={product.name}>
      <button
        className="cover"
        type="button"
        tabIndex={-1}
        aria-label={`View ${product.name}`}
        disabled={disabled}
        onClick={open}
      >
        <ProductImage product={product} eager={eager} />
        {paused && (
          <span className="paused-label">
            <Wrench size={14} /> Under Maintenance
          </span>
        )}
      </button>
      <div className="product-content">
        <h2>{product.name}</h2>
        <p className="instant">
          <Zap size={13} fill="currentColor" /> {product.subtitle || 'Instant Key Delivery'}
        </p>
        <div role="group" className="options" aria-label="Select duration">
          <h3>Select Duration</h3>
          <div className="pills">
            {product.plans.map((p) => (
              <button
                key={p.duration}
                type="button"
                aria-pressed={p.duration === plan.duration}
                onClick={() => setChosen(p.duration)}
              >
                {p.duration}
              </button>
            ))}
          </div>
        </div>
        <div className="product-bottom">
          {disabled ? (
            <>
              <div className="price-area unavailable">
                <b>{paused ? 'Paused' : 'Out of Stock'}</b>
                <span>{paused ? 'Under Maintenance' : 'Check back soon'}</span>
              </div>
              <Button tone="muted" disabled>
                {paused ? <Wrench size={15} /> : null}Unavailable
              </Button>
            </>
          ) : user ? (
            <>
              <div className="price-area">
                <b>{money(plan.price)}</b>
                <span>
                  <CircleCheck size={13} /> Stock: {plan.stock.toLocaleString('en-IN')}
                </span>
              </div>
              <Button onClick={open}>
                <Zap size={16} fill="currentColor" /> BUY NOW
              </Button>
            </>
          ) : (
            <>
              <div className="price-area locked">
                <b>
                  <LockKeyhole size={14} />
                  Login to View Price
                </b>
                <span>
                  <ShieldCheck size={14} /> Members Exclusive
                </span>
              </div>
              <Button onClick={open}>
                <LockKeyhole size={15} strokeWidth={2.5} />
                LOGIN TO ORDER
              </Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
export default function Shop({ selected, select }: { selected: string; select: (value: string) => void }) {
  const {
    state: { categories, products },
  } = useStore();
  const [search, setSearch] = useState('');
  const active = categories.some((c) => c.id === selected) ? selected : 'all';
  const query = search.toLowerCase().trim();
  const filtered = products.filter(
    (p) =>
      (active === 'all' || p.categories.includes(active)) &&
      (!query || `${p.name} ${p.pid} ${p.subtitle} ${p.categories.join(' ')}`.toLowerCase().includes(query)),
  );
  return (
    <>
      <div className="shop-controls">
        <Title icon={Store} accent="All Premium">
          Gaming Panels
        </Title>
        <SearchBox
          value={search}
          set={setSearch}
          placeholder="Search panels, aimbot, injectors..."
          shortcut
        />
        <div className="chips" role="group" aria-label="Product categories">
          {[{ id: 'all', name: 'All Panels' }, ...categories].map((c) => {
            const Icon = icons[c.id] || LayoutGrid;
            return (
              <button key={c.id} type="button" aria-pressed={c.id === active} onClick={() => select(c.id)}>
                <Icon size={16} strokeWidth={2.15} fill={c.id === 'ios' ? 'currentColor' : 'none'} />
                {c.name}
              </button>
            );
          })}
        </div>
      </div>
      <UpgradeBanner />
      {filtered.length ? (
        <div className="product-grid">
          {filtered.map((p, i) => (
            <Card key={p.id} product={p} eager={i < 6} />
          ))}
        </div>
      ) : (
        <Empty
          icon={SearchX}
          title="No panels found"
          text={query ? 'Try another product name or PID.' : 'There are no panels in this category yet.'}
        >
          <Button
            onClick={() => {
              setSearch('');
              select('all');
            }}
          >
            View all panels
          </Button>
        </Empty>
      )}
    </>
  );
}
