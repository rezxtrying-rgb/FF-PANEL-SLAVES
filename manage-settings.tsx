'use client';

import Image from 'next/image';

import { useRef, useState, type FormEvent } from 'react';
import { CodeXml, Link2, MessageCircle, Plug, RefreshCw, Send, Settings, Wallet } from 'lucide-react';
import { money } from '@/lib/catalog-types';
import { Button, Dialog, ErrorLine, Field, ImageField, useOrigin, useStore, useTask } from './shared';

export function Payments() {
  const { state, request } = useStore();
  const task = useTask();
  const [uploading, setUploading] = useState(false);
  const [qr, setQR] = useState(state.qr);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const upi = new FormData(e.currentTarget).get('upi');
    void task.run(async () => {
      await request('payments', { upi, qr });
    });
  }
  return (
    <form className="panel form-stack settings-page" onSubmit={submit}>
      <h2>
        <Wallet />
        Payment Settings
      </h2>
      <p className="muted">
        Set where customers pay. Review their UTR and receipt manually in Deposits before approving. Clear
        both fields to pause new deposits.
      </p>
      <Field
        label="Payment UPI ID"
        hint="If there is no custom image, the wallet generates an amount-specific QR from this ID."
      >
        <input name="upi" maxLength={150} defaultValue={state.upi} placeholder="yourname@bank" />
      </Field>
      <ImageField uploading={setUploading} label="Custom payment QR" value={qr} set={setQR} />
      {(qr.startsWith('/') || qr.startsWith('https://')) && (
        <Image unoptimized width={280} height={280} alt="Payment QR preview" className="proof" src={qr} />
      )}
      <ErrorLine message={task.error} />
      <Button type="submit" busy={task.busy} disabled={uploading}>
        Save Payment Settings
      </Button>
    </form>
  );
}
export function Connections() {
  const { state, request } = useStore();
  const config = state.management!;
  const origin = useOrigin();
  const task = useTask();
  const test = useTask();
  const botTask = useTask();
  const hookTask = useTask();
  const [balance, setBalance] = useState<number | null>(null);
  const [sync, setSync] = useState(false);
  const [prices, setPrices] = useState(false);
  const [webhookOrigin, setWebhookOrigin] = useState('');
  const form = useRef<HTMLFormElement>(null);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void task.run(async () => {
      await request('connections', {
        ...Object.fromEntries(data),
        providerEnabled: data.has('providerEnabled'),
        removeBot: data.has('removeBot'),
        removeProvider: data.has('removeProvider'),
      });
      setBalance(null);
      if (form.current) {
        const inputs = form.current.elements;
        for (const name of ['provider', 'bot']) (inputs.namedItem(name) as HTMLInputElement).value = '';
        for (const name of ['removeBot', 'removeProvider']) {
          const item = inputs.namedItem(name) as HTMLInputElement | null;
          if (item) item.checked = false;
        }
      }
    });
  }
  return (
    <form ref={form} className="stack" onSubmit={submit} autoComplete="off">
      <div className="split">
        <section className="panel form-stack">
          <h2>
            <CodeXml /> Upstream Supplier Reseller API
          </h2>
          <p className="muted">
            Enter the supplier API where keys are pulled from when your users click <b>PAY NOW</b>. Your own
            sub-resellers use your separate endpoint <code>/api/v1/ffslaves</code> (with{' '}
            <code>ffs_live_</code> keys).
          </p>
          <Field
            label="Supplier API Endpoint URL"
            hint="Must be a public HTTPS URL supporting action=balance, catalog, buy."
          >
            <input
              type="url"
              name="providerUrl"
              defaultValue={config.providerUrl}
              placeholder="https://mswpannel.shop/api/reseller_v1.php"
              maxLength={500}
            />
          </Field>
          <Field label="Supplier API Key" hint="Encrypted on server. Leave blank to keep the stored key.">
            <input
              type="password"
              autoComplete="new-password"
              name="provider"
              placeholder={config.providerSet ? 'Connected · Enter to replace' : 'Enter supplier API key'}
            />
          </Field>
          <label className="toggle">
            <input type="checkbox" name="providerEnabled" defaultChecked={config.providerEnabled} />
            Enable live key delivery from this supplier API
          </label>
          {config.providerSet && (
            <label className="toggle">
              <input type="checkbox" name="removeProvider" />
              Disconnect supplier API
            </label>
          )}
          <div className="row">
            <Button
              tone="muted"
              disabled={!config.providerSet}
              busy={test.busy}
              onClick={() =>
                test.run(async () => {
                  const result = await request('provider-balance');
                  setBalance(result.balance ?? null);
                })
              }
            >
              Check Balance
            </Button>
            <Button tone="muted" disabled={!config.providerSet} onClick={() => setSync(true)}>
              <RefreshCw size={16} />
              Sync Catalog
            </Button>
          </div>
          {balance !== null && <strong>Supplier balance: {money(balance)}</strong>}
          {!sync && <ErrorLine message={test.error} />}
        </section>
        <section className="panel form-stack">
          <h2>
            <MessageCircle /> Telegram Bot
          </h2>
          <p className="muted">
            Users link their account from <b>Profile → Connect Telegram Bot</b> and press <b>Start</b> to view{' '}
            <code>/balance</code>, <code>/history</code>, <code>/keys</code>, <code>/profile</code> and get
            instant key &amp; deposit alerts.
          </p>
          <Field label="Bot Token (from @BotFather)">
            <input
              name="bot"
              type="password"
              autoComplete="new-password"
              placeholder={config.botSet ? 'Saved · Enter to replace' : '123456789:ABCdef...'}
            />
          </Field>
          <Field label="Bot Username" hint="Auto-detected when you save a valid token, or enter manually.">
            <input
              name="botUsername"
              defaultValue={config.botUsername}
              placeholder="yourstore_bot"
              maxLength={64}
            />
          </Field>
          <Field label="Admin Alert Chat ID" hint="Optional: receive new deposit, request & order alerts.">
            <input name="botChat" defaultValue={config.botChat} placeholder="Chat ID or @channel" />
          </Field>
          {config.botSet && (
            <label className="toggle">
              <input type="checkbox" name="removeBot" />
              Disconnect bot
            </label>
          )}
          <div className="form-stack" style={{ gap: 8 }}>
            <Field
              label="Public Website URL (for Telegram Webhook)"
              hint={
                config.botWebhookUrl
                  ? `Active webhook: ${config.botWebhookUrl}`
                  : 'Save your bot token, then click Activate Webhook on your live HTTPS domain.'
              }
            >
              <input
                type="url"
                value={webhookOrigin}
                onChange={(e) => setWebhookOrigin(e.target.value)}
                placeholder={origin || 'https://yourdomain.com'}
              />
            </Field>
            <div className="row">
              <Button
                tone="muted"
                disabled={!config.botSet}
                busy={hookTask.busy}
                onClick={() =>
                  hookTask.run(async () => {
                    await request('setup-webhook', { origin: webhookOrigin.trim() || origin });
                  })
                }
              >
                <Link2 size={16} />
                Activate Webhook
              </Button>
              <Button
                tone="muted"
                disabled={!config.botSet || !config.botChat}
                busy={botTask.busy}
                onClick={() =>
                  botTask.run(async () => {
                    await request('test-bot');
                  })
                }
              >
                <Send size={16} />
                Send Test
              </Button>
            </div>
          </div>
          <ErrorLine message={hookTask.error || botTask.error} />
        </section>
      </div>
      <section className="panel form-stack">
        <h2>
          <Settings />
          Support &amp; Membership
        </h2>
        <div className="row stretch">
          <Field label="Support Telegram">
            <input name="telegram" placeholder="@username" defaultValue={state.telegram} />
          </Field>
          <Field label="Support email (optional)">
            <input
              type="email"
              name="supportEmail"
              placeholder="support@yourstore.com"
              defaultValue={state.supportEmail}
            />
          </Field>
          <Field label="VIP coupon">
            <input
              name="coupon"
              maxLength={40}
              placeholder="Leave empty to disable"
              defaultValue={config.coupon}
            />
          </Field>
        </div>
        <small>
          All user verifications, deposits, and requests are managed manually from this Control Center — no
          Gmail or SMTP is required. Users who deposit ₹50+ automatically upgrade to VIP Reseller pricing;
          users below ₹50 see normal customer pricing. Save your changes before testing a connection.
        </small>
        <ErrorLine message={task.error} />
        <Button type="submit" busy={task.busy}>
          <Plug size={16} />
          Save Connections
        </Button>
      </section>
      {sync && (
        <Dialog title="Sync Catalog" icon={RefreshCw} close={() => setSync(false)} locked={test.busy}>
          <div className="form-stack">
            <p>
              Match the saved supplier catalog by PID and exact duration. Updates stock and maintenance for
              API products only. Local keys, names, and user-specific custom prices are unaffected.
            </p>
            <label className="toggle">
              <input type="checkbox" checked={prices} onChange={(e) => setPrices(e.target.checked)} /> Also
              update Normal &amp; Reseller prices from supplier
            </label>
            <ErrorLine message={test.error} />
            <Button
              busy={test.busy}
              onClick={() =>
                test.run(async () => {
                  await request('catalog-sync', { prices });
                  setSync(false);
                })
              }
            >
              Confirm Sync
            </Button>
          </div>
        </Dialog>
      )}
    </form>
  );
}
