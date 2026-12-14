import React, { useEffect, useState } from 'react';
import { money } from '../shared/catalogue';
import { ValuationRequest, SourcingRequest, Order } from '../types';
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
  const [activeTab, setActiveTab] = useState<'orders' | 'valuations' | 'sourcing'>('orders');
  const [loading, setLoading] = useState(false);

  // Data lists filtered by current customer email
  const [orders, setOrders] = useState<Order[]>([]);
  const [valuations, setValuations] = useState<ValuationRequest[]>([]);
  const [sourcing, setSourcing] = useState<SourcingRequest[]>([]);
  const [refreshSeed, setRefreshSeed] = useState(0);

  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const fetchUserData = async () => {
      setLoading(true);
      setFailed(false);
      try {
        const clientEmail = session.user.email.toLowerCase().trim();

        const [allOrders, allValuations, allSourcing] = await Promise.all([
          apiFetch<Order[]>('/api/orders'),
          apiFetch<ValuationRequest[]>('/api/valuations'),
          apiFetch<SourcingRequest[]>('/api/sourcing'),
        ]);

        setOrders(allOrders.filter((o: Order) => o.clientEmail.toLowerCase().trim() === clientEmail));
        setValuations(
          allValuations.filter((v: ValuationRequest) => v.email.toLowerCase().trim() === clientEmail),
        );
        setSourcing(allSourcing.filter((s: SourcingRequest) => s.email.toLowerCase().trim() === clientEmail));
      } catch (err) {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [session.user.email, refreshSeed]);

  const lists = { orders, valuations, sourcing };
  const entries = lists[activeTab];
  const tabs = ['orders', 'valuations', 'sourcing'] as const;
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
            {{ orders: 'Orders', valuations: 'Valuations', sourcing: 'Sourcing' }[key]}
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
                <h3>
                  {watch?.brand} {watch?.model} {watch?.reference}
                </h3>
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
                {'budget' in item && item.budget && <p>Requested budget · {item.budget}</p>}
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
              sourcing: 'No sourcing requests yet.',
            }[activeTab]
          }
        </p>
      )}
      <div className="actions">
        <a
          className="primary"
          href={{ orders: '/shop', valuations: '/sell-your-watch', sourcing: '/source-a-watch' }[activeTab]}
        >
          {{ orders: 'Shop watches', valuations: 'Sell a watch', sourcing: 'Source a watch' }[activeTab]}
        </a>
        <button className="text-link" disabled={loading} onClick={() => setRefreshSeed((n) => n + 1)}>
          Refresh
        </button>
      </div>
    </section>
  );
}
