import type { Category, Product, Rules, TelegramPrefs } from './catalog-types';

export type Viewer = {
  id: string;
  username: string;
  email: string;
  admin: boolean;
  verified: boolean;
  vip: boolean;
  invite: string;
  balance: number;
  deposited: number;
  accessHint: string | null;
  createdAt: string;
  tgConnected: boolean;
  tgUsername: string;
  tgFirstName: string;
  tgChatId: string | null;
  tgPrefs: TelegramPrefs;
};
export type Customer = Viewer & { suspended: boolean; rules: Rules; granted: boolean };
export type Purchase = {
  id: string;
  userId: string;
  productId: string;
  name: string;
  pid: number;
  duration: string;
  amount: number;
  status: 'pending' | 'delivered' | 'review' | 'refunded';
  license: string | null;
  note: string;
  createdAt: string;
  downloadUrl?: string;
  tutorialUrl?: string;
};
export type Deposit = {
  id: string;
  userId: string;
  amount: number;
  reference: string;
  proof: string;
  status: 'pending' | 'approved' | 'rejected';
  note: string;
  createdAt: string;
};
export type WalletEntry = {
  id: string;
  userId: string;
  kind: 'purchase' | 'adjustment' | 'deposit' | 'refund';
  amount: number;
  balance: number;
  reference: string | null;
  label: string;
  createdAt: string;
};
export type UserRequestItem = {
  id: string;
  userId: string;
  kind: 'verification' | 'other';
  subject: string;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  reply: string;
  createdAt: string;
};
export type Management = {
  users: Customer[];
  providerUrl: string;
  providerSet: boolean;
  providerEnabled: boolean;
  botSet: boolean;
  botUsername: string;
  botWebhookUrl: string;
  botChat: string;
  coupon: string;
};
export type StoreState = {
  user: Viewer | null;
  products: Product[];
  categories: Category[];
  upi: string;
  qr: string;
  telegram: string;
  supportEmail: string;
  botUsername: string;
  orders: Purchase[];
  deposits: Deposit[];
  entries: WalletEntry[];
  requests: UserRequestItem[];
  referrals: { username: string; qualified: boolean; createdAt: string }[];
  management: Management | null;
};
export type Result = {
  message?: string;
  order?: Purchase;
  accessKey?: string;
  count?: number;
  balance?: number;
  username?: string;
  linkUrl?: string;
  botUsername?: string;
  webhookUrl?: string;
};
export type Tab = 'shop' | 'keys' | 'wallet' | 'history' | 'profile' | 'support' | 'api' | 'vip' | 'referral';
export const paths: Record<Tab, string> = {
  shop: 'shop',
  keys: 'my-keys',
  wallet: 'wallet',
  history: 'wallet-ledger',
  profile: 'profile',
  support: 'support',
  api: 'api-access',
  vip: 'reseller-benefits',
  referral: 'referral',
};
export const categoryPaths: Record<string, string> = {
  vip: 'vip-injectors',
  root: 'root-panels',
  non_root: 'non-root-panels',
  ios: 'ios-bypass',
  pc: 'pc-panels',
  pubg: 'pubg',
};
