import React, { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, FolderPlus, Plus, Search } from 'lucide-react';
import {
  InventoryBalance,
  ItemCategory,
  ItemClass,
  ItemMaster,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  createItemCategory,
  createItemMaster,
  executeInventoryTransaction,
  updateItemMaster,
} from '../../services/wmsService';
import { formatWmsError } from '../../lib/firebase';
import { formatIDR } from './NationalDashboard';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';

interface ItemMasterViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock?: boolean;
  categories: ItemCategory[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  warehouses?: Warehouse[];
}

const CLASS_LABELS: Record<ItemClass, string> = {
  CONSUMABLE: 'Habis Pakai',
  MATERIAL: 'Material Operasional',
  ASSET_TRACKED: 'Aset Terregistrasi',
};

export const ItemMasterView: React.FC<ItemMasterViewProps> = ({
  profile,
  isAdmin,
  canOperateStock = false,
  categories,
  items,
  balances,
  warehouses = [],
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [itemModal, setItemModal] = useState<{ open: boolean; editing?: ItemMaster }>({ open: false });
  const [catModal, setCatModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ItemMaster | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [catError, setCatError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const canManageItems = useMemo(
    () =>
      isAdmin ||
      ['manager', 'warehouse_manager', 'inventory_officer', 'branch_manager'].includes(profile.roleId),
    [isAdmin, profile.roleId]
  );

  const scopedWarehouses = useMemo(
    () =>
      warehouses.filter(
        (w) => w.status === 'ACTIVE' && (isAdmin || w.branchId === profile.branchId)
      ),
    [warehouses, isAdmin, profile.branchId]
  );

  // Item Form
  const [sku, setSku] = useState('');
  const [itemCode, setItemCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [spec, setSpec] = useState('');
  const [unit, setUnit] = useState('Unit');
  const [minStock, setMinStock] = useState('10');
  const [maxStock, setMaxStock] = useState('100');
  const [unitPrice, setUnitPrice] = useState('1000000');
  const [defaultZone, setDefaultZone] = useState('ZONE-A');
  const [itemClass, setItemClass] = useState<ItemClass>('MATERIAL');
  const [status, setStatus] = useState<ItemMaster['status']>('ACTIVE');

  // Optional opening stock when creating a new SKU
  const [initWarehouseId, setInitWarehouseId] = useState('');
  const [initQty, setInitQty] = useState('0');
  const [initLocCode, setInitLocCode] = useState('ZONE-A');

  // Inline quick category creation inside item modal
  const [inlineCatOpen, setInlineCatOpen] = useState(false);

  // Category Form
  const [cCode, setCCode] = useState('');
  const [cName, setCName] = useState('');
  const [cType, setCType] = useState<ItemCategory['categoryType']>('BOTH');
  const [cDesc, setCDesc] = useState('');

  const openItemForm = (editing?: ItemMaster) => {
    setFormError(null);
    setInlineCatOpen(categories.length === 0 && !editing);
    if (editing) {
      setSku(editing.sku);
      setItemCode(editing.itemCode);
      setName(editing.name);
      setCategoryId(editing.categoryId);
      setBrand(editing.brand);
      setSpec(editing.specification || '');
      setUnit(editing.unit);
      setMinStock(String(editing.minStock));
      setMaxStock(String(editing.maxStock));
      setUnitPrice(String(editing.unitPrice));
      setDefaultZone(editing.defaultStorageZone || 'ZONE-A');
      setItemClass(editing.itemClass);
      setStatus(editing.status);
    } else {
      setSku('');
      setItemCode('');
      setName('');
      setCategoryId(categories[0]?.id || '');
      setBrand('');
      setSpec('');
      setUnit('Unit');
      setMinStock('10');
      setMaxStock('100');
      setUnitPrice('1000000');
      setDefaultZone('ZONE-A');
      setItemClass('MATERIAL');
      setStatus('ACTIVE');
      setInitWarehouseId(scopedWarehouses[0]?.id || '');
      setInitQty('0');
      setInitLocCode('ZONE-A');
    }
    setItemModal({ open: true, editing });
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (sku.trim().length < 2 || itemCode.trim().length < 2 || name.trim().length < 2) {
      setFormError('SKU, Item Code, dan Nama Barang minimal 2 karakter.');
      return;
    }

    const parsedMin = Math.max(0, Number(minStock) || 0);
    const parsedMax = Math.max(0, Number(maxStock) || 0);
    if (parsedMax < parsedMin) {
      setFormError('Max Stock tidak boleh lebih kecil dari Min Stock.');
      return;
    }

    setSaving(true);
    try {
      let targetCat = categories.find((c) => c.id === categoryId);

      if (!targetCat && inlineCatOpen) {
        if (cCode.trim().length < 2 || cName.trim().length < 2) {
          setFormError('Kode & Nama Kategori minimal 2 karakter.');
          setSaving(false);
          return;
        }
        targetCat = await createItemCategory(
          { code: cCode, name: cName, categoryType: cType, description: cDesc, status: 'ACTIVE' },
          profile
        );
        setCategoryId(targetCat.id);
        setCCode('');
        setCName('');
        setCDesc('');
        setInlineCatOpen(false);
      }

      if (!targetCat) {
        setFormError('Pilih kategori barang terlebih dahulu atau buat kategori baru.');
        setSaving(false);
        return;
      }

      const payload = {
        sku,
        itemCode,
        name,
        categoryId: targetCat.id,
        categoryName: targetCat.name,
        brand: brand.trim() || 'Umum',
        specification: spec,
        unit: unit.trim() || 'Unit',
        minStock: parsedMin,
        maxStock: parsedMax,
        unitPrice: Math.max(0, Number(unitPrice) || 0),
        defaultStorageZone: defaultZone,
        itemClass,
        status,
      };

      if (itemModal.editing) {
        await updateItemMaster(itemModal.editing.id, itemModal.editing, payload, profile);
        setSuccessNotice(`SKU ${payload.sku.trim().toUpperCase()} berhasil diperbarui.`);
      } else {
        const createdItem = await createItemMaster(payload, profile);
        const openingQty = Math.floor(Number(initQty) || 0);
        if (openingQty > 0 && (canOperateStock || canManageItems) && initWarehouseId) {
          const targetWh = scopedWarehouses.find((w) => w.id === initWarehouseId);
          if (targetWh) {
            await executeInventoryTransaction({
              txType: 'STOCK_IN',
              warehouse: targetWh,
              item: createdItem,
              qty: openingQty,
              referenceNo: `INIT-${createdItem.sku}-${Date.now().toString().slice(-4)}`,
              reason: `Stok awal saat registrasi barang ${createdItem.name}`,
              locationCode: initLocCode || defaultZone || 'ZONE-A',
              actor: profile,
            });
            setSuccessNotice(
              `Barang ${createdItem.sku} berhasil ditambahkan beserta stok awal ${openingQty} ${createdItem.unit} di ${targetWh.name}.`
            );
          } else {
            setSuccessNotice(`Barang ${createdItem.sku} — ${createdItem.name} berhasil ditambahkan.`);
          }
        } else {
          setSuccessNotice(`Barang ${createdItem.sku} — ${createdItem.name} berhasil ditambahkan.`);
        }
      }
      setItemModal({ open: false });
    } catch (err) {
      setFormError(formatWmsError(err, 'Gagal menyimpan master barang.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    if (cCode.trim().length < 2 || cName.trim().length < 2) {
      setCatError('Kode dan Nama Kategori minimal 2 karakter.');
      return;
    }
    setSaving(true);
    try {
      const created = await createItemCategory(
        { code: cCode, name: cName, categoryType: cType, description: cDesc, status: 'ACTIVE' },
        profile
      );
      setCatModal(false);
      setCCode('');
      setCName('');
      setCDesc('');
      setCategoryId(created.id);
      setSuccessNotice(`Kategori ${created.code} — ${created.name} berhasil ditambahkan.`);
    } catch (err) {
      setCatError(formatWmsError(err, 'Gagal menyimpan kategori barang.'));
    } finally {
      setSaving(false);
    }
  };

  const stockByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of balances) {
      if (!isAdmin && b.branchId !== profile.branchId) continue;
      map.set(b.itemId, (map.get(b.itemId) || 0) + b.qtyOnHand);
    }
    return map;
  }, [balances, isAdmin, profile.branchId]);

  const filteredItems = useMemo(() => {
    const q = search.toLowerCase();
    return items.filter((i) => {
      if (catFilter !== 'ALL' && i.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        i.sku.toLowerCase().includes(q) ||
        i.itemCode.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.brand.toLowerCase().includes(q)
      );
    });
  }, [items, catFilter, search]);

  return (
    <div className="space-y-5">
      {successNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="text-emerald-700 hover:underline font-medium shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari SKU, item code, nama barang, atau brand..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Kategori ({categories.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>

        {canManageItems && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCatError(null);
                setCatModal(true);
              }}
              className="min-h-[38px] inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Kategori Baru</span>
            </button>
            <button
              type="button"
              onClick={() => openItemForm()}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Barang (SKU)</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">SKU &amp; Kode</th>
                <th className="py-2.5 px-4">Nama Barang &amp; Brand</th>
                <th className="py-2.5 px-4">Kategori &amp; Kelas</th>
                <th className="py-2.5 px-4 text-right">Stok Tercatat</th>
                <th className="py-2.5 px-4 text-right">Min / Max</th>
                <th className="py-2.5 px-4 text-right">Harga Satuan</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Belum ada SKU yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredItems.map((itm) => {
                  const totalQty = stockByItem.get(itm.id) || 0;
                  return (
                    <tr
                      key={itm.id}
                      onClick={() => setSelectedItem(itm)}
                      className="hover:bg-slate-50/90 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="font-semibold text-[#0F4C81]">{itm.sku}</div>
                        <div className="text-[11px] text-slate-500">{itm.itemCode}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{itm.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {itm.brand} · Satuan: {itm.unit}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{itm.categoryName}</div>
                        <div className="text-[11px] text-slate-500">{CLASS_LABELS[itm.itemClass]}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {totalQty.toLocaleString('id-ID')} {itm.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {itm.minStock} / {itm.maxStock}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {formatIDR(itm.unitPrice)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={itm.status} />
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {canManageItems && (
                          <button
                            type="button"
                            onClick={() => openItemForm(itm)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Ubah</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Item Detail Drawer */}
      <DetailDrawer
        open={!!selectedItem}
        onClose={() => setSelectedItem(null)}
        title={selectedItem?.name || ''}
        subtitle={selectedItem ? `${selectedItem.sku} · ${selectedItem.itemCode}` : ''}
      >
        {selectedItem && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <span className="text-slate-600">{selectedItem.categoryName}</span>
              <StatusText status={selectedItem.status} />
            </div>
            <dl className="space-y-3">
              <div>
                <dt className="text-slate-400">Brand &amp; Kelas Material</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {selectedItem.brand} · {CLASS_LABELS[selectedItem.itemClass]}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Spesifikasi Teknis</dt>
                <dd className="mt-0.5 text-slate-700 leading-relaxed">
                  {selectedItem.specification || 'Tidak ada catatan spesifikasi tambahan.'}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <dt className="text-slate-400">Harga Satuan</dt>
                  <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatIDR(selectedItem.unitPrice)}
                  </dd>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <dt className="text-slate-400">Zona Penyimpanan Default</dt>
                  <dd className="mt-1 font-mono font-semibold text-slate-900">
                    {selectedItem.defaultStorageZone || '-'}
                  </dd>
                </div>
              </div>
              <div>
                <dt className="text-slate-400 mb-1.5">Sebaran Saldo Gudang</dt>
                <dd className="space-y-2">
                  {balances.filter((b) => b.itemId === selectedItem.id).length === 0 ? (
                    <span className="text-slate-500">Belum ada saldo tercatat di gudang manapun.</span>
                  ) : (
                    balances
                      .filter((b) => b.itemId === selectedItem.id && (isAdmin || b.branchId === profile.branchId))
                      .map((b) => (
                        <div
                          key={b.id}
                          className="p-3 border border-slate-200 rounded-lg flex items-center justify-between"
                        >
                          <div>
                            <div className="font-medium text-slate-900">{b.warehouseName}</div>
                            <div className="text-[11px] font-mono text-slate-500">{b.locationCode || '-'}</div>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <div className="font-semibold text-slate-900">
                              {b.qtyOnHand} {selectedItem.unit}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Res: {b.qtyReserved} · Rusak: {b.qtyDamaged}
                            </div>
                          </div>
                        </div>
                      ))
                  )}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </DetailDrawer>

      {/* Item Master Modal */}
      <Modal
        open={itemModal.open}
        onClose={() => setItemModal({ open: false })}
        title={itemModal.editing ? 'Ubah Master Barang (SKU)' : 'Tambah Barang Baru ke Katalog Nasional'}
      >
        <form onSubmit={handleSaveItem} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">SKU</label>
              <input
                required
                minLength={2}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="SKU-NET-009"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Item Code</label>
              <input
                required
                minLength={2}
                value={itemCode}
                onChange={(e) => setItemCode(e.target.value)}
                placeholder="IT-RTR48"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Barang</label>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Core Router Enterprise Dual-WAN"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-medium text-slate-700">Kategori</label>
                {!itemModal.editing && (
                  <button
                    type="button"
                    onClick={() => setInlineCatOpen((v) => !v)}
                    className="text-[11px] font-medium text-[#0F4C81] hover:underline cursor-pointer"
                  >
                    {inlineCatOpen ? 'Pilih Kategori Ada' : '+ Buat Kategori Baru'}
                  </button>
                )}
              </div>
              {inlineCatOpen && !itemModal.editing ? (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required={inlineCatOpen}
                      minLength={2}
                      value={cCode}
                      onChange={(e) => setCCode(e.target.value)}
                      placeholder="Kode (TOL)"
                      className="h-8 px-2 border border-slate-200 rounded bg-white font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
                    />
                    <input
                      required={inlineCatOpen}
                      minLength={2}
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      placeholder="Nama Kategori Baru"
                      className="col-span-2 h-8 px-2 border border-slate-200 rounded bg-white focus:outline-none focus:border-[#0F4C81]"
                    />
                  </div>
                </div>
              ) : (
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
                >
                  {categories.length === 0 ? (
                    <option value="">Belum ada kategori</option>
                  ) : (
                    categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Brand / Pabrikan</label>
              <input
                required
                minLength={1}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="MikroTik / Cisco / Schneider"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Spesifikasi</label>
            <input
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder="Detail dimensi, kapasitas, atau standar teknis"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Satuan</label>
              <input
                required
                minLength={1}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Unit / Pcs / Box"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Min Stock</label>
              <input
                type="number"
                min={0}
                required
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Max Stock</label>
              <input
                type="number"
                min={0}
                required
                value={maxStock}
                onChange={(e) => setMaxStock(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Harga Satuan (IDR)</label>
              <input
                type="number"
                min={0}
                required
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Zona Default</label>
              <input
                value={defaultZone}
                onChange={(e) => setDefaultZone(e.target.value)}
                placeholder="ZONE-A"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Klasifikasi</label>
              <select
                value={itemClass}
                onChange={(e) => setItemClass(e.target.value as ItemClass)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="MATERIAL">Material Operasional</option>
                <option value="CONSUMABLE">Barang Habis Pakai</option>
                <option value="ASSET_TRACKED">Aset Terregistrasi</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ItemMaster['status'])}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="DISCONTINUED">Dihentikan</option>
                <option value="ARCHIVED">Diarsipkan</option>
              </select>
            </div>
          </div>

          {!itemModal.editing && scopedWarehouses.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div>
                <p className="font-semibold text-slate-800">Stok Awal Gudang (Opsional)</p>
                <p className="text-[11px] text-slate-500">
                  Isi jumlah &gt; 0 jika ingin langsung mencatat saldo awal barang ke ledger gudang.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Gudang Tujuan</label>
                  <select
                    value={initWarehouseId}
                    onChange={(e) => setInitWarehouseId(e.target.value)}
                    className="w-full h-8 px-2 border border-slate-200 rounded bg-white focus:outline-none focus:border-[#0F4C81]"
                  >
                    {scopedWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jumlah Stok Awal</label>
                  <input
                    type="number"
                    min={0}
                    value={initQty}
                    onChange={(e) => setInitQty(e.target.value)}
                    className="w-full h-8 px-2 border border-slate-200 rounded bg-white font-mono focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Lokasi Rak/Bin</label>
                  <input
                    value={initLocCode}
                    onChange={(e) => setInitLocCode(e.target.value)}
                    placeholder="ZONE-A"
                    className="w-full h-8 px-2 border border-slate-200 rounded bg-white font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setItemModal({ open: false })}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModal}
        onClose={() => setCatModal(false)}
        title="Tambah Kategori Barang / Aset"
      >
        <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
          {catError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {catError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Kategori</label>
              <input
                required
                minLength={2}
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="TOL"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Penggunaan</label>
              <select
                value={cType}
                onChange={(e) => setCType(e.target.value as ItemCategory['categoryType'])}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="BOTH">Inventaris &amp; Aset</option>
                <option value="INVENTORY">Inventaris</option>
                <option value="ASSET">Aset Tetap</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Kategori</label>
            <input
              required
              minLength={2}
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Peralatan Lapangan &amp; Teknisi"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Deskripsi</label>
            <input
              value={cDesc}
              onChange={(e) => setCDesc(e.target.value)}
              placeholder="Keterangan singkat ruang lingkup kategori"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCatModal(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Kategori'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
