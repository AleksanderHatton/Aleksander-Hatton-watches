import { Upload, X } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { VALUATION_BRANDS } from '../lib/brands';
import { ContactFields, RequestSent } from './EnquiryFields';
import { uploadImageFile } from '../lib/uploads';

export default function ValuationForm({
  initial = {},
}: {
  initial?: { brand?: string; model?: string; reference?: string; stock?: string };
}) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    preferredContact: 'Email',
    location: '',
    brand: initial.brand || '',
    model: initial.model || '',
    reference: initial.reference || '',
    year: '',
    condition: 'Working',
    box: 'Unsure',
    papers: 'Unsure',
    receipt: 'Unsure',
    serviceHistory: '',
    askingPrice: '',
    pleaseAdvise: false,
    additionalDetails: initial.stock ? `Enquiry from stock item ${initial.stock}` : '',
  });

  const [photos, setPhotos] = useState<Record<string, string>>({
    front: '',
    back: '',
    side: '',
    boxPapers: '',
    additional: '',
  });

  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({
    front: '',
    back: '',
    side: '',
    boxPapers: '',
    additional: '',
  });
  const [uploadingPhotos, setUploadingPhotos] = useState<Record<string, boolean>>({
    front: false,
    back: false,
    side: false,
    boxPapers: false,
    additional: false,
  });
  const [company, setCompany] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  // Refs for file inputs
  const fileInputRefs: Record<string, React.RefObject<HTMLInputElement | null>> = {
    front: useRef<HTMLInputElement>(null),
    back: useRef<HTMLInputElement>(null),
    side: useRef<HTMLInputElement>(null),
    boxPapers: useRef<HTMLInputElement>(null),
    additional: useRef<HTMLInputElement>(null),
  };

  const handleTextChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({
        ...prev,
        [name]: checked,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  // Compress and upload directly to private Supabase Storage.
  const processFile = async (file: File, key: string) => {
    setError('');
    setUploadingPhotos((prev) => ({ ...prev, [key]: true }));

    try {
      const uploaded = await uploadImageFile(file, 'valuation', {
        maxDimension: 1800,
        quality: 0.84,
        square: false,
      });

      setPhotos((prev) => ({ ...prev, [key]: uploaded.value }));
      setPhotoPreviews((prev) => {
        if (prev[key]?.startsWith('blob:')) URL.revokeObjectURL(prev[key]);
        return { ...prev, [key]: uploaded.previewUrl };
      });
    } catch (err: any) {
      setError(err.message || 'Photo upload failed. Please try again.');
    } finally {
      setUploadingPhotos((prev) => ({ ...prev, [key]: false }));
      const input = fileInputRefs[key].current;
      if (input) input.value = '';
    }
  };

  // Drag and drop event handlers
  const [dragActive, setDragActive] = useState<Record<string, boolean>>({
    front: false,
    back: false,
    side: false,
    boxPapers: false,
    additional: false,
  });

  const handleDrag = (e: React.DragEvent, key: string, active: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive((prev) => ({ ...prev, [key]: active }));
  };

  const handleDrop = (e: React.DragEvent, key: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive((prev) => ({ ...prev, [key]: false }));
    const files = e.dataTransfer.files;
    if (files && files[0]) {
      processFile(files[0], key);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>, key: string) => {
    const files = e.target.files;
    if (files && files[0]) {
      processFile(files[0], key);
    }
  };

  const removePhoto = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (photoPreviews[key]?.startsWith('blob:')) URL.revokeObjectURL(photoPreviews[key]);
    setPhotos((prev) => ({ ...prev, [key]: '' }));
    setPhotoPreviews((prev) => ({ ...prev, [key]: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (Object.values(uploadingPhotos).some(Boolean)) {
      setError('Please wait for the photo uploads to finish.');
      setLoading(false);
      return;
    }

    if (!formData.name || !formData.email || !formData.phone || !formData.brand) {
      setError(
        'Please fill in your name, email, phone number and watch brand. If you do not know the model, leave it blank.',
      );
      setLoading(false);

      return;
    }

    const payload = {
      ...formData,
      company,
      model: formData.model.trim() || 'Model not specified',
      askingPrice: formData.pleaseAdvise ? 'Unsure / Please advise' : formData.askingPrice,
      photos,
    };

    try {
      await apiFetch('/api/valuations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setSuccess(true);
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      setError('Submitting valuation details failed. Check your connection or photo sizes and try again.');
    } finally {
      setLoading(false);
    }
  };

  if (success)
    return (
      <RequestSent>
        We’ve received your valuation request. We’ll review the details of your {formData.brand} and get in
        touch by{' '}
        {formData.preferredContact === 'WhatsApp' ? 'WhatsApp' : formData.preferredContact.toLowerCase()}.
      </RequestSent>
    );
  const field = (name: Exclude<keyof typeof formData, 'pleaseAdvise'>) => ({
    name,
    value: formData[name],
    onChange: handleTextChange,
  });
  const uploading = Object.values(uploadingPhotos).some(Boolean);
  const brands = Array.from(new Set([...VALUATION_BRANDS, initial.brand, 'Other'].filter(Boolean)));
  return (
    <form className="fields" onSubmit={handleSubmit}>
      <h2>About your watch</h2>
      <p className="hint">
        Fields marked * are required. A brand and a clear photo are a good start if you don’t know the model.
      </p>
      <label>
        Brand *
        <select required {...field('brand')}>
          <option value="">Choose a brand</option>
          {brands.map((brand) => (
            <option key={brand}>{brand}</option>
          ))}
        </select>
      </label>
      <label>
        Model
        <input {...field('model')} />
      </label>
      <label>
        Reference number
        <input {...field('reference')} />
      </label>
      <label>
        Year
        <input {...field('year')} />
      </label>
      <label>
        Condition
        <select {...field('condition')}>
          {[
            'Working',
            'Non-running',
            'Broken / damaged',
            'Needs repair',
            'Unworn',
            'Excellent',
            'Good',
            'Fair',
            'Unsure',
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {(['box', 'papers', 'receipt'] as const).map((name) => (
        <label key={name}>
          {{ box: 'Original box', papers: 'Original papers', receipt: 'Purchase receipt' }[name]}
          <select {...field(name)}>
            <option>Unsure</option>
            <option>Yes</option>
            <option>No</option>
          </select>
        </label>
      ))}
      <label className="full">
        Service history
        <input {...field('serviceHistory')} placeholder="When was it last serviced, if known?" />
      </label>
      <label className="full">
        Asking price (£)
        <input {...field('askingPrice')} disabled={formData.pleaseAdvise} />
      </label>
      <label className="check full">
        <input
          type="checkbox"
          name="pleaseAdvise"
          checked={formData.pleaseAdvise}
          onChange={handleTextChange}
        />
        I’d like help setting a price
      </label>
      <label className="full">
        Additional details
        <textarea
          {...field('additionalDetails')}
          placeholder="Tell us about any marks, repairs or missing parts."
        />
      </label>
      <h2>Photos</h2>
      <p className="hint">Use natural light and show any marks. Cover personal details on paperwork.</p>
      <div className="upload-area">
        {Object.entries({
          front: 'Dial',
          back: 'Case back',
          side: 'Side',
          boxPapers: 'Box and papers',
          additional: 'Extra photo',
        }).map(([key, title]) => (
          <div key={key}>
            <label
              className={dragActive[key] ? 'drag' : ''}
              onDragEnter={(e) => handleDrag(e, key, true)}
              onDragOver={(e) => handleDrag(e, key, true)}
              onDragLeave={(e) => handleDrag(e, key, false)}
              onDrop={(e) => {
                if (uploadingPhotos[key]) e.preventDefault();
                else handleDrop(e, key);
              }}
            >
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                ref={fileInputRefs[key]}
                disabled={uploadingPhotos[key]}
                onChange={(e) => handleFileInputChange(e, key)}
              />
              {photoPreviews[key] ? <img src={photoPreviews[key]} alt="" /> : <Upload />}
              {uploadingPhotos[key] ? 'Uploading…' : title}
            </label>
            {photoPreviews[key] && (
              <button
                type="button"
                className="round"
                disabled={uploadingPhotos[key]}
                aria-label={'Remove ' + title}
                onClick={(e) => removePhoto(key, e)}
              >
                <X />
              </button>
            )}
          </div>
        ))}
      </div>
      <ContactFields details={formData} change={handleTextChange}>
        <label>
          Preferred contact
          <select {...field('preferredContact')}>
            <option>Email</option>
            <option>Phone</option>
            <option>WhatsApp</option>
          </select>
        </label>
        <label>
          Town or city
          <input {...field('location')} autoComplete="address-level2" />
        </label>
      </ContactFields>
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
      <button className="primary" disabled={loading || uploading}>
        {loading ? 'Sending…' : uploading ? 'Uploading photos…' : 'Request a valuation'}
      </button>
    </form>
  );
}
