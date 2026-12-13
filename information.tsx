'use client';

import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CodeXml,
  Crown,
  Headset,
  KeyRound,
  Mail,
  MessageCircle,
  Play,
  Server,
  ShieldCheck,
  ShoppingCart,
  Terminal,
  Wallet,
  Zap,
} from 'lucide-react';
import { money } from '@/lib/catalog-types';
import {
  Button,
  Copy,
  Dialog,
  ErrorLine,
  Field,
  SearchBox,
  Title,
  useOrigin,
  useStore,
  useTask,
} from './shared';
import { UpgradeBanner } from './shop';

function Support() {
  const { state, go } = useStore();
  const faq = [
    [
      'How fast do I get my license key after paying?',
      'A confirmed order shows your key on screen and in My Keys. If the provider does not confirm delivery, the order goes to review. Do not order again while a review is pending.',
    ],
    [
      'How do I top up my wallet balance?',
      'Choose Recharge Wallet, select an amount, pay via UPI and enter the UTR from your receipt. You can attach a screenshot. Your balance updates as soon as the payment is approved.',
    ],
    [
      'Where can I check a payment or a refund?',
      'Open History to see payment requests, wallet credits, purchases and refunds. Include the transaction reference if you contact support.',
    ],
    [
      'How do I become a VIP Reseller?',
      'Deposit ₹50 or more in verified wallet deposits (or redeem a valid VIP coupon from your profile). Deposits below ₹50 stay on normal user pricing. Once upgraded, you unlock wholesale reseller prices and the FF PANEL SLAVES Reseller API.',
    ],
    [
      'What does under maintenance mean?',
      'New purchases are paused for this product or plan. Choose a different duration or check back when it becomes available.',
    ],
  ];
  return (
    <>
      <Title icon={Headset} accent="Customer" description="Find an answer or get help with your account.">
        Support
      </Title>
      <div className="stack">
        <div className="row">
          <Button tone="muted" onClick={() => go('keys')}>
            <KeyRound size={17} />
            My Keys
          </Button>
          <Button tone="muted" onClick={() => go('wallet')}>
            <Wallet size={17} />
            Recharge Wallet
          </Button>
          {state.telegram && (
            <a
              className="btn btn-green"
              href={'https://t.me/' + state.telegram}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={18} />
              Telegram Support
            </a>
          )}
          {state.supportEmail && (
            <a className="btn btn-green" href={'mailto:' + state.supportEmail}>
              <Mail size={17} />
              Email Support
            </a>
          )}
        </div>
        <section className="panel faq">
          <h2>
            <BookOpen />
            Frequently Asked Questions
          </h2>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </div>
    </>
  );
}

function PriceComparison() {
  const { state, sign } = useStore();
  const [query, set] = useState('');
  if (!state.user)
    return (
      <section className="panel empty compact">
        <KeyRound />
        <h2>Live Price Comparison</h2>
        <p>Sign in to compare Normal User prices vs. VIP Reseller wholesale prices.</p>
        <Button onClick={() => sign('login')}>Sign In</Button>
      </section>
    );
  const filtered = state.products.filter((p) =>
    (p.name + ' ' + p.pid).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="panel stack">
      <div>
        <h2>
          <Crown /> Live Price Comparison (Normal vs. VIP Reseller)
        </h2>
        <p className="muted" style={{ marginTop: 4 }}>
          See how much you save on every panel duration once you deposit ₹50+ and become a VIP Reseller.
        </p>
      </div>
      <SearchBox value={query} set={set} placeholder="Search panel name or PID..." />
      <div className="table-wrap">
        <table className="compare-table">
          <thead>
            <tr>
              <th>Panel Name</th>
              <th>Duration</th>
              <th>Normal Price</th>
              <th>VIP Reseller</th>
              <th>Your Savings</th>
            </tr>
          </thead>
          <tbody>
            {filtered.flatMap((p) =>
              p.plans.map((plan) => {
                const retail = plan.retailPrice ?? plan.price;
                const vip = plan.vipPrice ?? plan.price;
                const saved = Math.max(0, retail - vip);
                return (
                  <tr key={`${p.id}-${plan.duration}`}>
                    <td>
                      <b>{p.name}</b>
                      <small>PID {p.pid}</small>
                    </td>
                    <td>{plan.duration}</td>
                    <td className="muted">{money(retail)}</td>
                    <td>
                      <strong>{money(vip)}</strong>
                    </td>
                    <td className={saved > 0 ? 'savings' : 'muted'}>
                      {saved > 0 ? `Save ${money(saved)}` : '—'}
                    </td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function VIP() {
  return (
    <>
      <Title
        icon={Crown}
        accent="Reseller"
        description="Deposit ₹50+ to automatically upgrade to VIP Reseller and unlock wholesale prices."
      >
        Benefits
      </Title>
      <UpgradeBanner />
      <div className="feature-grid">
        <div className="panel">
          <Zap />
          <h2>Wholesale pricing</h2>
          <p>
            Deposit ₹50+ to buy at VIP Reseller rates. Deposits below ₹50 see normal customer prices. Keep
            100% of your profit when reselling.
          </p>
        </div>
        <div className="panel">
          <Server />
          <h2>FF PANEL SLAVES API</h2>
          <p>
            Connect your own website, Telegram bot, or Discord bot using your personal{' '}
            <code>ffs_live_</code> API key and sell at any price you choose.
          </p>
        </div>
        <div className="panel">
          <ShieldCheck />
          <h2>Automatic activation</h2>
          <p>
            No subscription fee. The ₹50+ you deposit stays in your wallet to buy keys at reseller rates
            immediately after verification.
          </p>
        </div>
      </div>
      <PriceComparison />
    </>
  );
}

type SandboxCatalogProduct = {
  pid: number;
  name: string;
  is_maintenance: boolean;
  durations: { duration: string; price: number; stock: number; maintenance: boolean }[];
};

function ApiSandbox({ endpoint, generatedKey }: { endpoint: string; generatedKey: string }) {
  const { notify, refresh } = useStore();
  const [apiKey, setApiKey] = useState('');
  const [bal, setBal] = useState<string>('₹--.--');
  const [pid, setPid] = useState('');
  const [duration, setDuration] = useState('');
  const [androidId, setAndroidId] = useState('');
  const [catalog, setCatalog] = useState<SandboxCatalogProduct[]>([]);
  const [raw, setRaw] = useState(
    '// Ready for testing. Paste your ffs_live_ API key and run Balance, Catalog, Orders, or Buy Key.',
  );
  const [deliveredKey, setDeliveredKey] = useState('');
  const task = useTask();

  async function callApi(payload: Record<string, string>) {
    const key = apiKey.trim();
    if (!key) throw Error('Enter your ffs_live_ API key first.');
    const res = await fetch('/api/v1/ffslaves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-FFSLAVES-KEY': key },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({ status: 'error', message: 'Invalid JSON response' }))) as Record<
      string,
      unknown
    >;
    setRaw(JSON.stringify(data, null, 2));
    return { ok: res.ok, data };
  }

  function runBalance() {
    void task.run(async () => {
      const { data } = await callApi({ action: 'balance' });
      if (data.status === 'success' && typeof data.balance === 'number') {
        setBal(`₹${data.balance.toFixed(2)}`);
        notify('Balance fetched!');
      } else {
        throw Error(String(data.message || 'Could not fetch balance.'));
      }
    });
  }

  function runCatalog() {
    void task.run(async () => {
      const { data } = await callApi({ action: 'catalog' });
      if (data.status === 'success' && Array.isArray(data.products)) {
        setCatalog(data.products as SandboxCatalogProduct[]);
        notify(`Loaded ${data.products.length} products.`);
      } else {
        throw Error(String(data.message || 'Could not fetch catalog.'));
      }
    });
  }

  function runOrders() {
    void task.run(async () => {
      const { data } = await callApi({ action: 'orders' });
      if (data.status === 'success') notify('Order history loaded in console.');
      else throw Error(String(data.message || 'Could not fetch orders.'));
    });
  }

  function runBuy(e: FormEvent) {
    e.preventDefault();
    setDeliveredKey('');
    void task.run(async () => {
      const { data } = await callApi({
        action: 'buy',
        product_id: pid.trim(),
        duration: duration.trim(),
        quantity: '1',
        ...(androidId.trim() ? { android_id: androidId.trim() } : {}),
        request_id: crypto.randomUUID(),
      });
      if (data.status === 'success' && typeof data.key === 'string') {
        setDeliveredKey(data.key);
        if (typeof data.remaining_balance === 'number') setBal(`₹${data.remaining_balance.toFixed(2)}`);
        notify('Key purchased & delivered!');
        void refresh().catch(() => {});
      } else {
        throw Error(String(data.message || 'Purchase failed.'));
      }
    });
  }

  return (
    <section className="panel stack">
      <div>
        <h2>
          <Play /> Live API Testing Sandbox
        </h2>
        <p className="muted" style={{ marginTop: 4 }}>
          Test your <code>{endpoint}</code> integration directly in the browser.
        </p>
      </div>
      <div className="row">
        <input
          className="fit"
          type="password"
          autoComplete="off"
          placeholder="Paste your ffs_live_... API key"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        {generatedKey && (
          <Button tone="muted" className="small" onClick={() => setApiKey(generatedKey)}>
            Auto-Fill My Key
          </Button>
        )}
      </div>
      <ErrorLine message={task.error} />
      <div className="split">
        <div className="summary">
          <h3>1. Check Wallet Balance</h3>
          <small>
            <code>action=balance</code> · <code>action=orders</code>
          </small>
          <div className="wallet-balance" style={{ padding: 14 }}>
            <p>ACCOUNT BALANCE</p>
            <b style={{ fontSize: 26 }}>{bal}</b>
          </div>
          <div className="row stretch">
            <Button tone="muted" className="small" busy={task.busy} onClick={runBalance}>
              Get Balance
            </Button>
            <Button tone="muted" className="small" disabled={task.busy} onClick={runOrders}>
              My Orders
            </Button>
          </div>
        </div>
        <form className="summary" onSubmit={runBuy}>
          <h3>2. Purchase / Buy Key</h3>
          <small>
            <code>action=buy</code> — deducts your reseller rate from your wallet
          </small>
          <div className="row stretch">
            <input
              placeholder="PID (e.g. 101)"
              value={pid}
              onChange={(e) => setPid(e.target.value)}
              required
            />
            <input
              placeholder="Duration (e.g. 1 Day)"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              required
            />
          </div>
          <input
            placeholder="Android ID (optional)"
            value={androidId}
            onChange={(e) => setAndroidId(e.target.value)}
          />
          <Button type="submit" className="small" busy={task.busy}>
            <ShoppingCart size={15} /> Buy Key Now
          </Button>
          {deliveredKey && (
            <div className="delivery-key-box" style={{ margin: 0, padding: 10 }}>
              <code className="delivery-key-text" style={{ fontSize: 13 }}>
                {deliveredKey}
              </code>
              <Copy value={deliveredKey} small />
            </div>
          )}
        </form>
      </div>
      <div className="form-stack">
        <div className="panel-heading">
          <h3>3. Live Product Catalog (Click a duration to autofill)</h3>
          <Button tone="muted" className="small" busy={task.busy} onClick={runCatalog}>
            Fetch Catalog
          </Button>
        </div>
        {catalog.length > 0 && (
          <div className="list" style={{ maxHeight: 320, overflowY: 'auto' }}>
            {catalog.map((p) => (
              <div className="rate-row" key={p.pid}>
                <div>
                  <b>{p.name}</b>
                  <small>
                    PID {p.pid}
                    {p.is_maintenance ? ' · Maintenance' : ''}
                  </small>
                </div>
                <div className="row">
                  {p.durations.map((d) => (
                    <Button
                      key={d.duration}
                      tone="muted"
                      className="small"
                      disabled={p.is_maintenance || d.maintenance || d.stock <= 0}
                      onClick={() => {
                        setPid(String(p.pid));
                        setDuration(d.duration);
                        notify(`Selected PID ${p.pid} (${d.duration})`);
                      }}
                    >
                      {d.duration} <strong>₹{d.price}</strong>
                    </Button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="form-stack">
        <div className="panel-heading">
          <h3>
            <Terminal size={16} /> Raw API JSON Response Console
          </h3>
          <Copy value={raw} label="Copy JSON" />
        </div>
        <pre className="api-console">{raw}</pre>
      </div>
    </section>
  );
}

function APIAccess() {
  const {
    state: { user },
    go,
    request,
  } = useStore();
  const task = useTask();
  const [key, setKey] = useState('');
  const [confirm, setConfirm] = useState<'rotate' | 'revoke' | null>(null);
  const [lang, setLang] = useState<'php' | 'node' | 'python'>('php');
  const url = useOrigin() + '/api/v1/ffslaves';

  const snippets = {
    php: `<?php
$endpoint = '${url}';
$apiKey   = 'ffs_live_YOUR_API_KEY';

$postData = [
    'action'       => 'buy',        // balance | catalog | buy | orders
    'product_id'   => '101',
    'duration'     => '1 Day',      // exact duration name from catalog
    'quantity'     => 1,
    'android_id'   => '',           // optional device ID
    'customer_ref' => 'ORD-1001',   // optional: your site's order ID
];

$ch = curl_init($endpoint);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST           => true,
    CURLOPT_POSTFIELDS     => http_build_query($postData),
    CURLOPT_HTTPHEADER     => [
        'Content-Type: application/x-www-form-urlencoded',
        'X-FFSLAVES-KEY: ' . $apiKey,
    ],
    CURLOPT_TIMEOUT        => 30,
]);
$result = json_decode(curl_exec($ch), true);
curl_close($ch);

if (($result['status'] ?? '') === 'success') {
    echo "Key: " . $result['key'] . "\\n";
    echo "Charged (your reseller rate): ₹" . $result['charged_amount'] . "\\n";
    echo "Remaining Balance: ₹" . $result['remaining_balance'] . "\\n";
} else {
    echo "Error: " . ($result['message'] ?? 'Purchase failed') . "\\n";
}`,
    node: `const res = await fetch('${url}', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-FFSLAVES-KEY': process.env.FFSLAVES_API_KEY, // ffs_live_...
    'Idempotency-Key': crypto.randomUUID(),
  },
  body: JSON.stringify({
    action: 'buy',        // 'balance' | 'catalog' | 'buy' | 'orders'
    product_id: 101,
    duration: '1 Day',    // exact duration name from catalog
    quantity: 1,
    android_id: '',       // optional
    customer_ref: 'ORD-1001',
  }),
});
const data = await res.json();
if (data.status === 'success') {
  console.log('Delivered key:', data.key);
  console.log('Charged:', data.charged_amount, 'Remaining:', data.remaining_balance);
}`,
    python: `import requests, uuid

res = requests.post(
    '${url}',
    headers={
        'X-FFSLAVES-KEY': 'ffs_live_YOUR_API_KEY',
        'Idempotency-Key': str(uuid.uuid4()),
    },
    json={
        'action': 'buy',      # balance | catalog | buy | orders
        'product_id': 101,
        'duration': '1 Day',
        'quantity': 1,
    },
    timeout=30,
)
data = res.json()
print(data.get('key') if data.get('status') == 'success' else data)`,
  };

  async function issue(revoke: boolean) {
    const result = await request('change-access', { revoke });
    setKey(result.accessKey || '');
    setConfirm(null);
  }
  return (
    <>
      <Title
        icon={CodeXml}
        accent="Developer & Reseller"
        description="Connect your own website or bot to FF PANEL SLAVES. Pay your set reseller rate and sell at any price you want."
      >
        API
      </Title>
      <div className="stack">
        <section className="panel form-stack">
          <h2>
            <KeyRound /> Your FF PANEL SLAVES API Key
          </h2>
          <div className="copy-box">
            <code>POST {url}</code>
            <Copy value={url} small />
          </div>
          {user?.vip ? (
            <>
              <div className="copy-box">
                <code>
                  {key || (user.accessHint ? 'ffs_live_••••••••••••' + user.accessHint : 'No key generated')}
                </code>
                {key && <Copy value={key} />}
              </div>
              <p className="muted">
                {key
                  ? 'Copy this key now — it will not be shown again! Whenever your website or bot orders a key, we deduct only your reseller price (or custom price set by admin) from your wallet. You charge your own buyers whatever price you want.'
                  : 'Keep your ffs_live_ key on your backend server. Authenticate via the X-FFSLAVES-KEY header (or api_key parameter). Orders deduct your reseller rate from your wallet; you resell at your own price.'}
              </p>
              <div className="row">
                <Button
                  busy={task.busy}
                  onClick={() => (user.accessHint ? setConfirm('rotate') : task.run(() => issue(false)))}
                >
                  {user.accessHint ? 'Rotate Key' : 'Generate API Key'}
                </Button>
                {user.accessHint && (
                  <Button tone="danger" onClick={() => setConfirm('revoke')}>
                    Revoke Key
                  </Button>
                )}
              </div>
              {!confirm && <ErrorLine message={task.error} />}
            </>
          ) : (
            <>
              <p className="muted">
                Deposit ₹50+ to unlock VIP Reseller status and generate your own <code>ffs_live_</code> API
                key.
              </p>
              <Button tone="gold" onClick={() => go('vip')}>
                Reseller Benefits <ArrowRight size={16} />
              </Button>
            </>
          )}
        </section>

        <section className="panel form-stack docs">
          <h2>
            <CodeXml /> API Reference &amp; Code Examples
          </h2>
          <p>
            Send JSON or <code>application/x-www-form-urlencoded</code> to <code>{url}</code> with header{' '}
            <code>X-FFSLAVES-KEY: ffs_live_...</code> (or <code>api_key</code> in the body). This API is
            completely independent from any upstream provider — it bills your FF PANEL SLAVES wallet at the
            exact rate assigned to your account.
          </p>
          <div className="split">
            <div>
              <h3>1. Check Balance</h3>
              <code>action=balance</code>
              <p>Returns wallet balance (INR), tier, user_id, username, email, and total_deposited.</p>
            </div>
            <div>
              <h3>2. Fetch Catalog</h3>
              <code>action=catalog</code>
              <p>Returns PIDs, status, your reseller price, suggested retail_price, stock &amp; maintenance.</p>
            </div>
            <div>
              <h3>3. Buy License Key</h3>
              <code>action=buy &amp; product_id=101 &amp; duration=1 Day</code>
              <p>
                Optional: <code>android_id</code>, <code>customer_ref</code>, and UUID{' '}
                <code>Idempotency-Key</code> header. Returns <code>key</code>, <code>keys</code>,{' '}
                <code>charged_amount</code>, and <code>remaining_balance</code>.
              </p>
            </div>
            <div>
              <h3>4. Order History</h3>
              <code>action=orders</code>
              <p>Returns your 50 most recent API &amp; store orders with delivered keys and status.</p>
            </div>
          </div>
          <div className="auth-tabs" style={{ marginBottom: 0 }}>
            <button type="button" className={lang === 'php' ? 'active' : ''} onClick={() => setLang('php')}>
              PHP cURL
            </button>
            <button type="button" className={lang === 'node' ? 'active' : ''} onClick={() => setLang('node')}>
              Node.js
            </button>
            <button
              type="button"
              className={lang === 'python' ? 'active' : ''}
              onClick={() => setLang('python')}
            >
              Python
            </button>
          </div>
          <div className="code-wrap">
            <Copy value={snippets[lang]} label="Copy code" />
            <pre className="api-console">{snippets[lang]}</pre>
          </div>
        </section>

        <ApiSandbox endpoint={url} generatedKey={key} />
      </div>
      {confirm && (
        <Dialog
          title={confirm === 'rotate' ? 'Rotate API key?' : 'Revoke API key?'}
          icon={KeyRound}
          close={() => setConfirm(null)}
        >
          <div className="form-stack">
            <p>Any website or bot using your current key will stop working immediately.</p>
            <ErrorLine message={task.error} />
            <Button
              tone="danger"
              busy={task.busy}
              onClick={() => task.run(() => issue(confirm === 'revoke'))}
            >
              <CheckCircle2 size={17} />
              Confirm
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
export function Information() {
  const { tab } = useStore();
  return (
    <div className="sub-page">{tab === 'vip' ? <VIP /> : tab === 'api' ? <APIAccess /> : <Support />}</div>
  );
}
