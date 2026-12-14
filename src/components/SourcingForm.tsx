import React, { useState } from 'react';

import { apiFetch } from '../lib/api';
import { ContactFields, RequestSent } from './EnquiryFields';

export default function SourcingForm({
  initial = {},
}: {
  initial?: { brand?: string; model?: string; reference?: string; stock?: string };
}) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    brand: initial.brand || '',
    model: initial.model || '',
    reference: initial.reference || '',
    year: '',
    condition: 'Any',
    boxPapers: 'Any Box & Papers',
    budget: '',
    timeframe: 'Flexible',
    notes: initial.stock ? `Enquiry from stock item ${initial.stock}` : '',
  });

  const [company, setCompany] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Check mandatory
    if (!formData.name || !formData.email || !formData.phone || !formData.brand || !formData.model) {
      setError('Please fill in your name, contact information, and brand/model requirements.');
      setLoading(false);
      return;
    }

    try {
      await apiFetch('/api/sourcing', {
        method: 'POST',
        body: JSON.stringify({ ...formData, company }),
      });

      setSuccess(true);
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      setError('We couldn’t send your request. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  if (success)
    return (
      <RequestSent>
        We’ve received your request for a {formData.brand} {formData.model}. We’ll contact you to discuss the
        next steps.
      </RequestSent>
    );
  const field = (name: keyof typeof formData) => ({ name, value: formData[name], onChange: handleChange });
  return (
    <form className="fields" onSubmit={handleSubmit}>
      <h2>What are you looking for?</h2>
      <p className="hint">Fields marked * are required. If you’re unsure about a detail, leave it blank.</p>
      <label>
        Brand *<input required {...field('brand')} placeholder="e.g. Longines" />
      </label>
      <label>
        Model *<input required {...field('model')} placeholder="e.g. HydroConquest" />
      </label>
      <label>
        Reference number
        <input {...field('reference')} />
      </label>
      <label>
        Preferred year
        <input {...field('year')} placeholder="Any year" />
      </label>
      <label>
        Condition
        <select {...field('condition')}>
          <option>Any</option>
          <option>Excellent</option>
          <option>Mint</option>
          <option>Unworn</option>
        </select>
      </label>
      <label>
        Box and papers
        <select {...field('boxPapers')}>
          <option value="Any Box & Papers">No preference</option>
          <option value="Full Box & Papers">Both required</option>
          <option value="Watch Only Fine">Watch only is fine</option>
        </select>
      </label>
      <label>
        Budget (£)
        <input {...field('budget')} placeholder="e.g. 500 to 800" />
      </label>
      <label>
        When do you need it?
        <select {...field('timeframe')}>
          <option>Flexible</option>
          <option value="Within 1 Month">Within a month</option>
          <option value="Immediate">As soon as possible</option>
        </select>
      </label>
      <label className="full">
        Anything else?
        <textarea {...field('notes')} placeholder="A particular dial colour, case size or occasion…" />
      </label>
      <ContactFields details={formData} change={handleChange} />
      <div hidden>
        <input
          name="company"
          tabIndex={-1}
          autoComplete="off"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
        />
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={loading}>
        {loading ? 'Sending…' : 'Send sourcing request'}
      </button>
    </form>
  );
}
