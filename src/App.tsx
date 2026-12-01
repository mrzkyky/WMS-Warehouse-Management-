import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { LogOut, Menu, QrCode } from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import { DEFAULT_ROLE_DEFINITIONS, SIDEBAR_NAVIGATION } from './lib/architectureSpec';
import {
  ApprovalWorkflow,
  Asset,
  AssetAssignment,
  AuditLog,
  Branch,
  Department,
  DistributionOrder,
  GoodsReceipt,
  InventoryBalance,
  InventoryTransaction,
  ItemCategory,
  ItemMaster,
  MaintenanceRecord,
  NavModuleId,
  NotificationRecord,
  Region,
  RoleDefinition,
  Shipment,
  StockOpname,
  StockRequest,
  StockTransfer,
  UserInvitation,
  UserProfile,
  Warehouse,
  WarehouseLocation,
} from './types/wms';
import {
  DEFAULT_APPROVAL_STEPS,
  subscribeCollection,
  subscribeUserInvitations,
  subscribeUsers,
  syncAuthenticatedUser,
} from './services/wmsService';
import { useOfflineQueue } from './hooks/useOfflineQueue';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { MobileBottomBar } from './components/MobileBottomBar';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { QrScannerModal } from './components/QrScannerModal';
import { NationalDashboard } from './components/views/NationalDashboard';
import { OrganizationView } from './components/views/OrganizationView';
import { WarehouseView } from './components/views/WarehouseView';
import { ItemMasterView } from './components/views/ItemMasterView';
import { UsersRolesView } from './components/views/UsersRolesView';
import { AuditLogsView } from './components/views/AuditLogsView';
import { ArchitectureBlueprintView } from './components/views/ArchitectureBlueprintView';
import { PhaseModulePreview } from './components/views/PhaseModulePreview';
import { SystemSettingsView } from './components/views/SystemSettingsView';
import { StockOverviewView } from './components/views/StockOverviewView';
import { StockMovementView } from './components/views/StockMovementView';
import { StockTransferView, TransferDraft } from './components/views/StockTransferView';
import { StockOpnameView } from './components/views/StockOpnameView';
import { InterBranchStockView } from './components/views/InterBranchStockView';
import { RequestManagementView } from './components/views/RequestManagementView';
import { ApprovalCenterView } from './components/views/ApprovalCenterView';
import { DistributionOrdersView } from './components/views/DistributionOrdersView';
import { PickingPackingView } from './components/views/PickingPackingView';
import { ShipmentTrackingView } from './components/views/ShipmentTrackingView';
import { ReceivingDockView } from './components/views/ReceivingDockView';
import { GoodsReceivingView } from './components/views/GoodsReceivingView';
import { AssetRegisterView } from './components/views/AssetRegisterView';
import { AssetAssignmentView } from './components/views/AssetAssignmentView';
import { AssetMaintenanceView } from './components/views/AssetMaintenanceView';
import { ReportsView } from './components/views/ReportsView';
import { NotificationCenterView } from './components/views/NotificationCenterView';

const WorkspaceShell: React.FC = () => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authProfile, setAuthProfile] = useState<UserProfile | null>(null);
  const [activeModule, setActiveModule] = useState<NavModuleId>('national-dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Firestore collections
  const [regions, setRegions] = useState<Region[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [locations, setLocations] = useState<WarehouseLocation[]>([]);
  const [categories, setCategories] = useState<ItemCategory[]>([]);
  const [items, setItems] = useState<ItemMaster[]>([]);
  const [balances, setBalances] = useState<InventoryBalance[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [opnames, setOpnames] = useState<StockOpname[]>([]);
  const [requests, setRequests] = useState<StockRequest[]>([]);
  const [workflows, setWorkflows] = useState<ApprovalWorkflow[]>([]);
  const [distributionOrders, setDistributionOrders] = useState<DistributionOrder[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetAssignments, setAssetAssignments] = useState<AssetAssignment[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userInvitations, setUserInvitations] = useState<UserInvitation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [transferDraft, setTransferDraft] = useState<TransferDraft | null>(null);
  const [assetAssignTargetId, setAssetAssignTargetId] = useState<string | null>(null);
  const [assetMaintTargetId, setAssetMaintTargetId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const profile = useMemo(() => {
    if (!authProfile) return null;
    return users.find((u) => u.uid === authProfile.uid) || authProfile;
  }, [authProfile, users]);

  const {
    queue: offlineQueue,
    pendingCount: offlinePendingCount,
    syncing: offlineSyncing,
    lastSyncResult: offlineSyncResult,
    enqueueStockOp,
    syncPendingQueue,
    removeQueueItem,
    clearSynced,
  } = useOfflineQueue({
    warehouses,
    items,
    actor: profile,
  });

  useEffect(() => {
    const isStandalone = localStorage.getItem('wms_standalone_mode') === 'true';
    if (isStandalone) {
      const mockUser = {
        uid: 'standalone_admin_001',
        email: 'opsflowmg@gmail.com',
        emailVerified: true,
        displayName: 'Super Admin Standalone',
        providerData: [],
      } as unknown as User;
      const mockProfile: UserProfile = {
        uid: 'standalone_admin_001',
        employeeId: 'EMP-HQ-001',
        fullName: 'Super Admin Standalone',
        email: 'opsflowmg@gmail.com',
        roleId: 'super_admin',
        roleName: 'Super Admin',
        regionId: 'REG_NATIONAL',
        branchId: 'BR_HO_JKT',
        status: 'ACTIVE',
      };
      setFirebaseUser(mockUser);
      setAuthProfile(mockProfile);
      setAuthReady(true);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await testConnection();
        const synced = await syncAuthenticatedUser(user);
        setAuthProfile(synced);
      } else {
        setAuthProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isAdmin = useMemo(() => {
    if (!profile) return false;
    return (
      profile.roleId === 'super_admin' ||
      profile.roleId === 'national_admin' ||
      profile.email.toLowerCase() === 'opsflowmg@gmail.com'
    );
  }, [profile]);

  const isBootstrapAdmin = useMemo(() => {
    return authProfile?.email.toLowerCase() === 'opsflowmg@gmail.com';
  }, [authProfile]);

  const canOperateStock = useMemo(() => {
    if (!profile) return false;
    return (
      isAdmin ||
      ['manager', 'staff', 'warehouse_manager', 'warehouse_staff', 'inventory_officer', 'branch_manager'].includes(
        profile.roleId
      )
    );
  }, [profile, isAdmin]);

  const canReceiveGoods = useMemo(() => {
    if (!profile) return false;
    return canOperateStock || ['spv', 'branch_supervisor'].includes(profile.roleId);
  }, [profile, canOperateStock]);

  const canOperateAssets = useMemo(() => {
    if (!profile) return false;
    return (
      isAdmin ||
      ['manager', 'spv', 'asset_officer', 'warehouse_manager', 'branch_manager', 'regional_manager'].includes(
        profile.roleId
      )
    );
  }, [profile, isAdmin]);

  useEffect(() => {
    if (!firebaseUser || !authProfile) return;

    const unsubs = [
      subscribeCollection<Region>('regions', setRegions, {
        whereIn: { field: 'status', values: ['ACTIVE', 'INACTIVE'] },
      }),
      subscribeCollection<Branch>('branches', setBranches, {
        whereIn: { field: 'status', values: ['ACTIVE', 'INACTIVE'] },
      }),
      subscribeCollection<Department>('departments', setDepartments, {
        whereIn: { field: 'status', values: ['ACTIVE', 'INACTIVE'] },
      }),
      subscribeCollection<Warehouse>('warehouses', setWarehouses, {
        whereIn: { field: 'status', values: ['ACTIVE', 'MAINTENANCE', 'INACTIVE'] },
      }),
      subscribeCollection<WarehouseLocation>('warehouse_locations', setLocations, {
        whereIn: { field: 'status', values: ['ACTIVE', 'FULL', 'LOCKED', 'INACTIVE'] },
      }),
      subscribeCollection<ItemCategory>('item_categories', setCategories, {
        whereIn: { field: 'status', values: ['ACTIVE', 'INACTIVE'] },
      }),
      subscribeCollection<ItemMaster>('items', setItems, {
        whereIn: { field: 'status', values: ['ACTIVE', 'DISCONTINUED', 'ARCHIVED'] },
      }),
      subscribeCollection<InventoryBalance>('inventory_balances', setBalances, {
        whereGte: { field: 'qtyOnHand', value: 0 },
      }),
      subscribeCollection<InventoryTransaction>('inventory_transactions', setTransactions, {
        whereGte: { field: 'balanceAfter', value: 0 },
        clientSortDescField: 'createdAt',
        max: 200,
      }),
      subscribeCollection<StockTransfer>('stock_transfers', setTransfers, {
        whereIn: { field: 'status', values: ['PENDING', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED'] },
        clientSortDescField: 'createdAt',
        max: 100,
      }),
      subscribeCollection<StockOpname>('stock_opnames', setOpnames, {
        whereIn: { field: 'status', values: ['DRAFT', 'SUBMITTED', 'RECONCILED'] },
        clientSortDescField: 'createdAt',
        max: 50,
      }),
      subscribeCollection<ApprovalWorkflow>('approval_workflows', setWorkflows, {
        whereIn: { field: 'status', values: ['ACTIVE', 'INACTIVE'] },
      }),
      subscribeCollection<StockRequest>('requests', setRequests, {
        whereGte: { field: 'totalLines', value: 1 },
        clientSortDescField: 'createdAt',
        max: 150,
      }),
      subscribeCollection<DistributionOrder>('distribution_orders', setDistributionOrders, {
        whereGte: { field: 'totalLines', value: 1 },
        clientSortDescField: 'createdAt',
        max: 150,
      }),
      subscribeCollection<Shipment>('shipments', setShipments, {
        whereIn: {
          field: 'status',
          values: ['READY', 'DISPATCHED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED', 'ISSUE_REPORTED'],
        },
        clientSortDescField: 'createdAt',
        max: 150,
      }),
      subscribeCollection<GoodsReceipt>('goods_receipts', setGoodsReceipts, {
        whereIn: { field: 'status', values: ['RECEIVED', 'DISCREPANCY_REPORTED'] },
        clientSortDescField: 'createdAt',
        max: 150,
      }),
      subscribeCollection<Asset>('assets', setAssets, {
        whereIn: {
          field: 'status',
          values: [
            'AVAILABLE',
            'ASSIGNED',
            'IN_USE',
            'UNDER_MAINTENANCE',
            'DAMAGED',
            'LOST',
            'DISPOSED',
          ],
        },
        clientSortDescField: 'createdAt',
        max: 250,
      }),
      subscribeCollection<AssetAssignment>('asset_assignments', setAssetAssignments, {
        whereIn: { field: 'assignmentType', values: ['ASSIGN', 'TRANSFER', 'RETURN'] },
        clientSortDescField: 'assignedAt',
        max: 250,
      }),
      subscribeCollection<MaintenanceRecord>('maintenance_records', setMaintenanceRecords, {
        whereIn: {
          field: 'status',
          values: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
        },
        clientSortDescField: 'createdAt',
        max: 200,
      }),
      subscribeCollection<NotificationRecord>('notifications', setNotifications, {
        whereIn: { field: 'status', values: ['UNREAD', 'READ', 'RESOLVED'] },
        clientSortDescField: 'createdAt',
        max: 150,
      }),
      subscribeCollection<RoleDefinition>('roles', setRoles, {
        whereIn: { field: 'status', values: ['ACTIVE', 'INACTIVE'] },
      }),
      subscribeUsers(isBootstrapAdmin, firebaseUser.uid, setUsers),
      ...(isBootstrapAdmin ||
      authProfile.roleId === 'super_admin' ||
      authProfile.roleId === 'national_admin'
        ? [subscribeUserInvitations(isBootstrapAdmin, firebaseUser.uid, setUserInvitations)]
        : []),
      subscribeCollection<AuditLog>('audit_logs', setAuditLogs, {
        orderField: 'createdAt',
        orderDir: 'desc',
        clientSortDescField: isBootstrapAdmin ? undefined : 'createdAt',
        max: 100,
        whereUid: isBootstrapAdmin ? undefined : firebaseUser.uid,
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, authProfile, isBootstrapAdmin]);

  const activeNavItem = useMemo(
    () => SIDEBAR_NAVIGATION.find((n) => n.id === activeModule) || SIDEBAR_NAVIGATION[0],
    [activeModule]
  );

  const allowedModules = useMemo(() => {
    if (!profile) return ['overview'];
    const found = roles.find((r) => r.id === profile.roleId);
    if (found) {
      return found.status === 'INACTIVE' ? ['overview'] : found.modules;
    }
    const fallback = DEFAULT_ROLE_DEFINITIONS.find((r) => r.id === profile.roleId);
    return fallback?.modules || ['overview', 'inventory', 'reports'];
  }, [profile, roles]);

  useEffect(() => {
    if (!profile || isAdmin) return;
    const nav = SIDEBAR_NAVIGATION.find((n) => n.id === activeModule);
    if (nav && !nav.requiredModules.some((m) => allowedModules.includes(m))) {
      setActiveModule('national-dashboard');
    }
  }, [profile, isAdmin, activeModule, allowedModules]);

  const activeWorkflow = useMemo(() => {
    return workflows.find((w) => w.id === 'default' && w.status === 'ACTIVE') || workflows[0] || null;
  }, [workflows]);

  const workflowSteps = useMemo(() => {
    return activeWorkflow?.steps?.length ? activeWorkflow.steps : DEFAULT_APPROVAL_STEPS;
  }, [activeWorkflow]);

  const unreadAlertCount = useMemo(() => {
    if (!profile) return 0;
    return notifications.filter(
      (n) =>
        n.status === 'UNREAD' &&
        (isAdmin || n.targetBranchId === 'ALL' || n.targetBranchId === profile.branchId)
    ).length;
  }, [isAdmin, notifications, profile]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0F4C81] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-600">Memuat ruang kerja WMS PUSAT...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <>
        <AuthScreen />
        <OfflineIndicator />
      </>
    );
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'national-dashboard':
        return (
          <NationalDashboard
            profile={profile}
            isAdmin={isAdmin}
            regions={regions}
            branches={branches}
            warehouses={warehouses}
            categories={categories}
            items={items}
            balances={balances}
            assets={assets}
            maintenanceRecords={maintenanceRecords}
            auditLogs={auditLogs}
            onNavigate={setActiveModule}
          />
        );
      case 'organization-management':
        return (
          <OrganizationView
            profile={profile}
            isAdmin={isAdmin}
            regions={regions}
            branches={branches}
            departments={departments}
          />
        );
      case 'warehouse-directory':
        return (
          <WarehouseView
            mode="directory"
            profile={profile}
            isAdmin={isAdmin}
            branches={branches}
            warehouses={warehouses}
            locations={locations}
            onNavigate={setActiveModule}
          />
        );
      case 'warehouse-locations':
        return (
          <WarehouseView
            mode="locations"
            profile={profile}
            isAdmin={isAdmin}
            branches={branches}
            warehouses={warehouses}
            locations={locations}
            onNavigate={setActiveModule}
          />
        );
      case 'item-master':
        return (
          <ItemMasterView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            categories={categories}
            items={items}
            balances={balances}
            warehouses={warehouses}
          />
        );
      case 'stock-overview':
        return (
          <StockOverviewView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            regions={regions}
            branches={branches}
            warehouses={warehouses}
            categories={categories}
            items={items}
            balances={balances}
            onQuickTransfer={(fromWhId, itemId) => {
              setTransferDraft({ fromWhId, itemId });
              setActiveModule('stock-transfer');
            }}
          />
        );
      case 'stock-movement':
        return (
          <StockMovementView
            profile={profile}
            isAdmin={isAdmin}
            warehouses={warehouses}
            transactions={transactions}
          />
        );
      case 'stock-transfer':
        return (
          <StockTransferView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            warehouses={warehouses}
            items={items}
            balances={balances}
            transfers={transfers}
            initialDraft={transferDraft}
            onClearDraft={() => setTransferDraft(null)}
          />
        );
      case 'stock-opname':
        return (
          <StockOpnameView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            warehouses={warehouses}
            balances={balances}
            opnames={opnames}
          />
        );
      case 'inter-branch-stock':
        return (
          <InterBranchStockView
            canOperateStock={canOperateStock}
            items={items}
            warehouses={warehouses}
            balances={balances}
            onCreateRecommendedTransfer={(fromWhId, toWhId, itemId, qty) => {
              setTransferDraft({ fromWhId, toWhId, itemId, qty });
              setActiveModule('stock-transfer');
            }}
          />
        );
      case 'request-management':
        return (
          <RequestManagementView
            profile={profile}
            isAdmin={isAdmin}
            branches={branches}
            departments={departments}
            warehouses={warehouses}
            items={items}
            requests={requests}
            workflowSteps={workflowSteps}
          />
        );
      case 'approval-center':
        return (
          <ApprovalCenterView
            profile={profile}
            isAdmin={isAdmin}
            requests={requests}
            workflow={activeWorkflow}
            workflowSteps={workflowSteps}
          />
        );
      case 'distribution-orders':
        return (
          <DistributionOrdersView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            warehouses={warehouses}
            items={items}
            balances={balances}
            requests={requests}
            distributionOrders={distributionOrders}
            onNavigate={setActiveModule}
          />
        );
      case 'picking-packing':
        return (
          <PickingPackingView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            locations={locations}
            distributionOrders={distributionOrders}
            onNavigate={setActiveModule}
          />
        );
      case 'shipment-tracking':
        return (
          <ShipmentTrackingView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            distributionOrders={distributionOrders}
            shipments={shipments}
            onNavigate={setActiveModule}
          />
        );
      case 'receiving-dock':
        return (
          <ReceivingDockView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            warehouses={warehouses}
            locations={locations}
            items={items}
            shipments={shipments}
            goodsReceipts={goodsReceipts}
            onNavigate={setActiveModule}
          />
        );
      case 'goods-receiving':
        return (
          <GoodsReceivingView
            profile={profile}
            isAdmin={isAdmin}
            canReceive={canReceiveGoods}
            warehouses={warehouses}
            items={items}
            shipments={shipments}
            goodsReceipts={goodsReceipts}
          />
        );
      case 'asset-register':
        return (
          <AssetRegisterView
            profile={profile}
            isAdmin={isAdmin}
            canOperateAssets={canOperateAssets}
            branches={branches}
            departments={departments}
            warehouses={warehouses}
            categories={categories}
            assets={assets}
            assignments={assetAssignments}
            maintenanceRecords={maintenanceRecords}
            onQuickAssign={(id) => {
              setAssetAssignTargetId(id);
              setActiveModule('asset-assignment');
            }}
            onQuickMaintenance={(id) => {
              setAssetMaintTargetId(id);
              setActiveModule('asset-maintenance');
            }}
          />
        );
      case 'asset-assignment':
        return (
          <AssetAssignmentView
            profile={profile}
            isAdmin={isAdmin}
            canOperateAssets={canOperateAssets}
            branches={branches}
            departments={departments}
            warehouses={warehouses}
            assets={assets}
            assignments={assetAssignments}
            initialAssetId={assetAssignTargetId}
            onClearInitialAsset={() => setAssetAssignTargetId(null)}
          />
        );
      case 'asset-maintenance':
        return (
          <AssetMaintenanceView
            profile={profile}
            isAdmin={isAdmin}
            canOperateAssets={canOperateAssets}
            assets={assets}
            maintenanceRecords={maintenanceRecords}
            initialAssetId={assetMaintTargetId}
            onClearInitialAsset={() => setAssetMaintTargetId(null)}
          />
        );
      case 'user-management':
        return (
          <UsersRolesView
            mode="users"
            profile={profile}
            isAdmin={isAdmin}
            isBootstrapAdmin={isBootstrapAdmin}
            users={users}
            invitations={userInvitations}
            roles={roles}
            regions={regions}
            branches={branches}
            warehouses={warehouses}
            departments={departments}
          />
        );
      case 'roles-permissions':
        return (
          <UsersRolesView
            mode="roles"
            profile={profile}
            isAdmin={isAdmin}
            isBootstrapAdmin={isBootstrapAdmin}
            users={users}
            invitations={userInvitations}
            roles={roles}
            regions={regions}
            branches={branches}
            warehouses={warehouses}
            departments={departments}
          />
        );
      case 'national-reports':
        return (
          <ReportsView
            mode="national"
            profile={profile}
            isAdmin={isAdmin}
            regions={regions}
            branches={branches}
            warehouses={warehouses}
            categories={categories}
            items={items}
            balances={balances}
            transactions={transactions}
            requests={requests}
            distributionOrders={distributionOrders}
            shipments={shipments}
            goodsReceipts={goodsReceipts}
            assets={assets}
            maintenanceRecords={maintenanceRecords}
          />
        );
      case 'branch-reports':
        return (
          <ReportsView
            mode="branch"
            profile={profile}
            isAdmin={isAdmin}
            regions={regions}
            branches={branches}
            warehouses={warehouses}
            categories={categories}
            items={items}
            balances={balances}
            transactions={transactions}
            requests={requests}
            distributionOrders={distributionOrders}
            shipments={shipments}
            goodsReceipts={goodsReceipts}
            assets={assets}
            maintenanceRecords={maintenanceRecords}
          />
        );
      case 'notification-center':
        return (
          <NotificationCenterView
            profile={profile}
            isAdmin={isAdmin}
            branches={branches}
            balances={balances}
            requests={requests}
            shipments={shipments}
            goodsReceipts={goodsReceipts}
            assets={assets}
            maintenanceRecords={maintenanceRecords}
            notifications={notifications}
            onNavigate={setActiveModule}
          />
        );
      case 'audit-logs':
        return <AuditLogsView logs={auditLogs} />;
      case 'architecture-blueprint':
        return <ArchitectureBlueprintView />;
      case 'system-settings':
        return (
          <SystemSettingsView
            profile={profile}
            isAdmin={isAdmin}
            canOperateStock={canOperateStock}
            hasMasterData={regions.length > 0 && items.length > 0}
            regions={regions}
            branches={branches}
            departments={departments}
            warehouses={warehouses}
            locations={locations}
            categories={categories}
            items={items}
            balances={balances}
            assets={assets}
            maintenanceRecords={maintenanceRecords}
            requests={requests}
            distributionOrders={distributionOrders}
            shipments={shipments}
            goodsReceipts={goodsReceipts}
            notifications={notifications}
            roles={roles}
            offlineQueue={offlineQueue}
            offlineSyncing={offlineSyncing}
            lastSyncResult={offlineSyncResult}
            onEnqueueOfflineOp={enqueueStockOp}
            onSyncOfflineQueue={syncPendingQueue}
            onRemoveQueueItem={removeQueueItem}
            onClearSyncedQueue={clearSynced}
            onOpenScanner={() => setScannerOpen(true)}
          />
        );
      default:
        return <PhaseModulePreview item={activeNavItem} onNavigate={setActiveModule} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex text-slate-900">
      <Sidebar
        activeModule={activeModule}
        onSelect={setActiveModule}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userRole={profile.roleId}
        allowedModules={allowedModules}
        unreadAlertCount={unreadAlertCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav className="flex items-center gap-2 text-xs min-w-0 truncate" aria-label="Breadcrumb">
              <span className="hidden sm:inline text-slate-400">WMS PUSAT</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <span className="hidden sm:inline text-slate-500">{activeNavItem.section}</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNavItem.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex flex-col items-end text-right leading-tight">
              <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                {profile.fullName}
              </span>
              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                {profile.roleName} · {profile.branchId}
              </span>
            </div>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={async () => {
                if (localStorage.getItem('wms_standalone_mode') === 'true') {
                  localStorage.removeItem('wms_standalone_mode');
                  window.location.reload();
                } else {
                  await signOut(auth);
                }
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 py-6 pb-20 md:pb-8 max-w-[1440px] w-full mx-auto">
          <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 print:hidden">
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
                {activeNavItem.label}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">{activeNavItem.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#0F4C81]" />
                <span>Pindai QR</span>
              </button>
              {offlinePendingCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveModule('system-settings')}
                  className="text-xs font-mono font-medium text-amber-700 hover:underline whitespace-nowrap tabular-nums cursor-pointer"
                >
                  Antrean Offline: {offlinePendingCount}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveModule('architecture-blueprint')}
                className="text-xs font-medium text-[#0F4C81] hover:underline whitespace-nowrap cursor-pointer"
              >
                Phase 7 · Production Ready
              </button>
            </div>
          </div>

          {renderModule()}
        </main>
      </div>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        assets={assets}
        items={items}
        shipments={shipments}
        distributionOrders={distributionOrders}
        onNavigate={setActiveModule}
      />

      <MobileBottomBar
        activeModule={activeModule}
        onSelect={setActiveModule}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />
      <OfflineIndicator />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}
