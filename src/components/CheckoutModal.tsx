import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { money } from '../shared/catalogue';
import { deliverySummary } from '../shared/content';
import { Watch } from '../types';
import { Modal } from './ShopShell';
import { apiFetch } from '../lib/api';
import { getWatchCoverImage } from '../lib/images';

interface CheckoutModalProps {
  watch: Watch | null;
  isOpen: boolean;
  googleCustomerReviews?: boolean;
  onClose: () => void;
  onSuccess: (orderId: string) => void;
}

export default function CheckoutModal({ watch, isOpen, onClose, onSuccess, googleCustomerReviews }: CheckoutModalProps) {
  const [formData, setFormData] = useState({
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    clientAddress: '',
    clientCity: '',
    clientPostcode: '',
  });

  const [hp, setHp] = useState(''); // honeypot, stays empty for real users
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !watch) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (watch.status !== 'Available') {
      setError('This watch is not available. Please refresh the listing.');
      return;
    }
    setLoading(true);
    setError('');

    if (
      !formData.clientName ||
      !formData.clientEmail ||
      !formData.clientPhone ||
      !formData.clientAddress ||
      !formData.clientCity ||
      !formData.clientPostcode
    ) {
      setError('Please double-check and fill all mandatory delivery information fields.');
      setLoading(false);
      return;
    }

    try {
      const result = await apiFetch<{ url: string; orderId: string; order?: any }>(
        '/.netlify/functions/create-checkout-session',
        {
          method: 'POST',
          body: JSON.stringify({
            watchId: watch.id,
            clientName: formData.clientName,
            clientEmail: formData.clientEmail,
            clientPhone: formData.clientPhone,
            clientAddress: formData.clientAddress,
            clientCity: formData.clientCity,
            clientPostcode: formData.clientPostcode,
            company: hp,
            reviewNotice: googleCustomerReviews ? 'gcr-v1' : undefined,
          }),
        },
      );

      if (!result.url) {
        throw new Error('Stripe checkout URL was not returned.');
      }

      onSuccess(result.orderId);
      window.location.assign(result.url);
    } catch (err: any) {
      setError(err.message || 'We couldn’t open Stripe. Please try again.');
      setLoading(false);
    }
  };

  return (
    <Modal title="Checkout" close={onClose}>
      <div className="summary-watch">
        <img src={getWatchCoverImage(watch)} alt="" />
        <div>
          <b>
            {watch.brand} {watch.model}
          </b>
          <small>{watch.reference}</small>
        </div>
        <strong>{money(watch.price)}</strong>
      </div>
      <form onSubmit={handleSubmit} className="fields">
        <h2>Delivery details</h2>
        <p className="hint full">{deliverySummary}</p>
        <label className="full">
          Full name
          <input
            required
            name="clientName"
            autoComplete="name"
            maxLength={120}
            value={formData.clientName}
            onChange={handleChange}
          />
        </label>
        <label className="full">
          Email
          <input
            required
            name="clientEmail"
            type="email"
            autoComplete="email"
            maxLength={320}
            value={formData.clientEmail}
            onChange={handleChange}
          />
        </label>
        {googleCustomerReviews && (
          <p className="hint full">
            After payment, we share your email, order reference, delivery country and estimated delivery date
            with Google to show you an optional survey invitation. Google only emails you about the survey
            if you opt in. <a className="text-link" href="/policies/privacy" target="_blank" rel="noopener">Privacy details</a>
          </p>
        )}
        <label className="full">
          Phone number
          <input
            required
            name="clientPhone"
            type="tel"
            autoComplete="tel"
            maxLength={40}
            value={formData.clientPhone}
            onChange={handleChange}
          />
        </label>
        <label className="full">
          Street address
          <input
            required
            name="clientAddress"
            autoComplete="shipping street-address"
            maxLength={250}
            value={formData.clientAddress}
            onChange={handleChange}
          />
        </label>
        <label>
          Town or city
          <input
            required
            name="clientCity"
            autoComplete="shipping address-level2"
            maxLength={100}
            value={formData.clientCity}
            onChange={handleChange}
          />
        </label>
        <label>
          Postcode
          <input
            required
            name="clientPostcode"
            autoComplete="shipping postal-code"
            maxLength={20}
            value={formData.clientPostcode}
            onChange={handleChange}
          />
        </label>
        <div hidden>
          <input
            name="company"
            tabIndex={-1}
            autoComplete="off"
            value={hp}
            onChange={(e) => setHp(e.target.value)}
          />
        </div>
        <p className="hint">
          You’ll review your payment on Stripe. We’ll hold this watch for you while you check out.
        </p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={loading}>
          {loading ? 'Opening Stripe…' : 'Continue to Stripe'} <ArrowRight />
        </button>
      </form>
    </Modal>
  );
}
