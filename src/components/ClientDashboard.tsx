import React, { useEffect, useState } from 'react';
import { money } from '../shared/catalogue';
import { ValuationRequest, Order } from '../types';
import { apiFetch } from '../lib/api';

interface ClientDashboardProps {
  session: {
    user: {
      name: string;
      email: string;
      phone?: string;
      id?: string;
    };
  };
  onLogout: () => void;
  setView: (view: string) => void;
}

export default function ClientDashboard({ session, onLogout }: ClientDashboardProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'valuations'>('orders');
  const [loading, setLoading] = useState(false);

  // The server checks ownership and only returns the fields shown here.
  const [orders, setOrders] = useState<Order[]>([]);
  const [valuations, setValuations] = useState<ValuationRequest[]>([]);
  const [refreshSeed, setRefreshSeed] = useState(0);

  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const fetchUserData = async () => {
      setLoading(true);
      setFailed(false);
      try {
        const [allOrders, allValuations] = await Promise.all([
          apiFetch<Order[]>('/api/orders', { signal: controller.signal }),
          apiFetch<ValuationRequest[]>('/api/valuations', { signal: controller.signal }),
        ]);

        if (controller.signal.aborted) return;
        setOrders(allOrders);
        setValuations(allValuations);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    fetchUserData();
    return () => controller.abort();
  }, [session.user.id, session.user.email, refreshSeed]);

  const lists = { orders, valuations };
  const entries = lists[activeTab];
  const tabs = ['orders', 'valuations'] as const;
  return (
    <section className="customer">
      <div className="title-row">
        <h1>Your account</h1>
        <button className="text-link" onClick={onLogout}>
          Sign out
        </button>
      </div>
      <p>
        {session.user.name} · {session.user.email}
      </p>
      <div className="profile-tabs actions">
        {tabs.map((key) => (
          <button
            className="secondary"
            key={key}
            onClick={() => setActiveTab(key)}
            aria-pressed={activeTab === key}
          >
            {{ orders: 'Orders', valuations: 'Valuations' }[key]}
          </button>
        ))}
      </div>
      {loading ? (
        <p role="status">Loading your details…</p>
      ) : failed ? (
        <p role="alert">
          We couldn’t load your requests.{' '}
          <button className="text-link" onClick={() => setRefreshSeed((n) => n + 1)}>
            Try again
          </button>
        </p>
      ) : entries.length ? (
        <ul className="profile-list">
          {entries.map((item) => {
            const watch = 'watchDetails' in item ? item.watchDetails : item;
            return (
              <li key={item.id}>
                <h2 className="account-watch-title">
                  {watch?.brand} {watch?.model} {watch?.reference}
                </h2>
                <p>
                  {new Date(item.createdAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })} ·{' '}
                  {'paymentStatus' in item ? item.paymentStatus : item.status}
                </p>
                {'paymentStatus' in item && (
                  <p>
                    {item.watchDetails && money(item.watchDetails.price)} · {item.paymentMethod} · Order{' '}
                    {item.id}
                  </p>
                )}
                {'askingPrice' in item && item.askingPrice && <p>Asking price · {item.askingPrice}</p>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>
          {
            {
              orders: 'Your orders will appear here.',
              valuations: 'No valuation requests yet.',
            }[activeTab]
          }
        </p>
      )}
      <div className="actions">
        <a className="primary" href={{ orders: '/shop', valuations: '/sell-your-watch' }[activeTab]}>
          {{ orders: 'Shop watches', valuations: 'Sell a watch' }[activeTab]}
        </a>
        <button className="text-link" disabled={loading} onClick={() => setRefreshSeed((n) => n + 1)}>
          Refresh
        </button>
      </div>
    </section>
  );
}
