'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CircleCheck,
  Clock3,
  Download,
  ExternalLink,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  Wallet,
  Zap,
} from 'lucide-react';
import { money } from '@/lib/catalog-types';
import type { Purchase } from '@/lib/model';
import {
  Button,
  Copy,
  Dialog,
  ErrorLine,
  Field,
  formatDate,
  Password,
  shortId,
  Status,
  useStore,
  useTask,
} from './shared';
import { ProductImage } from './shop';

export function AuthDialog({
  initialMode,
  close,
  onSuccess,
}: {
  initialMode: 'login' | 'register';
  close: () => void;
  onSuccess: () => void;
}) {
  const [mode, setMode] = useState(initialMode);
  const register = mode === 'register';
  const { request } = useStore();
  const task = useTask();
  const invite = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!invite.current) return;
    let ref = new URLSearchParams(location.search).get('ref');
    try {
      ref ||= sessionStorage.getItem('ff-ref');
    } catch {}
    invite.current.value = ref || '';
  }, [mode]);
  function change(next: 'login' | 'register') {
    if (task.busy) return;
    task.setError('');
    setMode(next);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    void task.run(async () => {
      if (register && fields.password !== fields.confirm) throw Error('Passwords do not match.');
      await request(mode, fields);
      onSuccess();
    });
  }
  return (
    <Dialog
      title={register ? 'Create New Account' : 'Sign In to Your Account'}
      icon={UserRound}
      close={close}
      locked={task.busy}
    >
      <div className="auth-tabs">
        <button className={!register ? 'active' : ''} onClick={() => change('login')}>
          Sign In
        </button>
        <button className={register ? 'active' : ''} onClick={() => change('register')}>
          Create Account
        </button>
      </div>
      <p className="muted intro">
        {register
          ? 'Join FF PANEL SLAVES for instant key delivery, wallet access and reseller rates.'
          : 'Sign in to FF PANEL SLAVES to see prices, manage your wallet and access your keys.'}
      </p>
      <form key={mode} className="form-stack" onSubmit={submit}>
        {register ? (
          <>
            <Field label="Username">
              <input
                name="username"
                placeholder="e.g. shadow_pro"
                autoCapitalize="none"
                autoComplete="username"
                minLength={3}
                maxLength={30}
                required
              />
            </Field>
            <Field label="Email Address">
              <input
                name="email"
                type="email"
                autoCapitalize="none"
                autoComplete="email"
                placeholder="you@email.com"
                maxLength={254}
                required
              />
            </Field>
            <Password
              name="password"
              label="Set Password"
              autoComplete="new-password"
              placeholder="At least 6 characters"
            />
            <Password
              name="confirm"
              label="Re-enter Password"
              autoComplete="new-password"
              placeholder="Confirm your password"
            />
            <Field
              label={
                <>
                  Referral / Invite Code <small>Optional</small>
                </>
              }
            >
              <input
                autoComplete="off"
                name="invite"
                ref={invite}
                style={{ textTransform: 'uppercase' }}
                maxLength={32}
                placeholder="e.g. 69C7FD68"
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="Username or Email">
              <input
                name="identity"
                autoComplete="username"
                autoCapitalize="none"
                placeholder="you@email.com or username"
                maxLength={254}
                required
              />
            </Field>
            <Password
              name="password"
              label="Password"
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </>
        )}
        <ErrorLine message={task.error} />
        <Button type="submit" className="block big" busy={task.busy}>
          {register ? (
            'CREATE ACCOUNT & SIGN IN'
          ) : (
            <>
              <LockKeyhole size={16} /> SECURE SIGN IN
            </>
          )}
        </Button>
      </form>
      <div className="auth-alternate">
        {register ? 'Already have an account?' : 'Don’t have an account yet?'}{' '}
        <button className="link" onClick={() => change(register ? 'login' : 'register')}>
          {register ? 'Sign In' : 'Create Account'} <ArrowRight size={13} />
        </button>
      </div>
    </Dialog>
  );
}

export function BuyDialog({ id, duration, close }: { id: string; duration: string; close: () => void }) {
  const {
    state: { user, products },
    request,
    go,
    details,
  } = useStore();
  const task = useTask();
  const [option, choose] = useState(duration);
  const token = useRef('');
  const product = products.find((p) => p.id === id);
  const plan = product?.plans.find((p) => p.duration === option);
  const disabled = !product || product.maintenance || !plan || plan.maintenance || !plan.stock;
  if (!user) return null;
  const insufficient = plan && user.balance < plan.price;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!product || !plan || disabled) return;
    const fields = new FormData(e.currentTarget);
    void task.run(async () => {
      token.current ||= crypto.randomUUID();
      const result = await request('buy', {
        pid: product.pid,
        duration: plan.duration,
        androidId: fields.get('androidId') || '',
        expected: plan.price,
        requestId: token.current,
      });
      if (result.order) details(result.order);
    });
  }
  return (
    <Dialog icon={ShoppingBag} title="Confirm Purchase" close={close} locked={task.busy}>
      {product ? (
        <form className="form-stack" onSubmit={submit}>
          <div className="mini-product">
            <div>
              <ProductImage product={product} eager />
            </div>
            <div>
              <b>{product.name}</b>
              <small>PID {product.pid} · 1 license key</small>
            </div>
          </div>
          <Field label="Select Duration">
            <select
              value={option}
              onChange={(e) => {
                choose(e.target.value);
                token.current = '';
                task.setError('');
              }}
              disabled={task.busy}
            >
              {!plan && <option value={option}>Select a duration</option>}
              {product.plans.map((p) => (
                <option key={p.duration} value={p.duration}>
                  {p.duration} — {money(p.price)}
                  {p.maintenance ? ' · Maintenance' : !p.stock ? ' · Out of stock' : ''}
                </option>
              ))}
            </select>
          </Field>
          {product.categories.some((k) => ['root', 'non_root'].includes(k)) && (
            <Field
              label={
                <>
                  Android ID <small>Optional</small>
                </>
              }
            >
              <input
                name="androidId"
                maxLength={100}
                placeholder="Only for device-bound keys"
                spellCheck={false}
                disabled={task.busy}
              />
            </Field>
          )}
          <div className="summary">
            <div>
              Wallet balance <b>{money(user.balance)}</b>
            </div>
            <div>
              Total price <strong>{plan ? money(plan.price) : '—'}</strong>
            </div>
          </div>
          <ErrorLine
            message={
              task.error ||
              (disabled
                ? product.maintenance || plan?.maintenance
                  ? 'This panel is under maintenance.'
                  : 'This duration is not available.'
                : insufficient
                  ? 'Insufficient wallet balance. Please add funds to continue.'
                  : '')
            }
          />
          {insufficient && !disabled ? (
            <Button className="big" onClick={() => go('wallet')}>
              <Wallet size={17} />
              Add Funds
            </Button>
          ) : (
            <Button type="submit" className="big" busy={task.busy} disabled={disabled}>
              {!task.busy && <Zap size={17} fill="currentColor" />}{' '}
              {task.busy ? 'Generating key…' : `PAY NOW${plan ? ` · ${money(plan.price)}` : ''}`}
            </Button>
          )}
          <p className="secure-note">
            <ShieldCheck size={14} /> Instant key delivery · Saved in My Keys.
          </p>
        </form>
      ) : (
        <p>This product is no longer available.</p>
      )}
    </Dialog>
  );
}
function playDeliveryChime() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.setValueAtTime(880.0, now + 0.1);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
    setTimeout(() => void ctx.close().catch(() => {}), 700);
  } catch {
    /* Audio may be blocked without prior gesture. */
  }
}
function downloadKeyTxt(order: Purchase) {
  if (!order.license) return;
  const content = [
    'FF PANEL SLAVES — License Key Receipt',
    '====================================',
    `Order ID : #${shortId(order.id)}`,
    `Product  : ${order.name}`,
    `Duration : ${order.duration}`,
    `Price    : ${money(order.amount)}`,
    `Date     : ${formatDate(order.createdAt)} IST`,
    '',
    'LICENSE KEY:',
    order.license,
    '',
  ].join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${order.name.replace(/[^a-z0-9]+/gi, '-')}-${shortId(order.id)}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
export function OrderDialog({ order, close }: { order: Purchase; close: () => void }) {
  const { go } = useStore();
  const success = order.status === 'delivered' && Boolean(order.license);
  const chimed = useRef(false);
  useEffect(() => {
    if (success && !chimed.current) {
      chimed.current = true;
      playDeliveryChime();
    }
  }, [success]);
  return (
    <Dialog
      icon={success ? CircleCheck : Clock3}
      title={
        success
          ? 'Key Delivered'
          : order.status === 'refunded'
            ? 'Wallet Refunded'
            : 'Order in Review'
      }
      close={close}
    >
      {success && order.license ? (
        <div className="form-stack">
          <div className="delivery-hero">
            <div className="delivery-check">
              <Check size={30} strokeWidth={3} />
            </div>
            <h3>PURCHASE SUCCESSFUL!</h3>
            <p>
              {order.name} ({order.duration})
            </p>
          </div>
          <div className="delivery-key-box">
            <code className="delivery-key-text">{order.license}</code>
            <Copy label="Copy" value={order.license} />
          </div>
          <div className="row stretch">
            <Copy label="Copy All" value={order.license} />
            <Button tone="muted" className="small" onClick={() => downloadKeyTxt(order)}>
              <Download size={15} /> Download .TXT
            </Button>
          </div>
          {(order.downloadUrl || order.tutorialUrl) && (
            <div className="row stretch">
              {order.downloadUrl && (
                <a className="btn btn-green" href={order.downloadUrl} target="_blank" rel="noopener noreferrer">
                  <Download size={16} /> Download APK
                </a>
              )}
              {order.tutorialUrl && (
                <a className="btn btn-muted" href={order.tutorialUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={16} /> Video Guide
                </a>
              )}
            </div>
          )}
          <div className="summary">
            <div>
              Order #{shortId(order.id)} <Status value={order.status} />
            </div>
            <div>
              Paid <b>{money(order.amount)}</b>
            </div>
            <div>
              Ordered <b>{formatDate(order.createdAt)} IST</b>
            </div>
          </div>
          <div className="row stretch">
            <Button tone="muted" onClick={close}>
              Close
            </Button>
            <Button onClick={() => go('keys')}>
              <KeyRound size={16} /> My Keys
            </Button>
          </div>
        </div>
      ) : (
        <div className="form-stack">
          <div className="summary">
            <h3>{order.name}</h3>
            <div>
              Order #{shortId(order.id)} <Status value={order.status} />
            </div>
            <div>
              Duration <b>{order.duration}</b>
            </div>
            <div>
              Price <b>{money(order.amount)}</b>
            </div>
            <div>
              Ordered <b>{formatDate(order.createdAt)} IST</b>
            </div>
          </div>
          <p className="muted">{order.note || 'Waiting for delivery. Check My Keys for updates.'}</p>
          <Button onClick={() => go('keys')}>
            My Keys <ArrowRight size={16} />
          </Button>
        </div>
      )}
    </Dialog>
  );
}
