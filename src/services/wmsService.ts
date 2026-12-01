import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ApprovalRecord,
  ApprovalWorkflow,
  ApprovalWorkflowStep,
  Asset,
  AssetAssignment,
  AssetCondition,
  AssetStatus,
  AssignmentType,
  AuditLog,
  Branch,
  Department,
  DistributionItem,
  DistributionOrder,
  GoodsReceipt,
  GoodsReceiptItem,
  InventoryBalance,
  InventoryTransaction,
  ItemCategory,
  ItemMaster,
  MaintenanceRecord,
  MaintenanceType,
  NotificationCategory,
  NotificationRecord,
  NotificationSeverity,
  Region,
  RequestPriority,
  RoleDefinition,
  RoleId,
  Shipment,
  ShipmentEvent,
  StockOpname,
  StockOpnameItem,
  StockRequest,
  StockRequestItem,
  StockTransfer,
  UserInvitation,
  UserProfile,
  Warehouse,
  WarehouseLocation,
} from '../types/wms';
import { DEFAULT_ROLE_DEFINITIONS, ROLE_LABELS } from '../lib/architectureSpec';

export const BOOTSTRAP_ADMIN_EMAIL = 'opsflowmg@gmail.com';

export function makeInviteId(email: string): string {
  return `inv_${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function recordAuditLog(params: {
  module: string;
  action: AuditLog['action'];
  entityType: string;
  entityId: string;
  branchId: string;
  summary: string;
  beforeSummary?: string;
  afterSummary?: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      module: params.module.slice(0, 40),
      action: params.action,
      entityType: params.entityType.slice(0, 40),
      entityId: params.entityId.slice(0, 128),
      branchId: params.branchId.slice(0, 64),
      summary: params.summary.slice(0, 240),
      ...(params.beforeSummary ? { beforeSummary: params.beforeSummary.slice(0, 400) } : {}),
      ...(params.afterSummary ? { afterSummary: params.afterSummary.slice(0, 400) } : {}),
      actorUid: params.actorUid,
      actorEmail: params.actorEmail.slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${id}`);
  }
}

export async function syncAuthenticatedUser(firebaseUser: User): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const email = firebaseUser.email || 'unknown@wms.local';
  const emailLower = email.trim().toLowerCase();
  const isBootstrapAdmin =
    emailLower === BOOTSTRAP_ADMIN_EMAIL && firebaseUser.emailVerified;

  if (isBootstrapAdmin) {
    try {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email,
          roleId: 'super_admin',
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  }

  // Check if there is a pre-provisioned PENDING invitation for this verified Google email
  let pendingInvite: UserInvitation | null = null;
  if (firebaseUser.email && firebaseUser.emailVerified) {
    try {
      const inviteId = makeInviteId(emailLower);
      const invSnap = await getDoc(doc(db, 'user_invitations', inviteId));
      if (invSnap.exists()) {
        const invData = invSnap.data() as UserInvitation;
        if (invData.status === 'PENDING' && invData.emailLower === emailLower) {
          pendingInvite = invData;
        }
      }
    } catch {
      // No pending invitation or not readable; continue standard profile sync
    }
  }

  const userRef = doc(db, 'users', uid);
  try {
    const userSnap = await getDoc(userRef);

    // Grant admin doc BEFORE writing user profile if invitation assigns Super/National Admin
    if (
      !isBootstrapAdmin &&
      pendingInvite &&
      (pendingInvite.roleId === 'super_admin' || pendingInvite.roleId === 'national_admin')
    ) {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email: email.slice(0, 160),
          roleId: pendingInvite.roleId,
          grantedBy: pendingInvite.createdByUid,
          createdAt: serverTimestamp(),
        });
      }
    }

    if (userSnap.exists()) {
      const existingProfile = userSnap.data() as UserProfile;

      // Apply pending invitation upgrade if user previously logged in before invitation was created
      if (pendingInvite) {
        const upgraded: UserProfile = {
          ...existingProfile,
          employeeId: pendingInvite.employeeId || existingProfile.employeeId,
          fullName: pendingInvite.fullName || existingProfile.fullName,
          roleId: pendingInvite.roleId,
          roleName: ROLE_LABELS[pendingInvite.roleId] || pendingInvite.roleName,
          regionId: pendingInvite.regionId,
          branchId: pendingInvite.branchId,
          ...(pendingInvite.warehouseId ? { warehouseId: pendingInvite.warehouseId } : {}),
          ...(pendingInvite.departmentId ? { departmentId: pendingInvite.departmentId } : {}),
          status: 'ACTIVE',
        };
        await updateDoc(userRef, {
          employeeId: upgraded.employeeId,
          fullName: upgraded.fullName,
          roleId: upgraded.roleId,
          roleName: upgraded.roleName,
          regionId: upgraded.regionId,
          branchId: upgraded.branchId,
          ...(upgraded.warehouseId ? { warehouseId: upgraded.warehouseId } : {}),
          ...(upgraded.departmentId ? { departmentId: upgraded.departmentId } : {}),
          status: 'ACTIVE',
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'user_invitations', pendingInvite.id), {
          status: 'CLAIMED',
          claimedUid: uid,
          updatedAt: serverTimestamp(),
        });
        await recordAuditLog({
          module: 'ACCESS_CONTROL',
          action: 'ROLE_CHANGE',
          entityType: 'USER',
          entityId: uid,
          branchId: upgraded.branchId,
          summary: `Aktivasi undangan akun ${upgraded.email} sebagai ${upgraded.roleName}`,
          afterSummary: `role=${upgraded.roleId}, branch=${upgraded.branchId}`,
          actorUid: uid,
          actorEmail: email,
        });
        return upgraded;
      }

      return existingProfile;
    }

    const defaultRole: RoleId = isBootstrapAdmin
      ? 'super_admin'
      : pendingInvite?.roleId || 'viewer';

    const newProfile: UserProfile = {
      uid,
      employeeId: isBootstrapAdmin
        ? 'EMP-HQ-001'
        : pendingInvite?.employeeId || `EMP-${uid.slice(0, 6).toUpperCase()}`,
      fullName: (
        pendingInvite?.fullName ||
        firebaseUser.displayName ||
        email.split('@')[0] ||
        'Pengguna WMS'
      ).slice(0, 120),
      email: email.slice(0, 160),
      roleId: defaultRole,
      roleName: ROLE_LABELS[defaultRole],
      regionId: pendingInvite?.regionId || 'REG_NATIONAL',
      branchId: pendingInvite?.branchId || 'BR_HO_JKT',
      ...(pendingInvite?.warehouseId ? { warehouseId: pendingInvite.warehouseId } : {}),
      ...(pendingInvite?.departmentId ? { departmentId: pendingInvite.departmentId } : {}),
      status: 'ACTIVE',
    };

    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (pendingInvite) {
      await updateDoc(doc(db, 'user_invitations', pendingInvite.id), {
        status: 'CLAIMED',
        claimedUid: uid,
        updatedAt: serverTimestamp(),
      });
    }

    await recordAuditLog({
      module: 'AUTH',
      action: 'CREATE',
      entityType: 'USER',
      entityId: uid,
      branchId: newProfile.branchId,
      summary: pendingInvite
        ? `Aktivasi akun baru ${newProfile.email} sebagai ${newProfile.roleName}`
        : `Registrasi akun ${newProfile.email} (${newProfile.roleName})`,
      afterSummary: `role=${newProfile.roleId}, branch=${newProfile.branchId}`,
      actorUid: uid,
      actorEmail: email,
    });

    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function subscribeCollection<T>(
  collectionName: string,
  onData: (rows: T[]) => void,
  options?: {
    orderField?: string;
    orderDir?: 'asc' | 'desc';
    max?: number;
    whereUid?: string;
    whereIn?: { field: string; values: unknown[] };
    whereGte?: { field: string; value: number };
    clientSortDescField?: string;
  }
): () => void {
  const colRef = collection(db, collectionName);
  const constraints = [];
  if (options?.whereUid) {
    constraints.push(where('actorUid', '==', options.whereUid));
  }
  if (options?.whereIn) {
    constraints.push(where(options.whereIn.field, 'in', options.whereIn.values));
  }
  if (options?.whereGte) {
    constraints.push(where(options.whereGte.field, '>=', options.whereGte.value));
  }
  if (options?.orderField && !options?.clientSortDescField) {
    constraints.push(orderBy(options.orderField, options.orderDir || 'desc'));
  }
  if (options?.max && !options?.clientSortDescField) {
    constraints.push(limit(options.max));
  }
  const q = constraints.length > 0 ? query(colRef, ...constraints) : colRef;

  return onSnapshot(
    q,
    (snapshot) => {
      let items = snapshot.docs.map((d) => d.data() as T);
      if (options?.clientSortDescField) {
        const sortKey = options.clientSortDescField;
        items = [...items].sort((a, b) =>
          toTimestampMs((b as Record<string, unknown>)[sortKey]) -
          toTimestampMs((a as Record<string, unknown>)[sortKey])
        );
        if (options.max) {
          items = items.slice(0, options.max);
        }
      }
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    }
  );
}

export function subscribeUsers(
  isBootstrapAdminUser: boolean,
  currentUid: string,
  onData: (rows: UserProfile[]) => void
): () => void {
  const q = isBootstrapAdminUser
    ? query(collection(db, 'users'))
    : query(collection(db, 'users'), where('uid', '==', currentUid));

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as UserProfile));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  );
}

export function subscribeUserInvitations(
  isBootstrapAdminUser: boolean,
  currentUid: string,
  onData: (rows: UserInvitation[]) => void
): () => void {
  const q = isBootstrapAdminUser
    ? query(collection(db, 'user_invitations'))
    : query(collection(db, 'user_invitations'), where('createdByUid', '==', currentUid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as UserInvitation);
      list.sort((a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'user_invitations');
    }
  );
}

export async function createRegion(
  input: Omit<Region, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<Region> {
  const id = makeId('reg');
  const clean: Region = {
    id,
    code: input.code.trim().toUpperCase().slice(0, 20),
    name: input.name.trim().slice(0, 100),
    regionalDirector: input.regionalDirector.trim().slice(0, 100),
    status: input.status,
  };
  try {
    await setDoc(doc(db, 'regions', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ORGANIZATION',
      action: 'CREATE',
      entityType: 'REGION',
      entityId: id,
      branchId: actor.branchId,
      summary: `Menambahkan wilayah ${clean.code} — ${clean.name}`,
      afterSummary: `code=${clean.code}, director=${clean.regionalDirector}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `regions/${id}`);
  }
}

export async function updateRegion(
  id: string,
  prev: Region,
  patch: Pick<Region, 'code' | 'name' | 'regionalDirector' | 'status'>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'regions', id), {
      code: patch.code.trim().toUpperCase().slice(0, 20),
      name: patch.name.trim().slice(0, 100),
      regionalDirector: patch.regionalDirector.trim().slice(0, 100),
      status: patch.status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ORGANIZATION',
      action: patch.status !== prev.status && patch.status === 'INACTIVE' ? 'SOFT_DELETE' : 'UPDATE',
      entityType: 'REGION',
      entityId: id,
      branchId: actor.branchId,
      summary: `Memperbarui wilayah ${patch.code} — ${patch.name}`,
      beforeSummary: `name=${prev.name}, status=${prev.status}`,
      afterSummary: `name=${patch.name}, status=${patch.status}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `regions/${id}`);
  }
}

export async function createBranch(
  input: Omit<Branch, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<Branch> {
  const id = makeId('br');
  const clean: Branch = {
    id,
    code: input.code.trim().toUpperCase().slice(0, 24),
    name: input.name.trim().slice(0, 120),
    orgType: input.orgType,
    regionId: input.regionId,
    regionName: input.regionName.slice(0, 100),
    city: input.city.trim().slice(0, 80),
    address: input.address.trim().slice(0, 240),
    picName: input.picName.trim().slice(0, 100),
    ...(input.picPhone?.trim() ? { picPhone: input.picPhone.trim().slice(0, 30) } : {}),
    status: input.status,
  };
  try {
    await setDoc(doc(db, 'branches', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ORGANIZATION',
      action: 'CREATE',
      entityType: 'BRANCH',
      entityId: id,
      branchId: id,
      summary: `Menambahkan cabang ${clean.code} — ${clean.name}`,
      afterSummary: `orgType=${clean.orgType}, city=${clean.city}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `branches/${id}`);
  }
}

export async function updateBranch(
  id: string,
  prev: Branch,
  patch: Omit<Branch, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'branches', id), {
      code: patch.code.trim().toUpperCase().slice(0, 24),
      name: patch.name.trim().slice(0, 120),
      orgType: patch.orgType,
      regionId: patch.regionId,
      regionName: patch.regionName.slice(0, 100),
      city: patch.city.trim().slice(0, 80),
      address: patch.address.trim().slice(0, 240),
      picName: patch.picName.trim().slice(0, 100),
      ...(patch.picPhone?.trim() ? { picPhone: patch.picPhone.trim().slice(0, 30) } : {}),
      status: patch.status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ORGANIZATION',
      action: patch.status !== prev.status && patch.status === 'INACTIVE' ? 'SOFT_DELETE' : 'UPDATE',
      entityType: 'BRANCH',
      entityId: id,
      branchId: id,
      summary: `Memperbarui cabang ${patch.code} — ${patch.name}`,
      beforeSummary: `pic=${prev.picName}, status=${prev.status}`,
      afterSummary: `pic=${patch.picName}, status=${patch.status}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `branches/${id}`);
  }
}

export async function createDepartment(
  input: Omit<Department, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<Department> {
  const id = makeId('dept');
  const clean: Department = {
    id,
    code: input.code.trim().toUpperCase().slice(0, 24),
    name: input.name.trim().slice(0, 100),
    branchId: input.branchId,
    headName: input.headName.trim().slice(0, 100),
    status: input.status,
  };
  try {
    await setDoc(doc(db, 'departments', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ORGANIZATION',
      action: 'CREATE',
      entityType: 'DEPARTMENT',
      entityId: id,
      branchId: clean.branchId,
      summary: `Menambahkan unit/departemen ${clean.code} — ${clean.name}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `departments/${id}`);
  }
}

export async function updateDepartment(
  id: string,
  prev: Department,
  patch: Omit<Department, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'departments', id), {
      code: patch.code.trim().toUpperCase().slice(0, 24),
      name: patch.name.trim().slice(0, 100),
      branchId: patch.branchId,
      headName: patch.headName.trim().slice(0, 100),
      status: patch.status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ORGANIZATION',
      action: patch.status !== prev.status && patch.status === 'INACTIVE' ? 'SOFT_DELETE' : 'UPDATE',
      entityType: 'DEPARTMENT',
      entityId: id,
      branchId: patch.branchId,
      summary: `Memperbarui unit/departemen ${patch.code} — ${patch.name}`,
      beforeSummary: `head=${prev.headName}, status=${prev.status}`,
      afterSummary: `head=${patch.headName}, status=${patch.status}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `departments/${id}`);
  }
}

export async function createWarehouse(
  input: Omit<Warehouse, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<Warehouse> {
  const id = makeId('wh');
  const clean: Warehouse = {
    id,
    code: input.code.trim().toUpperCase().slice(0, 24),
    name: input.name.trim().slice(0, 120),
    warehouseType: input.warehouseType,
    branchId: input.branchId,
    branchName: input.branchName.slice(0, 120),
    regionId: input.regionId,
    address: input.address.trim().slice(0, 240),
    managerName: input.managerName.trim().slice(0, 100),
    capacitySqm: Math.max(0, Number(input.capacitySqm) || 0),
    status: input.status,
  };
  try {
    await setDoc(doc(db, 'warehouses', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'WAREHOUSE',
      action: 'CREATE',
      entityType: 'WAREHOUSE',
      entityId: id,
      branchId: clean.branchId,
      summary: `Mendaftarkan gudang ${clean.code} — ${clean.name}`,
      afterSummary: `type=${clean.warehouseType}, capacity=${clean.capacitySqm}m2`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `warehouses/${id}`);
  }
}

export async function updateWarehouse(
  id: string,
  prev: Warehouse,
  patch: Omit<Warehouse, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'warehouses', id), {
      code: patch.code.trim().toUpperCase().slice(0, 24),
      name: patch.name.trim().slice(0, 120),
      warehouseType: patch.warehouseType,
      branchId: patch.branchId,
      branchName: patch.branchName.slice(0, 120),
      regionId: patch.regionId,
      address: patch.address.trim().slice(0, 240),
      managerName: patch.managerName.trim().slice(0, 100),
      capacitySqm: Math.max(0, Number(patch.capacitySqm) || 0),
      status: patch.status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'WAREHOUSE',
      action: patch.status !== prev.status && patch.status === 'INACTIVE' ? 'SOFT_DELETE' : 'UPDATE',
      entityType: 'WAREHOUSE',
      entityId: id,
      branchId: patch.branchId,
      summary: `Memperbarui gudang ${patch.code} — ${patch.name}`,
      beforeSummary: `status=${prev.status}, manager=${prev.managerName}`,
      afterSummary: `status=${patch.status}, manager=${patch.managerName}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `warehouses/${id}`);
  }
}

export async function createWarehouseLocation(
  input: Omit<WarehouseLocation, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  const id = makeId('loc');
  try {
    await setDoc(doc(db, 'warehouse_locations', id), {
      id,
      warehouseId: input.warehouseId,
      branchId: input.branchId,
      locationCode: input.locationCode.trim().toUpperCase().slice(0, 40),
      zone: input.zone.trim().toUpperCase().slice(0, 40),
      aisle: input.aisle.trim().toUpperCase().slice(0, 20),
      rack: input.rack.trim().toUpperCase().slice(0, 20),
      bin: input.bin.trim().toUpperCase().slice(0, 20),
      capacityUnits: Math.max(0, Number(input.capacityUnits) || 0),
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'WAREHOUSE',
      action: 'CREATE',
      entityType: 'WAREHOUSE_LOCATION',
      entityId: id,
      branchId: input.branchId,
      summary: `Menambahkan lokasi rak/bin ${input.locationCode}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `warehouse_locations/${id}`);
  }
}

export async function createItemCategory(
  input: Omit<ItemCategory, 'id' | 'createdAt'>,
  actor: UserProfile
): Promise<ItemCategory> {
  const id = makeId('cat');
  const clean: ItemCategory = {
    id,
    code: input.code.trim().toUpperCase().slice(0, 20),
    name: input.name.trim().slice(0, 80),
    categoryType: input.categoryType,
    ...(input.description?.trim() ? { description: input.description.trim().slice(0, 200) } : {}),
    status: input.status,
  };
  try {
    await setDoc(doc(db, 'item_categories', id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'INVENTORY',
      action: 'CREATE',
      entityType: 'ITEM_CATEGORY',
      entityId: id,
      branchId: actor.branchId,
      summary: `Menambahkan kategori barang ${clean.code} — ${clean.name}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `item_categories/${id}`);
  }
}

export async function createItemMaster(
  input: Omit<ItemMaster, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<ItemMaster> {
  const id = makeId('itm');
  const minS = Math.max(0, Number(input.minStock) || 0);
  const maxS = Math.max(minS, Number(input.maxStock) || 0);
  const clean: ItemMaster = {
    id,
    sku: input.sku.trim().toUpperCase().slice(0, 40),
    itemCode: input.itemCode.trim().toUpperCase().slice(0, 40),
    name: input.name.trim().slice(0, 140),
    categoryId: input.categoryId,
    categoryName: input.categoryName.slice(0, 80),
    brand: input.brand.trim().slice(0, 60),
    ...(input.specification?.trim() ? { specification: input.specification.trim().slice(0, 300) } : {}),
    unit: input.unit.trim().slice(0, 24),
    minStock: minS,
    maxStock: maxS,
    unitPrice: Math.max(0, Number(input.unitPrice) || 0),
    ...(input.defaultStorageZone?.trim()
      ? { defaultStorageZone: input.defaultStorageZone.trim().toUpperCase().slice(0, 40) }
      : {}),
    itemClass: input.itemClass,
    status: input.status,
  };
  try {
    await setDoc(doc(db, 'items', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'INVENTORY',
      action: 'CREATE',
      entityType: 'ITEM_MASTER',
      entityId: id,
      branchId: actor.branchId,
      summary: `Menambahkan SKU ${clean.sku} — ${clean.name}`,
      afterSummary: `unitPrice=${clean.unitPrice}, min=${clean.minStock}, max=${clean.maxStock}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `items/${id}`);
  }
}

export async function updateItemMaster(
  id: string,
  prev: ItemMaster,
  patch: Omit<ItemMaster, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'items', id), {
      sku: patch.sku.trim().toUpperCase().slice(0, 40),
      itemCode: patch.itemCode.trim().toUpperCase().slice(0, 40),
      name: patch.name.trim().slice(0, 140),
      categoryId: patch.categoryId,
      categoryName: patch.categoryName.slice(0, 80),
      brand: patch.brand.trim().slice(0, 60),
      ...(patch.specification ? { specification: patch.specification.trim().slice(0, 300) } : {}),
      unit: patch.unit.trim().slice(0, 24),
      minStock: Math.max(0, Number(patch.minStock) || 0),
      maxStock: Math.max(Number(patch.minStock) || 0, Number(patch.maxStock) || 0),
      unitPrice: Math.max(0, Number(patch.unitPrice) || 0),
      ...(patch.defaultStorageZone
        ? { defaultStorageZone: patch.defaultStorageZone.trim().toUpperCase().slice(0, 40) }
        : {}),
      itemClass: patch.itemClass,
      status: patch.status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'INVENTORY',
      action: patch.status !== prev.status && patch.status === 'ARCHIVED' ? 'SOFT_DELETE' : 'UPDATE',
      entityType: 'ITEM_MASTER',
      entityId: id,
      branchId: actor.branchId,
      summary: `Memperbarui SKU ${patch.sku} — ${patch.name}`,
      beforeSummary: `price=${prev.unitPrice}, status=${prev.status}`,
      afterSummary: `price=${patch.unitPrice}, status=${patch.status}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `items/${id}`);
  }
}

export async function updateUserAccess(
  targetUser: UserProfile,
  patch: {
    roleId: RoleId;
    regionId: string;
    branchId: string;
    warehouseId?: string;
    departmentId?: string;
    status: UserProfile['status'];
    employeeId: string;
  },
  actor: UserProfile
): Promise<void> {
  if (
    targetUser.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
    (patch.roleId !== 'super_admin' || patch.status !== 'ACTIVE')
  ) {
    throw new Error('Akun Bootstrap Super Admin utama tidak dapat diturunkan atau dinonaktifkan.');
  }

  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', targetUser.uid);
    batch.update(userRef, {
      employeeId: patch.employeeId.trim().slice(0, 40),
      roleId: patch.roleId,
      roleName: ROLE_LABELS[patch.roleId],
      regionId: patch.regionId,
      branchId: patch.branchId,
      ...(patch.warehouseId ? { warehouseId: patch.warehouseId } : {}),
      ...(patch.departmentId ? { departmentId: patch.departmentId } : {}),
      status: patch.status,
      updatedAt: serverTimestamp(),
    });

    const isTargetAdminRole = patch.roleId === 'super_admin' || patch.roleId === 'national_admin';
    const wasTargetAdminRole =
      targetUser.roleId === 'super_admin' || targetUser.roleId === 'national_admin';

    if (isTargetAdminRole) {
      if (targetUser.uid !== actor.uid || !wasTargetAdminRole) {
        batch.set(doc(db, 'admins', targetUser.uid), {
          uid: targetUser.uid,
          email: targetUser.email,
          roleId: patch.roleId,
          grantedBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
    } else if (wasTargetAdminRole && targetUser.uid !== actor.uid) {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }
    await batch.commit();

    await recordAuditLog({
      module: 'ACCESS_CONTROL',
      action: 'ROLE_CHANGE',
      entityType: 'USER',
      entityId: targetUser.uid,
      branchId: patch.branchId,
      summary: `Mengubah hak akses ${targetUser.email} menjadi ${ROLE_LABELS[patch.roleId]}`,
      beforeSummary: `role=${targetUser.roleId}, branch=${targetUser.branchId}, status=${targetUser.status}`,
      afterSummary: `role=${patch.roleId}, branch=${patch.branchId}, status=${patch.status}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function provisionUserAccount(
  params: {
    email: string;
    fullName: string;
    employeeId: string;
    roleId: RoleId;
    regionId: string;
    branchId: string;
    warehouseId?: string;
    departmentId?: string;
    existingUsers?: UserProfile[];
  },
  actor: UserProfile
): Promise<{ mode: 'UPDATED_EXISTING' | 'INVITED'; email: string }> {
  const cleanEmail = params.email.trim();
  const emailLower = cleanEmail.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
    throw new Error('Format alamat email Google tidak valid (maksimal 120 karakter).');
  }
  if (params.fullName.trim().length < 2) {
    throw new Error('Nama lengkap wajib diisi minimal 2 karakter.');
  }
  if (params.employeeId.trim().length < 2) {
    throw new Error('Nomor pegawai (NIP) wajib diisi minimal 2 karakter.');
  }

  const matchedUser = params.existingUsers?.find(
    (u) => u.email.trim().toLowerCase() === emailLower
  );

  if (matchedUser) {
    await updateUserAccess(
      matchedUser,
      {
        employeeId: params.employeeId,
        roleId: params.roleId,
        regionId: params.regionId,
        branchId: params.branchId,
        warehouseId: params.warehouseId,
        departmentId: params.departmentId,
        status: 'ACTIVE',
      },
      actor
    );
    return { mode: 'UPDATED_EXISTING', email: cleanEmail };
  }

  const inviteId = makeInviteId(emailLower);
  const invRef = doc(db, 'user_invitations', inviteId);

  try {
    const existingSnap = await getDoc(invRef);
    const payloadBase = {
      fullName: params.fullName.trim().slice(0, 120),
      employeeId: params.employeeId.trim().toUpperCase().slice(0, 40),
      roleId: params.roleId,
      roleName: ROLE_LABELS[params.roleId],
      regionId: params.regionId,
      branchId: params.branchId,
      ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
      ...(params.departmentId ? { departmentId: params.departmentId } : {}),
      status: 'PENDING' as const,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(invRef, payloadBase);
    } else {
      await setDoc(invRef, {
        id: inviteId,
        email: cleanEmail.slice(0, 120),
        emailLower,
        ...payloadBase,
        createdByUid: actor.uid,
        createdByEmail: actor.email.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    }

    await recordAuditLog({
      module: 'ACCESS_CONTROL',
      action: 'CREATE',
      entityType: 'USER_INVITATION',
      entityId: inviteId,
      branchId: params.branchId,
      summary: `Mendaftarkan akun ${cleanEmail} dengan role ${ROLE_LABELS[params.roleId]}`,
      afterSummary: `role=${params.roleId}, nip=${payloadBase.employeeId}, branch=${params.branchId}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });

    return { mode: 'INVITED', email: cleanEmail };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_invitations/${inviteId}`);
  }
}

export async function revokeUserInvitation(
  invite: UserInvitation,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'user_invitations', invite.id), {
      status: 'REVOKED',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      module: 'ACCESS_CONTROL',
      action: 'SOFT_DELETE',
      entityType: 'USER_INVITATION',
      entityId: invite.id,
      branchId: invite.branchId,
      summary: `Membatalkan undangan akun ${invite.email} (${invite.roleName})`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `user_invitations/${invite.id}`);
  }
}

export async function syncStandardRoles(actor: UserProfile): Promise<number> {
  try {
    const existingSnap = await getDocs(collection(db, 'roles'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    const now = serverTimestamp();
    let createdCount = 0;

    for (const r of DEFAULT_ROLE_DEFINITIONS) {
      if (!existingIds.has(r.id)) {
        batch.set(doc(db, 'roles', r.id), { ...r, updatedAt: now });
        createdCount++;
      }
    }

    if (createdCount > 0) {
      await batch.commit();
      await recordAuditLog({
        module: 'ACCESS_CONTROL',
        action: 'CREATE',
        entityType: 'ROLE',
        entityId: 'STANDARD_RBAC_SYNC',
        branchId: actor.branchId,
        summary: `Menambahkan ${createdCount} definisi role standar RBAC ke matriks sistem`,
        actorUid: actor.uid,
        actorEmail: actor.email,
      });
    }
    return createdCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'roles');
  }
}

export async function updateRoleDefinition(
  role: RoleDefinition,
  patch: Pick<RoleDefinition, 'canApprove' | 'canMutateMaster' | 'canAdjustStock' | 'modules' | 'status'>,
  actor: UserProfile
): Promise<void> {
  if (patch.modules.length === 0) {
    throw new Error('Role harus memiliki minimal 1 modul akses yang aktif.');
  }
  try {
    const roleRef = doc(db, 'roles', role.id);
    const existingSnap = await getDoc(roleRef);
    const now = serverTimestamp();

    if (existingSnap.exists()) {
      await updateDoc(roleRef, {
        canApprove: patch.canApprove,
        canMutateMaster: patch.canMutateMaster,
        canAdjustStock: patch.canAdjustStock,
        modules: patch.modules,
        status: patch.status,
        updatedAt: now,
      });
    } else {
      await setDoc(roleRef, {
        ...role,
        canApprove: patch.canApprove,
        canMutateMaster: patch.canMutateMaster,
        canAdjustStock: patch.canAdjustStock,
        modules: patch.modules,
        status: patch.status,
        updatedAt: now,
      });
    }

    await recordAuditLog({
      module: 'ACCESS_CONTROL',
      action: 'UPDATE',
      entityType: 'ROLE',
      entityId: role.id,
      branchId: actor.branchId,
      summary: `Memperbarui matriks izin role ${role.name}`,
      beforeSummary: `approve=${role.canApprove}, master=${role.canMutateMaster}, stock=${role.canAdjustStock}, modules=${role.modules.join(',')}`,
      afterSummary: `approve=${patch.canApprove}, master=${patch.canMutateMaster}, stock=${patch.canAdjustStock}, modules=${patch.modules.join(',')}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `roles/${role.id}`);
  }
}

export async function bootstrapNationalDataset(actor: UserProfile): Promise<void> {
  // Check if regions already exist so we do not duplicate baseline records
  const existingRegions = await getDocs(query(collection(db, 'regions'), limit(1)));
  if (!existingRegions.empty) {
    return;
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  // 1. Roles (Core 5 + Enterprise Roles)
  for (const r of DEFAULT_ROLE_DEFINITIONS) {
    batch.set(doc(db, 'roles', r.id), { ...r, updatedAt: now });
  }

  // 2. Regions
  const regionsData: Omit<Region, 'createdAt' | 'updatedAt'>[] = [
    { id: 'REG_NATIONAL', code: 'REG-00', name: 'Wilayah Pusat & Jabodetabek', regionalDirector: 'Hendra Wijaya', status: 'ACTIVE' },
    { id: 'REG_SUMATERA', code: 'REG-01', name: 'Wilayah Sumatera', regionalDirector: 'Rudi Hartono', status: 'ACTIVE' },
    { id: 'REG_JATIM_BALI', code: 'REG-02', name: 'Wilayah Jawa Timur & Bali Nusra', regionalDirector: 'Dewi Lestari', status: 'ACTIVE' },
    { id: 'REG_KAL_SUL', code: 'REG-03', name: 'Wilayah Kalimantan & Sulawesi', regionalDirector: 'Andi Pratama', status: 'ACTIVE' },
  ];
  for (const reg of regionsData) {
    batch.set(doc(db, 'regions', reg.id), { ...reg, createdAt: now, updatedAt: now });
  }

  // 3. Branches
  const branchesData: Omit<Branch, 'createdAt' | 'updatedAt'>[] = [
    { id: 'BR_HO_JKT', code: 'HQ-JKT-01', name: 'Kantor Pusat & Hub Nasional Jakarta', orgType: 'HEAD_OFFICE', regionId: 'REG_NATIONAL', regionName: 'Wilayah Pusat & Jabodetabek', city: 'Jakarta Timur', address: 'Jl. Raya Bekasi KM 22, Cakung, Jakarta Timur', picName: 'Budi Santoso', picPhone: '021-5550101', status: 'ACTIVE' },
    { id: 'BR_REG_SBY', code: 'REG-SBY-01', name: 'Kantor Regional Surabaya', orgType: 'REGIONAL_OFFICE', regionId: 'REG_JATIM_BALI', regionName: 'Wilayah Jawa Timur & Bali Nusra', city: 'Surabaya', address: 'Kawasan Industri Rungkut Blok D-12, Surabaya', picName: 'Siti Aminah', picPhone: '031-8432200', status: 'ACTIVE' },
    { id: 'BR_CAB_MDN', code: 'CAB-MDN-01', name: 'Kantor Cabang Medan', orgType: 'BRANCH_OFFICE', regionId: 'REG_SUMATERA', regionName: 'Wilayah Sumatera', city: 'Medan', address: 'Jl. Krakatau Ujung No. 88, Medan Deli', picName: 'Fajar Nasution', picPhone: '061-6621190', status: 'ACTIVE' },
    { id: 'BR_CAB_MKS', code: 'CAB-MKS-01', name: 'Kantor Cabang Makassar', orgType: 'BRANCH_OFFICE', regionId: 'REG_KAL_SUL', regionName: 'Wilayah Kalimantan & Sulawesi', city: 'Makassar', address: 'Jl. Ir. Sutami KM 15, Biringkanaya, Makassar', picName: 'Rahmat Hidayat', picPhone: '0411-510884', status: 'ACTIVE' },
    { id: 'BR_UNIT_BDG', code: 'UNIT-BDG-01', name: 'Unit Operasional Bandung', orgType: 'OPERATIONAL_UNIT', regionId: 'REG_NATIONAL', regionName: 'Wilayah Pusat & Jabodetabek', city: 'Bandung', address: 'Jl. Soekarno-Hatta No. 412, Bandung', picName: 'Dian Permata', picPhone: '022-7319044', status: 'ACTIVE' },
  ];
  for (const br of branchesData) {
    batch.set(doc(db, 'branches', br.id), { ...br, createdAt: now, updatedAt: now });
  }

  // 4. Departments
  const deptsData: Omit<Department, 'createdAt' | 'updatedAt'>[] = [
    { id: 'DEPT_LOG_HQ', code: 'DEP-LOG', name: 'Logistik & Distribusi Nasional', branchId: 'BR_HO_JKT', headName: 'Agus Salim', status: 'ACTIVE' },
    { id: 'DEPT_IT_HQ', code: 'DEP-INF', name: 'Infrastruktur Jaringan & IT', branchId: 'BR_HO_JKT', headName: 'Rina Kusuma', status: 'ACTIVE' },
    { id: 'DEPT_OPS_SBY', code: 'DEP-OPS-SBY', name: 'Operasional Gudang Timur', branchId: 'BR_REG_SBY', headName: 'Yusuf Maulana', status: 'ACTIVE' },
    { id: 'DEPT_OPS_MDN', code: 'DEP-OPS-MDN', name: 'Operasional Cabang Sumatera', branchId: 'BR_CAB_MDN', headName: 'Taufik Siregar', status: 'ACTIVE' },
    { id: 'DEPT_OPS_MKS', code: 'DEP-OPS-MKS', name: 'Operasional Indonesia Timur', branchId: 'BR_CAB_MKS', headName: 'Irwan Syahputra', status: 'ACTIVE' },
  ];
  for (const d of deptsData) {
    batch.set(doc(db, 'departments', d.id), { ...d, createdAt: now, updatedAt: now });
  }

  // 5. Warehouses
  const warehousesData: Omit<Warehouse, 'createdAt' | 'updatedAt'>[] = [
    { id: 'WH_NAT_JKT', code: 'WH-NAT-01', name: 'Gudang Pusat Cakung', warehouseType: 'NATIONAL_WAREHOUSE', branchId: 'BR_HO_JKT', branchName: 'Kantor Pusat & Hub Nasional Jakarta', regionId: 'REG_NATIONAL', address: 'Kawasan Logistik Cakung Blok A1, Jakarta Timur', managerName: 'Budi Santoso', capacitySqm: 12500, status: 'ACTIVE' },
    { id: 'WH_REG_SBY', code: 'WH-REG-02', name: 'Gudang Regional Surabaya', warehouseType: 'REGIONAL_WAREHOUSE', branchId: 'BR_REG_SBY', branchName: 'Kantor Regional Surabaya', regionId: 'REG_JATIM_BALI', address: 'SIER Rungkut Blok D-12, Surabaya', managerName: 'Siti Aminah', capacitySqm: 5400, status: 'ACTIVE' },
    { id: 'WH_BR_MDN', code: 'WH-CAB-03', name: 'Gudang Cabang Medan', warehouseType: 'BRANCH_WAREHOUSE', branchId: 'BR_CAB_MDN', branchName: 'Kantor Cabang Medan', regionId: 'REG_SUMATERA', address: 'Jl. Krakatau Ujung No. 88, Medan', managerName: 'Fajar Nasution', capacitySqm: 2800, status: 'ACTIVE' },
    { id: 'WH_BR_MKS', code: 'WH-CAB-04', name: 'Gudang Cabang Makassar', warehouseType: 'BRANCH_WAREHOUSE', branchId: 'BR_CAB_MKS', branchName: 'Kantor Cabang Makassar', regionId: 'REG_KAL_SUL', address: 'Kawasan Pergudangan Parangloe Blok B4, Makassar', managerName: 'Rahmat Hidayat', capacitySqm: 2400, status: 'ACTIVE' },
    { id: 'WH_BR_BDG', code: 'WH-CAB-05', name: 'Gudang Transit Bandung', warehouseType: 'BRANCH_WAREHOUSE', branchId: 'BR_UNIT_BDG', branchName: 'Unit Operasional Bandung', regionId: 'REG_NATIONAL', address: 'Jl. Soekarno-Hatta No. 412, Bandung', managerName: 'Dian Permata', capacitySqm: 1400, status: 'ACTIVE' },
  ];
  for (const wh of warehousesData) {
    batch.set(doc(db, 'warehouses', wh.id), { ...wh, createdAt: now, updatedAt: now });
  }

  // 6. Warehouse Locations
  const locsData: Omit<WarehouseLocation, 'createdAt' | 'updatedAt'>[] = [
    { id: 'LOC_JKT_A1', warehouseId: 'WH_NAT_JKT', branchId: 'BR_HO_JKT', locationCode: 'JKT-ZA-01-R1-B1', zone: 'ZONE-A', aisle: '01', rack: 'R1', bin: 'B1', capacityUnits: 500, status: 'ACTIVE' },
    { id: 'LOC_JKT_B2', warehouseId: 'WH_NAT_JKT', branchId: 'BR_HO_JKT', locationCode: 'JKT-ZB-02-R3-B2', zone: 'ZONE-B', aisle: '02', rack: 'R3', bin: 'B2', capacityUnits: 350, status: 'ACTIVE' },
    { id: 'LOC_SBY_A1', warehouseId: 'WH_REG_SBY', branchId: 'BR_REG_SBY', locationCode: 'SBY-ZA-01-R1-B1', zone: 'ZONE-A', aisle: '01', rack: 'R1', bin: 'B1', capacityUnits: 300, status: 'ACTIVE' },
    { id: 'LOC_MDN_A1', warehouseId: 'WH_BR_MDN', branchId: 'BR_CAB_MDN', locationCode: 'MDN-ZA-01-R1-B1', zone: 'ZONE-A', aisle: '01', rack: 'R1', bin: 'B1', capacityUnits: 200, status: 'ACTIVE' },
    { id: 'LOC_MKS_A1', warehouseId: 'WH_BR_MKS', branchId: 'BR_CAB_MKS', locationCode: 'MKS-ZA-01-R2-B1', zone: 'ZONE-A', aisle: '01', rack: 'R2', bin: 'B1', capacityUnits: 180, status: 'ACTIVE' },
  ];
  for (const l of locsData) {
    batch.set(doc(db, 'warehouse_locations', l.id), { ...l, createdAt: now, updatedAt: now });
  }

  // 7. Item Categories
  const catsData: Omit<ItemCategory, 'createdAt'>[] = [
    { id: 'CAT_NET', code: 'NET', name: 'Perangkat Jaringan & Switch', categoryType: 'BOTH', description: 'Managed switch, router enterprise, access point, dan perangkat fiber.', status: 'ACTIVE' },
    { id: 'CAT_PWR', code: 'PWR', name: 'Kelistrikan & UPS', categoryType: 'BOTH', description: 'UPS rackmount, panel distribusi daya, dan baterai cadangan.', status: 'ACTIVE' },
    { id: 'CAT_COM', code: 'COM', name: 'Komputasi & Workstation', categoryType: 'ASSET', description: 'Laptop operasional, server rack, dan scanner barcode industri.', status: 'ACTIVE' },
    { id: 'CAT_SAF', code: 'SAF', name: 'Keselamatan & APD Gudang', categoryType: 'INVENTORY', description: 'Helm proyek, sepatu safety, rompi reflektif, dan APAR.', status: 'ACTIVE' },
    { id: 'CAT_PKG', code: 'PKG', name: 'Material Pengemasan & Segel', categoryType: 'INVENTORY', description: 'Karton pengiriman, palet plastik, label barcode termal, dan segel.', status: 'ACTIVE' },
  ];
  for (const c of catsData) {
    batch.set(doc(db, 'item_categories', c.id), { ...c, createdAt: now });
  }

  // 8. Items
  const itemsData: Omit<ItemMaster, 'createdAt' | 'updatedAt'>[] = [
    { id: 'ITM_SW24', sku: 'SKU-NET-001', itemCode: 'IT-SW24P', name: 'Enterprise Managed Switch 24-Port PoE+', categoryId: 'CAT_NET', categoryName: 'Perangkat Jaringan & Switch', brand: 'Cisco Catalyst', specification: '24x 1GbE PoE+ ports, 4x 10G SFP+ uplinks, dual PSU ready', unit: 'Unit', minStock: 10, maxStock: 120, unitPrice: 14500000, defaultStorageZone: 'ZONE-A', itemClass: 'ASSET_TRACKED', status: 'ACTIVE' },
    { id: 'ITM_AP6', sku: 'SKU-NET-002', itemCode: 'IT-APW6', name: 'Industrial Wi-Fi 6 Access Point', categoryId: 'CAT_NET', categoryName: 'Perangkat Jaringan & Switch', brand: 'Aruba', specification: 'Dual-band AX3000, IP65 warehouse enclosure mount', unit: 'Unit', minStock: 15, maxStock: 150, unitPrice: 4850000, defaultStorageZone: 'ZONE-A', itemClass: 'ASSET_TRACKED', status: 'ACTIVE' },
    { id: 'ITM_UPS3K', sku: 'SKU-PWR-001', itemCode: 'PW-UPS3K', name: 'Smart-UPS Online 3000VA Rackmount', categoryId: 'CAT_PWR', categoryName: 'Kelistrikan & UPS', brand: 'APC Schneider', specification: '3000VA / 2700W, 2U rackmount, LCD telemetry', unit: 'Unit', minStock: 6, maxStock: 60, unitPrice: 18200000, defaultStorageZone: 'ZONE-B', itemClass: 'ASSET_TRACKED', status: 'ACTIVE' },
    { id: 'ITM_SCN2D', sku: 'SKU-COM-001', itemCode: 'CM-SCN2D', name: 'Handheld Industrial 2D Barcode & QR Scanner', categoryId: 'CAT_COM', categoryName: 'Komputasi & Workstation', brand: 'Zebra', specification: 'DS3678 Ultra-Rugged Cordless 2D/QR Imager + Cradle', unit: 'Unit', minStock: 12, maxStock: 100, unitPrice: 6750000, defaultStorageZone: 'ZONE-A', itemClass: 'ASSET_TRACKED', status: 'ACTIVE' },
    { id: 'ITM_VEST', sku: 'SKU-SAF-001', itemCode: 'SF-VST01', name: 'Rompi Reflektif Operasional Gudang', categoryId: 'CAT_SAF', categoryName: 'Keselamatan & APD Gudang', brand: 'Krisbow Pro', specification: 'Polyester high-visibility dengan pita reflektif 3M', unit: 'Pcs', minStock: 40, maxStock: 400, unitPrice: 135000, defaultStorageZone: 'ZONE-A', itemClass: 'CONSUMABLE', status: 'ACTIVE' },
    { id: 'ITM_PALLET', sku: 'SKU-PKG-001', itemCode: 'PK-PLT12', name: 'Heavy-Duty Plastic Pallet 120x100cm', categoryId: 'CAT_PKG', categoryName: 'Material Pengemasan & Segel', brand: 'Sankyo', specification: 'HDPE, beban statis 4000kg, beban dinamis 1200kg', unit: 'Unit', minStock: 50, maxStock: 600, unitPrice: 540000, defaultStorageZone: 'ZONE-B', itemClass: 'MATERIAL', status: 'ACTIVE' },
  ];
  for (const itm of itemsData) {
    batch.set(doc(db, 'items', itm.id), { ...itm, createdAt: now, updatedAt: now });
  }

  // 9. Ledger-Backed Opening Inventory Balances
  const openingStocks: Array<{
    wh: Omit<Warehouse, 'createdAt' | 'updatedAt'>;
    item: Omit<ItemMaster, 'createdAt' | 'updatedAt'>;
    qty: number;
    reserved: number;
    damaged: number;
    loc: string;
  }> = [
    { wh: warehousesData[0], item: itemsData[0], qty: 64, reserved: 6, damaged: 1, loc: 'JKT-ZA-01-R1-B1' },
    { wh: warehousesData[0], item: itemsData[1], qty: 88, reserved: 10, damaged: 0, loc: 'JKT-ZA-01-R1-B1' },
    { wh: warehousesData[0], item: itemsData[2], qty: 24, reserved: 2, damaged: 0, loc: 'JKT-ZB-02-R3-B2' },
    { wh: warehousesData[0], item: itemsData[3], qty: 48, reserved: 4, damaged: 1, loc: 'JKT-ZA-01-R1-B1' },
    { wh: warehousesData[0], item: itemsData[4], qty: 220, reserved: 0, damaged: 2, loc: 'JKT-ZA-01-R1-B1' },
    { wh: warehousesData[0], item: itemsData[5], qty: 340, reserved: 20, damaged: 4, loc: 'JKT-ZB-02-R3-B2' },
    { wh: warehousesData[1], item: itemsData[0], qty: 22, reserved: 2, damaged: 0, loc: 'SBY-ZA-01-R1-B1' },
    { wh: warehousesData[1], item: itemsData[2], qty: 9, reserved: 0, damaged: 0, loc: 'SBY-ZA-01-R1-B1' },
    { wh: warehousesData[1], item: itemsData[5], qty: 145, reserved: 10, damaged: 0, loc: 'SBY-ZA-01-R1-B1' },
    { wh: warehousesData[2], item: itemsData[0], qty: 4, reserved: 0, damaged: 1, loc: 'MDN-ZA-01-R1-B1' }, // Low stock alert
    { wh: warehousesData[2], item: itemsData[3], qty: 16, reserved: 2, damaged: 0, loc: 'MDN-ZA-01-R1-B1' },
    { wh: warehousesData[3], item: itemsData[0], qty: 0, reserved: 0, damaged: 0, loc: 'MKS-ZA-01-R2-B1' }, // Out of stock alert
    { wh: warehousesData[3], item: itemsData[4], qty: 32, reserved: 0, damaged: 0, loc: 'MKS-ZA-01-R2-B1' }, // Low stock alert
    { wh: warehousesData[4], item: itemsData[1], qty: 18, reserved: 0, damaged: 0, loc: 'JKT-ZA-01-R1-B1' },
  ];

  openingStocks.forEach((entry, idx) => {
    const balId = `bal_${entry.wh.id}_${entry.item.id}`;
    const txId = `tx_open_${idx + 1}_${Date.now().toString(36)}`;
    const balData: InventoryBalance = {
      id: balId,
      warehouseId: entry.wh.id,
      warehouseName: entry.wh.name,
      branchId: entry.wh.branchId,
      branchName: entry.wh.branchName,
      regionId: entry.wh.regionId,
      itemId: entry.item.id,
      sku: entry.item.sku,
      itemName: entry.item.name,
      categoryId: entry.item.categoryId,
      unitPrice: entry.item.unitPrice,
      qtyOnHand: entry.qty,
      qtyReserved: entry.reserved,
      qtyDamaged: entry.damaged,
      minStock: entry.item.minStock,
      locationCode: entry.loc,
    };
    const txData: InventoryTransaction = {
      id: txId,
      txType: 'OPENING_BALANCE',
      warehouseId: entry.wh.id,
      branchId: entry.wh.branchId,
      itemId: entry.item.id,
      sku: entry.item.sku,
      qtyDelta: entry.qty,
      balanceBefore: 0,
      balanceAfter: entry.qty,
      referenceNo: 'INIT-OPEN-2026-01',
      reason: `Saldo awal operasional Phase 1 di ${entry.wh.name}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    };
    batch.set(doc(db, 'inventory_balances', balId), { ...balData, updatedAt: now });
    batch.set(doc(db, 'inventory_transactions', txId), { ...txData, createdAt: now });
  });

  // 10. Audit Log for Bootstrap
  const bootAuditId = makeId('aud_boot');
  batch.set(doc(db, 'audit_logs', bootAuditId), {
    id: bootAuditId,
    module: 'SYSTEM',
    action: 'BOOTSTRAP',
    entityType: 'NATIONAL_DATASET',
    entityId: 'WMS_PUSAT_PHASE_1',
    branchId: actor.branchId,
    summary: 'Inisialisasi struktur organisasi nasional, master gudang, katalog SKU, dan saldo awal ledger',
    afterSummary: '4 wilayah, 5 cabang, 5 gudang, 6 SKU, 14 saldo gudang berbasis transaksi',
    actorUid: actor.uid,
    actorEmail: actor.email,
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'bootstrap_batch');
  }
}

// ==========================================
// PHASE 2: TRANSACTION-BASED INVENTORY LEDGER
// ==========================================

export async function executeInventoryTransaction(params: {
  txType: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'RESERVATION' | 'RELEASE_RESERVATION' | 'DAMAGE_WRITE_OFF';
  warehouse: Warehouse;
  item: ItemMaster;
  qty: number; // positive integer for IN/OUT/RESERVE/RELEASE/DAMAGE; signed for ADJUSTMENT
  referenceNo: string;
  reason: string;
  locationCode?: string;
  actor: UserProfile;
}): Promise<void> {
  const { txType, warehouse, item, qty, referenceNo, reason, locationCode, actor } = params;
  if (!Number.isFinite(qty) || qty === 0) {
    throw new Error('Kuantitas transaksi tidak boleh nol.');
  }
  if (txType !== 'ADJUSTMENT' && qty < 0) {
    throw new Error('Kuantitas harus bernilai positif.');
  }

  const balId = `bal_${warehouse.id}_${item.id}`;
  const balRef = doc(db, 'inventory_balances', balId);
  const txId = makeId('tx');
  const txRef = doc(db, 'inventory_transactions', txId);
  const audId = makeId('aud');
  const audRef = doc(db, 'audit_logs', audId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(balRef);
      const now = serverTimestamp();

      const current: InventoryBalance = snap.exists()
        ? (snap.data() as InventoryBalance)
        : {
            id: balId,
            warehouseId: warehouse.id,
            warehouseName: warehouse.name,
            branchId: warehouse.branchId,
            branchName: warehouse.branchName,
            regionId: warehouse.regionId,
            itemId: item.id,
            sku: item.sku,
            itemName: item.name,
            categoryId: item.categoryId,
            unitPrice: item.unitPrice,
            qtyOnHand: 0,
            qtyReserved: 0,
            qtyDamaged: 0,
            minStock: item.minStock,
            locationCode: locationCode || item.defaultStorageZone || 'ZONE-A',
          };

      let nextOnHand = current.qtyOnHand;
      let nextReserved = current.qtyReserved;
      let nextDamaged = current.qtyDamaged;
      let qtyDelta = 0;

      if (txType === 'STOCK_IN') {
        nextOnHand += qty;
        qtyDelta = qty;
      } else if (txType === 'STOCK_OUT') {
        const available = current.qtyOnHand - current.qtyReserved;
        if (qty > available) {
          throw new Error(`Stok tersedia tidak mencukupi. Tersedia: ${available}, diminta: ${qty}.`);
        }
        nextOnHand -= qty;
        qtyDelta = -qty;
      } else if (txType === 'ADJUSTMENT') {
        nextOnHand += qty;
        qtyDelta = qty;
        if (nextOnHand < current.qtyReserved) {
          throw new Error(`Penyesuaian menyebabkan stok di bawah jumlah reserved (${current.qtyReserved}).`);
        }
      } else if (txType === 'RESERVATION') {
        const available = current.qtyOnHand - current.qtyReserved;
        if (qty > available) {
          throw new Error(`Stok bebas tidak cukup untuk reservasi. Tersedia: ${available}.`);
        }
        nextReserved += qty;
        qtyDelta = qty;
      } else if (txType === 'RELEASE_RESERVATION') {
        if (qty > current.qtyReserved) {
          throw new Error(`Jumlah rilis melebihi stok reserved (${current.qtyReserved}).`);
        }
        nextReserved -= qty;
        qtyDelta = -qty;
      } else if (txType === 'DAMAGE_WRITE_OFF') {
        const available = current.qtyOnHand - current.qtyReserved;
        if (qty > available) {
          throw new Error(`Stok tersedia tidak cukup untuk pencatatan kerusakan. Tersedia: ${available}.`);
        }
        nextOnHand -= qty;
        nextDamaged += qty;
        qtyDelta = -qty;
      }

      if (nextOnHand < 0 || nextReserved < 0 || nextDamaged < 0) {
        throw new Error('Operasi ditolak: saldo stok tidak boleh bernilai negatif.');
      }

      const nextBalance: Record<string, unknown> = {
        id: balId,
        warehouseId: warehouse.id,
        warehouseName: warehouse.name,
        branchId: warehouse.branchId,
        branchName: warehouse.branchName,
        regionId: warehouse.regionId,
        itemId: item.id,
        sku: item.sku,
        itemName: item.name,
        categoryId: item.categoryId,
        unitPrice: item.unitPrice,
        qtyOnHand: nextOnHand,
        qtyReserved: nextReserved,
        qtyDamaged: nextDamaged,
        minStock: item.minStock,
        locationCode: (locationCode || current.locationCode || item.defaultStorageZone || 'ZONE-A').slice(0, 40),
        updatedAt: now,
      };

      if (snap.exists()) {
        tx.update(balRef, {
          qtyOnHand: nextOnHand,
          qtyReserved: nextReserved,
          qtyDamaged: nextDamaged,
          locationCode: nextBalance.locationCode,
          unitPrice: item.unitPrice,
          minStock: item.minStock,
          updatedAt: now,
        });
      } else {
        tx.set(balRef, nextBalance);
      }

      tx.set(txRef, {
        id: txId,
        txType,
        warehouseId: warehouse.id,
        branchId: warehouse.branchId,
        itemId: item.id,
        sku: item.sku,
        qtyDelta,
        balanceBefore: current.qtyOnHand,
        balanceAfter: nextOnHand,
        referenceNo: referenceNo.trim().slice(0, 64),
        reason: reason.trim().slice(0, 240),
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });

      tx.set(audRef, {
        id: audId,
        module: 'INVENTORY',
        action: 'STOCK_TX',
        entityType: 'INVENTORY_BALANCE',
        entityId: balId,
        branchId: warehouse.branchId,
        summary: `${txType} ${item.sku} (${qtyDelta >= 0 ? '+' : ''}${qtyDelta}) di ${warehouse.code}`,
        beforeSummary: `onHand=${current.qtyOnHand}, reserved=${current.qtyReserved}`,
        afterSummary: `onHand=${nextOnHand}, reserved=${nextReserved}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `inventory_balances/${balId}`);
  }
}

export async function createStockTransfer(params: {
  fromWarehouse: Warehouse;
  toWarehouse: Warehouse;
  item: ItemMaster;
  qty: number;
  notes?: string;
  actor: UserProfile;
}): Promise<void> {
  const { fromWarehouse, toWarehouse, item, qty, notes, actor } = params;
  if (fromWarehouse.id === toWarehouse.id) {
    throw new Error('Gudang asal dan gudang tujuan harus berbeda.');
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Kuantitas transfer harus lebih besar dari 0.');
  }

  const transferId = makeId('trf');
  const transferNo = `TRF-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const srcBalId = `bal_${fromWarehouse.id}_${item.id}`;
  const srcBalRef = doc(db, 'inventory_balances', srcBalId);
  const trfRef = doc(db, 'stock_transfers', transferId);
  const txId = makeId('tx');
  const txRef = doc(db, 'inventory_transactions', txId);
  const audId = makeId('aud');
  const audRef = doc(db, 'audit_logs', audId);

  try {
    await runTransaction(db, async (tx) => {
      const srcSnap = await tx.get(srcBalRef);
      if (!srcSnap.exists()) {
        throw new Error(`Stok ${item.sku} tidak ditemukan di ${fromWarehouse.name}.`);
      }
      const src = srcSnap.data() as InventoryBalance;
      const available = src.qtyOnHand - src.qtyReserved;
      if (qty > available) {
        throw new Error(`Stok tersedia di ${fromWarehouse.code} hanya ${available} ${item.unit}.`);
      }

      const now = serverTimestamp();
      tx.update(srcBalRef, {
        qtyReserved: src.qtyReserved + qty,
        updatedAt: now,
      });

      tx.set(trfRef, {
        id: transferId,
        transferNo,
        fromWarehouseId: fromWarehouse.id,
        fromWarehouseName: fromWarehouse.name,
        fromBranchId: fromWarehouse.branchId,
        toWarehouseId: toWarehouse.id,
        toWarehouseName: toWarehouse.name,
        toBranchId: toWarehouse.branchId,
        itemId: item.id,
        sku: item.sku,
        itemName: item.name,
        qty,
        status: 'PENDING',
        ...(notes?.trim() ? { notes: notes.trim().slice(0, 240) } : {}),
        requestedByUid: actor.uid,
        requestedByEmail: actor.email.slice(0, 160),
        createdAt: now,
        updatedAt: now,
      });

      tx.set(txRef, {
        id: txId,
        txType: 'RESERVATION',
        warehouseId: fromWarehouse.id,
        branchId: fromWarehouse.branchId,
        itemId: item.id,
        sku: item.sku,
        qtyDelta: qty,
        balanceBefore: src.qtyOnHand,
        balanceAfter: src.qtyOnHand,
        referenceNo: transferNo,
        reason: `Reservasi transfer menuju ${toWarehouse.code}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });

      tx.set(audRef, {
        id: audId,
        module: 'TRANSFER',
        action: 'CREATE',
        entityType: 'STOCK_TRANSFER',
        entityId: transferId,
        branchId: fromWarehouse.branchId,
        summary: `Transfer ${transferNo}: ${qty} ${item.sku} (${fromWarehouse.code} -> ${toWarehouse.code})`,
        afterSummary: `status=PENDING, reserved=+${qty}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `stock_transfers/${transferId}`);
  }
}

export async function dispatchStockTransfer(transfer: StockTransfer, actor: UserProfile): Promise<void> {
  const trfRef = doc(db, 'stock_transfers', transfer.id);
  const srcBalId = `bal_${transfer.fromWarehouseId}_${transfer.itemId}`;
  const srcBalRef = doc(db, 'inventory_balances', srcBalId);
  const txId = makeId('tx');
  const txRef = doc(db, 'inventory_transactions', txId);
  const audId = makeId('aud');
  const audRef = doc(db, 'audit_logs', audId);

  try {
    await runTransaction(db, async (tx) => {
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists() || (trfSnap.data() as StockTransfer).status !== 'PENDING') {
        throw new Error('Status transfer tidak valid untuk dikirim.');
      }
      const srcSnap = await tx.get(srcBalRef);
      if (!srcSnap.exists()) {
        throw new Error('Saldo gudang asal tidak ditemukan.');
      }
      const src = srcSnap.data() as InventoryBalance;
      const nextOnHand = src.qtyOnHand - transfer.qty;
      const nextReserved = Math.max(0, src.qtyReserved - transfer.qty);
      if (nextOnHand < 0) {
        throw new Error('Stok fisik gudang asal tidak mencukupi.');
      }

      const now = serverTimestamp();
      tx.update(srcBalRef, {
        qtyOnHand: nextOnHand,
        qtyReserved: nextReserved,
        updatedAt: now,
      });
      tx.update(trfRef, {
        status: 'IN_TRANSIT',
        dispatchedByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });
      tx.set(txRef, {
        id: txId,
        txType: 'TRANSFER_OUT',
        warehouseId: transfer.fromWarehouseId,
        branchId: transfer.fromBranchId,
        itemId: transfer.itemId,
        sku: transfer.sku,
        qtyDelta: -transfer.qty,
        balanceBefore: src.qtyOnHand,
        balanceAfter: nextOnHand,
        referenceNo: transfer.transferNo,
        reason: `Pengiriman transfer keluar menuju ${transfer.toWarehouseName}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
      tx.set(audRef, {
        id: audId,
        module: 'TRANSFER',
        action: 'STOCK_TX',
        entityType: 'STOCK_TRANSFER',
        entityId: transfer.id,
        branchId: transfer.fromBranchId,
        summary: `Kirim transfer ${transfer.transferNo} (${transfer.qty} ${transfer.sku})`,
        beforeSummary: `status=PENDING, srcOnHand=${src.qtyOnHand}`,
        afterSummary: `status=IN_TRANSIT, srcOnHand=${nextOnHand}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `stock_transfers/${transfer.id}`);
  }
}

export async function completeStockTransfer(
  transfer: StockTransfer,
  toWarehouse: Warehouse,
  item: ItemMaster,
  actor: UserProfile
): Promise<void> {
  const trfRef = doc(db, 'stock_transfers', transfer.id);
  const dstBalId = `bal_${transfer.toWarehouseId}_${transfer.itemId}`;
  const dstBalRef = doc(db, 'inventory_balances', dstBalId);
  const txId = makeId('tx');
  const txRef = doc(db, 'inventory_transactions', txId);
  const audId = makeId('aud');
  const audRef = doc(db, 'audit_logs', audId);

  try {
    await runTransaction(db, async (tx) => {
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists() || (trfSnap.data() as StockTransfer).status !== 'IN_TRANSIT') {
        throw new Error('Transfer belum berstatus IN_TRANSIT.');
      }
      const dstSnap = await tx.get(dstBalRef);
      const now = serverTimestamp();

      const beforeQty = dstSnap.exists() ? (dstSnap.data() as InventoryBalance).qtyOnHand : 0;
      const afterQty = beforeQty + transfer.qty;

      if (dstSnap.exists()) {
        tx.update(dstBalRef, {
          qtyOnHand: afterQty,
          updatedAt: now,
        });
      } else {
        tx.set(dstBalRef, {
          id: dstBalId,
          warehouseId: toWarehouse.id,
          warehouseName: toWarehouse.name,
          branchId: toWarehouse.branchId,
          branchName: toWarehouse.branchName,
          regionId: toWarehouse.regionId,
          itemId: item.id,
          sku: item.sku,
          itemName: item.name,
          categoryId: item.categoryId,
          unitPrice: item.unitPrice,
          qtyOnHand: afterQty,
          qtyReserved: 0,
          qtyDamaged: 0,
          minStock: item.minStock,
          locationCode: item.defaultStorageZone || 'ZONE-A',
          updatedAt: now,
        });
      }

      tx.update(trfRef, {
        status: 'COMPLETED',
        receivedByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });

      tx.set(txRef, {
        id: txId,
        txType: 'TRANSFER_IN',
        warehouseId: transfer.toWarehouseId,
        branchId: transfer.toBranchId,
        itemId: transfer.itemId,
        sku: transfer.sku,
        qtyDelta: transfer.qty,
        balanceBefore: beforeQty,
        balanceAfter: afterQty,
        referenceNo: transfer.transferNo,
        reason: `Penerimaan transfer masuk dari ${transfer.fromWarehouseName}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });

      tx.set(audRef, {
        id: audId,
        module: 'TRANSFER',
        action: 'STOCK_TX',
        entityType: 'STOCK_TRANSFER',
        entityId: transfer.id,
        branchId: transfer.toBranchId,
        summary: `Terima transfer ${transfer.transferNo} (${transfer.qty} ${transfer.sku}) di ${toWarehouse.code}`,
        beforeSummary: `status=IN_TRANSIT, dstOnHand=${beforeQty}`,
        afterSummary: `status=COMPLETED, dstOnHand=${afterQty}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `stock_transfers/${transfer.id}`);
  }
}

export async function cancelStockTransfer(transfer: StockTransfer, actor: UserProfile): Promise<void> {
  const trfRef = doc(db, 'stock_transfers', transfer.id);
  const srcBalId = `bal_${transfer.fromWarehouseId}_${transfer.itemId}`;
  const srcBalRef = doc(db, 'inventory_balances', srcBalId);
  const txId = makeId('tx');
  const txRef = doc(db, 'inventory_transactions', txId);
  const audId = makeId('aud');
  const audRef = doc(db, 'audit_logs', audId);

  try {
    await runTransaction(db, async (tx) => {
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists() || (trfSnap.data() as StockTransfer).status !== 'PENDING') {
        throw new Error('Hanya transfer berstatus PENDING yang dapat dibatalkan.');
      }
      const srcSnap = await tx.get(srcBalRef);
      const now = serverTimestamp();

      if (srcSnap.exists()) {
        const src = srcSnap.data() as InventoryBalance;
        tx.update(srcBalRef, {
          qtyReserved: Math.max(0, src.qtyReserved - transfer.qty),
          updatedAt: now,
        });
        tx.set(txRef, {
          id: txId,
          txType: 'RELEASE_RESERVATION',
          warehouseId: transfer.fromWarehouseId,
          branchId: transfer.fromBranchId,
          itemId: transfer.itemId,
          sku: transfer.sku,
          qtyDelta: -transfer.qty,
          balanceBefore: src.qtyOnHand,
          balanceAfter: src.qtyOnHand,
          referenceNo: transfer.transferNo,
          reason: `Pembatalan transfer ${transfer.transferNo}`,
          actorUid: actor.uid,
          actorEmail: actor.email.slice(0, 160),
          createdAt: now,
        });
      }

      tx.update(trfRef, {
        status: 'CANCELLED',
        notes: 'Dibatalkan oleh operator sebelum pengiriman',
        updatedAt: now,
      });

      tx.set(audRef, {
        id: audId,
        module: 'TRANSFER',
        action: 'UPDATE',
        entityType: 'STOCK_TRANSFER',
        entityId: transfer.id,
        branchId: transfer.fromBranchId,
        summary: `Batalkan transfer ${transfer.transferNo}`,
        beforeSummary: 'status=PENDING',
        afterSummary: 'status=CANCELLED',
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `stock_transfers/${transfer.id}`);
  }
}

// --- Stock Opname ---

export function subscribeOpnameItems(
  opnameId: string,
  onData: (rows: StockOpnameItem[]) => void
): () => void {
  const colRef = query(
    collection(db, 'stock_opnames', opnameId, 'items'),
    where('opnameId', '==', opnameId)
  );
  return onSnapshot(
    colRef,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as StockOpnameItem));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `stock_opnames/${opnameId}/items`);
    }
  );
}

export async function createStockOpnameSession(params: {
  warehouse: Warehouse;
  warehouseBalances: InventoryBalance[];
  notes?: string;
  actor: UserProfile;
}): Promise<string> {
  const { warehouse, warehouseBalances, notes, actor } = params;
  if (warehouseBalances.length === 0) {
    throw new Error('Gudang terpilih belum memiliki saldo SKU untuk dilakukan stock opname.');
  }

  const opnameId = makeId('opn');
  const opnameNo = `OPN-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'stock_opnames', opnameId), {
    id: opnameId,
    opnameNo,
    warehouseId: warehouse.id,
    warehouseName: warehouse.name,
    branchId: warehouse.branchId,
    status: 'DRAFT',
    totalItemsCounted: warehouseBalances.length,
    totalVarianceUnits: 0,
    ...(notes?.trim() ? { notes: notes.trim().slice(0, 240) } : {}),
    createdByUid: actor.uid,
    createdByEmail: actor.email.slice(0, 160),
    createdAt: now,
    updatedAt: now,
  });

  for (const bal of warehouseBalances) {
    const lineId = `line_${bal.itemId}`;
    batch.set(doc(db, 'stock_opnames', opnameId, 'items', lineId), {
      id: lineId,
      opnameId,
      warehouseId: warehouse.id,
      branchId: warehouse.branchId,
      itemId: bal.itemId,
      sku: bal.sku,
      itemName: bal.itemName,
      systemQty: bal.qtyOnHand,
      physicalQty: bal.qtyOnHand,
      varianceQty: 0,
      updatedAt: now,
    });
  }

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'OPNAME',
    action: 'CREATE',
    entityType: 'STOCK_OPNAME',
    entityId: opnameId,
    branchId: warehouse.branchId,
    summary: `Membuka sesi Stock Opname ${opnameNo} di ${warehouse.name} (${warehouseBalances.length} SKU)`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
    return opnameId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stock_opnames/${opnameId}`);
  }
}

export async function updateOpnameLineCount(params: {
  opname: StockOpname;
  line: StockOpnameItem;
  allLines: StockOpnameItem[];
  physicalQty: number;
  notes?: string;
}): Promise<void> {
  const { opname, line, allLines, physicalQty, notes } = params;
  if (physicalQty < 0) {
    throw new Error('Hasil hitung fisik tidak boleh negatif.');
  }

  const varianceQty = physicalQty - line.systemQty;
  const totalVariance = allLines.reduce(
    (sum, item) => sum + (item.id === line.id ? Math.abs(varianceQty) : Math.abs(item.varianceQty)),
    0
  );

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'stock_opnames', opname.id, 'items', line.id), {
    physicalQty,
    varianceQty,
    ...(notes !== undefined ? { notes: notes.trim().slice(0, 200) } : {}),
    updatedAt: now,
  });

  batch.update(doc(db, 'stock_opnames', opname.id), {
    status: 'SUBMITTED',
    totalItemsCounted: allLines.length,
    totalVarianceUnits: totalVariance,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stock_opnames/${opname.id}/items/${line.id}`);
  }
}

export async function reconcileStockOpname(params: {
  opname: StockOpname;
  lines: StockOpnameItem[];
  actor: UserProfile;
}): Promise<void> {
  const { opname, lines, actor } = params;
  const opnRef = doc(db, 'stock_opnames', opname.id);

  try {
    await runTransaction(db, async (tx) => {
      const opnSnap = await tx.get(opnRef);
      if (!opnSnap.exists() || (opnSnap.data() as StockOpname).status === 'RECONCILED') {
        throw new Error('Sesi stock opname sudah direkonsiliasi.');
      }

      const now = serverTimestamp();
      const nonZeroLines = lines.filter((l) => l.varianceQty !== 0);

      // Read all impacted balance docs first (Firestore transaction rule: all reads before writes)
      const balReads: Array<{ line: StockOpnameItem; balRef: ReturnType<typeof doc>; current: InventoryBalance }> = [];
      for (const line of nonZeroLines) {
        const balId = `bal_${opname.warehouseId}_${line.itemId}`;
        const balRef = doc(db, 'inventory_balances', balId);
        const balSnap = await tx.get(balRef);
        if (!balSnap.exists()) {
          throw new Error(`Saldo ${line.sku} tidak ditemukan di gudang ${opname.warehouseName}.`);
        }
        balReads.push({ line, balRef, current: balSnap.data() as InventoryBalance });
      }

      for (const { line, balRef, current } of balReads) {
        const nextOnHand = current.qtyOnHand + line.varianceQty;
        if (nextOnHand < 0 || nextOnHand < current.qtyReserved) {
          throw new Error(
            `Rekonsiliasi ${line.sku} gagal: stok akhir (${nextOnHand}) kurang dari reserved (${current.qtyReserved}).`
          );
        }

        tx.update(balRef, {
          qtyOnHand: nextOnHand,
          updatedAt: now,
        });

        const txId = makeId('tx');
        tx.set(doc(db, 'inventory_transactions', txId), {
          id: txId,
          txType: 'ADJUSTMENT',
          warehouseId: opname.warehouseId,
          branchId: opname.branchId,
          itemId: line.itemId,
          sku: line.sku,
          qtyDelta: line.varianceQty,
          balanceBefore: current.qtyOnHand,
          balanceAfter: nextOnHand,
          referenceNo: opname.opnameNo,
          reason: `Rekonsiliasi Stock Opname ${opname.opnameNo} (Fisik: ${line.physicalQty}, Sistem: ${line.systemQty})`,
          actorUid: actor.uid,
          actorEmail: actor.email.slice(0, 160),
          createdAt: now,
        });
      }

      const totalVariance = lines.reduce((sum, l) => sum + Math.abs(l.varianceQty), 0);
      tx.update(opnRef, {
        status: 'RECONCILED',
        totalItemsCounted: lines.length,
        totalVarianceUnits: totalVariance,
        reconciledByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'OPNAME',
        action: 'STOCK_TX',
        entityType: 'STOCK_OPNAME',
        entityId: opname.id,
        branchId: opname.branchId,
        summary: `Rekonsiliasi ${opname.opnameNo}: ${nonZeroLines.length} SKU disesuaikan di ${opname.warehouseName}`,
        afterSummary: `status=RECONCILED, varianceUnits=${totalVariance}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `stock_opnames/${opname.id}`);
  }
}

// ==========================================
// PHASE 3: REQUEST MANAGEMENT & APPROVALS
// ==========================================

export const DEFAULT_APPROVAL_STEPS: ApprovalWorkflowStep[] = [
  {
    stepOrder: 1,
    roleId: 'branch_supervisor',
    roleName: 'Branch Supervisor',
    label: 'Verifikasi Supervisor Cabang',
  },
  {
    stepOrder: 2,
    roleId: 'regional_manager',
    roleName: 'Regional Manager',
    label: 'Persetujuan Manajer Wilayah',
  },
  {
    stepOrder: 3,
    roleId: 'warehouse_manager',
    roleName: 'Warehouse Manager',
    label: 'Konfirmasi Gudang Pusat',
  },
  {
    stepOrder: 4,
    roleId: 'national_admin',
    roleName: 'National Administrator',
    label: 'Otorisasi Akhir Nasional',
  },
];

export async function saveApprovalWorkflow(params: {
  name: string;
  steps: ApprovalWorkflowStep[];
  actor: UserProfile;
}): Promise<void> {
  const { name, steps, actor } = params;
  if (steps.length === 0 || steps.length > 6) {
    throw new Error('Alur persetujuan harus memiliki antara 1 hingga 6 tingkatan.');
  }

  const normalizedSteps = steps.map((s, idx) => ({
    stepOrder: idx + 1,
    roleId: s.roleId,
    roleName: ROLE_LABELS[s.roleId] || s.roleName,
    label: s.label.trim().slice(0, 80) || ROLE_LABELS[s.roleId],
  }));

  const wfRef = doc(db, 'approval_workflows', 'default');
  try {
    const snap = await getDoc(wfRef);
    const now = serverTimestamp();
    if (snap.exists()) {
      await updateDoc(wfRef, {
        name: name.trim().slice(0, 100),
        steps: normalizedSteps,
        status: 'ACTIVE',
        updatedByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });
    } else {
      await setDoc(wfRef, {
        id: 'default',
        name: name.trim().slice(0, 100),
        steps: normalizedSteps,
        status: 'ACTIVE',
        updatedByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });
    }

    await recordAuditLog({
      module: 'APPROVAL',
      action: 'UPDATE',
      entityType: 'APPROVAL_WORKFLOW',
      entityId: 'default',
      branchId: actor.branchId,
      summary: `Memperbarui matriks persetujuan bertingkat (${normalizedSteps.length} level)`,
      afterSummary: normalizedSteps.map((s) => `${s.stepOrder}.${s.roleId}`).join(' -> '),
      actorUid: actor.uid,
      actorEmail: actor.email,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'approval_workflows/default');
  }
}

export function subscribeRequestItems(
  requestId: string,
  onData: (rows: StockRequestItem[]) => void
): () => void {
  const q = query(
    collection(db, 'requests', requestId, 'items'),
    where('requestId', '==', requestId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as StockRequestItem));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `requests/${requestId}/items`);
    }
  );
}

export function subscribeRequestApprovals(
  requestId: string,
  onData: (rows: ApprovalRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'requests', requestId, 'approvals'),
    where('requestId', '==', requestId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => d.data() as ApprovalRecord);
      rows.sort((a, b) => toTimestampMs(a.decidedAt) - toTimestampMs(b.decidedAt));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `requests/${requestId}/approvals`);
    }
  );
}

export async function createStockRequest(params: {
  branch: Branch;
  department: Department;
  targetWarehouse: Warehouse;
  priority: RequestPriority;
  reason: string;
  notes?: string;
  lines: Array<{ item: ItemMaster; requestedQty: number; notes?: string }>;
  submitImmediately: boolean;
  workflowSteps: ApprovalWorkflowStep[];
  actor: UserProfile;
}): Promise<string> {
  const {
    branch,
    department,
    targetWarehouse,
    priority,
    reason,
    notes,
    lines,
    submitImmediately,
    workflowSteps,
    actor,
  } = params;

  if (lines.length === 0) {
    throw new Error('Tambahkan minimal 1 SKU barang ke dalam pengajuan.');
  }
  if (reason.trim().length < 2) {
    throw new Error('Alasan pengajuan wajib diisi.');
  }
  for (const line of lines) {
    if (!Number.isFinite(line.requestedQty) || line.requestedQty < 1) {
      throw new Error(`Kuantitas ${line.item.sku} minimal 1 unit.`);
    }
  }

  const activeSteps =
    workflowSteps.length > 0 ? workflowSteps : DEFAULT_APPROVAL_STEPS;
  const approvalChainRoles = activeSteps.map((s) => s.roleId);

  const requestId = makeId('req');
  const requestNo = `REQ-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const totalRequestedQty = lines.reduce((sum, l) => sum + l.requestedQty, 0);
  const now = serverTimestamp();

  const batch = writeBatch(db);
  batch.set(doc(db, 'requests', requestId), {
    id: requestId,
    requestNo,
    branchId: branch.id,
    branchName: branch.name.slice(0, 120),
    regionId: branch.regionId,
    departmentId: department.id,
    departmentName: department.name.slice(0, 100),
    targetWarehouseId: targetWarehouse.id,
    targetWarehouseName: targetWarehouse.name.slice(0, 120),
    requesterUid: actor.uid,
    requesterName: actor.fullName.slice(0, 120),
    requesterEmail: actor.email.slice(0, 160),
    priority,
    status: submitImmediately ? 'SUBMITTED' : 'DRAFT',
    reason: reason.trim().slice(0, 400),
    ...(notes?.trim() ? { notes: notes.trim().slice(0, 400) } : {}),
    totalLines: lines.length,
    totalRequestedQty,
    totalApprovedQty: 0,
    approvalChainRoles,
    currentStepIndex: 0,
    currentApproverRole: approvalChainRoles[0],
    createdAt: now,
    updatedAt: now,
  });

  lines.forEach((line, idx) => {
    const lineId = `line_${idx + 1}_${line.item.id}`;
    batch.set(doc(db, 'requests', requestId, 'items', lineId), {
      id: lineId,
      requestId,
      itemId: line.item.id,
      sku: line.item.sku,
      itemName: line.item.name.slice(0, 140),
      unit: line.item.unit.slice(0, 24),
      requestedQty: line.requestedQty,
      approvedQty: 0,
      ...(line.notes?.trim() ? { notes: line.notes.trim().slice(0, 200) } : {}),
      updatedAt: now,
    });
  });

  if (submitImmediately) {
    const aprId = makeId('apr');
    batch.set(doc(db, 'requests', requestId, 'approvals', aprId), {
      id: aprId,
      requestId,
      stepOrder: 0,
      stepLabel: 'Pengajuan Cabang',
      approverRole: actor.roleId,
      decision: 'SUBMITTED',
      actorUid: actor.uid,
      actorName: actor.fullName.slice(0, 120),
      actorEmail: actor.email.slice(0, 160),
      notes: reason.trim().slice(0, 300),
      decidedAt: now,
    });
  }

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'REQUEST',
    action: 'CREATE',
    entityType: 'STOCK_REQUEST',
    entityId: requestId,
    branchId: branch.id,
    summary: `${submitImmediately ? 'Mengajukan' : 'Menyimpan draf'} ${requestNo} (${lines.length} SKU, ${totalRequestedQty} unit)`,
    afterSummary: `status=${submitImmediately ? 'SUBMITTED' : 'DRAFT'}, priority=${priority}`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
    return requestId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `requests/${requestId}`);
  }
}

export async function reviseAndResubmitRequest(params: {
  request: StockRequest;
  department: Department;
  targetWarehouse: Warehouse;
  priority: RequestPriority;
  reason: string;
  notes?: string;
  lineUpdates: Array<{ line: StockRequestItem; requestedQty: number; notes?: string }>;
  submitNow: boolean;
  actor: UserProfile;
}): Promise<void> {
  const {
    request,
    department,
    targetWarehouse,
    priority,
    reason,
    notes,
    lineUpdates,
    submitNow,
    actor,
  } = params;

  if (!['DRAFT', 'REVISION_REQUIRED'].includes(request.status)) {
    throw new Error('Hanya pengajuan berstatus Draf atau Perlu Revisi yang dapat diubah.');
  }
  if (reason.trim().length < 2) {
    throw new Error('Alasan pengajuan wajib diisi.');
  }
  for (const entry of lineUpdates) {
    if (!Number.isFinite(entry.requestedQty) || entry.requestedQty < 1) {
      throw new Error(`Kuantitas ${entry.line.sku} minimal 1 unit.`);
    }
  }

  const totalRequestedQty = lineUpdates.reduce((s, e) => s + e.requestedQty, 0);
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'requests', request.id), {
    departmentId: department.id,
    departmentName: department.name.slice(0, 100),
    targetWarehouseId: targetWarehouse.id,
    targetWarehouseName: targetWarehouse.name.slice(0, 120),
    priority,
    status: submitNow ? 'SUBMITTED' : request.status,
    reason: reason.trim().slice(0, 400),
    notes: (notes || '').trim().slice(0, 400),
    totalLines: lineUpdates.length,
    totalRequestedQty,
    totalApprovedQty: 0,
    approvalChainRoles: request.approvalChainRoles,
    currentStepIndex: 0,
    currentApproverRole: request.approvalChainRoles[0] || 'branch_supervisor',
    lastDecisionNotes: submitNow
      ? 'Diajukan kembali oleh pemohon setelah revisi'
      : request.lastDecisionNotes || '',
    updatedAt: now,
  });

  for (const entry of lineUpdates) {
    batch.update(doc(db, 'requests', request.id, 'items', entry.line.id), {
      requestedQty: entry.requestedQty,
      approvedQty: 0,
      notes: (entry.notes || '').trim().slice(0, 200),
      updatedAt: now,
    });
  }

  if (submitNow) {
    const aprId = makeId('apr');
    batch.set(doc(db, 'requests', request.id, 'approvals', aprId), {
      id: aprId,
      requestId: request.id,
      stepOrder: 0,
      stepLabel:
        request.status === 'REVISION_REQUIRED'
          ? 'Pengajuan Ulang Pasca Revisi'
          : 'Pengajuan Cabang',
      approverRole: actor.roleId,
      decision: 'SUBMITTED',
      actorUid: actor.uid,
      actorName: actor.fullName.slice(0, 120),
      actorEmail: actor.email.slice(0, 160),
      notes: reason.trim().slice(0, 300),
      decidedAt: now,
    });
  }

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'REQUEST',
    action: 'UPDATE',
    entityType: 'STOCK_REQUEST',
    entityId: request.id,
    branchId: request.branchId,
    summary: `${submitNow ? 'Mengajukan ulang' : 'Memperbarui draf'} ${request.requestNo}`,
    beforeSummary: `status=${request.status}`,
    afterSummary: `status=${submitNow ? 'SUBMITTED' : request.status}, qty=${totalRequestedQty}`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `requests/${request.id}`);
  }
}

export async function cancelStockRequest(
  request: StockRequest,
  notes: string,
  actor: UserProfile
): Promise<void> {
  if (['REJECTED', 'CANCELLED', 'COMPLETED'].includes(request.status)) {
    throw new Error('Pengajuan sudah berada pada status akhir.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();
  const cleanNotes = (notes || 'Dibatalkan oleh pemohon').trim().slice(0, 300);

  batch.update(doc(db, 'requests', request.id), {
    status: 'CANCELLED',
    currentApproverRole: 'NONE',
    lastDecisionNotes: cleanNotes,
    updatedAt: now,
  });

  const aprId = makeId('apr');
  batch.set(doc(db, 'requests', request.id, 'approvals', aprId), {
    id: aprId,
    requestId: request.id,
    stepOrder: request.currentStepIndex + 1,
    stepLabel: 'Pembatalan Pengajuan',
    approverRole: actor.roleId,
    decision: 'CANCELLED',
    actorUid: actor.uid,
    actorName: actor.fullName.slice(0, 120),
    actorEmail: actor.email.slice(0, 160),
    notes: cleanNotes,
    decidedAt: now,
  });

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'REQUEST',
    action: 'UPDATE',
    entityType: 'STOCK_REQUEST',
    entityId: request.id,
    branchId: request.branchId,
    summary: `Membatalkan pengajuan ${request.requestNo}`,
    beforeSummary: `status=${request.status}`,
    afterSummary: 'status=CANCELLED',
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `requests/${request.id}`);
  }
}

export async function processApprovalDecision(params: {
  request: StockRequest;
  lines: StockRequestItem[];
  decision: 'APPROVE' | 'PARTIAL_APPROVE' | 'REVISION_REQUIRED' | 'REJECT';
  approvedQtyByLine: Record<string, number>;
  notes: string;
  workflowSteps: ApprovalWorkflowStep[];
  actor: UserProfile;
}): Promise<void> {
  const {
    request,
    lines,
    decision,
    approvedQtyByLine,
    notes,
    workflowSteps,
    actor,
  } = params;

  if (['REVISION_REQUIRED', 'REJECT'].includes(decision) && notes.trim().length < 3) {
    throw new Error('Catatan alasan wajib diisi minimal 3 karakter untuk revisi atau penolakan.');
  }

  const reqRef = doc(db, 'requests', request.id);
  const stepsList = workflowSteps.length > 0 ? workflowSteps : DEFAULT_APPROVAL_STEPS;

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('Dokumen pengajuan tidak ditemukan.');
      }
      const current = reqSnap.data() as StockRequest;
      if (!['SUBMITTED', 'UNDER_REVIEW'].includes(current.status)) {
        throw new Error('Pengajuan tidak lagi berada dalam antrean persetujuan.');
      }

      const now = serverTimestamp();
      const stepIdx = current.currentStepIndex;
      const stepRole = current.approvalChainRoles[stepIdx] || current.currentApproverRole;
      const matchedStep = stepsList.find((s) => s.roleId === stepRole);
      const stepLabel = matchedStep?.label || ROLE_LABELS[stepRole as RoleId] || stepRole;
      const cleanNotes =
        notes.trim().slice(0, 300) ||
        (decision === 'APPROVE'
          ? 'Disetujui sesuai kebutuhan operasional'
          : 'Disetujui sebagian sesuai alokasi stok');

      const aprId = makeId('apr');
      const aprRef = doc(db, 'requests', request.id, 'approvals', aprId);
      const audId = makeId('aud');
      const audRef = doc(db, 'audit_logs', audId);

      if (decision === 'REVISION_REQUIRED' || decision === 'REJECT') {
        const nextStatus = decision === 'REJECT' ? 'REJECTED' : 'REVISION_REQUIRED';
        tx.update(reqRef, {
          status: nextStatus,
          totalApprovedQty: 0,
          currentStepIndex: 0,
          currentApproverRole:
            decision === 'REJECT'
              ? 'NONE'
              : current.approvalChainRoles[0] || 'branch_supervisor',
          lastDecisionNotes: cleanNotes,
          updatedAt: now,
        });

        tx.set(aprRef, {
          id: aprId,
          requestId: request.id,
          stepOrder: stepIdx + 1,
          stepLabel,
          approverRole: stepRole,
          decision: nextStatus,
          actorUid: actor.uid,
          actorName: actor.fullName.slice(0, 120),
          actorEmail: actor.email.slice(0, 160),
          notes: cleanNotes,
          decidedAt: now,
        });

        tx.set(audRef, {
          id: audId,
          module: 'APPROVAL',
          action: 'UPDATE',
          entityType: 'STOCK_REQUEST',
          entityId: request.id,
          branchId: current.branchId,
          summary: `${decision === 'REJECT' ? 'Menolak' : 'Meminta revisi'} ${current.requestNo} di tahap ${stepLabel}`,
          beforeSummary: `status=${current.status}, step=${stepIdx + 1}`,
          afterSummary: `status=${nextStatus}`,
          actorUid: actor.uid,
          actorEmail: actor.email.slice(0, 160),
          createdAt: now,
        });
        return;
      }

      // APPROVE or PARTIAL_APPROVE
      const finalQtys: Array<{ line: StockRequestItem; qty: number }> = [];
      for (const line of lines) {
        let q =
          decision === 'APPROVE'
            ? approvedQtyByLine[line.id] ??
              (line.approvedQty > 0 ? line.approvedQty : line.requestedQty)
            : approvedQtyByLine[line.id] ?? line.requestedQty;
        if (!Number.isFinite(q) || q < 0 || q > line.requestedQty) {
          throw new Error(
            `Kuantitas disetujui untuk ${line.sku} harus antara 0 dan ${line.requestedQty}.`
          );
        }
        q = Math.floor(q);
        finalQtys.push({ line, qty: q });
      }

      const totalApproved = finalQtys.reduce((s, entry) => s + entry.qty, 0);
      if (totalApproved <= 0) {
        throw new Error(
          'Total kuantitas yang disetujui harus lebih dari 0. Gunakan aksi Tolak jika seluruh permintaan ditolak.'
        );
      }

      const isPartial = finalQtys.some((entry) => entry.qty < entry.line.requestedQty);
      for (const { line, qty } of finalQtys) {
        tx.update(doc(db, 'requests', request.id, 'items', line.id), {
          approvedQty: qty,
          updatedAt: now,
        });
      }

      const nextIdx = stepIdx + 1;
      const isFinalStep = nextIdx >= current.approvalChainRoles.length;
      const nextStatus = isFinalStep
        ? isPartial
          ? 'PARTIALLY_APPROVED'
          : 'APPROVED'
        : 'UNDER_REVIEW';
      const nextRole = isFinalStep ? 'NONE' : current.approvalChainRoles[nextIdx];

      tx.update(reqRef, {
        status: nextStatus,
        totalApprovedQty: totalApproved,
        currentStepIndex: isFinalStep ? stepIdx : nextIdx,
        currentApproverRole: nextRole,
        lastDecisionNotes: cleanNotes,
        updatedAt: now,
      });

      tx.set(aprRef, {
        id: aprId,
        requestId: request.id,
        stepOrder: stepIdx + 1,
        stepLabel,
        approverRole: stepRole,
        decision: isPartial ? 'PARTIALLY_APPROVED' : 'APPROVED',
        actorUid: actor.uid,
        actorName: actor.fullName.slice(0, 120),
        actorEmail: actor.email.slice(0, 160),
        notes: cleanNotes,
        decidedAt: now,
      });

      tx.set(audRef, {
        id: audId,
        module: 'APPROVAL',
        action: 'UPDATE',
        entityType: 'STOCK_REQUEST',
        entityId: request.id,
        branchId: current.branchId,
        summary: `Menyetujui${isPartial ? ' sebagian' : ''} ${current.requestNo} (${totalApproved}/${current.totalRequestedQty} unit) pada tahap ${stepLabel}`,
        beforeSummary: `status=${current.status}, step=${stepIdx + 1}`,
        afterSummary: `status=${nextStatus}, nextRole=${nextRole}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `requests/${request.id}`);
  }
}

// ==========================================
// PHASE 4: DISTRIBUTION, SHIPMENT & RECEIVING
// ==========================================

export function subscribeDistributionItems(
  doId: string,
  onData: (rows: DistributionItem[]) => void
): () => void {
  const q = query(
    collection(db, 'distribution_orders', doId, 'items'),
    where('doId', '==', doId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as DistributionItem));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `distribution_orders/${doId}/items`);
    }
  );
}

export function subscribeShipmentEvents(
  shipmentId: string,
  onData: (rows: ShipmentEvent[]) => void
): () => void {
  const q = query(
    collection(db, 'shipments', shipmentId, 'events'),
    where('shipmentId', '==', shipmentId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => d.data() as ShipmentEvent);
      rows.sort((a, b) => toTimestampMs(a.eventAt) - toTimestampMs(b.eventAt));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `shipments/${shipmentId}/events`);
    }
  );
}

export function subscribeGoodsReceiptItems(
  receiptId: string,
  onData: (rows: GoodsReceiptItem[]) => void
): () => void {
  const q = query(
    collection(db, 'goods_receipts', receiptId, 'items'),
    where('receiptId', '==', receiptId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as GoodsReceiptItem));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `goods_receipts/${receiptId}/items`);
    }
  );
}

export async function createDistributionOrder(params: {
  fromWarehouse: Warehouse;
  toWarehouse: Warehouse;
  request?: StockRequest | null;
  lines: Array<{
    item: ItemMaster;
    allocatedQty: number;
    locationCode?: string;
  }>;
  notes?: string;
  actor: UserProfile;
}): Promise<string> {
  const { fromWarehouse, toWarehouse, request, lines, notes, actor } = params;

  if (fromWarehouse.id === toWarehouse.id) {
    throw new Error('Gudang pengirim dan gudang tujuan harus berbeda.');
  }
  if (lines.length === 0) {
    throw new Error('Minimal 1 SKU harus dialokasikan ke Distribution Order.');
  }
  for (const line of lines) {
    if (!Number.isFinite(line.allocatedQty) || line.allocatedQty < 1) {
      throw new Error(`Kuantitas alokasi ${line.item.sku} minimal 1 unit.`);
    }
  }

  const doId = makeId('do');
  const suffix = Date.now().toString().slice(-5);
  const year = new Date().getFullYear();
  const doNo = `DO-${year}-${suffix}`;
  const suratJalanNo = `SJ-${year}-${suffix}`;
  const totalQty = lines.reduce((sum, l) => sum + Math.floor(l.allocatedQty), 0);

  try {
    await runTransaction(db, async (tx) => {
      const reqRef = request ? doc(db, 'requests', request.id) : null;
      const reqSnap = reqRef ? await tx.get(reqRef) : null;

      const balReads: Array<{
        line: { item: ItemMaster; allocatedQty: number; locationCode?: string };
        balRef: ReturnType<typeof doc>;
        current: InventoryBalance;
      }> = [];

      for (const line of lines) {
        const balId = `bal_${fromWarehouse.id}_${line.item.id}`;
        const balRef = doc(db, 'inventory_balances', balId);
        const balSnap = await tx.get(balRef);
        if (!balSnap.exists()) {
          throw new Error(`Stok ${line.item.sku} tidak ditemukan di ${fromWarehouse.name}.`);
        }
        const current = balSnap.data() as InventoryBalance;
        const available = current.qtyOnHand - current.qtyReserved;
        const alloc = Math.floor(line.allocatedQty);
        if (alloc > available) {
          throw new Error(
            `Stok bebas ${line.item.sku} di ${fromWarehouse.name} hanya ${available} ${line.item.unit} (diminta ${alloc}).`
          );
        }
        balReads.push({
          line: { ...line, allocatedQty: alloc },
          balRef,
          current,
        });
      }

      const now = serverTimestamp();

      for (const { line, balRef, current } of balReads) {
        tx.update(balRef, {
          qtyReserved: current.qtyReserved + line.allocatedQty,
          updatedAt: now,
        });

        const txId = makeId('tx');
        tx.set(doc(db, 'inventory_transactions', txId), {
          id: txId,
          txType: 'RESERVATION',
          warehouseId: fromWarehouse.id,
          branchId: fromWarehouse.branchId,
          itemId: line.item.id,
          sku: line.item.sku,
          qtyDelta: 0,
          balanceBefore: current.qtyOnHand,
          balanceAfter: current.qtyOnHand,
          referenceNo: doNo,
          reason: `Reservasi DO ${doNo} (${line.allocatedQty} ${line.item.unit}) menuju ${toWarehouse.name}`,
          actorUid: actor.uid,
          actorEmail: actor.email.slice(0, 160),
          createdAt: now,
        });
      }

      tx.set(doc(db, 'distribution_orders', doId), {
        id: doId,
        doNo,
        ...(request ? { requestId: request.id, requestNo: request.requestNo } : {}),
        fromWarehouseId: fromWarehouse.id,
        fromWarehouseName: fromWarehouse.name.slice(0, 120),
        fromBranchId: fromWarehouse.branchId,
        toWarehouseId: toWarehouse.id,
        toWarehouseName: toWarehouse.name.slice(0, 120),
        toBranchId: toWarehouse.branchId,
        toBranchName: toWarehouse.branchName.slice(0, 120),
        suratJalanNo,
        status: 'ISSUED',
        totalLines: balReads.length,
        totalQty,
        ...(notes?.trim() ? { notes: notes.trim().slice(0, 300) } : {}),
        issuedByUid: actor.uid,
        issuedByEmail: actor.email.slice(0, 160),
        createdAt: now,
        updatedAt: now,
      });

      balReads.forEach(({ line, current }, idx) => {
        const lineId = `doitm_${idx + 1}_${line.item.id}`;
        tx.set(doc(db, 'distribution_orders', doId, 'items', lineId), {
          id: lineId,
          doId,
          itemId: line.item.id,
          sku: line.item.sku,
          itemName: line.item.name.slice(0, 140),
          unit: line.item.unit.slice(0, 24),
          locationCode: (line.locationCode || current.locationCode || line.item.defaultStorageZone || 'ZONE-A').slice(0, 40),
          allocatedQty: line.allocatedQty,
          pickedQty: 0,
          packedQty: 0,
          updatedAt: now,
        });
      });

      if (reqRef && reqSnap?.exists()) {
        const reqData = reqSnap.data() as StockRequest;
        if (['APPROVED', 'PARTIALLY_APPROVED'].includes(reqData.status)) {
          tx.update(reqRef, {
            status: 'PROCESSING',
            updatedAt: now,
          });
        }
      }

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'DISTRIBUTION',
        action: 'CREATE',
        entityType: 'DISTRIBUTION_ORDER',
        entityId: doId,
        branchId: fromWarehouse.branchId,
        summary: `Menerbitkan ${doNo} (${suratJalanNo}) ke ${toWarehouse.name} (${totalQty} unit)`,
        afterSummary: `status=ISSUED, lines=${balReads.length}${request ? `, req=${request.requestNo}` : ''}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return doId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `distribution_orders/${doId}`);
  }
}

export async function startDistributionPicking(
  doOrder: DistributionOrder,
  actor: UserProfile
): Promise<void> {
  if (doOrder.status !== 'ISSUED') {
    throw new Error('Hanya DO berstatus Issued yang dapat dimulai proses picking-nya.');
  }
  try {
    const now = serverTimestamp();
    const batch = writeBatch(db);
    batch.update(doc(db, 'distribution_orders', doOrder.id), {
      status: 'PICKING',
      pickedByEmail: actor.email.slice(0, 160),
      updatedAt: now,
    });
    const audId = makeId('aud');
    batch.set(doc(db, 'audit_logs', audId), {
      id: audId,
      module: 'WAREHOUSE',
      action: 'UPDATE',
      entityType: 'DISTRIBUTION_ORDER',
      entityId: doOrder.id,
      branchId: doOrder.fromBranchId,
      summary: `Memulai picking bin gudang untuk ${doOrder.doNo}`,
      beforeSummary: `status=${doOrder.status}`,
      afterSummary: 'status=PICKING',
      actorUid: actor.uid,
      actorEmail: actor.email.slice(0, 160),
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `distribution_orders/${doOrder.id}`);
  }
}

export async function completePackingOrder(params: {
  doOrder: DistributionOrder;
  lineUpdates: Array<{ line: DistributionItem; locationCode: string; pickedQty: number; packedQty: number }>;
  actor: UserProfile;
}): Promise<string> {
  const { doOrder, lineUpdates, actor } = params;
  if (!['ISSUED', 'PICKING'].includes(doOrder.status)) {
    throw new Error('DO sudah di-packing atau dikirim.');
  }
  if (lineUpdates.length === 0) {
    throw new Error('Tidak ada baris barang pada DO ini.');
  }
  for (const entry of lineUpdates) {
    if (
      !Number.isFinite(entry.pickedQty) ||
      !Number.isFinite(entry.packedQty) ||
      entry.pickedQty < 0 ||
      entry.pickedQty > entry.line.allocatedQty ||
      entry.packedQty < 0 ||
      entry.packedQty > entry.pickedQty
    ) {
      throw new Error(
        `Kuantitas picking/packing ${entry.line.sku} tidak valid (maks alokasi ${entry.line.allocatedQty}).`
      );
    }
  }

  const packingListNo = `PACK-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const doRef = doc(db, 'distribution_orders', doOrder.id);

  try {
    await runTransaction(db, async (tx) => {
      const doSnap = await tx.get(doRef);
      if (!doSnap.exists()) {
        throw new Error('Dokumen DO tidak ditemukan.');
      }
      const reqRef = doOrder.requestId ? doc(db, 'requests', doOrder.requestId) : null;
      const reqSnap = reqRef ? await tx.get(reqRef) : null;

      const now = serverTimestamp();

      for (const entry of lineUpdates) {
        tx.update(doc(db, 'distribution_orders', doOrder.id, 'items', entry.line.id), {
          locationCode: entry.locationCode.trim().toUpperCase().slice(0, 40) || entry.line.locationCode,
          pickedQty: Math.floor(entry.pickedQty),
          packedQty: Math.floor(entry.packedQty),
          updatedAt: now,
        });
      }

      tx.update(doRef, {
        status: 'PACKED',
        packingListNo,
        pickedByEmail: doOrder.pickedByEmail || actor.email.slice(0, 160),
        packedByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });

      if (reqRef && reqSnap?.exists()) {
        const reqStatus = (reqSnap.data() as StockRequest).status;
        if (['APPROVED', 'PARTIALLY_APPROVED', 'PROCESSING'].includes(reqStatus)) {
          tx.update(reqRef, {
            status: 'READY_TO_SHIP',
            updatedAt: now,
          });
        }
      }

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'WAREHOUSE',
        action: 'UPDATE',
        entityType: 'DISTRIBUTION_ORDER',
        entityId: doOrder.id,
        branchId: doOrder.fromBranchId,
        summary: `Menyelesaikan Picking & Packing ${doOrder.doNo} (${packingListNo})`,
        beforeSummary: `status=${doOrder.status}`,
        afterSummary: `status=PACKED, packingListNo=${packingListNo}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return packingListNo;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `distribution_orders/${doOrder.id}`);
  }
}

export async function cancelDistributionOrder(
  doOrder: DistributionOrder,
  reason: string,
  actor: UserProfile
): Promise<void> {
  if (!['ISSUED', 'PICKING', 'PACKED'].includes(doOrder.status)) {
    throw new Error('Hanya DO yang belum dikirim yang dapat dibatalkan.');
  }

  const linesSnap = await getDocs(
    query(
      collection(db, 'distribution_orders', doOrder.id, 'items'),
      where('doId', '==', doOrder.id)
    )
  );
  const lines = linesSnap.docs.map((d) => d.data() as DistributionItem);
  const doRef = doc(db, 'distribution_orders', doOrder.id);

  try {
    await runTransaction(db, async (tx) => {
      const doSnap = await tx.get(doRef);
      if (!doSnap.exists()) throw new Error('DO tidak ditemukan.');

      const balReads: Array<{
        line: DistributionItem;
        balRef: ReturnType<typeof doc>;
        current: InventoryBalance;
      }> = [];

      for (const line of lines) {
        const balRef = doc(db, 'inventory_balances', `bal_${doOrder.fromWarehouseId}_${line.itemId}`);
        const balSnap = await tx.get(balRef);
        if (balSnap.exists()) {
          balReads.push({ line, balRef, current: balSnap.data() as InventoryBalance });
        }
      }

      const now = serverTimestamp();
      for (const { line, balRef, current } of balReads) {
        const nextReserved = Math.max(0, current.qtyReserved - line.allocatedQty);
        tx.update(balRef, {
          qtyReserved: nextReserved,
          updatedAt: now,
        });

        const txId = makeId('tx');
        tx.set(doc(db, 'inventory_transactions', txId), {
          id: txId,
          txType: 'RELEASE_RESERVATION',
          warehouseId: doOrder.fromWarehouseId,
          branchId: doOrder.fromBranchId,
          itemId: line.itemId,
          sku: line.sku,
          qtyDelta: 0,
          balanceBefore: current.qtyOnHand,
          balanceAfter: current.qtyOnHand,
          referenceNo: doOrder.doNo,
          reason: `Pembatalan DO ${doOrder.doNo}: ${reason.trim().slice(0, 150) || 'Dibatalkan operator'}`,
          actorUid: actor.uid,
          actorEmail: actor.email.slice(0, 160),
          createdAt: now,
        });
      }

      tx.update(doRef, {
        status: 'CANCELLED',
        notes: (reason || 'DO dibatalkan dan reservasi stok dilepaskan').trim().slice(0, 300),
        updatedAt: now,
      });

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'DISTRIBUTION',
        action: 'UPDATE',
        entityType: 'DISTRIBUTION_ORDER',
        entityId: doOrder.id,
        branchId: doOrder.fromBranchId,
        summary: `Membatalkan ${doOrder.doNo} dan melepaskan reservasi stok`,
        beforeSummary: `status=${doOrder.status}`,
        afterSummary: 'status=CANCELLED',
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `distribution_orders/${doOrder.id}`);
  }
}

export async function dispatchShipment(params: {
  doOrder: DistributionOrder;
  carrierName: string;
  trackingNo: string;
  driverName?: string;
  vehiclePlate?: string;
  estimatedArrival?: string;
  actor: UserProfile;
}): Promise<string> {
  const { doOrder, carrierName, trackingNo, driverName, vehiclePlate, estimatedArrival, actor } = params;

  if (!['ISSUED', 'PICKING', 'PACKED'].includes(doOrder.status)) {
    throw new Error('DO ini sudah dikirim atau dibatalkan.');
  }
  if (carrierName.trim().length < 2 || trackingNo.trim().length < 2) {
    throw new Error('Nama ekspedisi dan nomor resi pengiriman wajib diisi.');
  }

  const linesSnap = await getDocs(
    query(
      collection(db, 'distribution_orders', doOrder.id, 'items'),
      where('doId', '==', doOrder.id)
    )
  );
  const lines = linesSnap.docs.map((d) => d.data() as DistributionItem);
  if (lines.length === 0) {
    throw new Error('DO tidak memiliki daftar barang untuk diberangkatkan.');
  }

  const shipmentId = makeId('shp');
  const shipmentNo = `SHP-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const doRef = doc(db, 'distribution_orders', doOrder.id);

  try {
    await runTransaction(db, async (tx) => {
      const doSnap = await tx.get(doRef);
      if (!doSnap.exists()) throw new Error('Dokumen DO tidak ditemukan.');
      const currentDo = doSnap.data() as DistributionOrder;
      if (!['ISSUED', 'PICKING', 'PACKED'].includes(currentDo.status)) {
        throw new Error('DO sudah diberangkatkan oleh operator lain.');
      }

      const reqRef = currentDo.requestId ? doc(db, 'requests', currentDo.requestId) : null;
      const reqSnap = reqRef ? await tx.get(reqRef) : null;

      const balReads: Array<{
        line: DistributionItem;
        balRef: ReturnType<typeof doc>;
        current: InventoryBalance;
      }> = [];

      for (const line of lines) {
        const balRef = doc(db, 'inventory_balances', `bal_${currentDo.fromWarehouseId}_${line.itemId}`);
        const balSnap = await tx.get(balRef);
        if (!balSnap.exists()) {
          throw new Error(`Saldo ${line.sku} di gudang pengirim tidak ditemukan.`);
        }
        const bal = balSnap.data() as InventoryBalance;
        if (bal.qtyOnHand < line.allocatedQty || bal.qtyReserved < line.allocatedQty) {
          throw new Error(
            `Saldo / reservasi ${line.sku} tidak mencukupi untuk dispatch (onHand=${bal.qtyOnHand}, reserved=${bal.qtyReserved}, qty=${line.allocatedQty}).`
          );
        }
        balReads.push({ line, balRef, current: bal });
      }

      const now = serverTimestamp();

      for (const { line, balRef, current } of balReads) {
        const nextOnHand = current.qtyOnHand - line.allocatedQty;
        const nextReserved = current.qtyReserved - line.allocatedQty;
        tx.update(balRef, {
          qtyOnHand: nextOnHand,
          qtyReserved: nextReserved,
          updatedAt: now,
        });

        const txId = makeId('tx');
        tx.set(doc(db, 'inventory_transactions', txId), {
          id: txId,
          txType: 'TRANSFER_OUT',
          warehouseId: currentDo.fromWarehouseId,
          branchId: currentDo.fromBranchId,
          itemId: line.itemId,
          sku: line.sku,
          qtyDelta: -line.allocatedQty,
          balanceBefore: current.qtyOnHand,
          balanceAfter: nextOnHand,
          referenceNo: shipmentNo,
          reason: `Dispatch ${shipmentNo} (DO ${currentDo.doNo} / Resi ${trackingNo.trim()}) menuju ${currentDo.toWarehouseName}`,
          actorUid: actor.uid,
          actorEmail: actor.email.slice(0, 160),
          createdAt: now,
        });
      }

      tx.update(doRef, {
        status: 'SHIPPED',
        updatedAt: now,
      });

      if (reqRef && reqSnap?.exists()) {
        const reqStatus = (reqSnap.data() as StockRequest).status;
        if (['APPROVED', 'PARTIALLY_APPROVED', 'PROCESSING', 'READY_TO_SHIP'].includes(reqStatus)) {
          tx.update(reqRef, {
            status: 'SHIPPED',
            updatedAt: now,
          });
        }
      }

      tx.set(doc(db, 'shipments', shipmentId), {
        id: shipmentId,
        shipmentNo,
        doId: currentDo.id,
        doNo: currentDo.doNo,
        ...(currentDo.requestId ? { requestId: currentDo.requestId } : {}),
        suratJalanNo: currentDo.suratJalanNo,
        fromWarehouseId: currentDo.fromWarehouseId,
        fromWarehouseName: currentDo.fromWarehouseName,
        fromBranchId: currentDo.fromBranchId,
        toWarehouseId: currentDo.toWarehouseId,
        toWarehouseName: currentDo.toWarehouseName,
        toBranchId: currentDo.toBranchId,
        toBranchName: currentDo.toBranchName,
        carrierName: carrierName.trim().slice(0, 100),
        trackingNo: trackingNo.trim().toUpperCase().slice(0, 64),
        ...(driverName?.trim() ? { driverName: driverName.trim().slice(0, 100) } : {}),
        ...(vehiclePlate?.trim() ? { vehiclePlate: vehiclePlate.trim().toUpperCase().slice(0, 24) } : {}),
        ...(estimatedArrival?.trim() ? { estimatedArrival: estimatedArrival.trim().slice(0, 40) } : {}),
        status: 'DISPATCHED',
        totalQty: currentDo.totalQty,
        dispatchedByUid: actor.uid,
        dispatchedByEmail: actor.email.slice(0, 160),
        createdAt: now,
        updatedAt: now,
      });

      const evtId = makeId('evt');
      tx.set(doc(db, 'shipments', shipmentId, 'events', evtId), {
        id: evtId,
        shipmentId,
        eventType: 'DISPATCHED',
        location: currentDo.fromWarehouseName.slice(0, 120),
        description: `Armada diberangkatkan via ${carrierName.trim()} (Resi: ${trackingNo.trim().toUpperCase()})`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        eventAt: now,
      });

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'SHIPMENT',
        action: 'STOCK_TX',
        entityType: 'SHIPMENT',
        entityId: shipmentId,
        branchId: currentDo.fromBranchId,
        summary: `Dispatch ${shipmentNo} (${currentDo.doNo}) ke ${currentDo.toWarehouseName} via ${carrierName.trim()}`,
        afterSummary: `status=DISPATCHED, resi=${trackingNo.trim().toUpperCase()}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return shipmentId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `shipments/${shipmentId}`);
  }
}

export async function addShipmentTrackingEvent(params: {
  shipment: Shipment;
  eventType: 'IN_TRANSIT' | 'ARRIVED' | 'ISSUE_REPORTED';
  location: string;
  description: string;
  actor: UserProfile;
}): Promise<void> {
  const { shipment, eventType, location, description, actor } = params;
  if (shipment.status === 'DELIVERED') {
    throw new Error('Pengiriman sudah selesai diterima.');
  }
  if (location.trim().length < 2 || description.trim().length < 2) {
    throw new Error('Lokasi dan deskripsi checkpoint wajib diisi.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'shipments', shipment.id), {
    status: eventType,
    updatedAt: now,
  });

  const evtId = makeId('evt');
  batch.set(doc(db, 'shipments', shipment.id, 'events', evtId), {
    id: evtId,
    shipmentId: shipment.id,
    eventType,
    location: location.trim().slice(0, 120),
    description: description.trim().slice(0, 240),
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    eventAt: now,
  });

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'SHIPMENT',
    action: 'UPDATE',
    entityType: 'SHIPMENT',
    entityId: shipment.id,
    branchId: shipment.toBranchId,
    summary: `Update tracking ${shipment.shipmentNo} -> ${eventType} (${location.trim()})`,
    beforeSummary: `status=${shipment.status}`,
    afterSummary: `status=${eventType}`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shipments/${shipment.id}`);
  }
}

export async function confirmBranchGoodsReceiving(params: {
  shipment: Shipment;
  toWarehouse: Warehouse;
  itemsById: Map<string, ItemMaster>;
  lines: Array<{
    line: DistributionItem;
    receivedQty: number;
    damagedQty: number;
    conditionNotes?: string;
  }>;
  discrepancyNotes?: string;
  actor: UserProfile;
}): Promise<string> {
  const { shipment, toWarehouse, itemsById, lines, discrepancyNotes, actor } = params;

  if (shipment.status === 'DELIVERED') {
    throw new Error('Pengiriman ini sudah dikonfirmasi penerimaannya.');
  }
  if (lines.length === 0) {
    throw new Error('Daftar barang pada pengiriman tidak ditemukan.');
  }

  for (const entry of lines) {
    if (
      !Number.isFinite(entry.receivedQty) ||
      !Number.isFinite(entry.damagedQty) ||
      entry.receivedQty < 0 ||
      entry.damagedQty < 0 ||
      entry.receivedQty + entry.damagedQty > entry.line.allocatedQty
    ) {
      throw new Error(
        `Jumlah diterima + rusak untuk ${entry.line.sku} harus antara 0 dan ${entry.line.allocatedQty}.`
      );
    }
  }

  const totalExpectedQty = lines.reduce((s, e) => s + e.line.allocatedQty, 0);
  const totalReceivedQty = lines.reduce((s, e) => s + Math.floor(e.receivedQty), 0);
  const totalDamagedQty = lines.reduce((s, e) => s + Math.floor(e.damagedQty), 0);
  const hasDiscrepancy = totalReceivedQty < totalExpectedQty || totalDamagedQty > 0;

  if (hasDiscrepancy && !discrepancyNotes?.trim()) {
    throw new Error(
      'Catatan Discrepancy Report wajib diisi ketika jumlah diterima kurang atau terdapat barang rusak.'
    );
  }

  const receiptId = makeId('gr');
  const receiptNo = `GR-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const shpRef = doc(db, 'shipments', shipment.id);
  const doRef = doc(db, 'distribution_orders', shipment.doId);

  try {
    await runTransaction(db, async (tx) => {
      const shpSnap = await tx.get(shpRef);
      if (!shpSnap.exists()) throw new Error('Data pengiriman tidak ditemukan.');
      const currentShp = shpSnap.data() as Shipment;
      if (currentShp.status === 'DELIVERED') {
        throw new Error('Pengiriman ini sudah diselesaikan sebelumnya.');
      }

      const doSnap = await tx.get(doRef);
      const reqRef = currentShp.requestId ? doc(db, 'requests', currentShp.requestId) : null;
      const reqSnap = reqRef ? await tx.get(reqRef) : null;

      const destReads: Array<{
        entry: { line: DistributionItem; receivedQty: number; damagedQty: number; conditionNotes?: string };
        destRef: ReturnType<typeof doc>;
        destSnapExists: boolean;
        destCurrent: InventoryBalance | null;
      }> = [];

      for (const entry of lines) {
        const destRef = doc(db, 'inventory_balances', `bal_${toWarehouse.id}_${entry.line.itemId}`);
        const destSnap = await tx.get(destRef);
        destReads.push({
          entry: {
            ...entry,
            receivedQty: Math.floor(entry.receivedQty),
            damagedQty: Math.floor(entry.damagedQty),
          },
          destRef,
          destSnapExists: destSnap.exists(),
          destCurrent: destSnap.exists() ? (destSnap.data() as InventoryBalance) : null,
        });
      }

      const now = serverTimestamp();

      for (const { entry, destRef, destSnapExists, destCurrent } of destReads) {
        const masterItem = itemsById.get(entry.line.itemId);
        if (entry.receivedQty > 0 || entry.damagedQty > 0) {
          if (destSnapExists && destCurrent) {
            const nextOnHand = destCurrent.qtyOnHand + entry.receivedQty;
            const nextDamaged = destCurrent.qtyDamaged + entry.damagedQty;
            tx.update(destRef, {
              qtyOnHand: nextOnHand,
              qtyDamaged: nextDamaged,
              updatedAt: now,
            });
          } else {
            tx.set(destRef, {
              id: `bal_${toWarehouse.id}_${entry.line.itemId}`,
              warehouseId: toWarehouse.id,
              warehouseName: toWarehouse.name.slice(0, 120),
              branchId: toWarehouse.branchId,
              branchName: toWarehouse.branchName.slice(0, 120),
              regionId: toWarehouse.regionId,
              itemId: entry.line.itemId,
              sku: entry.line.sku,
              itemName: entry.line.itemName.slice(0, 140),
              categoryId: masterItem?.categoryId || 'CAT_NET',
              unitPrice: masterItem?.unitPrice || 0,
              qtyOnHand: entry.receivedQty,
              qtyReserved: 0,
              qtyDamaged: entry.damagedQty,
              minStock: masterItem?.minStock || 5,
              locationCode: masterItem?.defaultStorageZone || 'ZONE-A',
              updatedAt: now,
            });
          }

          if (entry.receivedQty > 0) {
            const prevOnHand = destCurrent ? destCurrent.qtyOnHand : 0;
            const txId = makeId('tx');
            tx.set(doc(db, 'inventory_transactions', txId), {
              id: txId,
              txType: 'TRANSFER_IN',
              warehouseId: toWarehouse.id,
              branchId: toWarehouse.branchId,
              itemId: entry.line.itemId,
              sku: entry.line.sku,
              qtyDelta: entry.receivedQty,
              balanceBefore: prevOnHand,
              balanceAfter: prevOnHand + entry.receivedQty,
              referenceNo: receiptNo,
              reason: `Penerimaan cabang ${receiptNo} dari ${currentShp.fromWarehouseName} (SJ: ${currentShp.suratJalanNo})`,
              actorUid: actor.uid,
              actorEmail: actor.email.slice(0, 160),
              createdAt: now,
            });
          }
        }
      }

      tx.update(shpRef, {
        status: 'DELIVERED',
        receivedByEmail: actor.email.slice(0, 160),
        updatedAt: now,
      });

      const evtId = makeId('evt');
      tx.set(doc(db, 'shipments', shipment.id, 'events', evtId), {
        id: evtId,
        shipmentId: shipment.id,
        eventType: 'DELIVERED',
        location: toWarehouse.name.slice(0, 120),
        description: hasDiscrepancy
          ? `Diterima dengan Discrepancy Report (${receiptNo}: ${totalReceivedQty}/${totalExpectedQty} baik, ${totalDamagedQty} rusak)`
          : `Barang diterima lengkap (${totalReceivedQty} unit) melalui ${receiptNo}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        eventAt: now,
      });

      if (doSnap.exists() && (doSnap.data() as DistributionOrder).status === 'SHIPPED') {
        tx.update(doRef, {
          status: 'DELIVERED',
          updatedAt: now,
        });
      }

      if (reqRef && reqSnap?.exists()) {
        const reqStatus = (reqSnap.data() as StockRequest).status;
        if (!['COMPLETED', 'REJECTED', 'CANCELLED'].includes(reqStatus)) {
          tx.update(reqRef, {
            status: 'COMPLETED',
            updatedAt: now,
          });
        }
      }

      tx.set(doc(db, 'goods_receipts', receiptId), {
        id: receiptId,
        receiptNo,
        receiptType: 'BRANCH_DISTRIBUTION',
        doId: currentShp.doId,
        doNo: currentShp.doNo,
        shipmentId: currentShp.id,
        shipmentNo: currentShp.shipmentNo,
        ...(currentShp.requestId ? { requestId: currentShp.requestId } : {}),
        warehouseId: toWarehouse.id,
        warehouseName: toWarehouse.name.slice(0, 120),
        branchId: toWarehouse.branchId,
        sourceRefNo: currentShp.suratJalanNo,
        status: hasDiscrepancy ? 'DISCREPANCY_REPORTED' : 'RECEIVED',
        totalExpectedQty,
        totalReceivedQty,
        totalDamagedQty,
        ...(discrepancyNotes?.trim()
          ? { discrepancyNotes: discrepancyNotes.trim().slice(0, 300) }
          : {}),
        receivedByUid: actor.uid,
        receivedByEmail: actor.email.slice(0, 160),
        createdAt: now,
      });

      destReads.forEach(({ entry }, idx) => {
        const grItmId = `grl_${idx + 1}_${entry.line.itemId}`;
        tx.set(doc(db, 'goods_receipts', receiptId, 'items', grItmId), {
          id: grItmId,
          receiptId,
          itemId: entry.line.itemId,
          sku: entry.line.sku,
          itemName: entry.line.itemName.slice(0, 140),
          unit: entry.line.unit.slice(0, 24),
          expectedQty: entry.line.allocatedQty,
          receivedQty: entry.receivedQty,
          damagedQty: entry.damagedQty,
          ...(entry.conditionNotes?.trim()
            ? { conditionNotes: entry.conditionNotes.trim().slice(0, 200) }
            : {}),
          createdAt: now,
        });
      });

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'RECEIVING',
        action: 'STOCK_TX',
        entityType: 'GOODS_RECEIPT',
        entityId: receiptId,
        branchId: toWarehouse.branchId,
        summary: `Konfirmasi penerimaan ${receiptNo} (${currentShp.shipmentNo}): ${totalReceivedQty}/${totalExpectedQty} unit baik${hasDiscrepancy ? ' [DISCREPANCY]' : ''}`,
        afterSummary: `status=${hasDiscrepancy ? 'DISCREPANCY_REPORTED' : 'RECEIVED'}, damaged=${totalDamagedQty}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return receiptId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `goods_receipts/${receiptId}`);
  }
}

export async function confirmWarehouseInboundReceiving(params: {
  warehouse: Warehouse;
  sourceRefNo: string;
  locationCode: string;
  lines: Array<{
    item: ItemMaster;
    expectedQty: number;
    receivedQty: number;
    damagedQty: number;
    conditionNotes?: string;
  }>;
  discrepancyNotes?: string;
  actor: UserProfile;
}): Promise<string> {
  const { warehouse, sourceRefNo, locationCode, lines, discrepancyNotes, actor } = params;

  if (sourceRefNo.trim().length < 2) {
    throw new Error('Nomor dokumen PO / Referensi kedatangan wajib diisi.');
  }
  if (lines.length === 0) {
    throw new Error('Tambahkan minimal 1 SKU pada dokumen penerimaan dermaga.');
  }

  for (const entry of lines) {
    if (
      !Number.isFinite(entry.expectedQty) ||
      entry.expectedQty < 1 ||
      !Number.isFinite(entry.receivedQty) ||
      !Number.isFinite(entry.damagedQty) ||
      entry.receivedQty < 0 ||
      entry.damagedQty < 0 ||
      entry.receivedQty + entry.damagedQty > entry.expectedQty
    ) {
      throw new Error(
        `Kuantitas terima + rusak untuk ${entry.item.sku} tidak boleh melebihi jumlah surat jalan (${entry.expectedQty}).`
      );
    }
  }

  const totalExpectedQty = lines.reduce((s, e) => s + Math.floor(e.expectedQty), 0);
  const totalReceivedQty = lines.reduce((s, e) => s + Math.floor(e.receivedQty), 0);
  const totalDamagedQty = lines.reduce((s, e) => s + Math.floor(e.damagedQty), 0);
  const hasDiscrepancy = totalReceivedQty < totalExpectedQty || totalDamagedQty > 0;

  if (hasDiscrepancy && !discrepancyNotes?.trim()) {
    throw new Error(
      'Catatan inspeksi/discrepancy wajib diisi jika jumlah diterima berbeda dari PO.'
    );
  }

  const receiptId = makeId('gr');
  const receiptNo = `RCV-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;

  try {
    await runTransaction(db, async (tx) => {
      const reads: Array<{
        entry: {
          item: ItemMaster;
          expectedQty: number;
          receivedQty: number;
          damagedQty: number;
          conditionNotes?: string;
        };
        balRef: ReturnType<typeof doc>;
        exists: boolean;
        current: InventoryBalance | null;
      }> = [];

      for (const entry of lines) {
        const balRef = doc(db, 'inventory_balances', `bal_${warehouse.id}_${entry.item.id}`);
        const snap = await tx.get(balRef);
        reads.push({
          entry: {
            ...entry,
            expectedQty: Math.floor(entry.expectedQty),
            receivedQty: Math.floor(entry.receivedQty),
            damagedQty: Math.floor(entry.damagedQty),
          },
          balRef,
          exists: snap.exists(),
          current: snap.exists() ? (snap.data() as InventoryBalance) : null,
        });
      }

      const now = serverTimestamp();

      for (const { entry, balRef, exists, current } of reads) {
        if (entry.receivedQty > 0 || entry.damagedQty > 0) {
          if (exists && current) {
            tx.update(balRef, {
              qtyOnHand: current.qtyOnHand + entry.receivedQty,
              qtyDamaged: current.qtyDamaged + entry.damagedQty,
              locationCode: locationCode.trim().toUpperCase().slice(0, 40) || current.locationCode || 'ZONE-A',
              updatedAt: now,
            });
          } else {
            tx.set(balRef, {
              id: `bal_${warehouse.id}_${entry.item.id}`,
              warehouseId: warehouse.id,
              warehouseName: warehouse.name.slice(0, 120),
              branchId: warehouse.branchId,
              branchName: warehouse.branchName.slice(0, 120),
              regionId: warehouse.regionId,
              itemId: entry.item.id,
              sku: entry.item.sku,
              itemName: entry.item.name.slice(0, 140),
              categoryId: entry.item.categoryId,
              unitPrice: entry.item.unitPrice,
              qtyOnHand: entry.receivedQty,
              qtyReserved: 0,
              qtyDamaged: entry.damagedQty,
              minStock: entry.item.minStock,
              locationCode: locationCode.trim().toUpperCase().slice(0, 40) || entry.item.defaultStorageZone || 'ZONE-A',
              updatedAt: now,
            });
          }

          if (entry.receivedQty > 0) {
            const prevOnHand = current ? current.qtyOnHand : 0;
            const txId = makeId('tx');
            tx.set(doc(db, 'inventory_transactions', txId), {
              id: txId,
              txType: 'STOCK_IN',
              warehouseId: warehouse.id,
              branchId: warehouse.branchId,
              itemId: entry.item.id,
              sku: entry.item.sku,
              qtyDelta: entry.receivedQty,
              balanceBefore: prevOnHand,
              balanceAfter: prevOnHand + entry.receivedQty,
              referenceNo: receiptNo,
              reason: `Receiving Dock ${receiptNo} (Ref: ${sourceRefNo.trim()}) -> Bin ${locationCode.trim().toUpperCase()}`,
              actorUid: actor.uid,
              actorEmail: actor.email.slice(0, 160),
              createdAt: now,
            });
          }
        }
      }

      tx.set(doc(db, 'goods_receipts', receiptId), {
        id: receiptId,
        receiptNo,
        receiptType: 'WAREHOUSE_INBOUND',
        warehouseId: warehouse.id,
        warehouseName: warehouse.name.slice(0, 120),
        branchId: warehouse.branchId,
        sourceRefNo: sourceRefNo.trim().toUpperCase().slice(0, 64),
        status: hasDiscrepancy ? 'DISCREPANCY_REPORTED' : 'RECEIVED',
        totalExpectedQty,
        totalReceivedQty,
        totalDamagedQty,
        ...(discrepancyNotes?.trim()
          ? { discrepancyNotes: discrepancyNotes.trim().slice(0, 300) }
          : {}),
        receivedByUid: actor.uid,
        receivedByEmail: actor.email.slice(0, 160),
        createdAt: now,
      });

      reads.forEach(({ entry }, idx) => {
        const grItmId = `grl_${idx + 1}_${entry.item.id}`;
        tx.set(doc(db, 'goods_receipts', receiptId, 'items', grItmId), {
          id: grItmId,
          receiptId,
          itemId: entry.item.id,
          sku: entry.item.sku,
          itemName: entry.item.name.slice(0, 140),
          unit: entry.item.unit.slice(0, 24),
          expectedQty: entry.expectedQty,
          receivedQty: entry.receivedQty,
          damagedQty: entry.damagedQty,
          ...(entry.conditionNotes?.trim()
            ? { conditionNotes: entry.conditionNotes.trim().slice(0, 200) }
            : {}),
          createdAt: now,
        });
      });

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'WAREHOUSE',
        action: 'STOCK_TX',
        entityType: 'GOODS_RECEIPT',
        entityId: receiptId,
        branchId: warehouse.branchId,
        summary: `Penerimaan Dermaga ${receiptNo} (${sourceRefNo.trim().toUpperCase()}): ${totalReceivedQty} unit masuk ke ${warehouse.name}`,
        afterSummary: `status=${hasDiscrepancy ? 'DISCREPANCY_REPORTED' : 'RECEIVED'}, bin=${locationCode.trim().toUpperCase()}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return receiptId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `goods_receipts/${receiptId}`);
  }
}

// ==========================================
// PHASE 5: ENTERPRISE ASSET & MAINTENANCE
// ==========================================

export async function registerAsset(params: {
  assetCode?: string;
  name: string;
  category: ItemCategory;
  brand: string;
  model: string;
  serialNumber: string;
  purchaseDate: string;
  purchasePrice: number;
  condition: AssetCondition;
  status: AssetStatus;
  branch: Branch;
  department?: Department | null;
  warehouse?: Warehouse | null;
  locationLabel: string;
  custodianName?: string;
  custodianEmail?: string;
  warrantyUntil?: string;
  warrantyProvider?: string;
  documentRef?: string;
  notes?: string;
  actor: UserProfile;
}): Promise<string> {
  const {
    assetCode,
    name,
    category,
    brand,
    model,
    serialNumber,
    purchaseDate,
    purchasePrice,
    condition,
    status,
    branch,
    department,
    warehouse,
    locationLabel,
    custodianName,
    custodianEmail,
    warrantyUntil,
    warrantyProvider,
    documentRef,
    notes,
    actor,
  } = params;

  if (name.trim().length < 2) {
    throw new Error('Nama aset wajib diisi minimal 2 karakter.');
  }
  if (serialNumber.trim().length < 2) {
    throw new Error('Serial number aset wajib diisi.');
  }
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
    throw new Error('Harga pembelian aset tidak boleh negatif.');
  }
  if (locationLabel.trim().length < 2) {
    throw new Error('Lokasi penempatan aset wajib diisi.');
  }

  const assetId = makeId('ast');
  const code =
    assetCode?.trim().toUpperCase().slice(0, 48) ||
    `AST-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const cleanSerial = serialNumber.trim().toUpperCase().slice(0, 80);
  const qrPayload = `WMS|${code}|${cleanSerial}|${assetId}`.slice(0, 240);

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'assets', assetId), {
    id: assetId,
    assetCode: code,
    name: name.trim().slice(0, 140),
    categoryId: category.id,
    categoryName: category.name.slice(0, 80),
    brand: brand.trim().slice(0, 60) || '-',
    model: model.trim().slice(0, 80) || '-',
    serialNumber: cleanSerial,
    qrPayload,
    purchaseDate: purchaseDate.slice(0, 20),
    purchasePrice,
    condition,
    status,
    branchId: branch.id,
    branchName: branch.name.slice(0, 120),
    regionId: branch.regionId,
    ...(department ? { departmentId: department.id, departmentName: department.name.slice(0, 100) } : {}),
    ...(warehouse ? { warehouseId: warehouse.id } : {}),
    locationLabel: locationLabel.trim().slice(0, 120),
    ...(custodianName?.trim() ? { custodianName: custodianName.trim().slice(0, 120) } : {}),
    ...(custodianEmail?.trim() ? { custodianEmail: custodianEmail.trim().slice(0, 160) } : {}),
    ...(warrantyUntil?.trim() ? { warrantyUntil: warrantyUntil.trim().slice(0, 20) } : {}),
    ...(warrantyProvider?.trim() ? { warrantyProvider: warrantyProvider.trim().slice(0, 100) } : {}),
    ...(documentRef?.trim() ? { documentRef: documentRef.trim().slice(0, 160) } : {}),
    ...(notes?.trim() ? { notes: notes.trim().slice(0, 300) } : {}),
    createdByUid: actor.uid,
    createdByEmail: actor.email.slice(0, 160),
    createdAt: now,
    updatedAt: now,
  });

  if (custodianName?.trim()) {
    const assignId = makeId('bast');
    const handoverNo = `BAST-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    batch.set(doc(db, 'asset_assignments', assignId), {
      id: assignId,
      handoverNo,
      assetId,
      assetCode: code,
      assetName: name.trim().slice(0, 140),
      serialNumber: cleanSerial,
      assignmentType: 'ASSIGN',
      fromBranchId: branch.id,
      fromBranchName: branch.name.slice(0, 120),
      toBranchId: branch.id,
      toBranchName: branch.name.slice(0, 120),
      ...(department ? { toDepartmentId: department.id, toDepartmentName: department.name.slice(0, 100) } : {}),
      ...(warehouse ? { toWarehouseId: warehouse.id } : {}),
      toLocationLabel: locationLabel.trim().slice(0, 120),
      fromCustodian: 'Gudang / Inventaris Awal',
      toCustodian: custodianName.trim().slice(0, 120),
      ...(custodianEmail?.trim() ? { toCustodianEmail: custodianEmail.trim().slice(0, 160) } : {}),
      notes: 'Penyerahan awal saat registrasi aset baru',
      actorUid: actor.uid,
      actorEmail: actor.email.slice(0, 160),
      assignedAt: now,
    });
  }

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'ASSET',
    action: 'CREATE',
    entityType: 'ASSET',
    entityId: assetId,
    branchId: branch.id,
    summary: `Registrasi aset ${code} (${name.trim()}) di ${branch.name}`,
    afterSummary: `sn=${cleanSerial}, status=${status}, cond=${condition}`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
    return assetId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `assets/${assetId}`);
  }
}

export async function updateAssetMetadata(params: {
  asset: Asset;
  condition: AssetCondition;
  status: AssetStatus;
  locationLabel: string;
  warrantyUntil?: string;
  warrantyProvider?: string;
  documentRef?: string;
  notes?: string;
  actor: UserProfile;
}): Promise<void> {
  const {
    asset,
    condition,
    status,
    locationLabel,
    warrantyUntil,
    warrantyProvider,
    documentRef,
    notes,
    actor,
  } = params;

  if (locationLabel.trim().length < 2) {
    throw new Error('Lokasi aset minimal 2 karakter.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'assets', asset.id), {
    condition,
    status,
    locationLabel: locationLabel.trim().slice(0, 120),
    warrantyUntil: (warrantyUntil || '').trim().slice(0, 20),
    warrantyProvider: (warrantyProvider || '').trim().slice(0, 100),
    documentRef: (documentRef || '').trim().slice(0, 160),
    notes: (notes || '').trim().slice(0, 300),
    updatedAt: now,
  });

  const audId = makeId('aud');
  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'ASSET',
    action: 'UPDATE',
    entityType: 'ASSET',
    entityId: asset.id,
    branchId: asset.branchId,
    summary: `Perbarui status/kondisi aset ${asset.assetCode} (${asset.name})`,
    beforeSummary: `status=${asset.status}, cond=${asset.condition}`,
    afterSummary: `status=${status}, cond=${condition}`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `assets/${asset.id}`);
  }
}

export async function assignOrTransferAsset(params: {
  asset: Asset;
  assignmentType: AssignmentType;
  toBranch: Branch;
  toDepartment?: Department | null;
  toWarehouse?: Warehouse | null;
  toLocationLabel: string;
  toCustodian: string;
  toCustodianEmail?: string;
  notes?: string;
  actor: UserProfile;
}): Promise<string> {
  const {
    asset,
    assignmentType,
    toBranch,
    toDepartment,
    toWarehouse,
    toLocationLabel,
    toCustodian,
    toCustodianEmail,
    notes,
    actor,
  } = params;

  if (toLocationLabel.trim().length < 2) {
    throw new Error('Lokasi tujuan aset wajib diisi.');
  }
  if (toCustodian.trim().length < 2) {
    throw new Error('Nama penanggung jawab / penerima aset wajib diisi.');
  }

  const assetRef = doc(db, 'assets', asset.id);
  const assignId = makeId('bast');
  const handoverNo = `BAST-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(assetRef);
      if (!snap.exists()) {
        throw new Error('Data aset tidak ditemukan.');
      }
      const current = snap.data() as Asset;
      if (current.status === 'DISPOSED' || current.status === 'LOST') {
        throw new Error('Aset yang berstatus Hilang atau Dihapusbukukan tidak dapat dimutasi.');
      }

      const now = serverTimestamp();
      let nextStatus: AssetStatus = current.status;
      if (current.status !== 'UNDER_MAINTENANCE' && current.status !== 'DAMAGED') {
        nextStatus = assignmentType === 'RETURN' ? 'AVAILABLE' : 'IN_USE';
      }

      tx.update(assetRef, {
        branchId: toBranch.id,
        branchName: toBranch.name.slice(0, 120),
        regionId: toBranch.regionId,
        departmentId: toDepartment ? toDepartment.id : '',
        departmentName: toDepartment ? toDepartment.name.slice(0, 100) : '',
        warehouseId: toWarehouse ? toWarehouse.id : '',
        locationLabel: toLocationLabel.trim().slice(0, 120),
        custodianName: assignmentType === 'RETURN' ? '' : toCustodian.trim().slice(0, 120),
        custodianEmail: assignmentType === 'RETURN' ? '' : (toCustodianEmail || '').trim().slice(0, 160),
        status: nextStatus,
        updatedAt: now,
      });

      tx.set(doc(db, 'asset_assignments', assignId), {
        id: assignId,
        handoverNo,
        assetId: current.id,
        assetCode: current.assetCode,
        assetName: current.name,
        serialNumber: current.serialNumber,
        assignmentType,
        fromBranchId: current.branchId,
        fromBranchName: current.branchName,
        toBranchId: toBranch.id,
        toBranchName: toBranch.name.slice(0, 120),
        ...(toDepartment ? { toDepartmentId: toDepartment.id, toDepartmentName: toDepartment.name.slice(0, 100) } : {}),
        ...(toWarehouse ? { toWarehouseId: toWarehouse.id } : {}),
        toLocationLabel: toLocationLabel.trim().slice(0, 120),
        ...(current.custodianName ? { fromCustodian: current.custodianName.slice(0, 120) } : {}),
        toCustodian: toCustodian.trim().slice(0, 120),
        ...(toCustodianEmail?.trim() ? { toCustodianEmail: toCustodianEmail.trim().slice(0, 160) } : {}),
        ...(notes?.trim() ? { notes: notes.trim().slice(0, 300) } : {}),
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        assignedAt: now,
      });

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'ASSET',
        action: 'UPDATE',
        entityType: 'ASSET_ASSIGNMENT',
        entityId: assignId,
        branchId: toBranch.id,
        summary: `${handoverNo} (${assignmentType}) ${current.assetCode}: ${current.branchName} -> ${toBranch.name} (${toCustodian.trim()})`,
        beforeSummary: `branch=${current.branchId}, pic=${current.custodianName || '-'}`,
        afterSummary: `branch=${toBranch.id}, pic=${assignmentType === 'RETURN' ? 'Gudang' : toCustodian.trim()}, status=${nextStatus}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return assignId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `asset_assignments/${assignId}`);
  }
}

export async function createMaintenanceRecord(params: {
  asset: Asset;
  maintenanceType: MaintenanceType;
  priority: RequestPriority;
  scheduledDate: string;
  vendorName: string;
  technicianName?: string;
  issueDescription: string;
  estimatedCost: number;
  setAssetUnderMaintenance: boolean;
  actor: UserProfile;
}): Promise<string> {
  const {
    asset,
    maintenanceType,
    priority,
    scheduledDate,
    vendorName,
    technicianName,
    issueDescription,
    estimatedCost,
    setAssetUnderMaintenance,
    actor,
  } = params;

  if (vendorName.trim().length < 2) {
    throw new Error('Nama vendor / bengkel servis wajib diisi.');
  }
  if (issueDescription.trim().length < 3) {
    throw new Error('Deskripsi keluhan / pekerjaan servis wajib diisi minimal 3 karakter.');
  }
  if (!Number.isFinite(estimatedCost) || estimatedCost < 0) {
    throw new Error('Estimasi biaya tidak boleh negatif.');
  }

  const assetRef = doc(db, 'assets', asset.id);
  const recordId = makeId('mnt');
  const ticketNo = `MNT-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;

  try {
    await runTransaction(db, async (tx) => {
      const assetSnap = await tx.get(assetRef);
      if (!assetSnap.exists()) {
        throw new Error('Data aset tidak ditemukan.');
      }
      const current = assetSnap.data() as Asset;
      if (current.status === 'DISPOSED' || current.status === 'LOST') {
        throw new Error('Aset Hilang atau Dihapusbukukan tidak dapat dijadwalkan servis.');
      }

      const now = serverTimestamp();
      tx.set(doc(db, 'maintenance_records', recordId), {
        id: recordId,
        ticketNo,
        assetId: current.id,
        assetCode: current.assetCode,
        assetName: current.name,
        serialNumber: current.serialNumber,
        branchId: current.branchId,
        branchName: current.branchName,
        maintenanceType,
        priority,
        scheduledDate: scheduledDate.slice(0, 20),
        vendorName: vendorName.trim().slice(0, 120),
        ...(technicianName?.trim() ? { technicianName: technicianName.trim().slice(0, 100) } : {}),
        issueDescription: issueDescription.trim().slice(0, 300),
        estimatedCost,
        actualCost: 0,
        status: 'SCHEDULED',
        createdByUid: actor.uid,
        createdByEmail: actor.email.slice(0, 160),
        createdAt: now,
        updatedAt: now,
      });

      if (setAssetUnderMaintenance && current.status !== 'UNDER_MAINTENANCE') {
        tx.update(assetRef, {
          status: 'UNDER_MAINTENANCE',
          updatedAt: now,
        });
      }

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'MAINTENANCE',
        action: 'CREATE',
        entityType: 'MAINTENANCE_RECORD',
        entityId: recordId,
        branchId: current.branchId,
        summary: `Tiket servis ${ticketNo} (${maintenanceType}) untuk ${current.assetCode} — ${vendorName.trim()}`,
        afterSummary: `status=SCHEDULED, underMaint=${setAssetUnderMaintenance}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });

    return recordId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `maintenance_records/${recordId}`);
  }
}

export async function updateMaintenanceRecord(params: {
  record: MaintenanceRecord;
  nextStatus: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  technicianName?: string;
  resolutionNotes?: string;
  actualCost?: number;
  completedDate?: string;
  restoredCondition?: AssetCondition;
  actor: UserProfile;
}): Promise<void> {
  const {
    record,
    nextStatus,
    technicianName,
    resolutionNotes,
    actualCost,
    completedDate,
    restoredCondition,
    actor,
  } = params;

  const recRef = doc(db, 'maintenance_records', record.id);
  const assetRef = doc(db, 'assets', record.assetId);

  try {
    await runTransaction(db, async (tx) => {
      const recSnap = await tx.get(recRef);
      const assetSnap = await tx.get(assetRef);

      if (!recSnap.exists()) {
        throw new Error('Tiket pemeliharaan tidak ditemukan.');
      }
      const currentRec = recSnap.data() as MaintenanceRecord;
      if (currentRec.status === 'COMPLETED' || currentRec.status === 'CANCELLED') {
        throw new Error('Tiket pemeliharaan sudah selesai atau dibatalkan.');
      }

      const now = serverTimestamp();

      if (nextStatus === 'IN_PROGRESS') {
        tx.update(recRef, {
          status: 'IN_PROGRESS',
          ...(technicianName?.trim() ? { technicianName: technicianName.trim().slice(0, 100) } : {}),
          ...(resolutionNotes?.trim() ? { resolutionNotes: resolutionNotes.trim().slice(0, 300) } : {}),
          updatedAt: now,
        });
        if (assetSnap.exists()) {
          const curAsset = assetSnap.data() as Asset;
          if (curAsset.status !== 'UNDER_MAINTENANCE' && curAsset.status !== 'DISPOSED' && curAsset.status !== 'LOST') {
            tx.update(assetRef, {
              status: 'UNDER_MAINTENANCE',
              updatedAt: now,
            });
          }
        }
      } else if (nextStatus === 'COMPLETED') {
        const cleanCost = Number.isFinite(actualCost) && (actualCost ?? 0) >= 0 ? Number(actualCost) : 0;
        const cleanDate = completedDate?.trim().slice(0, 20) || new Date().toISOString().slice(0, 10);
        tx.update(recRef, {
          status: 'COMPLETED',
          completedDate: cleanDate,
          ...(technicianName?.trim() ? { technicianName: technicianName.trim().slice(0, 100) } : {}),
          resolutionNotes: (resolutionNotes || 'Pemeliharaan selesai dilakukan').trim().slice(0, 300),
          actualCost: cleanCost,
          completedByEmail: actor.email.slice(0, 160),
          updatedAt: now,
        });

        if (assetSnap.exists()) {
          const curAsset = assetSnap.data() as Asset;
          const nextCond = restoredCondition || curAsset.condition;
          const nextAssetStatus: AssetStatus =
            nextCond === 'DAMAGED'
              ? 'DAMAGED'
              : curAsset.status === 'UNDER_MAINTENANCE' || curAsset.status === 'DAMAGED'
              ? curAsset.custodianName
                ? 'IN_USE'
                : 'AVAILABLE'
              : curAsset.status;
          tx.update(assetRef, {
            condition: nextCond,
            status: nextAssetStatus,
            updatedAt: now,
          });
        }
      } else {
        tx.update(recRef, {
          status: 'CANCELLED',
          resolutionNotes: (resolutionNotes || 'Dibatalkan oleh operator aset').trim().slice(0, 300),
          updatedAt: now,
        });
        if (assetSnap.exists()) {
          const curAsset = assetSnap.data() as Asset;
          if (curAsset.status === 'UNDER_MAINTENANCE') {
            tx.update(assetRef, {
              status: curAsset.custodianName ? 'IN_USE' : 'AVAILABLE',
              updatedAt: now,
            });
          }
        }
      }

      const audId = makeId('aud');
      tx.set(doc(db, 'audit_logs', audId), {
        id: audId,
        module: 'MAINTENANCE',
        action: 'UPDATE',
        entityType: 'MAINTENANCE_RECORD',
        entityId: currentRec.id,
        branchId: currentRec.branchId,
        summary: `Tiket servis ${currentRec.ticketNo} (${currentRec.assetCode}) -> ${nextStatus}`,
        beforeSummary: `status=${currentRec.status}`,
        afterSummary: `status=${nextStatus}${nextStatus === 'COMPLETED' ? `, cost=${actualCost ?? 0}` : ''}`,
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        createdAt: now,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `maintenance_records/${record.id}`);
  }
}

// ==========================================
// PHASE 6: OPERATIONAL NOTIFICATIONS
// ==========================================

export async function createNotification(params: {
  title: string;
  message: string;
  severity: NotificationSeverity;
  category: NotificationCategory;
  targetBranchId: string;
  linkModule: string;
  actor: UserProfile;
}): Promise<string> {
  const { title, message, severity, category, targetBranchId, linkModule, actor } = params;
  if (title.trim().length < 2) {
    throw new Error('Judul notifikasi minimal 2 karakter.');
  }
  if (message.trim().length < 2) {
    throw new Error('Pesan notifikasi minimal 2 karakter.');
  }

  const notifId = makeId('ntf');
  const audId = makeId('aud');
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    title: title.trim().slice(0, 140),
    message: message.trim().slice(0, 400),
    severity,
    category,
    targetBranchId: (targetBranchId || 'ALL').trim().slice(0, 64),
    linkModule: (linkModule || 'notification-center').trim().slice(0, 64),
    status: 'UNREAD',
    createdByUid: actor.uid,
    createdByEmail: actor.email.slice(0, 160),
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'NOTIFICATION',
    action: 'CREATE',
    entityType: 'NOTIFICATION_RECORD',
    entityId: notifId,
    branchId: actor.branchId,
    summary: `Pengumuman [${severity}/${category}]: ${title.trim().slice(0, 100)}`,
    afterSummary: `target=${targetBranchId || 'ALL'}, status=UNREAD`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
    return notifId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function updateNotificationStatus(params: {
  notification: NotificationRecord;
  status: 'READ' | 'RESOLVED';
  actor: UserProfile;
}): Promise<void> {
  const { notification, status, actor } = params;
  const ntfRef = doc(db, 'notifications', notification.id);
  const audId = makeId('aud');
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(ntfRef, {
    status,
    acknowledgedByEmail: actor.email.slice(0, 160),
    updatedAt: now,
  });

  batch.set(doc(db, 'audit_logs', audId), {
    id: audId,
    module: 'NOTIFICATION',
    action: 'UPDATE',
    entityType: 'NOTIFICATION_RECORD',
    entityId: notification.id,
    branchId: actor.branchId,
    summary: `Notifikasi "${notification.title.slice(0, 60)}" ditandai ${status}`,
    beforeSummary: `status=${notification.status}`,
    afterSummary: `status=${status}`,
    actorUid: actor.uid,
    actorEmail: actor.email.slice(0, 160),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notification.id}`);
  }
}

// ==========================================
// PHASE 7: BACKUP & MASTER RECOVERY
// ==========================================

export async function recordBackupAudit(params: {
  summary: string;
  actor: UserProfile;
}): Promise<void> {
  await recordAuditLog({
    module: 'BACKUP',
    action: 'CREATE',
    entityType: 'NATIONAL_SNAPSHOT',
    entityId: 'WMS_PUSAT_SNAPSHOT',
    branchId: params.actor.branchId,
    summary: params.summary,
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
  });
}

export async function restoreMasterSnapshot(params: {
  regions: Region[];
  branches: Branch[];
  departments: Department[];
  warehouses: Warehouse[];
  locations: WarehouseLocation[];
  categories: ItemCategory[];
  items: ItemMaster[];
  actor: UserProfile;
}): Promise<{ created: number; updated: number }> {
  const { regions, branches, departments, warehouses, locations, categories, items, actor } = params;
  const now = serverTimestamp();
  let created = 0;
  let updated = 0;

  try {
    // Process in deterministic dependency order: regions -> branches -> departments -> warehouses -> locations -> categories -> items
    for (const r of regions) {
      const ref = doc(db, 'regions', r.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          code: r.code,
          name: r.name,
          regionalDirector: r.regionalDirector,
          status: r.status,
          updatedAt: now,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: r.id,
          code: r.code,
          name: r.name,
          regionalDirector: r.regionalDirector,
          status: r.status,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }

    for (const b of branches) {
      const ref = doc(db, 'branches', b.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          code: b.code,
          name: b.name,
          orgType: b.orgType,
          regionId: b.regionId,
          regionName: b.regionName,
          city: b.city,
          address: b.address,
          picName: b.picName,
          picPhone: b.picPhone,
          status: b.status,
          updatedAt: now,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: b.id,
          code: b.code,
          name: b.name,
          orgType: b.orgType,
          regionId: b.regionId,
          regionName: b.regionName,
          city: b.city,
          address: b.address,
          picName: b.picName,
          picPhone: b.picPhone,
          status: b.status,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }

    for (const d of departments) {
      const ref = doc(db, 'departments', d.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          code: d.code,
          name: d.name,
          branchId: d.branchId,
          headName: d.headName,
          status: d.status,
          updatedAt: now,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: d.id,
          code: d.code,
          name: d.name,
          branchId: d.branchId,
          headName: d.headName,
          status: d.status,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }

    for (const w of warehouses) {
      const ref = doc(db, 'warehouses', w.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          code: w.code,
          name: w.name,
          warehouseType: w.warehouseType,
          branchId: w.branchId,
          branchName: w.branchName,
          regionId: w.regionId,
          address: w.address,
          managerName: w.managerName,
          capacitySqm: w.capacitySqm,
          status: w.status,
          updatedAt: now,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: w.id,
          code: w.code,
          name: w.name,
          warehouseType: w.warehouseType,
          branchId: w.branchId,
          branchName: w.branchName,
          regionId: w.regionId,
          address: w.address,
          managerName: w.managerName,
          capacitySqm: w.capacitySqm,
          status: w.status,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }

    for (const l of locations) {
      const ref = doc(db, 'warehouse_locations', l.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          warehouseId: l.warehouseId,
          branchId: l.branchId,
          locationCode: l.locationCode,
          zone: l.zone,
          aisle: l.aisle,
          rack: l.rack,
          bin: l.bin,
          capacityUnits: l.capacityUnits,
          status: l.status,
          updatedAt: now,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: l.id,
          warehouseId: l.warehouseId,
          branchId: l.branchId,
          locationCode: l.locationCode,
          zone: l.zone,
          aisle: l.aisle,
          rack: l.rack,
          bin: l.bin,
          capacityUnits: l.capacityUnits,
          status: l.status,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }

    for (const c of categories) {
      const ref = doc(db, 'item_categories', c.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          code: c.code,
          name: c.name,
          categoryType: c.categoryType,
          description: c.description,
          status: c.status,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: c.id,
          code: c.code,
          name: c.name,
          categoryType: c.categoryType,
          description: c.description,
          status: c.status,
          createdAt: now,
        });
        created += 1;
      }
    }

    for (const i of items) {
      const ref = doc(db, 'items', i.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          sku: i.sku,
          itemCode: i.itemCode,
          name: i.name,
          categoryId: i.categoryId,
          categoryName: i.categoryName,
          brand: i.brand,
          specification: i.specification,
          unit: i.unit,
          minStock: i.minStock,
          maxStock: i.maxStock,
          unitPrice: i.unitPrice,
          defaultStorageZone: i.defaultStorageZone,
          itemClass: i.itemClass,
          status: i.status,
          updatedAt: now,
        });
        updated += 1;
      } else {
        await setDoc(ref, {
          id: i.id,
          sku: i.sku,
          itemCode: i.itemCode,
          name: i.name,
          categoryId: i.categoryId,
          categoryName: i.categoryName,
          brand: i.brand,
          specification: i.specification,
          unit: i.unit,
          minStock: i.minStock,
          maxStock: i.maxStock,
          unitPrice: i.unitPrice,
          defaultStorageZone: i.defaultStorageZone,
          itemClass: i.itemClass,
          status: i.status,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }

    await recordAuditLog({
      module: 'BACKUP',
      action: 'UPDATE',
      entityType: 'MASTER_RECOVERY',
      entityId: 'WMS_PUSAT_RESTORE',
      branchId: actor.branchId,
      summary: `Pemulihan snapshot master data selesai (${created} dibuat, ${updated} diperbarui)`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    });

    return { created, updated };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'master_restore');
  }
}



