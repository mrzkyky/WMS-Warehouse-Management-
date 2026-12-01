export type RoleId =
  | 'super_admin'
  | 'manager'
  | 'spv'
  | 'staff'
  | 'viewer'
  | 'national_admin'
  | 'warehouse_manager'
  | 'warehouse_staff'
  | 'regional_manager'
  | 'branch_manager'
  | 'branch_supervisor'
  | 'asset_officer'
  | 'inventory_officer'
  | 'auditor';

export type OrgType =
  | 'HEAD_OFFICE'
  | 'REGIONAL_OFFICE'
  | 'BRANCH_OFFICE'
  | 'OPERATIONAL_UNIT';

export type WarehouseType =
  | 'NATIONAL_WAREHOUSE'
  | 'REGIONAL_WAREHOUSE'
  | 'BRANCH_WAREHOUSE';

export type ItemClass = 'CONSUMABLE' | 'MATERIAL' | 'ASSET_TRACKED';

export interface UserProfile {
  uid: string;
  employeeId: string;
  fullName: string;
  email: string;
  roleId: RoleId;
  roleName: string;
  regionId: string;
  branchId: string;
  warehouseId?: string;
  departmentId?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleDefinition {
  id: RoleId;
  name: string;
  scopeLevel: 'NATIONAL' | 'REGIONAL' | 'BRANCH' | 'WAREHOUSE';
  description: string;
  modules: string[];
  canApprove: boolean;
  canMutateMaster: boolean;
  canAdjustStock: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  updatedAt?: unknown;
}

export interface UserInvitation {
  id: string;
  email: string;
  emailLower: string;
  fullName: string;
  employeeId: string;
  roleId: RoleId;
  roleName: string;
  regionId: string;
  branchId: string;
  warehouseId?: string;
  departmentId?: string;
  status: 'PENDING' | 'CLAIMED' | 'REVOKED';
  claimedUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Region {
  id: string;
  code: string;
  name: string;
  regionalDirector: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  orgType: OrgType;
  regionId: string;
  regionName: string;
  city: string;
  address: string;
  picName: string;
  picPhone?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  branchId: string;
  headName: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  warehouseType: WarehouseType;
  branchId: string;
  branchName: string;
  regionId: string;
  address: string;
  managerName: string;
  capacitySqm: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WarehouseLocation {
  id: string;
  warehouseId: string;
  branchId: string;
  locationCode: string;
  zone: string;
  aisle: string;
  rack: string;
  bin: string;
  capacityUnits: number;
  status: 'ACTIVE' | 'FULL' | 'LOCKED' | 'INACTIVE';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ItemCategory {
  id: string;
  code: string;
  name: string;
  categoryType: 'INVENTORY' | 'ASSET' | 'BOTH';
  description?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: unknown;
}

export interface ItemMaster {
  id: string;
  sku: string;
  itemCode: string;
  name: string;
  categoryId: string;
  categoryName: string;
  brand: string;
  specification?: string;
  unit: string;
  minStock: number;
  maxStock: number;
  unitPrice: number;
  defaultStorageZone?: string;
  itemClass: ItemClass;
  status: 'ACTIVE' | 'DISCONTINUED' | 'ARCHIVED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryBalance {
  id: string;
  warehouseId: string;
  warehouseName: string;
  branchId: string;
  branchName: string;
  regionId: string;
  itemId: string;
  sku: string;
  itemName: string;
  categoryId: string;
  unitPrice: number;
  qtyOnHand: number;
  qtyReserved: number;
  qtyDamaged: number;
  minStock: number;
  locationCode?: string;
  updatedAt?: unknown;
}

export interface InventoryTransaction {
  id: string;
  txType:
    | 'OPENING_BALANCE'
    | 'STOCK_IN'
    | 'STOCK_OUT'
    | 'ADJUSTMENT'
    | 'TRANSFER_OUT'
    | 'TRANSFER_IN'
    | 'RESERVATION'
    | 'RELEASE_RESERVATION'
    | 'DAMAGE_WRITE_OFF';
  warehouseId: string;
  branchId: string;
  itemId: string;
  sku: string;
  qtyDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceNo: string;
  reason: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: unknown;
}

export interface StockTransfer {
  id: string;
  transferNo: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  fromBranchId: string;
  toWarehouseId: string;
  toWarehouseName: string;
  toBranchId: string;
  itemId: string;
  sku: string;
  itemName: string;
  qty: number;
  status: 'PENDING' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';
  notes?: string;
  requestedByUid: string;
  requestedByEmail: string;
  dispatchedByEmail?: string;
  receivedByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockOpname {
  id: string;
  opnameNo: string;
  warehouseId: string;
  warehouseName: string;
  branchId: string;
  status: 'DRAFT' | 'SUBMITTED' | 'RECONCILED';
  totalItemsCounted: number;
  totalVarianceUnits: number;
  notes?: string;
  createdByUid: string;
  createdByEmail: string;
  reconciledByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockOpnameItem {
  id: string;
  opnameId: string;
  warehouseId: string;
  branchId: string;
  itemId: string;
  sku: string;
  itemName: string;
  systemQty: number;
  physicalQty: number;
  varianceQty: number;
  notes?: string;
  updatedAt?: unknown;
}

export interface ApprovalWorkflowStep {
  stepOrder: number;
  roleId: RoleId;
  roleName: string;
  label: string;
}

export interface ApprovalWorkflow {
  id: string;
  name: string;
  steps: ApprovalWorkflowStep[];
  status: 'ACTIVE' | 'INACTIVE';
  updatedByEmail: string;
  updatedAt?: unknown;
}

export type RequestPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type RequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'REVISION_REQUIRED'
  | 'APPROVED'
  | 'PARTIALLY_APPROVED'
  | 'REJECTED'
  | 'PROCESSING'
  | 'READY_TO_SHIP'
  | 'SHIPPED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface StockRequest {
  id: string;
  requestNo: string;
  branchId: string;
  branchName: string;
  regionId: string;
  departmentId: string;
  departmentName: string;
  targetWarehouseId: string;
  targetWarehouseName: string;
  requesterUid: string;
  requesterName: string;
  requesterEmail: string;
  priority: RequestPriority;
  status: RequestStatus;
  reason: string;
  notes?: string;
  totalLines: number;
  totalRequestedQty: number;
  totalApprovedQty: number;
  approvalChainRoles: string[];
  currentStepIndex: number;
  currentApproverRole: string;
  lastDecisionNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockRequestItem {
  id: string;
  requestId: string;
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  requestedQty: number;
  approvedQty: number;
  notes?: string;
  updatedAt?: unknown;
}

export interface ApprovalRecord {
  id: string;
  requestId: string;
  stepOrder: number;
  stepLabel: string;
  approverRole: string;
  decision:
    | 'SUBMITTED'
    | 'APPROVED'
    | 'PARTIALLY_APPROVED'
    | 'REVISION_REQUIRED'
    | 'REJECTED'
    | 'CANCELLED';
  actorUid: string;
  actorName: string;
  actorEmail: string;
  notes: string;
  decidedAt?: unknown;
}

export type DistributionOrderStatus =
  | 'ISSUED'
  | 'PICKING'
  | 'PACKED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

export interface DistributionOrder {
  id: string;
  doNo: string;
  requestId?: string;
  requestNo?: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  fromBranchId: string;
  toWarehouseId: string;
  toWarehouseName: string;
  toBranchId: string;
  toBranchName: string;
  suratJalanNo: string;
  packingListNo?: string;
  status: DistributionOrderStatus;
  totalLines: number;
  totalQty: number;
  notes?: string;
  issuedByUid: string;
  issuedByEmail: string;
  pickedByEmail?: string;
  packedByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DistributionItem {
  id: string;
  doId: string;
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  locationCode: string;
  allocatedQty: number;
  pickedQty: number;
  packedQty: number;
  updatedAt?: unknown;
}

export type ShipmentStatus =
  | 'READY'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'ARRIVED'
  | 'DELIVERED'
  | 'ISSUE_REPORTED';

export interface Shipment {
  id: string;
  shipmentNo: string;
  doId: string;
  doNo: string;
  requestId?: string;
  suratJalanNo: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  fromBranchId: string;
  toWarehouseId: string;
  toWarehouseName: string;
  toBranchId: string;
  toBranchName: string;
  carrierName: string;
  trackingNo: string;
  driverName?: string;
  vehiclePlate?: string;
  estimatedArrival?: string;
  status: ShipmentStatus;
  totalQty: number;
  dispatchedByUid: string;
  dispatchedByEmail: string;
  receivedByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShipmentEvent {
  id: string;
  shipmentId: string;
  eventType: 'DISPATCHED' | 'IN_TRANSIT' | 'ARRIVED' | 'DELIVERED' | 'ISSUE_REPORTED';
  location: string;
  description: string;
  actorUid: string;
  actorEmail: string;
  eventAt?: unknown;
}

export interface GoodsReceipt {
  id: string;
  receiptNo: string;
  receiptType: 'BRANCH_DISTRIBUTION' | 'WAREHOUSE_INBOUND';
  doId?: string;
  doNo?: string;
  shipmentId?: string;
  shipmentNo?: string;
  requestId?: string;
  warehouseId: string;
  warehouseName: string;
  branchId: string;
  sourceRefNo: string;
  status: 'RECEIVED' | 'DISCREPANCY_REPORTED';
  totalExpectedQty: number;
  totalReceivedQty: number;
  totalDamagedQty: number;
  discrepancyNotes?: string;
  receivedByUid: string;
  receivedByEmail: string;
  createdAt?: unknown;
}

export interface GoodsReceiptItem {
  id: string;
  receiptId: string;
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  expectedQty: number;
  receivedQty: number;
  damagedQty: number;
  conditionNotes?: string;
  createdAt?: unknown;
}

export type AssetCondition = 'GOOD' | 'FAIR' | 'POOR' | 'DAMAGED';

export type AssetStatus =
  | 'AVAILABLE'
  | 'ASSIGNED'
  | 'IN_USE'
  | 'UNDER_MAINTENANCE'
  | 'DAMAGED'
  | 'LOST'
  | 'DISPOSED';

export interface Asset {
  id: string;
  assetCode: string;
  name: string;
  categoryId: string;
  categoryName: string;
  brand: string;
  model: string;
  serialNumber: string;
  qrPayload: string;
  purchaseDate: string;
  purchasePrice: number;
  condition: AssetCondition;
  status: AssetStatus;
  branchId: string;
  branchName: string;
  regionId: string;
  departmentId?: string;
  departmentName?: string;
  warehouseId?: string;
  locationLabel: string;
  custodianName?: string;
  custodianEmail?: string;
  warrantyUntil?: string;
  warrantyProvider?: string;
  documentRef?: string;
  notes?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AssignmentType = 'ASSIGN' | 'TRANSFER' | 'RETURN';

export interface AssetAssignment {
  id: string;
  handoverNo: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  serialNumber: string;
  assignmentType: AssignmentType;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  toDepartmentId?: string;
  toDepartmentName?: string;
  toWarehouseId?: string;
  toLocationLabel: string;
  fromCustodian?: string;
  toCustodian: string;
  toCustodianEmail?: string;
  notes?: string;
  actorUid: string;
  actorEmail: string;
  assignedAt?: unknown;
}

export type MaintenanceType = 'PREVENTIVE' | 'REPAIR' | 'CALIBRATION' | 'INSPECTION';
export type MaintenanceStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface MaintenanceRecord {
  id: string;
  ticketNo: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  serialNumber: string;
  branchId: string;
  branchName: string;
  maintenanceType: MaintenanceType;
  priority: RequestPriority;
  scheduledDate: string;
  completedDate?: string;
  vendorName: string;
  technicianName?: string;
  issueDescription: string;
  resolutionNotes?: string;
  estimatedCost: number;
  actualCost: number;
  status: MaintenanceStatus;
  createdByUid: string;
  createdByEmail: string;
  completedByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';
export type NotificationCategory = 'STOCK' | 'APPROVAL' | 'SHIPMENT' | 'ASSET' | 'SYSTEM';
export type NotificationStatus = 'UNREAD' | 'READ' | 'RESOLVED';

export interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  category: NotificationCategory;
  targetBranchId: string;
  linkModule: NavModuleId | string;
  status: NotificationStatus;
  createdByUid: string;
  createdByEmail: string;
  acknowledgedByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OfflineQueueItem {
  id: string;
  kind: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
  warehouseId: string;
  warehouseName: string;
  itemId: string;
  sku: string;
  itemName: string;
  qtyDelta: number;
  referenceNo: string;
  reason: string;
  createdAtIso: string;
  syncStatus: 'PENDING' | 'SYNCED' | 'FAILED';
  errorMessage?: string;
}

export interface AuditLog {
  id: string;
  module: string;
  action: 'CREATE' | 'UPDATE' | 'SOFT_DELETE' | 'ROLE_CHANGE' | 'STOCK_TX' | 'BOOTSTRAP';
  entityType: string;
  entityId: string;
  branchId: string;
  summary: string;
  beforeSummary?: string;
  afterSummary?: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: unknown;
}

export type NavModuleId =
  | 'national-dashboard'
  | 'item-master'
  | 'stock-overview'
  | 'stock-movement'
  | 'stock-opname'
  | 'inter-branch-stock'
  | 'asset-register'
  | 'asset-assignment'
  | 'asset-maintenance'
  | 'warehouse-directory'
  | 'warehouse-locations'
  | 'receiving-dock'
  | 'picking-packing'
  | 'request-management'
  | 'approval-center'
  | 'distribution-orders'
  | 'shipment-tracking'
  | 'goods-receiving'
  | 'stock-transfer'
  | 'national-reports'
  | 'branch-reports'
  | 'audit-logs'
  | 'organization-management'
  | 'user-management'
  | 'roles-permissions'
  | 'notification-center'
  | 'system-settings'
  | 'architecture-blueprint';
