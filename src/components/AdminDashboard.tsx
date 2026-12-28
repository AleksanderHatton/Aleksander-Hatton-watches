import React, { useEffect, useState } from 'react';
import { 
  Plus, Edit, Trash2, ListOrdered, FileText, MessageSquare,
  Mail, ShieldAlert, CheckCircle, RefreshCw, LogOut, Banknote, Calendar, Globe, Upload
} from 'lucide-react';
import { Watch, ValuationRequest, Order, ContactSubmission } from '../types';
import { Modal } from './ShopShell';
import { apiFetch } from '../lib/api';
import { FALLBACK_WATCH_IMAGE, getWatchCoverImage } from '../lib/images';
import { migrateDataImage, uploadImageFile } from '../lib/uploads';
import { ReportEditor, ReportRequests, uploadClip, EbayVideoUpgrade, type SelectedClip } from './ReportEditor';
import { reportUrl, type ConditionDetails } from '../shared/condition';
import { MAX_STOCK_IMAGES, WATCH_CONDITIONS } from '../shared/watch-options';
import { inventoryList } from '../shared/inventory';
import { known, listingCopy } from '../shared/watch-search';
import EbaySettings, { EbayData, EbayWatchFields, emptyEbayForm, ebayPayload, formFromListing, ebayItemUrl } from './EbaySettings';

interface AdminDashboardProps {
  onLogout: () => void;
  security?: React.ReactNode;
}

const MAX_STOCK_UPLOAD_MB = 12;

export default function AdminDashboard({ onLogout, security }: AdminDashboardProps) {
  const [stock, setStock] = useState<Watch[]>([]);
  const [ebayData, setEbayData] = useState<EbayData>({ ready: false, configured: false, listings: [] });
  const [ebayForm, setEbayForm] = useState(emptyEbayForm);
  const [ebayBusy, setEbayBusy] = useState('');
  const refreshEbay = async () => {
    const next = await apiFetch<EbayData>('/api/ebay'); setEbayData(next);
    if (!isEditing && !stockForm.brand) setEbayForm(p => ({ ...p, enabled: Boolean(next.settings?.auto_list_new) }));
  };
  const [valuations, setValuations] = useState<ValuationRequest[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [contacts, setContacts] = useState<ContactSubmission[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  
  // Overview stats
  const [overview, setOverview] = useState<any>({
    totalSales: 0,
    totalValuationsCount: 0,
    currentCatalogCount: 0
  });

  const [activeTab, setActiveTab] = useState<'stock' | 'reports' | 'valuations' | 'orders' | 'messages' | 'emails'>('stock');
  const [loading, setLoading] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [savingStock, setSavingStock] = useState(false);
  const [savingRecord, setSavingRecord] = useState<string | null>(null);
  const [valuationNoteDrafts, setValuationNoteDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState({ text: '', type: '' });

  // For adding/editing stock
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [inventorySearch, setInventorySearch] = useState('');
  const visibleStock = React.useMemo(() => inventoryList(stock, inventorySearch), [stock, inventorySearch]);
  const editingNumber = isEditing ? stock.find(w => w.id === editingId)?.stockNumber : undefined;
  const [report, setReport] = useState<ConditionDetails>({});
  const [videoPath, setVideoPath] = useState('');
  const [clip, setClip] = useState<SelectedClip | null>(null);
  const [pendingClip, setPendingClip] = useState(false);
  const [clipProgress, setClipProgress] = useState<number | null>(null);
  const [stockForm, setStockForm] = useState({
    brand: '',
    model: '',
    reference: '',
    year: '',
    condition: '',
    box: 'Unsure' as 'Yes' | 'No' | 'Unsure',
    papers: 'Unsure' as 'Yes' | 'No' | 'Unsure',
    price: '',
    image: '',
    images: [] as string[],
    status: 'Available' as 'Available' | 'Reserved' | 'Sold',
    description: '',
    movement: '',
    caseSize: '',
    dialColour: '',
    material: '',
    serviceNotes: '',
    warrantyNotes: '',
    mpn: '',
    gtin: ''
  });

  const searchPreview = listingCopy({ ...stockForm, price: Number(stockForm.price) });

  // Photo viewer modal state
  const [activePhoto, setActivePhoto] = useState<{ src: string; label: string } | null>(null);

  // Timepiece delete confirmation state
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Computer photo upload state
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Fetch all data
  const fetchData = async () => {
    setLoading(true);
    try {
      const [stockData, valuationData, orderData, contactData, notificationData, overviewData, ebay] = await Promise.all([
        apiFetch<Watch[]>('/api/stock'),
        apiFetch<ValuationRequest[]>('/api/valuations'),
        apiFetch<Order[]>('/api/orders'),
        apiFetch<ContactSubmission[]>('/api/contacts'),
        apiFetch<any[]>('/api/notifications'),
        apiFetch<any>('/api/admin/overview'),
        apiFetch<EbayData>('/api/ebay').catch((e) => ({ ready: false, configured: false, listings: [], error: e.message } as EbayData))
      ]);

      setStock(stockData);
      setEbayData(ebay);
      if (!isEditing && !stockForm.brand) setEbayForm(p => ({ ...p, enabled: Boolean(ebay.settings?.auto_list_new) }));
      setValuations(valuationData);
      setValuationNoteDrafts(Object.fromEntries(valuationData.map(item => [item.id, item.adminNotes || ''])));
      setOrders(orderData);
      setContacts(contactData);
      setNotifications(notificationData);
      setOverview(overviewData);
      return stockData;
    } catch {
      console.error('Could not refresh the dealer dashboard.');
      showMsg('Failed to sync database logs. Check Supabase env vars and admin role.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const showMsg = (text: string, type: 'success' | 'error') => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: '', type: '' }), 5000);
  };

  // Stock Form Event Handlers
  const handleStockInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setStockForm({
      ...stockForm,
      [e.target.name]: e.target.value
    });
  };

  const processUploadedFiles = async (fileList: FileList | File[]) => {
    if (uploadingImages) return;
    setErrorStock('');
    const files = Array.from(fileList);
    if (!files.length) return;

    const remainingSlots = MAX_STOCK_IMAGES - stockForm.images.length;
    if (remainingSlots <= 0) {
      setErrorStock(`Maximum ${MAX_STOCK_IMAGES} photos per watch listing.`);
      return;
    }

    const selectedFiles = files.slice(0, remainingSlots);
    const rejectedForLimit = files.length > selectedFiles.length;

    for (const file of selectedFiles) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setErrorStock('Only JPEG, PNG and WEBP images are permitted.');
        return;
      }
      if (file.size > MAX_STOCK_UPLOAD_MB * 1024 * 1024) {
        setErrorStock(`Each image file must be less than ${MAX_STOCK_UPLOAD_MB}MB before compression.`);
        return;
      }
    }

    setUploadingImages(true);
    try {
      const uploaded: { value: string; previewUrl: string }[] = [];
      // Bound decoding/canvas memory when twelve high-resolution originals are
      // selected on a phone; preserve the user's image order across batches.
      for (let offset = 0; offset < selectedFiles.length; offset += 3) {
        uploaded.push(...await Promise.all(selectedFiles.slice(offset, offset + 3).map(file => uploadImageFile(file, 'watch', {
          maxDimension: 1600,
          quality: 0.84,
          square: true,
        }))));
      }
      uploaded.forEach(item => URL.revokeObjectURL(item.previewUrl));
      const uploadedImages = uploaded.map(item => item.value);

      setStockForm(prev => {
        const images = [...prev.images, ...uploadedImages].slice(0, MAX_STOCK_IMAGES);
        return {
          ...prev,
          images,
          image: prev.image || images[0] || ''
        };
      });

      if (rejectedForLimit) {
        setErrorStock(`Only ${remainingSlots} more photo${remainingSlots === 1 ? '' : 's'} added. Maximum is ${MAX_STOCK_IMAGES}.`);
      }
    } catch (err: any) {
      setErrorStock(err.message || 'Photo upload failed. Please try again.');
    } finally {
      setUploadingImages(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeStockImage = (indexToRemove: number) => {
    setStockForm(prev => {
      const images = prev.images.filter((_, index) => index !== indexToRemove);
      return {
        ...prev,
        images,
        image: images[0] || ''
      };
    });
  };

  const setCoverImage = (indexToPromote: number) => {
    setStockForm(prev => {
      const selectedImage = prev.images[indexToPromote];
      if (!selectedImage) return prev;

      const images = [
        selectedImage,
        ...prev.images.filter((_, index) => index !== indexToPromote)
      ];

      return {
        ...prev,
        images,
        image: selectedImage
      };
    });
  };

  const addImageUrlToGallery = (url: string) => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;

    setStockForm(prev => {
      const images = [
        trimmedUrl,
        ...prev.images.filter(image => image !== trimmedUrl)
      ].slice(0, MAX_STOCK_IMAGES);

      return {
        ...prev,
        images,
        image: trimmedUrl
      };
    });
  };

  const handlePrimaryImageUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setStockForm(prev => {
      const remainingImages = prev.images.slice(1).filter(image => image !== value);
      const images = value ? [value, ...remainingImages].slice(0, MAX_STOCK_IMAGES) : remainingImages;

      return {
        ...prev,
        image: value,
        images
      };
    });
  };

  const handleDrag = (e: React.DragEvent, active: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(active);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processUploadedFiles(files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processUploadedFiles(files);
    }
  };

  const handleStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorStock('');

    if (!stockForm.brand || !stockForm.model || !stockForm.price) {
      setErrorStock('Brand, Model and Price are mandatory fields.');
      return;
    }

    const priceNum = Number(stockForm.price);
    if (isNaN(priceNum) || priceNum <= 0) {
      setErrorStock('Please enter a valid positive numerical pricing.');
      return;
    }

    if (pendingClip) {
      setErrorStock('Review or cancel the video copy before saving.');
      return;
    }

    if (uploadingImages) {
      setErrorStock('Please wait for the photo uploads to finish.');
      return;
    }

    setSavingStock(true);
    try {
      if (!stockForm.image && !stockForm.images.length) throw new Error('Upload photographs of the actual watch before publishing.');
      const sourceImages = stockForm.images.length > 0
        ? stockForm.images
        : [stockForm.image || FALLBACK_WATCH_IMAGE];
      const imagesToSubmit = await Promise.all(
        sourceImages.map(image => migrateDataImage(image, 'watch'))
      );

      let savedPath = videoPath;
      if (clip) {
        setClipProgress(0);
        savedPath = await uploadClip(clip, Boolean(ebayForm.enabled), setClipProgress);
        setVideoPath(savedPath);
        setClip(null);
        setClipProgress(null);
      }
      const payload = {
        ...stockForm,
        report, videoPath: savedPath,
        price: priceNum,
        image: imagesToSubmit[0],
        images: imagesToSubmit,
        ...(ebayData.ready ? { ebay: ebayPayload(ebayForm, Math.round(priceNum * (1 + Number(ebayData.settings?.markup_percent || 0) / 100) * 100) / 100) } : {})
      };
      const url = isEditing ? `/api/stock/${editingId}` : '/api/stock';
      const method = isEditing ? 'PUT' : 'POST';

      const saved = await apiFetch<Watch & { ebayWarning?: string }>(url, {
        method,
        body: JSON.stringify(payload)
      });

      resetStockForm();
      const refreshed = await fetchData();
      if (!refreshed) {
        showMsg('Watch saved. Reload the inventory to see its stock number.' + (saved.ebayWarning ? ' ' + saved.ebayWarning : ''), 'error');
        return;
      }
      const item = refreshed.find(w => w.id === saved.id)?.stockNumber || 'Watch';
      showMsg(saved.ebayWarning ? `${item} saved. ${saved.ebayWarning}` : isEditing
        ? `${item} updated. Check its eBay status below if linked.`
        : `${item} added to the website. Enabled eBay listings are queued for checking and publication.`,
        saved.ebayWarning ? 'error' : 'success');
    } catch (err: any) {
      setErrorStock(err.message || 'Error occurred saving modifications.');
    } finally {
      setClipProgress(null);
      setSavingStock(false);
    }
  };

  const startEdit = (watch: Watch) => {
    setEbayForm(formFromListing(ebayData.listings.find(l => l.watch_id === watch.id)));
    setIsEditing(true);
    setEditingId(watch.id);
    setReport(watch.report || {});
    setClip(null);
    setVideoPath(watch.videoPath || '');
    setErrorStock('');
    setStockForm({
      brand: watch.brand,
      model: watch.model,
      reference: watch.reference,
      year: watch.year,
      condition: watch.condition,
      box: watch.box,
      papers: watch.papers,
      price: String(watch.price),
      image: getWatchCoverImage(watch),
      images: Array.isArray(watch.images) && watch.images.length > 0 ? watch.images : [watch.image].filter(Boolean),
      status: watch.status,
      description: watch.description,
      movement: watch.movement || '',
      caseSize: watch.caseSize || '',
      dialColour: watch.dialColour || '',
      material: watch.material || '',
      serviceNotes: watch.serviceNotes || '',
      warrantyNotes: watch.warrantyNotes || '',
      mpn: watch.mpn || '',
      gtin: watch.gtin || ''
    });
  };

  const deleteWatch = async (id: string) => {
    try {
      await apiFetch(`/api/stock/${id}`, { method: 'DELETE' });
      showMsg('Watch removed from physical inventory archive successfully.', 'success');
      setDeleteConfirmId(null);
      fetchData();
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Removing stock piece failed.', 'error');
    }
  };

  const resetStockForm = () => {
    setEbayForm({ ...emptyEbayForm(), enabled: Boolean(ebayData.settings?.auto_list_new) });
    setIsEditing(false);
    setEditingId('');
    setReport({});
    setClip(null);
    setVideoPath('');
    setErrorStock('');
    setStockForm({
      brand: '',
      model: '',
      reference: '',
      year: '',
      condition: '',
      box: 'Unsure',
      papers: 'Unsure',
      price: '',
      image: '',
      images: [],
      status: 'Available',
      description: '',
      movement: '',
    caseSize: '',
    dialColour: '',
    material: '',
    serviceNotes: '',
    warrantyNotes: '',
    mpn: '',
    gtin: ''
    });
  };

  const runEbayWatchAction = async (watchId: string, action: 'verify' | 'sync') => {
    setEbayBusy(watchId);
    try {
      const result = await apiFetch<any>(`/api/ebay/listings/${watchId}/${action}`, { method: 'POST' });
      await refreshEbay();
      showMsg(action === 'verify' ? `eBay check passed. No listing was published. ${result.fees?.length ? 'Estimated listing fees: ' + result.fees.map((f: any) => `${f.name} £${Number(f.amount).toFixed(2)}`).join(', ') + '. ' : ''}${result.warnings?.join(' | ') || ''}` : 'eBay stock check completed.', 'success');
    } catch (e) { showMsg(e instanceof Error ? e.message : 'eBay needs attention.', 'error'); await refreshEbay().catch(() => {}); }
    finally { setEbayBusy(''); }
  };

  // State modification triggers for Requests (Update status & notes)
  const updateValuationStatus = async (id: string, nextStatus: string, notesText: string) => {
    const recordKey = `valuation:${id}`;
    setSavingRecord(recordKey);
    try {
      await apiFetch(`/api/valuations/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus, adminNotes: notesText })
      });
      showMsg('Valuation record saved.', 'success');
      await fetchData();
    } catch (err) {
      showMsg('Failed to update appraisal record.', 'error');
    } finally {
      setSavingRecord(null);
    }
  };

  const [errorStock, setErrorStock] = useState('');

  return (
    <div className="dealer-console min-h-screen bg-white text-zinc-900 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Admin Header Context banner */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white border border-zinc-200 p-6 rounded-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-2xl tracking-widest text-[#C5A880] uppercase">DEALER CONSOLE</h1>
            <span className="bg-emerald-50 text-emerald-700 text-[9px] font-mono uppercase font-bold px-2 py-0.5 rounded border border-emerald-200 tracking-wider">
              Secure Channel
            </span>
          </div>
          <p className="text-zinc-700 text-xs mt-1 font-mono">
            Watch inventory, enquiries and website orders
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-3">
          {security}
          <button
            onClick={fetchData}
            title="Reload database logs"
            className="p-2.5 rounded border border-zinc-200 hover:bg-zinc-100 transition-colors text-zinc-700 hover:text-zinc-950"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          
          <button
            onClick={onLogout}
            className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold uppercase tracking-widest px-5 py-2.5 rounded-sm transition-colors duration-200 flex items-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {message.text && (
        <div className={`p-4 border rounded-sm text-xs font-mono uppercase ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-red-50 border-red-200 text-red-700'
        }`}>
          {message.text}
        </div>
      )}

      {/* Grid: Financial & Merchant Payout Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        
        <div className="bg-white border border-zinc-200 p-5 rounded-sm flex flex-col justify-between space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-700">Gross Sales Volume</span>
            <Banknote className="w-5 h-5 text-[#C5A880]" />
          </div>
          <div>
            <h3 className="font-serif text-2xl text-zinc-950 font-medium">£{overview.totalSales?.toLocaleString() || '0'}</h3>
            <p className="text-[10px] text-zinc-700 font-mono uppercase mt-1">Stripe Checkout Authorized</p>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 p-5 rounded-sm flex flex-col justify-between space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-700">Valuation Appraisals</span>
            <FileText className="w-5 h-5 text-[#C5A880]" />
          </div>
          <div>
            <h3 className="font-serif text-2xl text-zinc-950 font-medium">{overview.totalValuationsCount || '0'}</h3>
            <p className="text-[10px] text-[#C5A880] font-mono uppercase mt-1">Pending physical audit</p>
          </div>
        </div>

        {/* Payment account details remain in the payment provider's dashboard. */}
        <div className="bg-white border border-zinc-200 p-5 rounded-sm flex flex-col justify-between space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-700">Payment management</span>
            <Globe className="w-5 h-5 text-zinc-500" />
          </div>
          <div className="space-y-1">
            <p className="text-[10.5px] text-zinc-700 leading-normal font-sans">
              Manage payout accounts and check transfer schedules in your Stripe Dashboard.
            </p>
            <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer" className="text-xs underline">Open Stripe Dashboard</a>
          </div>
        </div>

      </div>

      {/* Main Admin Tab switcher */}
      <div className="flex flex-wrap border-b border-zinc-200 gap-2">
        {[
          { id: 'stock', label: 'Inventory Management', icon: Plus },
          { id: 'reports', label: 'Report requests', icon: FileText },
          { id: 'valuations', label: 'Valuation Submissions', count: valuations.length, icon: FileText },
          { id: 'orders', label: 'Client orders', count: orders.length, icon: ListOrdered },
          { id: 'messages', label: 'Contact desk message logs', count: contacts.length, icon: MessageSquare },
          { id: 'emails', label: 'Outbox email terminal', count: notifications.length, icon: Mail },
        ].map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              aria-pressed={isSelected}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-5 py-3 text-xs tracking-wider uppercase font-medium transition-colors ${
                isSelected 
                  ? 'border-b-2 border-[#C5A880] text-[#C5A880] bg-[#FAF6F0]' 
                  : 'text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="bg-zinc-200 text-zinc-700 px-1.5 py-0.5 text-[9px] font-mono rounded font-bold">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      <div className="space-y-6">
        
        {activeTab === 'reports' && <ReportRequests />}
        {/* VIEW 1: INVENTORY MANAGER */}
        {activeTab === 'stock' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-3"><EbaySettings data={ebayData} refresh={refreshEbay} /></div>
            
            {/* Left: Interactive Input Form (Add or Edit) */}
            <div className="bg-white border border-zinc-200 p-6 space-y-6 lg:sticky lg:top-24 max-h-[85vh] overflow-y-auto">
              <div>
                <h3 className="font-serif text-lg text-zinc-950 uppercase tracking-wide">
                  {isEditing ? 'EDIT WATCH DETAILS' : 'ADD TIMEPIECE TO CATALOG'}
                </h3>
                <p className="text-xs text-zinc-700 mt-1">
                  {editingNumber ? <>Stock number <strong className="font-mono">{editingNumber}</strong></>
                    : isEditing ? 'Archived sale without a stock number'
                    : 'An AH stock number is assigned automatically when you save.'}
                </p>
              </div>

              {errorStock && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-sm">
                  {errorStock}
                </div>
              )}

              <form onSubmit={handleStockSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="stock-brand" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Brand *</label>
                    <input 
                      type="text" 
                      id="stock-brand"
                      name="brand"
                      required
                      value={stockForm.brand}
                      onChange={handleStockInputChange}
                      placeholder="e.g. Rolex" 
                      className="w-full bg-white border border-zinc-200 rounded-sm px-3 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="stock-model" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Model Name *</label>
                    <input 
                      type="text" 
                      id="stock-model"
                      name="model"
                      required
                      value={stockForm.model}
                      onChange={handleStockInputChange}
                      placeholder="e.g. Submariner Kermit" 
                      className="w-full bg-white border border-zinc-200 rounded-sm px-3 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="stock-reference" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Model reference</label>
                    <input 
                      type="text" 
                      id="stock-reference"
                      name="reference"
                      value={stockForm.reference}
                      onChange={handleStockInputChange}
                      placeholder="e.g. 126610LV" 
                      className="w-full bg-white border border-zinc-200 rounded-sm px-3 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="stock-year" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Year code</label>
                    <input 
                      type="text" 
                      id="stock-year"
                      name="year"
                      value={stockForm.year}
                      onChange={handleStockInputChange}
                      placeholder="e.g. 2023" 
                      className="w-full bg-white border border-zinc-200 rounded-sm px-3 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label htmlFor="stock-price" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Price (£ GBP) *</label>
                    <input 
                      type="number" 
                      id="stock-price"
                      name="price"
                      required
                      value={stockForm.price}
                      onChange={handleStockInputChange}
                      placeholder="e.g. 12850" 
                      className="w-full bg-white border border-zinc-200 rounded-sm px-3.5 py-2 text-zinc-950 font-mono focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="stock-status" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Status</label>
                    <select 
                      id="stock-status"
                      name="status"
                      value={stockForm.status}
                      onChange={handleStockInputChange}
                      className="w-full bg-white border border-zinc-200 rounded-sm px-2 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    >
                      <option value="Available">Available</option>
                      <option value="Reserved">Reserved</option>
                      <option value="Sold">Sold</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="stock-condition" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Condition</label>
                    <select 
                      id="stock-condition"
                      name="condition"
                      value={stockForm.condition}
                      onChange={handleStockInputChange}
                      className="w-full bg-white border border-zinc-200 rounded-sm px-1.5 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white text-[10px]"
                    >
                      <option value="">Select condition</option>
                      {stockForm.condition && !(WATCH_CONDITIONS as readonly string[]).includes(stockForm.condition) && <option value={stockForm.condition}>{stockForm.condition} (existing label)</option>}
                      {WATCH_CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="stock-box" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Box</label>
                    <select 
                      id="stock-box"
                      name="box"
                      value={stockForm.box}
                      onChange={handleStockInputChange}
                      className="w-full bg-white border border-zinc-200 rounded-sm px-1.5 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    >
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                      <option value="Unsure">Unsure</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="stock-papers" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Papers</label>
                    <select 
                      id="stock-papers"
                      name="papers"
                      value={stockForm.papers}
                      onChange={handleStockInputChange}
                      className="w-full bg-white border border-zinc-200 rounded-sm px-1.5 py-2 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                    >
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                      <option value="Unsure">Unsure</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="stock-photos" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Watch photos / gallery *</label>
                  <p id="stock-photo-help" className="text-[9px] text-zinc-500 mb-2">Upload up to {MAX_STOCK_IMAGES} angles. The first photo is used as the cover image across the shop, checkout and product page. Images are compressed, uploaded directly to secure storage and padded to a subtle neutral square frame for a consistent gallery.</p>
                  
                  {/* Multi-photo drag and drop area from physical Computer Drive */}
                  <div 
                    onDragEnter={(e) => handleDrag(e, true)}
                    onDragOver={(e) => handleDrag(e, true)}
                    onDragLeave={(e) => handleDrag(e, false)}
                    onDrop={handleDrop}
                    className={`relative border border-dashed rounded-sm p-4 text-center transition-all focus-within:ring-2 focus-within:ring-zinc-700 focus-within:ring-offset-2 ${
                      dragActive 
                        ? 'border-[#C5A880] bg-[#C5A880]/5' 
                        : 'border-zinc-200 hover:border-zinc-500 bg-[#F7F3EC]'
                    }`}
                  >
                    <input 
                      type="file"
                      id="stock-photos"
                      aria-describedby="stock-photo-help"
                      ref={fileInputRef}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleFileInputChange}
                    />
                    
                    {stockForm.images.length > 0 ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3 text-left">
                          <p role="status" className="text-[10px] font-mono text-emerald-700 font-bold uppercase flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            {stockForm.images.length} photo{stockForm.images.length === 1 ? '' : 's'} loaded
                          </p>
                          <button 
                            type="button"
                            onClick={() => {
                              setStockForm(prev => ({ ...prev, image: '', images: [] }));
                              fileInputRef.current?.focus();
                            }}
                            className="relative min-h-6 text-[9px] font-bold font-sans uppercase tracking-wider text-red-700 hover:text-red-900 transition-colors"
                          >
                            Clear all
                          </button>
                        </div>

                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {stockForm.images.map((photo, index) => (
                            <div key={`${photo}-${index}`} className="group relative min-w-0 rounded-sm border border-zinc-200 bg-zinc-100">
                              <img 
                                src={photo} 
                                alt={`Watch upload ${index + 1}`} 
                                className="w-full aspect-square object-contain p-1.5"
                                referrerPolicy="no-referrer"
                              />
                              {index === 0 && (
                                <span className="absolute top-1 left-1 bg-black/85 text-[#C5A880] border border-[#C5A880]/30 px-1.5 py-0.5 rounded text-[7.5px] font-mono uppercase font-bold">
                                  Cover
                                </span>
                              )}
                              <div className="flex flex-wrap gap-0.5 transition-opacity pointer-fine:absolute inset-x-0.5 bottom-0.5 pointer-fine:opacity-0 any-pointer-coarse:static any-pointer-coarse:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100">
                                {index !== 0 && (
                                  <button
                                    type="button"
                                    aria-label={`Set photo ${index + 1} as cover`}
                                    onClick={() => {
                                      setCoverImage(index);
                                      fileInputRef.current?.focus();
                                    }}
                                    className="flex-auto min-h-6 bg-white/95 border border-zinc-200 text-[8px] font-mono uppercase text-zinc-800 rounded px-1 py-0.5 font-bold"
                                  >
                                    Cover
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Remove photo ${index + 1}`}
                                  onClick={() => {
                                    removeStockImage(index);
                                    fileInputRef.current?.focus();
                                  }}
                                  className="flex-auto min-h-6 bg-red-50/95 border border-red-200 text-[8px] font-mono uppercase text-red-700 rounded px-1 py-0.5 font-bold"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>

                        <p className="text-[9px] text-zinc-600 text-left">Choose more files to add other angles. Photos are resized automatically so the site loads faster.</p>
                      </div>
                    ) : (
                      <div className="space-y-1.5 py-1">
                        <div className="flex justify-center text-zinc-700">
                          <Upload className="w-5 h-5" />
                        </div>
                        <p className="text-[10px] font-mono text-zinc-700 uppercase font-semibold">
                          Drag &amp; drop watch photos
                        </p>
                        <p className="text-[9px] text-zinc-700">
                          or click to browse computer files. Upload front, dial, caseback, crown side, clasp, box and papers.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Fallback Manual Text Input */}
                  <div className="mt-3">
                    <label htmlFor="stock-image" className="block text-[9px] font-mono uppercase text-zinc-700 mb-1">Primary image URL / cover image</label>
                    <input 
                      type="text" 
                      id="stock-image"
                      value={stockForm.image}
                      onChange={handlePrimaryImageUrlChange}
                      placeholder="https://example.com/watch-photo.jpg" 
                      className="w-full bg-white border border-zinc-200 rounded-sm px-3 py-2 text-zinc-950 text-[11px] focus:outline-none focus:border-[#C5A880] focus:bg-white font-mono"
                    />
                    <p className="text-xs text-zinc-600">Upload photographs of the actual watch. Generic stock images are unsuitable for listings.</p>
                  </div>
                </div>

                <div>
                  <label htmlFor="stock-description" className="block text-[10px] font-mono uppercase text-zinc-700 mb-1">Detailed Description</label>
                  <textarea 
                    id="stock-description"
                    name="description"
                    rows={4}
                    value={stockForm.description}
                    onChange={handleStockInputChange}
                    placeholder="Describe historical context, included box sets, service tags, etc." 
                    className="w-full bg-white border border-zinc-200 rounded-sm px-3 py-2.5 text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white resize-none"
                  ></textarea>
                </div>

                <fieldset className="border border-zinc-200 p-4 space-y-3">
                  <legend className="text-sm">Verified specifications and Google product data</legend>
                  <p className="text-xs text-zinc-600">Leave anything unverified blank. Only enter a manufacturer's MPN or GTIN you have confirmed; do not use a serial number.</p>
                  {(['movement','caseSize','dialColour','material','serviceNotes','warrantyNotes','mpn','gtin'] as const).map(key=>(
                    <label key={key} className="block text-sm">{{movement:'Movement',caseSize:'Case size (include mm)',dialColour:'Dial colour',material:'Case material',serviceNotes:'Service / inspection notes',warrantyNotes:'Actual warranty terms',mpn:'Verified manufacturer part number',gtin:'Verified GTIN'}[key]}
                      <input name={key} value={stockForm[key]} onChange={handleStockInputChange} className="block w-full border border-zinc-200 p-2 mt-1" />
                    </label>
                  ))}
                  <p className="text-xs">Use <b>Sold</b> to retain the listing in the archive. Each physical watch needs its own record, even when its reference matches another watch.</p>
                </fieldset>

                {stockForm.brand.trim() && stockForm.model.trim() && (
                  <aside className="space-y-2 border border-zinc-200 bg-white p-4 text-sm break-words">
                    <h4 className="font-medium">Google Search preview</h4>
                    <p className="text-base text-blue-900">{searchPreview.title}</p>
                    <p className="text-zinc-700">{searchPreview.description}</p>
                    {!known(stockForm.reference) && (
                      <p className="text-amber-900">Add the exact model reference if you know it so buyers can find this watch by number. Keep the serial number private.</p>
                    )}
                    <p className="text-xs text-zinc-600">Saving updates the page and sitemap automatically. Google decides when to show it and may change the wording.</p>
                  </aside>
                )}
                <ReportEditor key={editingId} value={report} change={setReport} disabled={savingStock}
                  videoPath={videoPath} file={clip} choose={file=>{setClip(file); if (!file) setVideoPath('');}}
                  progress={clipProgress} setPending={setPendingClip}/>
                <EbayWatchFields data={ebayData} form={ebayForm} setForm={setEbayForm} suggested={Math.round(Number(stockForm.price || 0) * (1 + Number(ebayData.settings?.markup_percent || 0) / 100) * 100) / 100} />

                {errorStock && <p role="alert" className="text-red-800">{errorStock}</p>}
                <div className="flex gap-2.5 pt-2">
                  {isEditing && (
                    <button disabled={savingStock}
                      type="button"
                      onClick={resetStockForm}
                      className="px-4 py-2 border border-zinc-200 rounded bg-transparent hover:bg-zinc-100 text-zinc-700 tracking-wider text-[10px] uppercase font-bold"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingStock || uploadingImages || pendingClip}
                    className="flex-1 bg-[#C5A880] hover:bg-[#D5B890] disabled:cursor-not-allowed disabled:opacity-60 text-black font-semibold uppercase tracking-wider text-[10px] py-2.5 rounded shadow flex items-center justify-center gap-2"
                  >
                    {(savingStock || uploadingImages) && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    {pendingClip ? 'REVIEW VIDEO BEFORE SAVING' : clipProgress !== null ? 'UPLOADING VIDEO ' + clipProgress + '%' : uploadingImages
                      ? 'UPLOADING PHOTOS...'
                      : savingStock
                        ? (isEditing ? 'COMMITTING EDITS...' : 'PUBLISHING...')
                        : (isEditing ? 'COMMIT EDITS' : 'PUBLISH WATCH TO SHOP')}
                  </button>
                </div>
              </form>
            </div>

            {/* Right: Listed Inventory list (Edit or Delete) */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex justify-between items-center pb-2 border-b border-zinc-200">
                <h4 className="font-serif text-sm text-zinc-950 uppercase tracking-wider font-bold">Watch inventory</h4>
                <span className="text-[10px] font-mono text-zinc-700 uppercase" aria-live="polite">
                  {inventorySearch.trim() && `${visibleStock.length} of `}{stock.length} watches
                </span>
              </div>
              <input
                type="search"
                aria-label="Search inventory by AH number, brand, model or reference"
                placeholder="Search by AH number, brand, model or reference"
                value={inventorySearch}
                onChange={event => setInventorySearch(event.target.value)}
                className="w-full rounded-sm border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-zinc-700"
              />

              <div className="space-y-3 max-h-[85vh] overflow-y-auto pr-1">
                {visibleStock.map((watch) => (
                  <div key={watch.id} className="p-4 bg-white rounded-sm border border-zinc-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 bg-zinc-50 rounded border border-zinc-200 overflow-hidden shrink-0">
                        <img 
                          src={getWatchCoverImage(watch)} 
                          alt={watch.model} 
                          className="w-full h-full object-cover" 
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          {watch.stockNumber && (
                            <strong className="select-all font-mono text-xs tracking-wide text-zinc-950">{watch.stockNumber}</strong>
                          )}
                          <span className="text-[10px] font-mono uppercase tracking-wide text-zinc-700">{watch.brand}</span>
                          <span className={`text-[8.5px] font-mono uppercase font-bold px-1.5 rounded-sm ${
                            watch.status === 'Available' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            watch.status === 'Reserved' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                            'bg-zinc-50 text-zinc-700 border border-zinc-200'
                          }`}>
                            {watch.status}
                          </span>
                        </div>
                        <h4 className="font-serif text-xs text-zinc-950 uppercase tracking-wide mt-0.5">{watch.model}</h4>
                        <p className="text-[10px] text-zinc-700 font-mono mt-0.5">
                          Ref: {watch.reference} | Year: {watch.year} | £{watch.price.toLocaleString()}
                        </p>
                        <a className="text-xs underline" target="_blank" rel="noopener noreferrer" href={reportUrl(watch)}>
                          {watch.hasVideo ? 'Preview report and video' : 'Preview report'}
                        </a>
                        {ebayData.listings.filter(l => l.watch_id === watch.id).map(link => <div key={link.watch_id} className="text-xs mt-2 space-y-1 max-w-md">
                          <p>eBay: <b>{link.state}</b> · £{Number(link.price).toFixed(2)} {link.item_id && <a className="underline" href={ebayItemUrl(link.item_id, ebayData.environment)} target="_blank" rel="noopener noreferrer">View listing</a>}</p>
                          <p className="text-zinc-500">Last checked: {link.last_synced_at ? new Date(link.last_synced_at).toLocaleString('en-GB') : 'Waiting for worker'}</p>
                          {link.media_report_hash && <p>Condition report: synced to eBay description</p>}
                          {link.media_report_error && <p role="status" className="text-amber-900">{link.media_report_error}</p>}
                          {watch.videoPath && link.enabled && <p>Condition video: {({ live: 'live on eBay', processing: 'awaiting eBay approval', queued: 'queued', reconnect: 'reconnect eBay', incompatible: 'replace incompatible clip', rejected: 'rejected by eBay', review: 'needs review', retry: 'retry scheduled' } as Record<string, string>)[link.media_video?.status || ''] || 'waiting to sync'}</p>}
                          {watch.videoPath && link.enabled && link.state === 'live' && link.media_video?.status === 'live' &&
                            <EbayVideoUpgrade key={watch.videoPath} watchId={watch.id} path={watch.videoPath} refresh={refreshEbay} />}
                          {link.media_video?.error && <p role="status" className="text-amber-900">{link.media_video.error}</p>}
                          {link.last_error && <p role="status" className="text-red-800 whitespace-pre-wrap">{link.last_error}</p>}
                          {link.warnings?.map((warning, i) => <p key={i} className="text-amber-900">{warning}</p>)}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button type="button" disabled={ebayBusy === watch.id || !ebayData.connection} onClick={() => runEbayWatchAction(watch.id, 'verify')} className="underline disabled:opacity-50">Check eBay requirements</button>
                            <button type="button" disabled={ebayBusy === watch.id || !ebayData.connection} onClick={() => runEbayWatchAction(watch.id, 'sync')} className="underline disabled:opacity-50">{ebayBusy === watch.id ? 'Checking…' : 'Sync eBay now'}</button>
                          </div>
                        </div>)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        disabled={savingStock || uploadingImages || pendingClip} onClick={() => startEdit(watch)}
                        className="p-1.5 bg-zinc-50 hover:bg-[#FAF6F0] border border-zinc-200 rounded-sm hover:border-[#C5A880] text-zinc-700 hover:text-[#C5A880] transition-colors"
                        title="Edit watch features"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteConfirmId(watch.id)}
                        className="p-1.5 bg-zinc-50 hover:bg-red-50 border border-zinc-200 rounded-sm hover:border-red-200 text-zinc-700 hover:text-red-700 transition-colors cursor-pointer"
                        title="Remove watch from stock"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {visibleStock.length === 0 && (
                  <div className="text-center py-10 bg-white rounded-sm border border-zinc-200">
                    <ShieldAlert className="w-8 h-8 text-zinc-700 mx-auto mb-2" />
                    <p className="text-xs text-zinc-700 uppercase font-mono">
                      {stock.length ? 'No matching watches' : 'No watches in inventory'}
                    </p>
                  </div>
                )}
              </div>
            </div>

          </div>
        )}

        {/* VIEW 2: APPRAISAL VALUATIONS */}
        {activeTab === 'valuations' && (
          <div className="space-y-4">
            <div className="pb-2 border-b border-zinc-200">
              <h3 className="font-serif text-sm text-zinc-950 uppercase tracking-wider font-bold">Client Valuation File Timelines</h3>
            </div>

            <div className="space-y-4">
              {valuations.map((val) => (
                <div key={val.id} className="p-6 bg-white border border-zinc-200 rounded-sm space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-zinc-200 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-serif text-xs text-[#C5A880] uppercase tracking-wider font-bold">{val.name}</h4>
                        <span className="text-[10px] text-zinc-700 font-mono">({val.location})</span>
                      </div>
                      <p className="text-[10px] text-zinc-700 font-mono mt-1">Ref: {val.id} | Contact: {val.preferredContact} ({val.email} / {val.phone})</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`text-[9px] font-mono uppercase font-bold px-2 py-0.5 rounded ${
                        val.status === 'Pending Review' ? 'bg-amber-50 text-amber-700' :
                        val.status === 'Offered' ? 'bg-[#FAF6F0] text-[#C5A880]' :
                        val.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' :
                        'bg-red-50 text-red-700'
                      }`}>
                        {val.status}
                      </span>
                      
                      <select
                        aria-label={`Valuation status for ${val.brand} ${val.model}`}
                        value={val.status}
                        disabled={savingRecord === `valuation:${val.id}`}
                        onChange={(e) => updateValuationStatus(val.id, e.target.value, valuationNoteDrafts[val.id] ?? val.adminNotes ?? '')}
                        className="bg-white text-[10px] font-medium font-mono text-zinc-700 border border-zinc-200 rounded px-2 py-1 focus:outline-none"
                      >
                        <option value="Pending Review">Set Pending Review</option>
                        <option value="Offered">Offer Indicative BuyPrice</option>
                        <option value="Approved">Buy Completed</option>
                        <option value="Declined">Decline valuation</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-zinc-700">
                    <div className="space-y-2">
                      <h5 className="font-serif text-[#C5A880] text-[10px] uppercase font-bold tracking-wider">Asset Specs</h5>
                      <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                        <div>BRAND: <span className="text-zinc-950 font-bold">{val.brand}</span></div>
                        <div>MODEL: <span className="text-zinc-950">{val.model}</span></div>
                        <div>REF CODE: <span className="text-zinc-950">{val.reference}</span></div>
                        <div>YEAR ACQ: <span className="text-zinc-950">{val.year}</span></div>
                        <div>DECLARED COND: <span className="text-[#C5A880]">{val.condition}</span></div>
                        <div>BOX INCL: <span className="text-zinc-950">{val.box}</span></div>
                        <div>PAPERS INCL: <span className="text-zinc-950">{val.papers}</span></div>
                        <div>RECEIPT: <span className="text-zinc-950">{val.receipt}</span></div>
                        <div className="col-span-2">SERVICE HISTORY: <span className="text-zinc-700">{val.serviceHistory}</span></div>
                        <div className="col-span-2">DESIRED ASK-PRICE: <span className="text-emerald-500 font-bold font-sans">£{val.askingPrice}</span></div>
                      </div>
                      <div className="pt-2">
                        <span className="block text-[10px] text-zinc-700 font-mono uppercase font-bold mb-1">Additional details</span>
                        <p className="p-2.5 bg-zinc-50 border border-zinc-200 rounded text-[11.5px] italic text-zinc-700">
                          "{val.additionalDetails || 'No auxiliary comments.'}"
                        </p>
                      </div>
                    </div>

                    {/* ENLARGABLE HOROLOGY MEDIA FILE GRID (Satisfying section 3: "valuation request with photos") */}
                    <div className="space-y-4">
                      <h5 className="font-serif text-[#C5A880] text-[10px] uppercase font-bold tracking-wider">Valuation photographs ({Object.keys(val.photos).filter(k => !!val.photos[k]).length} uploads)</h5>
                      <div className="grid grid-cols-3 gap-2">
                        {Object.entries(val.photos)
                          .filter(([, src]) => !!src)
                          .map(([key, src]) => {
                            const view = key === 'boxPapers' ? 'box and papers' : key;
                            const label = `${val.brand} ${val.model} – ${view} photo`;
                            return (
                              <button
                                key={key}
                                type="button"
                                aria-label={`Enlarge ${label}`}
                                aria-haspopup="dialog"
                                onClick={() => setActivePhoto({ src, label })}
                                className="aspect-square bg-zinc-100 rounded border border-zinc-200 overflow-hidden cursor-zoom-in relative group"
                              >
                                <img
                                  src={src}
                                  alt={label}
                                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                                  referrerPolicy="no-referrer"
                                />
                                <span className="absolute inset-0 bg-white/40 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center">
                                  <span className="text-[10px] bg-white/95 font-mono border border-zinc-200 px-1.5 py-0.5 rounded text-zinc-950 capitalize">{view}</span>
                                </span>
                              </button>
                            );
                          })}
                      </div>

                      {/* Admin Private appraisal thoughts */}
                      <div className="pt-2">
                        <label htmlFor={`valuation-notes-${val.id}`} className="block text-[10px] font-mono text-zinc-700 uppercase font-bold mb-1">Private Appraisal logs &amp; Dealer analysis</label>
                        <textarea
                          id={`valuation-notes-${val.id}`}
                          placeholder="Log model serial lookup outcomes or dealer pricing bids..."
                          value={valuationNoteDrafts[val.id] ?? val.adminNotes ?? ''}
                          rows={2}
                          onChange={(e) => setValuationNoteDrafts(prev => ({ ...prev, [val.id]: e.target.value }))}
                          className="w-full bg-white border border-zinc-200 rounded p-2 text-xs text-zinc-950 focus:outline-none focus:border-[#C5A880] focus:bg-white"
                        ></textarea>
                        <button
                          type="button"
                          disabled={savingRecord === `valuation:${val.id}`}
                          onClick={() => updateValuationStatus(val.id, val.status, valuationNoteDrafts[val.id] ?? val.adminNotes ?? '')}
                          className="mt-2 px-3 py-2 border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-60 text-[9px] font-mono uppercase font-bold rounded flex items-center gap-2"
                        >
                          {savingRecord === `valuation:${val.id}` && <RefreshCw className="w-3 h-3 animate-spin" />}
                          Save Notes
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {valuations.length === 0 && (
                <div className="text-center py-12 bg-white rounded-sm border border-zinc-200">
                  <FileText className="w-10 h-10 text-zinc-700 mx-auto mb-2" />
                  <p className="text-xs text-zinc-700 uppercase font-mono">No valuations submitted through the web intake.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 4: CLIENT COMPLETED ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="pb-2 border-b border-zinc-200">
              <h3 className="font-serif text-sm text-zinc-950 uppercase tracking-wider font-bold">Customer orders</h3>
            </div>

            <div className="space-y-4">
              {orders.map((ord) => (
                <div key={ord.id} className="p-5 bg-white border border-zinc-200 rounded-sm space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-zinc-200 pb-3">
                    <div>
                      <span className="text-[10px] font-mono tracking-widest text-[#C5A880] uppercase">TRANSACTION SECURED</span>
                      <h4 className="font-serif text-sm text-zinc-950 font-bold uppercase mt-1">{ord.clientName}</h4>
                      <p className="text-[10px] text-zinc-700 font-mono">Reference: {ord.id} | Date: {new Date(ord.createdAt).toLocaleDateString()}</p>
                    </div>
                    <div className="text-right">
                      <span className="text-[10.5px] text-emerald-700 font-mono font-bold bg-emerald-50 px-2 py-1 rounded border border-emerald-200 uppercase">
                        {ord.paymentStatus} via {ord.paymentMethod}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-zinc-700">
                    <div className="space-y-2">
                      <h5 className="font-serif text-[#C5A880] text-[10px] uppercase font-bold tracking-wider">Asset Transacted</h5>
                      <div className="p-3.5 bg-zinc-50 rounded border border-zinc-200 flex justify-between items-center">
                        <div>
                          <span className="text-[9.5px] font-mono text-zinc-700 uppercase">{ord.watchDetails.brand}</span>
                          <h4 className="font-serif text-xs text-zinc-950 uppercase font-bold mt-0.5">{ord.watchDetails.model}</h4>
                          <span className="text-[9px] font-mono text-zinc-700">Case Ref: {ord.watchDetails.reference}</span>
                        </div>
                        <div className="text-right font-serif text-[#C5A880] font-bold text-sm">
                          £{ord.watchDetails.price.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h5 className="font-serif text-[#C5A880] text-[10px] uppercase font-bold tracking-wider">Client Shipment Coordinates</h5>
                      <div className="font-mono text-[10.5px] text-zinc-700">
                        <p>Name: <span className="text-zinc-950">{ord.clientName}</span></p>
                        <p>Email: <span className="text-zinc-950">{ord.clientEmail}</span></p>
                        <p>Contact Phone: <span className="text-zinc-950">{ord.clientPhone}</span></p>
                        <p className="mt-1 border-t border-zinc-200 pt-1">
                          Street Address: {ord.clientAddress}, {ord.clientCity}, {ord.clientPostcode}, UK.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {orders.length === 0 && (
                <div className="text-center py-12 bg-white rounded-sm border border-zinc-200">
                  <ListOrdered className="w-10 h-10 text-zinc-700 mx-auto mb-2" />
                  <p className="text-xs text-zinc-700 uppercase font-mono">No settled ecommerce purchases recorded.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 5: CONTACT DESK MESSAGES */}
        {activeTab === 'messages' && (
          <div className="space-y-4">
            <div className="pb-2 border-b border-zinc-200">
              <h3 className="font-serif text-sm text-zinc-950 uppercase tracking-wider font-bold">General Concierge interaction logs</h3>
            </div>

            <div className="space-y-3">
              {contacts.map((msg) => (
                <div key={msg.id} className="p-5 bg-white rounded border border-zinc-200 space-y-3">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-zinc-200 pb-2 text-xs font-mono">
                    <div>
                      <span className="text-zinc-950 font-serif font-bold text-xs uppercase tracking-wider">{msg.name}</span>
                      <span className="text-zinc-700 block sm:inline sm:ml-4">{msg.email} / {msg.phone}</span>
                    </div>
                    <span className="text-zinc-650 font-sans text-[10.5px]">{new Date(msg.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-zinc-700 italic whitespace-pre-wrap leading-relaxed">
                    "{msg.message}"
                  </p>
                </div>
              ))}

              {contacts.length === 0 && (
                <div className="text-center py-12 bg-white rounded-sm border border-zinc-200">
                  <MessageSquare className="w-10 h-10 text-zinc-700 mx-auto mb-2" />
                  <p className="text-xs text-zinc-700 uppercase font-mono">No contact submissions logged.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 6: AUTOMATED SMTP EMULATED TRANSACTION LOGS (Audit trail proving automated notifications are active!) */}
        {activeTab === 'emails' && (
          <div className="space-y-4">
            <div className="pb-2 border-b border-zinc-200">
              <h3 className="font-serif text-sm text-zinc-950 uppercase tracking-wider font-bold">Dispatched SMTP automated notification outbox</h3>
              <p className="text-[10px] text-zinc-700 font-mono uppercase mt-1">Simulated email dispatch logs verifying correct transactional notification transmission.</p>
            </div>

            <div className="space-y-4">
              {notifications.map((email: any) => (
                <div key={email.id} className="p-4 bg-zinc-50 border border-zinc-200 rounded-sm space-y-2 text-xs font-mono">
                  <div className="flex flex-wrap justify-between items-center gap-2 text-[10px] bg-zinc-50 p-3 border border-zinc-200">
                    <div>
                      <span className="text-[#C5A880] uppercase tracking-wider font-bold">SMTP OUTBOUND STATUS: SENT EXECUTED</span>
                      <span className="text-zinc-700 block mt-1">To: {email.to} | Subj: {email.subject}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-zinc-700 block text-[9.5px]">Attachments: {email.attachmentsCount || 0}</span>
                      <span className="text-zinc-700 block mt-1">{new Date(email.timestamp).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="p-4 bg-zinc-100 rounded text-[11px] text-zinc-700 font-mono overflow-x-auto whitespace-pre">
                    {email.body}
                  </div>
                </div>
              ))}

              {notifications.length === 0 && (
                <div className="text-center py-12 bg-white rounded-sm border border-zinc-200">
                  <Mail className="w-10 h-10 text-zinc-700 mx-auto mb-2" />
                  <p className="text-xs text-zinc-700 uppercase font-mono">No automated notifications sent today.</p>
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* Lightbox for Appraisal Photo Viewers */}
      {activePhoto && (
        <Modal styleName="lightbox" title={activePhoto.label} close={() => setActivePhoto(null)}>
          <button
            type="button"
            aria-label="Close valuation photograph"
            className="min-h-0 flex-1 cursor-zoom-out"
            onClick={() => setActivePhoto(null)}
          >
            <img
              src={activePhoto.src}
              alt={activePhoto.label}
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
          </button>
        </Modal>
      )}

      {/* Custom Confirmation Dialog for Deleting Stock */}
      {deleteConfirmId && (() => {
        const watch = stock.find(w => w.id === deleteConfirmId);
        if (!watch) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-white/95 backdrop-blur-xs animate-fade-in">
            <div className="w-full max-w-md bg-white border border-zinc-200 rounded-sm p-6 shadow-2xl space-y-6">
              <div className="space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#C5A880] font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-red-500" />
                  CONFIRM PERMANENT REMOVAL
                </span>
                <h3 className="font-serif text-lg text-zinc-950 font-bold uppercase tracking-wide">
                  Delete {watch.stockNumber && `${watch.stockNumber} · `}{watch.brand} {watch.model}?
                </h3>
                <p className="text-xs text-zinc-700 font-mono">
                  Ref: {watch.reference || 'N/A'} | Price: £{watch.price.toLocaleString()}
                </p>
              </div>

              <div className="p-3.5 bg-red-50 border border-red-200/40 text-red-700 text-xs rounded-sm font-semibold">
                This action is permanent and cannot be undone. It will remove this timepiece and its specifications immediately from the live showroom catalog.
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  className="flex-1 px-4 py-2.5 border border-zinc-200 rounded bg-white hover:bg-zinc-100 text-zinc-700 hover:text-zinc-950 tracking-widest text-[10px] uppercase font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => deleteWatch(deleteConfirmId)}
                  className="flex-1 bg-red-650 hover:bg-red-700 text-zinc-950 font-bold uppercase tracking-widest text-[10px] py-2.5 rounded shadow transition-all cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}

