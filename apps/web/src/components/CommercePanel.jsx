import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  Loader2,
  PackagePlus,
  Receipt,
  RefreshCw,
  ShoppingBag
} from 'lucide-react';
import { api } from '../lib/api.js';

function formatMoney(value, isAr) {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0.00';
  return num.toLocaleString(isAr ? 'ar-SA' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatQty(value, isAr) {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0';
  return num.toLocaleString(isAr ? 'ar-SA' : 'en-US', {
    maximumFractionDigits: 2
  });
}

function formatDate(value, isAr) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(isAr ? 'ar-SA' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

export function CommercePanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';

  const [branches, setBranches] = useState([]);
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [sales, setSales] = useState([]);
  const [transfers, setTransfers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState('');
  const [busyTransferId, setBusyTransferId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create Product form
  const [sku, setSku] = useState('');
  const [productName, setProductName] = useState('');
  const [unitPrice, setUnitPrice] = useState('');

  // Upsert Branch Stock form
  const [invBranchId, setInvBranchId] = useState('');
  const [invProductId, setInvProductId] = useState('');
  const [invQuantity, setInvQuantity] = useState('');
  const [invReorderLevel, setInvReorderLevel] = useState('5');

  // Record Sale form
  const [saleBranchId, setSaleBranchId] = useState('');
  const [saleProductId, setSaleProductId] = useState('');
  const [saleQuantity, setSaleQuantity] = useState('1');

  // Branch Transfer form
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [transferProductId, setTransferProductId] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('1');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');

    const [branchesRes, productsRes, inventoryRes, salesRes, transfersRes] =
      await Promise.allSettled([
        api.listBranches(ctx),
        api.listProducts(ctx),
        api.listInventory(ctx),
        api.listSales(ctx),
        api.listTransfers(ctx)
      ]);

    const nextBranches = branchesRes.status === 'fulfilled' ? branchesRes.value || [] : [];
    const nextProducts = productsRes.status === 'fulfilled' ? productsRes.value || [] : [];

    setBranches(nextBranches);
    setProducts(nextProducts);
    setInventory(inventoryRes.status === 'fulfilled' ? inventoryRes.value || [] : []);
    setSales(salesRes.status === 'fulfilled' ? salesRes.value || [] : []);
    setTransfers(transfersRes.status === 'fulfilled' ? transfersRes.value || [] : []);

    const firstFailed = [branchesRes, productsRes, inventoryRes, salesRes, transfersRes].find(
      (r) => r.status === 'rejected'
    );
    if (firstFailed) {
      setError(
        firstFailed.reason?.message ||
          (isAr ? 'تعذر تحميل بيانات المبيعات والمخزون.' : 'Failed to load commerce data.')
      );
    }

    if (nextBranches.length > 0) {
      setInvBranchId((prev) => prev || nextBranches[0].id);
      setSaleBranchId((prev) => prev || nextBranches[0].id);
      setFromBranchId((prev) => prev || nextBranches[0].id);
      if (nextBranches.length > 1) {
        setToBranchId((prev) => prev || nextBranches[1].id);
      } else {
        setToBranchId((prev) => prev || nextBranches[0].id);
      }
    }

    if (nextProducts.length > 0) {
      setInvProductId((prev) => prev || nextProducts[0].id);
      setSaleProductId((prev) => prev || nextProducts[0].id);
      setTransferProductId((prev) => prev || nextProducts[0].id);
    }

    setLoading(false);
  }, [ctx, isAr]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateProduct(e) {
    e.preventDefault();
    setSubmitting('product');
    setError('');
    setNotice('');
    try {
      await api.createProduct(ctx, {
        sku: sku.trim(),
        name: productName.trim(),
        unitPrice: Number(unitPrice)
      });
      setSku('');
      setProductName('');
      setUnitPrice('');
      setNotice(isAr ? 'تمت إضافة المنتج بنجاح.' : 'Product created.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر إنشاء المنتج.' : 'Could not create product.'));
    } finally {
      setSubmitting('');
    }
  }

  async function handleUpsertInventory(e) {
    e.preventDefault();
    setSubmitting('inventory');
    setError('');
    setNotice('');
    try {
      await api.upsertInventory(ctx, {
        branchId: invBranchId,
        productId: invProductId,
        quantity: Number(invQuantity),
        reorderLevel: invReorderLevel !== '' ? Number(invReorderLevel) : undefined
      });
      setInvQuantity('');
      setNotice(isAr ? 'تم تحديث مخزون الفرع بنجاح.' : 'Branch stock updated.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر تحديث المخزون.' : 'Could not update branch stock.'));
    } finally {
      setSubmitting('');
    }
  }

  async function handleCreateSale(e) {
    e.preventDefault();
    setSubmitting('sale');
    setError('');
    setNotice('');
    try {
      await api.createSale(ctx, {
        branchId: saleBranchId,
        productId: saleProductId,
        quantity: Number(saleQuantity)
      });
      setSaleQuantity('1');
      setNotice(isAr ? 'تم تسجيل عملية البيع وخصم المخزون.' : 'Sale recorded and stock deducted.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر تسجيل عملية البيع.' : 'Could not record sale.'));
    } finally {
      setSubmitting('');
    }
  }

  async function handleCreateTransfer(e) {
    e.preventDefault();
    if (fromBranchId === toBranchId) {
      setError(
        isAr
          ? 'يجب أن يكون الفرع المرسل مختلفاً عن الفرع المستلم.'
          : 'Source and destination branches must be different.'
      );
      return;
    }
    setSubmitting('transfer');
    setError('');
    setNotice('');
    try {
      await api.createTransfer(ctx, {
        fromBranchId,
        toBranchId,
        productId: transferProductId,
        quantity: Number(transferQuantity)
      });
      setTransferQuantity('1');
      setNotice(isAr ? 'تم إنشاء طلب التحويل بين الفروع.' : 'Branch transfer created.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر إنشاء التحويل.' : 'Could not create transfer.'));
    } finally {
      setSubmitting('');
    }
  }

  async function handleCompleteTransfer(transferId) {
    setBusyTransferId(transferId);
    setError('');
    setNotice('');
    try {
      await api.completeTransfer(ctx, transferId);
      setNotice(isAr ? 'تم إتمام التحويل وتحديث أرصدة الفروع.' : 'Transfer completed and branch stock updated.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر إتمام التحويل.' : 'Could not complete transfer.'));
    } finally {
      setBusyTransferId('');
    }
  }

  return (
    <section aria-labelledby="commerce-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="commerce-heading" className="flex items-center gap-2 text-xl font-bold text-[var(--na-text)]">
            <ShoppingBag className="h-5 w-5 text-[var(--na-gold)]" aria-hidden="true" />
            <span>{isAr ? 'المبيعات والمخزون والتحويلات' : 'Commerce, Inventory & Transfers'}</span>
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'إدارة المنتجات ومستويات المخزون في الفروع وتسجيل المبيعات والتحويلات.'
              : 'Manage products, branch stock levels, sales orders, and inter-branch transfers.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[var(--na-gold)] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      {/* Section 1: Products & Branch Stock */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleCreateProduct} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'إضافة منتج جديد' : 'Create Product'}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder={isAr ? 'رمز SKU' : 'SKU (e.g. NA-001)'}
              aria-label={isAr ? 'رمز المنتج' : 'Product SKU'}
              className="na-input rounded-xl px-3 py-2 text-sm uppercase"
            />
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder={isAr ? 'اسم المنتج' : 'Product name'}
              aria-label={isAr ? 'اسم المنتج' : 'Product name'}
              className="na-input rounded-xl px-3 py-2 text-sm sm:col-span-2"
            />
          </div>
          <div className="flex gap-3">
            <input
              type="number"
              required
              min="0"
              step="0.01"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder={isAr ? 'سعر الوحدة' : 'Unit price'}
              aria-label={isAr ? 'سعر الوحدة' : 'Unit price'}
              className="na-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
            <motion.button
              type="submit"
              disabled={submitting === 'product'}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              className="na-btn-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {submitting === 'product' ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackagePlus className="h-4 w-4" />}
              <span>{isAr ? 'حفظ المنتج' : 'Add Product'}</span>
            </motion.button>
          </div>
        </form>

        <form onSubmit={handleUpsertInventory} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'تعيين أو تعديل مخزون الفرع' : 'Set / Adjust Branch Stock'}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              required
              value={invBranchId}
              onChange={(e) => setInvBranchId(e.target.value)}
              aria-label={isAr ? 'الفرع' : 'Branch'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'اختر الفرع' : 'Select branch'}
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
            <select
              required
              value={invProductId}
              onChange={(e) => setInvProductId(e.target.value)}
              aria-label={isAr ? 'المنتج' : 'Product'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'اختر المنتج' : 'Select product'}
              </option>
              {products.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="number"
              required
              min="0"
              step="1"
              value={invQuantity}
              onChange={(e) => setInvQuantity(e.target.value)}
              placeholder={isAr ? 'الكمية' : 'Quantity'}
              aria-label={isAr ? 'الكمية' : 'Quantity'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
            <input
              type="number"
              min="0"
              step="1"
              value={invReorderLevel}
              onChange={(e) => setInvReorderLevel(e.target.value)}
              placeholder={isAr ? 'حد التنبيه' : 'Reorder level'}
              aria-label={isAr ? 'حد إعادة الطلب' : 'Reorder level'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
            <motion.button
              type="submit"
              disabled={submitting === 'inventory' || !invBranchId || !invProductId}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              className="na-btn-gold inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {submitting === 'inventory' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Boxes className="h-4 w-4" />}
              <span>{isAr ? 'تحديث المخزون' : 'Save Stock'}</span>
            </motion.button>
          </div>
        </form>
      </div>

      {/* Inventory & Products List */}
      <div className="na-glass-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? `مخزون الفروع (${inventory.length})` : `Branch Inventory (${inventory.length})`}
          </h3>
          <span className="text-xs text-[var(--na-muted)]">
            {isAr ? `${products.length} منتج مسجل` : `${products.length} products in catalog`}
          </span>
        </div>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-[var(--na-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
            <span>{isAr ? 'جاري التحميل...' : 'Loading inventory...'}</span>
          </div>
        ) : inventory.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--na-muted)]">
            {isAr
              ? 'لا توجد أرصدة مخزون بعد. أضف منتجاً وحدد رصيده في أحد الفروع.'
              : 'No branch stock records yet. Create a product and set stock for a branch.'}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {inventory.map((item) => {
              const qty = Number(item.quantity ?? 0);
              const reorder = Number(item.reorderLevel ?? item.reorder_level ?? 5);
              const isLow = Boolean(item.lowStock ?? item.low_stock ?? qty <= reorder);
              return (
                <div
                  key={item.id || `${item.branchId}-${item.productId}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)] p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--na-text)]">
                      {item.productName || item.product_name || 'Product'}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--na-muted)]">
                      <span className="font-mono">{item.sku}</span>
                      {' · '}
                      <span>{item.branchName || item.branch_name || 'Branch'}</span>
                    </p>
                    <p className="mt-1 text-xs text-[var(--na-muted)]">
                      {isAr ? 'سعر الوحدة:' : 'Unit price:'}{' '}
                      <span className="font-semibold text-[var(--na-text)]">
                        {formatMoney(item.unitPrice ?? item.unit_price, isAr)}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="text-base font-bold text-[var(--na-gold)]">
                      {formatQty(qty, isAr)}
                    </span>
                    {isLow ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {isAr ? 'مخزون منخفض' : 'Low Stock'}
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                        {isAr ? 'متوفر' : 'In Stock'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Record Sale & Recent Sales */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleCreateSale} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'تسجيل عملية بيع' : 'Record Sale'}
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              required
              value={saleBranchId}
              onChange={(e) => setSaleBranchId(e.target.value)}
              aria-label={isAr ? 'فرع البيع' : 'Sale branch'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'اختر الفرع' : 'Select branch'}
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {b.name} ({b.code})
                </option>
              ))}
            </select>

            <select
              required
              value={saleProductId}
              onChange={(e) => setSaleProductId(e.target.value)}
              aria-label={isAr ? 'المنتج المباع' : 'Sale product'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'اختر المنتج' : 'Select product'}
              </option>
              {products.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {p.name} ({formatMoney(p.unitPrice ?? p.unit_price, isAr)})
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-3">
            <input
              type="number"
              required
              min="1"
              step="1"
              value={saleQuantity}
              onChange={(e) => setSaleQuantity(e.target.value)}
              placeholder={isAr ? 'الكمية' : 'Quantity'}
              aria-label={isAr ? 'كمية البيع' : 'Sale quantity'}
              className="na-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
            <motion.button
              type="submit"
              disabled={submitting === 'sale' || !saleBranchId || !saleProductId}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              className="na-btn-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {submitting === 'sale' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
              <span>{isAr ? 'إتمام البيع' : 'Record Sale'}</span>
            </motion.button>
          </div>
        </form>

        <div className="na-glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? `أحدث المبيعات (${sales.length})` : `Recent Sales (${sales.length})`}
          </h3>
          {sales.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--na-muted)]">
              {isAr ? 'لا توجد مبيعات مسجلة بعد.' : 'No sales recorded yet.'}
            </p>
          ) : (
            <ul className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pe-1">
              {sales.map((sale) => (
                <li
                  key={sale.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--na-text)]">
                      {sale.productName || sale.product_name || 'Product'}{' '}
                      <span className="text-xs font-normal text-[var(--na-muted)]">
                        × {formatQty(sale.quantity, isAr)}
                      </span>
                    </p>
                    <p className="text-xs text-[var(--na-muted)]">
                      {sale.branchName || sale.branch_name || 'Branch'} · {formatDate(sale.soldAt || sale.sold_at, isAr)}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-[var(--na-gold)]">
                    {formatMoney(sale.totalAmount ?? sale.total_amount, isAr)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Section 3: Branch Transfers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleCreateTransfer} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'تحويل مخزون بين الفروع' : 'New Branch Transfer'}
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              required
              value={fromBranchId}
              onChange={(e) => setFromBranchId(e.target.value)}
              aria-label={isAr ? 'من فرع' : 'From branch'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'من فرع' : 'From branch'}
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {b.name} ({b.code})
                </option>
              ))}
            </select>

            <select
              required
              value={toBranchId}
              onChange={(e) => setToBranchId(e.target.value)}
              aria-label={isAr ? 'إلى فرع' : 'To branch'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'إلى فرع' : 'To branch'}
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              required
              value={transferProductId}
              onChange={(e) => setTransferProductId(e.target.value)}
              aria-label={isAr ? 'المنتج المحول' : 'Transfer product'}
              className="na-input rounded-xl px-3 py-2 text-sm sm:col-span-2"
            >
              <option value="" disabled className="bg-[var(--na-surface)] text-[var(--na-muted)]">
                {isAr ? 'اختر المنتج' : 'Select product'}
              </option>
              {products.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>

            <input
              type="number"
              required
              min="1"
              step="1"
              value={transferQuantity}
              onChange={(e) => setTransferQuantity(e.target.value)}
              placeholder={isAr ? 'الكمية' : 'Qty'}
              aria-label={isAr ? 'كمية التحويل' : 'Transfer quantity'}
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <motion.button
              type="submit"
              disabled={submitting === 'transfer' || !fromBranchId || !toBranchId || !transferProductId}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              className="na-btn-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {submitting === 'transfer' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowLeftRight className="h-4 w-4" />
              )}
              <span>{isAr ? 'إنشاء التحويل' : 'Create Transfer'}</span>
            </motion.button>
          </div>
        </form>

        <div className="na-glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? `تحويلات الفروع (${transfers.length})` : `Branch Transfers (${transfers.length})`}
          </h3>
          {transfers.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--na-muted)]">
              {isAr ? 'لا توجد تحويلات بين الفروع بعد.' : 'No branch transfers yet.'}
            </p>
          ) : (
            <ul className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pe-1">
              {transfers.map((tr) => {
                const isCompleted = tr.status === 'COMPLETED';
                const busy = busyTransferId === tr.id;
                return (
                  <li
                    key={tr.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--na-text)]">
                        {tr.productName || tr.product_name || 'Product'}{' '}
                        <span className="text-xs font-normal text-[var(--na-muted)]">
                          × {formatQty(tr.quantity, isAr)}
                        </span>
                      </p>
                      <p className="text-xs text-[var(--na-muted)]">
                        {tr.fromBranchName || tr.from_branch_name || 'From'} →{' '}
                        {tr.toBranchName || tr.to_branch_name || 'To'}
                      </p>
                    </div>

                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {isAr ? 'مكتمل' : 'Completed'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCompleteTransfer(tr.id)}
                        className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[var(--na-gold)]/50 bg-[var(--na-gold)]/10 px-3 py-1 text-xs font-semibold text-[var(--na-gold)] transition hover:bg-[var(--na-gold)]/20 disabled:opacity-50"
                      >
                        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{isAr ? 'إتمام التحويل' : 'Complete Transfer'}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
