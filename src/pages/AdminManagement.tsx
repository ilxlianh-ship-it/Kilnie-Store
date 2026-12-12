import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { Product, OrderRecord, StoreSettings, PaymentCapabilities } from '../types';
import {
  Shield, RefreshCw, Check, AlertCircle, Edit2, X, Lock, LogOut,
  Database, Package, Settings as SettingsIcon, Plus, Trash2, Mail, Users, Radio
} from 'lucide-react';

interface CustomerSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  country: string;
  currency: string;
  language: string;
  newsletterSubscribed: boolean;
  deletionRequestedAt: string | null;
  createdAt: string;
  orderCount: number;
  totalSpentUSD: number;
}

interface PrintfulSyncLogEntry {
  timestamp: string;
  totalFound: number;
  importedCount: number;
  failedCount: number;
  errors: string[];
  status: 'idle' | 'success' | 'partial' | 'failed';
}

interface AdminStatus {
  printful: {
    apiKeyConfigured: boolean;
    connected: boolean;
    storeName?: string;
    storeId?: number | string;
    configuredStoreId?: string;
    storeIdMatches?: boolean;
    availableStores?: { id: number | string; name: string }[];
    hasSyncProductsPermission?: boolean;
    syncProductsError?: string;
    hasWebhooksPermission?: boolean;
    webhooksError?: string;
    webhookRegistered?: boolean;
    webhookUrl?: string;
    webhookEvents?: string[];
    totalProductsCount?: number;
    error?: string;
    lastSync?: PrintfulSyncLogEntry;
  };
  supabase: {
    configured: boolean;
    connected: boolean;
    error?: string;
  };
  saspay?: PaymentCapabilities & {
    connected?: boolean;
    error?: string;
  };
  emailConfigured: boolean;
  fxSource?: string;
}

export const AdminManagement: React.FC = () => {
  const { showToast, navigate, storeSettings, refreshStoreSettings } = useStore();

  // Bearer token kept strictly in React state memory
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{ envConfigured: boolean; needsSetup: boolean } | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<'products' | 'orders' | 'customers' | 'settings'>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [registeringWebhook, setRegisteringWebhook] = useState(false);
  const [showSyncErrors, setShowSyncErrors] = useState(false);
  const [checkingSasPay, setCheckingSasPay] = useState(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newImageUrl, setNewImageUrl] = useState('');

  const [settingsForm, setSettingsForm] = useState<StoreSettings>(storeSettings);

  useEffect(() => {
    setSettingsForm(storeSettings);
  }, [storeSettings]);

  useEffect(() => {
    fetch('/api/admin/auth/status')
      .then(res => res.json())
      .then(data => setAuthStatus({ envConfigured: data.envConfigured, needsSetup: data.needsSetup }))
      .catch(err => console.error(err));
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    loadDashboardData(adminToken);
  }, [adminToken]);

  const loadDashboardData = (token: string) => {
    setLoading(true);
    Promise.all([
      fetch('/api/admin/products', { headers: { Authorization: `Bearer ${token}` } }).then(async r => {
        if (r.status === 401) throw new Error('Session expired');
        return r.json();
      }),
      fetch('/api/admin/status', { headers: { Authorization: `Bearer ${token}` } }).then(async r => {
        if (r.status === 401) throw new Error('Session expired');
        return r.json();
      }),
      fetch('/api/admin/orders', { headers: { Authorization: `Bearer ${token}` } }).then(async r => {
        if (r.status === 401) throw new Error('Session expired');
        return r.json();
      }),
      fetch('/api/admin/customers', { headers: { Authorization: `Bearer ${token}` } }).then(async r => {
        if (r.status === 401) throw new Error('Session expired');
        return r.json();
      })
    ])
      .then(([prodData, statusData, ordersData, customersData]) => {
        setProducts(Array.isArray(prodData) ? prodData : []);
        setStatus(statusData);
        setOrders(Array.isArray(ordersData) ? ordersData : []);
        setCustomers(Array.isArray(customersData) ? customersData : []);
        setLoading(false);
      })
      .catch(err => {
        setLoading(false);
        if (err.message === 'Session expired') {
          setAdminToken(null);
        }
        showToast(err.message || 'Failed to load management data', 'error');
      });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (authStatus?.needsSetup) {
      if (passcodeInput.length < 8) {
        setAuthError('Password must be at least 8 characters.');
        return;
      }
      if (passcodeInput !== confirmPasscodeInput) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthLoading(true);
    const endpoint = authStatus?.needsSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passcodeInput })
      });
      const data = await res.json();
      setAuthLoading(false);
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setAdminToken(data.token);
      setAuthStatus({ envConfigured: authStatus?.envConfigured ?? false, needsSetup: false });
    } catch {
      setAuthLoading(false);
      setAuthError('Unable to reach server.');
    }
  };

  const handleSyncPrintful = () => {
    if (!adminToken) return;
    setSyncing(true);
    fetch('/api/printful/sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Printful sync failed.');
        return data;
      })
      .then(data => {
        setSyncing(false);
        showToast(data.message, data.failedCount > 0 ? 'error' : 'success');
        loadDashboardData(adminToken);
      })
      .catch(err => {
        setSyncing(false);
        showToast(err.message || 'Printful sync error.', 'error');
      });
  };

  const handleRegisterWebhook = async () => {
    if (!adminToken) return;
    setRegisteringWebhook(true);
    try {
      const res = await fetch('/api/admin/printful/register-webhook', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const data = await res.json();
      setRegisteringWebhook(false);
      if (!res.ok) {
        showToast(data.error || 'Failed to register Printful webhook.', 'error');
        return;
      }
      showToast(data.message || 'Printful webhook registered cleanly.', 'success');
      loadDashboardData(adminToken);
    } catch {
      setRegisteringWebhook(false);
      showToast('Network error registering Printful webhook.', 'error');
    }
  };

  const handleSaveProduct = (prod: Product) => {
    if (!adminToken) return;
    fetch(`/api/admin/products/${prod.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify(prod)
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update product');
        return data;
      })
      .then(() => {
        showToast('Product updated successfully.', 'success');
        setEditingProduct(null);
        loadDashboardData(adminToken);
      })
      .catch(err => showToast(err.message || 'Failed to update product', 'error'));
  };

  const handleSyncOrderFulfillment = async (orderId: string) => {
    if (!adminToken) return;
    setSyncingOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/sync-fulfillment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const data = await res.json();
      setSyncingOrderId(null);
      if (!res.ok) {
        showToast(data.error || 'Failed to sync fulfillment.', 'error');
        return;
      }
      showToast('Order fulfillment status refreshed.', 'success');
      loadDashboardData(adminToken);
    } catch {
      setSyncingOrderId(null);
      showToast('Network error syncing order.', 'error');
    }
  };

  const handleVerifySasPay = async () => {
    if (!adminToken) return;
    setCheckingSasPay(true);
    try {
      const res = await fetch('/api/admin/saspay/verify-connection', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const data = await res.json();
      setCheckingSasPay(false);
      if (data.capabilities) {
        setStatus(prev =>
          prev
            ? {
                ...prev,
                saspay: {
                  ...data.capabilities,
                  connected: data.connected,
                  error: data.error
                }
              }
            : prev
        );
      }
      if (data.connected) {
        showToast(`SasPay (${data.environment}) API connected cleanly.`, 'success');
      } else {
        showToast(data.error || 'SasPay connection check failed.', 'error');
      }
    } catch {
      setCheckingSasPay(false);
      showToast('Unable to verify SasPay connection.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify(settingsForm)
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to update settings.', 'error');
        return;
      }
      refreshStoreSettings();
      showToast('Store settings saved.', 'success');
    } catch {
      showToast('Unable to save store settings.', 'error');
    }
  };

  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto px-4 py-20">
        <div className="bg-white rounded-3xl p-8 border border-[#F2C6D8]/40 shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#34313A] text-white flex items-center justify-center">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="font-serif text-2xl font-medium">
              {authStatus?.needsSetup ? 'Initialize KILNIE Store Management' : 'KILNIE Private Store Management'}
            </h1>
            <p className="text-xs text-[#85808A]">
              {authStatus?.needsSetup
                ? 'Set a private store owner password (min. 8 characters) to lock and protect catalog, orders, & Printful controls.'
                : 'Enter the store owner passcode to manage products, pricing, orders, and Printful synchronization.'}
            </p>
          </div>

          {authError && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">
                {authStatus?.needsSetup ? 'Create Owner Password' : 'Store Owner Passcode'}
              </label>
              <input
                type="password"
                required
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>

            {authStatus?.needsSetup && (
              <div>
                <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">
                  Confirm Owner Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading || authStatus === null}
              className="w-full py-3.5 bg-[#34313A] hover:bg-black text-white rounded-full text-xs font-semibold shadow-md transition-colors disabled:opacity-50"
            >
              {authLoading ? 'Verifying...' : authStatus?.needsSetup ? 'Set Password & Enter' : 'Unlock Management'}
            </button>
          </form>

          <button
            onClick={() => navigate('home')}
            className="w-full text-center text-xs text-[#85808A] hover:text-[#34313A]"
          >
            Return to Storefront
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-[#34313A] text-white flex items-center justify-center">
            <Shield className="w-7 h-7" />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-medium">KILNIE Private Store Management</h1>
            <p className="text-xs text-[#85808A]">Manage synchronized Printful products, selling prices, customer orders, and store settings.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('shop')}
            className="px-5 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold hover:bg-[#F7DDE8]/50"
          >
            View Storefront
          </button>
          <button
            onClick={() => setAdminToken(null)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-rose-50 text-rose-600 rounded-full text-xs font-semibold hover:bg-rose-100"
          >
            <LogOut className="w-3.5 h-3.5" /> Lock
          </button>
        </div>
      </div>

      {/* Live Integration Status Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs uppercase tracking-widest text-[#85808A] font-semibold">Printful API &amp; Sync</span>
              <h3 className="font-serif text-xl font-medium mt-1">
                {status?.printful.connected ? (status.printful.storeName || 'Connected Store') : 'Printful Connection'}
              </h3>
              {status?.printful.storeId && (
                <p className="text-[11px] text-[#85808A] mt-0.5">
                  Store ID: <span className="font-mono text-[#34313A]">{status.printful.storeId}</span>
                  {status.printful.configuredStoreId && (
                    <span> (Env: <span className="font-mono">{status.printful.configuredStoreId}</span>)</span>
                  )}
                </p>
              )}
            </div>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              status?.printful.connected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}>
              {status?.printful.connected ? <Check className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              {status?.printful.connected ? 'Verified Connected' : status?.printful.apiKeyConfigured ? 'Connection Error' : 'PRINTFUL_API_KEY Missing'}
            </span>
          </div>

          {status?.printful.configuredStoreId && status.printful.storeIdMatches === false && (
            <div className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200">
              Configured <code className="font-mono">PRINTFUL_STORE_ID</code> ({status.printful.configuredStoreId}) does not match your account stores
              {status.printful.availableStores && status.printful.availableStores.length > 0 && (
                <> ({status.printful.availableStores.map(s => `${s.name}: ${s.id}`).join(', ')})</>
              )}.
            </div>
          )}

          {status?.printful.connected && (
            <div className="grid grid-cols-2 gap-2 text-xs text-[#85808A] bg-[#FFFCF7] p-3.5 rounded-2xl border border-[#F2C6D8]/30">
              <div>
                <span className="block text-[10px] uppercase tracking-wider">sync_products Scope</span>
                <b className={status.printful.hasSyncProductsPermission ? 'text-emerald-700' : 'text-rose-600'}>
                  {status.printful.hasSyncProductsPermission ? 'Granted' : 'Missing'}
                </b>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider">webhooks Scope</span>
                <b className={status.printful.hasWebhooksPermission ? 'text-emerald-700' : 'text-rose-600'}>
                  {status.printful.hasWebhooksPermission ? 'Granted' : 'Missing'}
                </b>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider">Products in Printful</span>
                <b className="text-[#34313A]">{status.printful.totalProductsCount ?? 0} found</b>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider">Imported in Store</span>
                <b className="text-[#34313A]">
                  {status.printful.lastSync && status.printful.lastSync.status !== 'idle'
                    ? `${status.printful.lastSync.importedCount} ok / ${status.printful.lastSync.failedCount} failed`
                    : `${products.length} in catalog`}
                </b>
              </div>
              <div className="col-span-2 pt-1 border-t border-[#F2C6D8]/20 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Radio className={`w-3.5 h-3.5 ${status.printful.webhookRegistered ? 'text-emerald-600' : 'text-amber-600'}`} />
                  Webhook (<code className="font-mono text-[10px]">product_synced</code>):
                  <b className={status.printful.webhookRegistered ? 'text-emerald-700' : 'text-amber-700'}>
                    {status.printful.webhookRegistered ? 'Active' : 'Not Registered'}
                  </b>
                </span>
                {status.printful.lastSync?.timestamp && (
                  <span className="text-[10px] text-[#85808A]">
                    Last sync: {new Date(status.printful.lastSync.timestamp).toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          )}

          {status?.printful.webhookUrl && (
            <p className="text-[11px] text-[#85808A] truncate">
              Webhook Endpoint: <span className="font-mono text-[#34313A]">{status.printful.webhookUrl}</span>
            </p>
          )}

          {(status?.printful.error || status?.printful.webhooksError) && (
            <p className="text-xs text-rose-600 bg-rose-50 p-3 rounded-xl">
              {status.printful.error || status.printful.webhooksError}
            </p>
          )}

          {status?.printful.lastSync && status.printful.lastSync.errors.length > 0 && (
            <div className="bg-rose-50/70 rounded-xl p-3 text-xs text-rose-700 space-y-1.5">
              <button
                type="button"
                onClick={() => setShowSyncErrors(prev => !prev)}
                className="font-semibold underline text-left"
              >
                {showSyncErrors ? 'Hide' : 'Show'} {status.printful.lastSync.errors.length} synchronization error(s)
              </button>
              {showSyncErrors && (
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                  {status.printful.lastSync.errors.map((errText, idx) => (
                    <li key={idx}>{errText}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            {status?.printful.connected && !status.printful.webhookRegistered && (
              <button
                onClick={handleRegisterWebhook}
                disabled={registeringWebhook}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] hover:bg-[#F7DDE8]/40 text-[#34313A] rounded-full text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Radio className={`w-3.5 h-3.5 ${registeringWebhook ? 'animate-pulse' : ''}`} />
                {registeringWebhook ? 'Registering Webhook...' : 'Register Webhook'}
              </button>
            )}
            <button
              onClick={handleSyncPrintful}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Synchronizing...' : 'Sync Products from Printful'}
            </button>
          </div>
        </div>

        <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs uppercase tracking-widest text-[#85808A] font-semibold">Infrastructure</span>
              <h3 className="font-serif text-xl font-medium mt-1 flex items-center gap-2">
                <Database className="w-5 h-5 text-[#85808A]" /> Supabase, SasPay & FX
              </h3>
            </div>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              status?.supabase.connected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}>
              {status?.supabase.connected ? <Check className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              {status?.supabase.connected ? 'Supabase Connected' : status?.supabase.configured ? 'Schema / Query Error' : 'Supabase Not Configured'}
            </span>
          </div>

          {status?.supabase.error && (
            <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl">{status.supabase.error}</p>
          )}
          <div className="text-xs text-[#85808A] grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <p>
              SasPay API:{' '}
              <b className={status?.saspay?.connected ? 'text-emerald-700' : 'text-amber-700'}>
                {status?.saspay?.configured
                  ? `${status.saspay.connected ? 'Connected' : 'Configured'} (${status.saspay.environment})`
                  : 'SASPAY_API_KEY missing'}
              </b>
            </p>
            <p>
              SasPay Webhook Secret:{' '}
              <b className={status?.saspay?.webhookConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                {status?.saspay?.webhookConfigured ? 'Configured' : 'Missing'}
              </b>
            </p>
            <p className="flex items-center gap-1">
              <Mail className="w-3.5 h-3.5" /> Transactional Email: <b>{status?.emailConfigured ? 'Resend Active' : 'Not Configured'}</b>
            </p>
            <p>FX Rates Source: <b>{status?.fxSource === 'live' ? 'Live API' : 'Fallback'}</b></p>
          </div>
          {(status?.saspay?.error || status?.saspay?.statusMessage) && (
            <p className="text-[11px] text-[#85808A] bg-[#FFFCF7] p-3 rounded-xl border border-[#F2C6D8]/30">
              {status.saspay.error || status.saspay.statusMessage}
            </p>
          )}
          <div className="flex justify-end pt-1">
            <button
              onClick={handleVerifySasPay}
              disabled={checkingSasPay}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#FFFCF7] border border-[#F2C6D8] hover:bg-[#F7DDE8]/40 text-[#34313A] rounded-full text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingSasPay ? 'animate-spin' : ''}`} />
              {checkingSasPay ? 'Checking SasPay...' : 'Test SasPay Connection'}
            </button>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex gap-3 border-b border-[#F2C6D8]/40 pb-4">
        {[
          { id: 'products', label: `Products (${products.length})`, icon: Shield },
          { id: 'orders', label: `Orders (${orders.length})`, icon: Package },
          { id: 'customers', label: `Customers (${customers.length})`, icon: Users },
          { id: 'settings', label: 'Store Settings', icon: SettingsIcon },
        ].map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#34313A] text-white'
                  : 'bg-white border border-[#F2C6D8]/40 text-[#34313A] hover:bg-[#F7DDE8]/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Products Inventory Management */}
      {activeTab === 'products' && (
        <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-6">
          <h3 className="font-serif text-xl font-medium">Synchronized Store Catalog ({products.length})</h3>

          {loading ? (
            <div className="text-center py-12 text-[#85808A]">Loading catalog...</div>
          ) : products.length === 0 ? (
            <div className="text-center py-12 text-[#85808A] space-y-2 bg-[#FFFCF7] rounded-2xl border border-[#F2C6D8]/30">
              <p className="text-sm font-medium text-[#34313A]">No products synchronized yet</p>
              <p className="text-xs max-w-md mx-auto">
                Configure <b>PRINTFUL_API_KEY</b> in your environment secrets and click <b>Sync Products from Printful</b> to import your real products, mockups, and variant IDs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left text-[#34313A]">
                <thead className="bg-[#FFFCF7] uppercase font-semibold text-[#85808A] border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Category / Collection</th>
                    <th className="px-4 py-3">Selling Price</th>
                    <th className="px-4 py-3">Printful Cost</th>
                    <th className="px-4 py-3">Est. Margin</th>
                    <th className="px-4 py-3">Variants</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {products.map(prod => {
                    const hasCost = typeof prod.costPrice === 'number' && prod.costPrice > 0;
                    const margin = hasCost ? prod.price - (prod.costPrice || 0) : null;
                    return (
                      <tr key={prod.id} className="hover:bg-[#FFFCF7]/50">
                        <td className="px-4 py-4 font-medium flex items-center gap-3">
                          {prod.images[0] ? (
                            <img src={prod.images[0]} alt="" className="w-10 h-12 object-cover rounded-lg" />
                          ) : (
                            <div className="w-10 h-12 rounded-lg bg-[#FFFCF7] border border-stone-200" />
                          )}
                          <span>{prod.name}</span>
                        </td>
                        <td className="px-4 py-4 text-[#85808A]">
                          {prod.category} · <span className="text-[#34313A]">{prod.collection || 'Signature'}</span>
                        </td>
                        <td className="px-4 py-4 font-semibold">${prod.price.toFixed(2)}</td>
                        <td className="px-4 py-4 text-[#85808A]">{hasCost ? `$${prod.costPrice!.toFixed(2)}` : '—'}</td>
                        <td className={`px-4 py-4 font-medium ${margin !== null && margin > 0 ? 'text-emerald-600' : 'text-[#85808A]'}`}>
                          {margin !== null ? `$${margin.toFixed(2)}` : '—'}
                        </td>
                        <td className="px-4 py-4 text-[#85808A]">{prod.variants.length}</td>
                        <td className="px-4 py-4">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                            prod.isPublished ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'
                          }`}>
                            {prod.isPublished ? 'Published' : 'Draft'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-right">
                          <button
                            onClick={() => {
                              setNewImageUrl('');
                              setEditingProduct(JSON.parse(JSON.stringify(prod)));
                            }}
                            className="p-2 hover:bg-[#F7DDE8]/50 rounded-lg text-[#34313A]"
                            title="Edit Product"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Orders & Printful Fulfillment */}
      {activeTab === 'orders' && (
        <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-6">
          <h3 className="font-serif text-xl font-medium">Customer Orders ({orders.length})</h3>
          {orders.length === 0 ? (
            <p className="text-sm text-[#85808A] py-10 text-center">No customer orders recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FFFCF7] uppercase font-semibold text-[#85808A] border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Total (USD)</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Fulfillment</th>
                    <th className="px-4 py-3">Tracking</th>
                    <th className="px-4 py-3 text-right">Printful Sync</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {orders.map(ord => (
                    <tr key={ord.orderId}>
                      <td className="px-4 py-4 font-semibold">{ord.orderId}</td>
                      <td className="px-4 py-4 text-[#85808A]">
                        {ord.customerEmail}
                        {ord.shippingAddress?.country && <span className="block text-[10px]">{ord.shippingAddress.country}</span>}
                      </td>
                      <td className="px-4 py-4 font-semibold">${ord.totalUSD.toFixed(2)}</td>
                      <td className="px-4 py-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                          ord.paymentStatus === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {ord.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span>{ord.fulfillmentStatus}</span>
                        {ord.printfulOrderId && (
                          <span className="block text-[10px] font-mono text-[#85808A]">PF #{ord.printfulOrderId}</span>
                        )}
                      </td>
                      <td className="px-4 py-4 font-mono">{ord.trackingNumber || '—'}</td>
                      <td className="px-4 py-4 text-right">
                        <button
                          onClick={() => handleSyncOrderFulfillment(ord.orderId)}
                          disabled={syncingOrderId === ord.orderId}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-full text-[11px] font-medium hover:bg-[#F7DDE8]/40 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${syncingOrderId === ord.orderId ? 'animate-spin' : ''}`} />
                          Refresh
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Customers */}
      {activeTab === 'customers' && (
        <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-6">
          <h3 className="font-serif text-xl font-medium">Registered Customers ({customers.length})</h3>
          {customers.length === 0 ? (
            <p className="text-sm text-[#85808A] py-10 text-center">No customer profiles registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FFFCF7] uppercase font-semibold text-[#85808A] border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Region / Prefs</th>
                    <th className="px-4 py-3">Orders</th>
                    <th className="px-4 py-3">Paid Spend</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {customers.map(c => (
                    <tr key={c.id}>
                      <td className="px-4 py-4 font-medium">{c.firstName} {c.lastName}</td>
                      <td className="px-4 py-4 text-[#85808A]">{c.email}</td>
                      <td className="px-4 py-4 text-[#85808A]">{c.country} · {c.currency} · {c.language.toUpperCase()}</td>
                      <td className="px-4 py-4 font-semibold">{c.orderCount}</td>
                      <td className="px-4 py-4 font-semibold">${c.totalSpentUSD.toFixed(2)}</td>
                      <td className="px-4 py-4">
                        {c.deletionRequestedAt ? (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700">
                            Deletion Requested
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700">
                            Active
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Store Settings */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-6 max-w-2xl">
          <h3 className="font-serif text-xl font-medium">KILNIE Store Settings</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Brand Tagline</label>
              <input
                type="text"
                value={settingsForm.tagline}
                onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Free Shipping Threshold (USD)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={settingsForm.freeShippingThresholdUSD}
                onChange={(e) => setSettingsForm({ ...settingsForm, freeShippingThresholdUSD: Number(e.target.value) || 0 })}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Announcement Bar (English)</label>
            <input
              type="text"
              value={settingsForm.announcementEn}
              onChange={(e) => setSettingsForm({ ...settingsForm, announcementEn: e.target.value })}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Announcement Bar (French)</label>
            <input
              type="text"
              value={settingsForm.announcementFr}
              onChange={(e) => setSettingsForm({ ...settingsForm, announcementFr: e.target.value })}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Concierge Support Email</label>
            <input
              type="email"
              placeholder="concierge@kilnie.com"
              value={settingsForm.supportEmail}
              onChange={(e) => setSettingsForm({ ...settingsForm, supportEmail: e.target.value })}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
            />
          </div>

          <button
            type="submit"
            className="px-8 py-3 bg-[#34313A] text-white rounded-full text-xs font-semibold hover:bg-black"
          >
            Save Store Settings
          </button>
        </form>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#34313A]/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-8 shadow-2xl relative space-y-6 my-8 max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setEditingProduct(null)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-stone-100"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="font-serif text-2xl font-medium pr-8">Edit Product: {editingProduct.name}</h3>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Title</label>
                  <input
                    type="text"
                    value={editingProduct.name}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Category</label>
                  <input
                    type="text"
                    value={editingProduct.category}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Collection</label>
                  <input
                    type="text"
                    value={editingProduct.collection || 'Signature'}
                    onChange={(e) => setEditingProduct({ ...editingProduct, collection: e.target.value })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Selling Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingProduct.price}
                    onChange={(e) => setEditingProduct({ ...editingProduct, price: parseFloat(e.target.value) || 0 })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Compare-At Price</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingProduct.compareAtPrice ?? ''}
                    placeholder="Optional"
                    onChange={(e) => setEditingProduct({
                      ...editingProduct,
                      compareAtPrice: e.target.value ? parseFloat(e.target.value) : null
                    })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Printful Cost (Private)</label>
                  <div className="px-4 py-3 bg-stone-100 border border-stone-200 rounded-xl text-sm text-[#85808A]">
                    {typeof editingProduct.costPrice === 'number' ? `$${editingProduct.costPrice.toFixed(2)}` : '—'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editingProduct.description}
                  onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Material Info</label>
                  <input
                    type="text"
                    placeholder="e.g. 100% organic ring-spun cotton"
                    value={editingProduct.materialInfo || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, materialInfo: e.target.value })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Care Instructions</label>
                  <input
                    type="text"
                    placeholder="e.g. Machine wash cold, air dry"
                    value={editingProduct.careInstructions || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, careInstructions: e.target.value })}
                    className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
                  />
                </div>
              </div>

              {/* Product Images Editor */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase text-[#85808A]">Product Image URLs</label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="https://..."
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newImageUrl.trim()) return;
                      setEditingProduct({
                        ...editingProduct,
                        images: [...editingProduct.images, newImageUrl.trim()]
                      });
                      setNewImageUrl('');
                    }}
                    className="inline-flex items-center gap-1 px-4 py-2 bg-[#F7DDE8] rounded-xl text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
                {editingProduct.images.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {editingProduct.images.map((url, idx) => (
                      <div key={idx} className="relative group w-16 h-20 rounded-xl overflow-hidden border border-stone-200">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setEditingProduct({
                            ...editingProduct,
                            images: editingProduct.images.filter((_, i) => i !== idx)
                          })}
                          className="absolute top-1 right-1 p-1 bg-white/90 rounded-full text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingProduct.isPublished}
                    onChange={(e) => setEditingProduct({ ...editingProduct, isPublished: e.target.checked })}
                    className="w-4 h-4 rounded text-[#34313A]"
                  />
                  <span className="text-xs font-medium">Published on Storefront</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingProduct.isBestSeller}
                    onChange={(e) => setEditingProduct({ ...editingProduct, isBestSeller: e.target.checked })}
                    className="w-4 h-4 rounded text-[#34313A]"
                  />
                  <span className="text-xs font-medium">Featured / Best Seller</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingProduct.isNewArrival}
                    onChange={(e) => setEditingProduct({ ...editingProduct, isNewArrival: e.target.checked })}
                    className="w-4 h-4 rounded text-[#34313A]"
                  />
                  <span className="text-xs font-medium">New Arrival</span>
                </label>
              </div>

              {/* Variants Table */}
              {editingProduct.variants.length > 0 && (
                <div className="space-y-2 pt-2">
                  <label className="block text-xs font-semibold uppercase text-[#85808A]">Synchronized Variants</label>
                  <div className="max-h-48 overflow-y-auto border border-stone-200 rounded-2xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FFFCF7] text-[#85808A] uppercase">
                        <tr>
                          <th className="px-3 py-2">Color / Size</th>
                          <th className="px-3 py-2">Variant ID</th>
                          <th className="px-3 py-2">Cost</th>
                          <th className="px-3 py-2">Available</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {editingProduct.variants.map((v, idx) => (
                          <tr key={v.id}>
                            <td className="px-3 py-2">{v.color} / {v.size}</td>
                            <td className="px-3 py-2 font-mono text-stone-500">{v.printfulVariantId}</td>
                            <td className="px-3 py-2 text-[#85808A]">
                              {typeof v.costPrice === 'number' ? `$${v.costPrice.toFixed(2)}` : '—'}
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={v.inStock}
                                onChange={(e) => {
                                  const nextVars = [...editingProduct.variants];
                                  nextVars[idx] = { ...v, inStock: e.target.checked };
                                  setEditingProduct({ ...editingProduct, variants: nextVars });
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-stone-100">
              <button
                onClick={() => setEditingProduct(null)}
                className="px-6 py-2.5 text-xs font-medium text-[#85808A]"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSaveProduct(editingProduct)}
                className="px-6 py-2.5 bg-[#34313A] text-white rounded-xl text-xs font-semibold shadow-md"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
