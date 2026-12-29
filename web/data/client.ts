// Owns same-origin requests, cancellation and response checks for the static dashboard.
import { operations } from "./contract.ts";
import type {
  AdminProject, AdminUser, ChangeMyPasswordInput, ChangeMyPasswordOutput, CreateUserInput, CreateUserOutput,
  DeleteSshKeyInput, DeleteSshKeyOutput, DeleteUserInput, DeleteUserOutput, EventEnvelope,
  GetAuthConfigOutput, GetClusterStatusOutput, GetMeOutput, GetProjectSummaryInput, GetProjectSummaryOutput,
  GetQuotaDefaultsOutput, GetSessionOutput, GetSettingsOutput, GetSshKeyInput, GetSshKeyOutput, GetSsoConfigOutput,
  ListAllProjectsInput, ListAllProjectsOutput, ListMembersInput, ListMembersOutput, ListSshKeysInput,
  ListSshKeysOutput, ListUsersInput, ListUsersOutput, LoginInput, LoginOutput, ListProjectsInput,
  ListProjectsOutput, LogoutOutput, Me, Member, Project, ProjectSummary, Quotas, QuotaDefaults,
  GetProjectInput, GetProjectOutput, ClusterConfig, GetClusterConfigOutput, Node, Size,
  Image, AdminImage, ImageDestination, CatalogRelease, Page, Operation, Recipe, Device,
  ListDevicesInput, ListDevicesOutput, UpdateDeviceInput, UpdateDeviceOutput,
  AdminIpPool, ReservedRange, ListReservedRangesInput, ListReservedRangesOutput,
  HostInterface, ListNodeInterfacesInput, ListNodeInterfacesOutput, CreateIpPoolInput, CreateIpPoolOutput,
  ListAdminIpPoolsInput, ListAdminIpPoolsOutput, GetReservedRangeInput, GetReservedRangeOutput,
  GetIpPoolInput, GetIpPoolOutput, CreateReservedRangeInput, CreateReservedRangeOutput,
  DeleteReservedRangeInput, DeleteReservedRangeOutput, UpdateIpPoolInput, UpdateIpPoolOutput,
  DeleteIpPoolInput, DeleteIpPoolOutput,
  ListRecipesInput, ListRecipesOutput, CreateRecipeInput, CreateRecipeOutput, GetRecipeFileInput,
  GetRecipeFileOutput, SetRecipeFileInput, SetRecipeFileOutput, DeleteRecipeInput, DeleteRecipeOutput,
  ListCatalogReleasesInput, ListCatalogReleasesOutput, RefreshImageCatalogInput, RefreshImageCatalogOutput,
  EnableImageReleaseInput, EnableImageReleaseOutput, ListImageDestinationsInput, ListImageDestinationsOutput,
  ListAdminImagesInput, ListAdminImagesOutput, UpdateImageInput, UpdateImageOutput, DeleteImageInput, DeleteImageOutput,
  CreateImageInput, CreateImageOutput, UploadImageFileInput, UploadImageFileOutput,
  ListSizesInput, ListSizesOutput, CreateSizeInput, CreateSizeOutput, UpdateSizeInput, UpdateSizeOutput,
  DeleteSizeInput, DeleteSizeOutput,
  ListNodesInput, ListNodesOutput, GetNodeInput, GetNodeOutput, UpdateNodeInput, UpdateNodeOutput,
  RemoveNodeInput, RemoveNodeOutput,
  CreateJoinTokenInput, CreateJoinTokenOutput,
  ListStoragePoolsInput, ListStoragePoolsOutput, StoragePool, UpdateStoragePoolInput, UpdateStoragePoolOutput,
  UpdateClusterConfigInput, UpdateClusterConfigOutput,
  AccountSummaryList, AddMemberInput, AddMemberOutput, CreateProjectInput, CreateProjectOutput,
  UpdateProjectInput, UpdateProjectOutput, DeleteProjectInput, DeleteProjectOutput,
  ChangeMemberRoleInput, ChangeMemberRoleOutput, RemoveMemberInput, RemoveMemberOutput,
  CreateSshKeyInput, CreateSshKeyOutput, GetQuotasInput, GetQuotasOutput, GetUserInput, GetUserOutput,
  SearchAccountsInput, SearchAccountsOutput, SetQuotasInput, SetQuotasOutput,
  CancelOperationInput, CancelOperationOutput, GetClusterOverviewOutput, GetOperationInput,
  GetOperationOutput, ListNotificationsInput, ListNotificationsOutput, ListOperationsInput,
  ListOperationsOutput, MarkNotificationsReadInput, MarkNotificationsReadOutput,
  ResetUserPasswordInput, ResetUserPasswordOutput, SetQuotaDefaultsInput, SetQuotaDefaultsOutput, SetSsoConfigInput,
  Settings, StartOidcInput, StreamEventsInput, UpdateMeInput, UpdateMeOutput, UpdateSettingsInput, UpdateSettingsOutput,
  UpdateUserInput, UpdateUserOutput,
} from "./contract.ts";

// The displayable fields projected from a Problem violation.
export type FieldViolation = { field?: string; message: string };

export class ApiError extends Error {
  readonly status: number;

  readonly requestId?: string;

  readonly violations: readonly FieldViolation[];

  readonly code?: string;

  readonly detail?: string;

  constructor(status: number, requestId?: string, violations: readonly FieldViolation[] = [], code?: string, detail?: string) {
    super(status ? `Request failed (HTTP ${status})` : "Invalid response");
    this.status = status;
    this.requestId = requestId;
    this.violations = violations;
    this.code = code;
    this.detail = detail;
  }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function validId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function timestamp(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isJoinToken(value: unknown): value is CreateJoinTokenOutput {
  return object(value) && validId(value.id) && timestamp(value.expires_at)
    && [value.token, value.command, value.cluster_name, value.vip_address]
      .every(field => typeof field === "string" && field.trim().length > 0)
    && (value.ca_sha256 === undefined || typeof value.ca_sha256 === "string");
}

function isPage(value: unknown): value is ListProjectsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every((p: unknown) => object(p) && validId(p.id)
      && typeof p.name === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(p.name)
      && timestamp(p.created_at)
      && (p.my_role == null || ["owner", "member", "viewer"].some(role => p.my_role === role))
      && (p.description == null || typeof p.description === "string")
      && (p.etag === undefined || typeof p.etag === "string")
      && (p.created_by == null || (object(p.created_by) && validId(p.created_by.id)
        && typeof p.created_by.name === "string")));
}

function isAdminUser(value: unknown): value is AdminUser {
  if (!hasAccountIdentity(value)) return false;
  const { projects_created, max_projects, over_limit } = value as Record<string, unknown>;
  return (projects_created === undefined || (typeof projects_created === "number"
    && Number.isSafeInteger(projects_created) && projects_created >= 0))
    && (max_projects === undefined || max_projects === null || (typeof max_projects === "number"
      && Number.isSafeInteger(max_projects) && max_projects >= 0))
    && (over_limit === undefined || typeof over_limit === "boolean");
}

function isUserList(value: unknown): value is ListUsersOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => isAdminUser(item));
}

// G15 keys carry the public material only; the type and last use stay optional readings.
function isSshKey(value: unknown): value is GetSshKeyOutput {
  return object(value) && validId(value.id)
    && typeof value.name === "string" && typeof value.public_key === "string"
    && typeof value.fingerprint === "string" && timestamp(value.created_at)
    && (value.type === undefined || typeof value.type === "string")
    && (value.last_used_at == null || timestamp(value.last_used_at))
    && (value.etag === undefined || typeof value.etag === "string");
}

function isSshKeyList(value: unknown): value is ListSshKeysOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => isSshKey(item));
}

// O10 members pair an account identity with the project role and their activity readings.
function isMember(value: unknown): value is Member {
  if (!object(value) || !hasAccountIdentity(value.account) || !timestamp(value.added_at)) return false;
  const { role, added_by, last_active_at, etag } = value as Record<string, unknown>;
  return (role === "owner" || role === "member" || role === "viewer")
    && (added_by == null || (object(added_by) && validId(added_by.id)
      && typeof added_by.name === "string"))
    && (last_active_at == null || timestamp(last_active_at))
    && (etag === undefined || typeof etag === "string");
}

function isMemberList(value: unknown): value is ListMembersOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => isMember(item));
}

// G22 creates one project; the shared project shape and its name pattern are the contract.
function isProject(value: unknown): value is CreateProjectOutput {
  return object(value) && validId(value.id)
    && typeof value.name === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(value.name)
    && timestamp(value.created_at)
    && (value.description == null || typeof value.description === "string")
    && (value.my_role == null || value.my_role === "owner"
      || value.my_role === "member" || value.my_role === "viewer")
    && (value.created_by == null || (object(value.created_by) && validId(value.created_by.id)
      && typeof value.created_by.name === "string"))
    && (value.etag === undefined || typeof value.etag === "string");
}

// O11 searches accounts into the shared page shape of account summaries.
function isAccountSummaryList(value: unknown): value is SearchAccountsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => hasAccountIdentity(item));
}

// O13 keeps one line per quota resource with its source; caps are nullable.
function isQuotas(value: unknown): value is GetQuotasOutput {
  return object(value) && validId(value.project_id) && Array.isArray(value.lines)
    && value.lines.every(line => object(line)
      && ["millivcpu", "ram_mib", "disk_gib", "public_ip", "orbs", "sparks", "cubes"]
        .some(resource => line.resource === resource)
      && typeof line.used === "number" && Number.isFinite(line.used)
      && (line.cap == null || (typeof line.cap === "number" && Number.isFinite(line.cap)))
      && (line.source === "project" || line.source === "cluster_default" || line.source === "none"))
    && (value.etag === undefined || typeof value.etag === "string");
}

// G23 operations carry their state, target and ordered steps.
function isOperation(value: unknown): value is GetOperationOutput {
  if (!object(value) || !validId(value.id) || typeof value.kind !== "string") return false;
  const { state, target, steps, created_at } = value as Record<string, unknown>;
  return (state === "queued" || state === "running" || state === "succeeded"
      || state === "failed" || state === "cancelled")
    && object(target) && typeof target.type === "string" && typeof target.id === "string"
    && Array.isArray(steps) && steps.every(step => object(step)
      && typeof step.seq === "number" && typeof step.name === "string"
      && (step.state === "pending" || step.state === "running" || step.state === "done"
        || step.state === "failed" || step.state === "skipped"))
    && object(value.created_by) && typeof value.created_by.name === "string"
    && timestamp(created_at);
}

function isOperationList(value: unknown): value is ListOperationsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => isOperation(item));
}

// G11 notifications stay one flat record; the link is optional.
function isNotification(value: unknown): value is NotificationLike {
  return object(value) && typeof value.id === "number" && Number.isSafeInteger(value.id)
    && typeof value.title === "string" && typeof value.body === "string"
    && timestamp(value.created_at) && typeof value.read === "boolean"
    && (value.link == null || typeof value.link === "string");
}

function isNotificationList(value: unknown): value is ListNotificationsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => isNotification(item));
}

type NotificationLike = ListNotificationsOutput["items"][number];

// A1 overview nests the cluster status and its capacity readings.
function isClusterOverview(value: unknown): value is GetClusterOverviewOutput {
  return object(value) && isClusterStatus(value.status) && object(value.capacity)
    && (value.pools === undefined || Array.isArray(value.pools))
    && (value.nodes === undefined || Array.isArray(value.nodes))
    && (value.open_incidents === undefined || Array.isArray(value.open_incidents));
}

// Project settings and default quotas carry nullable caps.
function isCap(value: unknown) {
  return value === undefined || value === null
    || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

function isDevice(value: unknown): value is Device {
  if (!object(value)) return false;
  const { id, node, pci_address, vendor_id, description, state, etag, project, attached_to, node_up } = value;
  const ref = (v: unknown) => object(v) && typeof v.id === "string" && typeof v.name === "string";
  return typeof id === "string" && ref(node) && typeof pci_address === "string"
    && typeof vendor_id === "string" && typeof description === "string"
    && (value.class == null || typeof value.class === "string")
    && (state === "found" || state === "assignable" || state === "assigned" || state === "attached")
    && (project == null || ref(project)) && (attached_to == null || ref(attached_to))
    && (node_up === undefined || typeof node_up === "boolean")
    && (etag === undefined || typeof etag === "string");
}

function isNetworkRef(value: unknown) {
  return object(value) && validId(value.id) && typeof value.name === "string";
}

function isReservedRange(value: unknown): value is ReservedRange {
  return object(value) && validId(value.id) && typeof value.cidr === "string"
    && typeof value.label === "string" && timestamp(value.created_at)
    && (value.conflicting_vpcs === undefined
      || (Array.isArray(value.conflicting_vpcs) && value.conflicting_vpcs.every(isNetworkRef)));
}

function isHostInterface(value: unknown): value is HostInterface {
  return object(value) && typeof value.name === "string" && typeof value.link_up === "boolean"
    && (value.vlan_id === undefined || (typeof value.vlan_id === "number"
      && Number.isInteger(value.vlan_id) && value.vlan_id >= 1 && value.vlan_id <= 4094));
}

function isAdminIpPool(value: unknown): value is AdminIpPool {
  return object(value) && validId(value.id)
    && [value.name, value.subnet_cidr, value.range_start, value.range_end].every(field => typeof field === "string")
    && typeof value.is_default === "boolean" && Array.isArray(value.nodes) && value.nodes.every(isNetworkRef)
    && Array.isArray(value.bindings) && value.bindings.every(binding =>
      object(binding) && validId(binding.node_id) && typeof binding.interface === "string")
    && [value.size, value.in_use].every(count => count === undefined
      || (typeof count === "number" && Number.isSafeInteger(count) && count >= 0))
    && (value.etag === undefined || typeof value.etag === "string");
}

function isRecipe(value: unknown): value is Recipe {
  if (!object(value)) return false;
  const { id, name, title, versions, etag } = value as Record<string, unknown>;
  return typeof id === "string" && typeof name === "string" && typeof title === "string"
    && Array.isArray(versions) && versions.every((version: unknown) => typeof version === "string")
    && (etag === undefined || typeof etag === "string");
}

function isImage(value: unknown): value is Image {
  if (!object(value)) return false;
  const { id, name, location, size_bytes, state, enabled, uploaded_at, etag } = value as Record<string, unknown>;
  return typeof id === "string" && typeof name === "string"
    && (location === "nas" || location === "node")
    && typeof size_bytes === "number" && typeof state === "string"
    && typeof enabled === "boolean" && typeof uploaded_at === "string"
    && (etag === undefined || typeof etag === "string");
}

function isPageOf<T>(value: unknown, guard: (item: unknown) => item is T): value is Page & { items: T[] } {
  return object(value) && Array.isArray((value as Record<string, unknown>).items)
    && (value as { items: unknown[] }).items.every(guard);
}

function isSize(value: unknown): value is Size {
  if (!object(value)) return false;
  const { id, series, name, full_name, millivcpu, ram_mib, workload_count, etag } = value as Record<string, unknown>;
  return typeof id === "string" && typeof series === "string" && typeof name === "string"
    && typeof full_name === "string" && typeof millivcpu === "number" && typeof ram_mib === "number"
    && (workload_count === undefined || typeof workload_count === "number")
    && (etag === undefined || typeof etag === "string");
}

function isNode(value: unknown): value is Node {
  if (!object(value)) return false;
  const { id, name, role, is_leader, health, cpu_threads, ram_mib, joined_at, etag } = value as Record<string, unknown>;
  return typeof id === "string" && typeof name === "string"
    && (role === "voter" || role === "learner" || role === "compute")
    && typeof is_leader === "boolean"
    && (health === "ready" || health === "unreachable" || health === "upgrading" || health === "joining")
    && typeof cpu_threads === "number" && typeof ram_mib === "number" && typeof joined_at === "string"
    && (etag === undefined || typeof etag === "string");
}

function isStoragePool(value: unknown): value is StoragePool {
  if (!object(value)) return false;
  const { id, name, node, size_bytes, used_bytes, state, etag } = value;
  return typeof id === "string" && typeof name === "string"
    && object(node) && typeof node.id === "string" && typeof node.name === "string"
    && Number.isFinite(size_bytes) && Number.isFinite(used_bytes)
    && (state === "healthy" || state === "warning" || state === "blocked" || state === "unknown")
    && (etag === undefined || typeof etag === "string");
}

function isClusterConfig(value: unknown): value is ClusterConfig {
  if (!object(value)) return false;
  const { voter_target, promotion_wait_s, lease_ms, election_timeout_ms, drift_margin_ms, underlay_mtu,
    vip_address, nephos_vip, etag } = value as Record<string, unknown>;
  for (const member of [voter_target, promotion_wait_s, lease_ms, election_timeout_ms, drift_margin_ms, underlay_mtu, etag]) {
    if (member !== undefined && typeof member !== "number" && typeof member !== "string") return false;
  }
  if (vip_address !== undefined && typeof vip_address !== "string") return false;
  if (nephos_vip !== undefined && nephos_vip !== null) {
    if (!object(nephos_vip)) return false;
    const { address, prefix_len, vlan_id } = nephos_vip as Record<string, unknown>;
    if (typeof address !== "string" || typeof prefix_len !== "number" || typeof vlan_id !== "number") return false;
  }
  return true;
}

function isSettings(value: unknown): value is Settings {
  if (!object(value)) return false;
  const { placement, projects, etag } = value;
  if (etag !== undefined && typeof etag !== "string") return false;
  if (placement !== undefined && !isPlacementSettings(placement)) return false;
  if (projects === undefined) return true;
  if (!object(projects)) return false;
  const { allow_project_creation, default_max_projects } = projects as Record<string, unknown>;
  return (allow_project_creation === undefined || typeof allow_project_creation === "boolean")
    && isCap(default_max_projects);
}

function isPlacementSettings(value: unknown): value is NonNullable<Settings["placement"]> {
  if (!object(value)) return false;
  const ratios = [value.cpu_overcommit, value.disk_overcommit, value.live_growth_factor];
  const weights = [value.control_plane_cpu_weight, value.system_cpu_weight, value.workload_cpu_weight];
  const ramReserves = [value.host_reserve_base_mib, value.host_reserve_per_vm_mib];
  return ratios.every(ratio => ratio === undefined || (typeof ratio === "number" && Number.isFinite(ratio) && ratio >= 1))
    && weights.every(weight => weight === undefined
      || (typeof weight === "number" && Number.isInteger(weight) && weight >= 1 && weight <= 10_000))
    && ramReserves.every(reserve => reserve === undefined || Number.isSafeInteger(reserve))
    && isCap(value.host_reserve_millivcpu) && value.host_reserve_millivcpu !== null;
}

function isQuotaDefaults(value: unknown): value is QuotaDefaults {
  if (!object(value)) return false;
  const { millivcpu, ram_mib, disk_gib, public_ip, etag } = value as Record<string, unknown>;
  return isCap(millivcpu) && isCap(ram_mib) && isCap(disk_gib) && isCap(public_ip)
    && (etag === undefined || typeof etag === "string");
}

function isAdminProject(value: unknown): value is AdminProject {
  if (!object(value) || !validId(value.id) || typeof value.name !== "string"
    || !/^[a-z][a-z0-9-]{0,62}$/.test(value.name) || !timestamp(value.created_at)) return false;
  const { caps, uses_defaults, created_by } = value as Record<string, unknown>;
  if (uses_defaults !== undefined && typeof uses_defaults !== "boolean") return false;
  if (created_by != null && !(object(created_by) && validId(created_by.id)
    && typeof created_by.name === "string")) return false;
  if (caps === undefined) return true;
  if (!object(caps)) return false;
  return isCap(caps.millivcpu) && isCap(caps.ram_mib) && isCap(caps.disk_gib) && isCap(caps.public_ip);
}

function isAdminProjectList(value: unknown): value is ListAllProjectsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(isAdminProject);
}

function hasAccountIdentity(value: unknown) {
  return object(value) && validId(value.id)
    && typeof value.username === "string" && typeof value.display_name === "string"
    && (value.kind === "local" || value.kind === "sso" || value.kind === "iam");
}

function isSession(value: unknown): value is LoginOutput {
  return object(value) && typeof value.is_admin === "boolean" && timestamp(value.expires_at)
    && (value.auth === "session" || value.auth === "token")
    && (value.csrf_token === undefined || typeof value.csrf_token === "string")
    && hasAccountIdentity(value.account);
}

function isMe(value: unknown): value is GetMeOutput {
  if (!object(value) || !object(value.account) || !hasAccountIdentity(value.account)
    || typeof value.account.is_admin !== "boolean" || !timestamp(value.account.created_at)
    || typeof value.can_create_projects !== "boolean" || !object(value.project_limit)) return false;
  const { max_projects, created_projects, over_limit } = value.project_limit;
  return (max_projects == null || (typeof max_projects === "number" && Number.isSafeInteger(max_projects) && max_projects >= 0))
    && typeof created_projects === "number" && Number.isSafeInteger(created_projects) && created_projects >= 0
    && typeof over_limit === "boolean";
}

function isAuthConfig(value: unknown): value is GetAuthConfigOutput {
  return object(value) && typeof value.cluster_name === "string" && typeof value.nephos_version === "string"
    && object(value.sso) && typeof value.sso.enabled === "boolean"
    && (value.sso.button_label == null || typeof value.sso.button_label === "string");
}

function isSsoConfig(value: unknown): value is GetSsoConfigOutput {
  return object(value)
    && (value.enabled === undefined || typeof value.enabled === "boolean")
    && (value.issuer === undefined || value.issuer === null || typeof value.issuer === "string")
    && (value.client_id === undefined || value.client_id === null || typeof value.client_id === "string")
    && (value.client_secret === undefined || typeof value.client_secret === "string")
    && (value.client_secret_set === undefined || typeof value.client_secret_set === "boolean")
    && (value.button_label === undefined || value.button_label === null || typeof value.button_label === "string")
    && (value.etag === undefined || typeof value.etag === "string");
}

// The G17 dashboard reads: cluster status, project summary and one SSE envelope.
function isClusterStatus(value: unknown): value is GetClusterStatusOutput {
  if (!object(value)) return false;
  const { quorum, status, voters_up, voters, nodes_up, nodes, leader, nephos_version, term } =
    value as Record<string, unknown>;
  return (quorum === "holds" || quorum === "lost")
    && (status === "healthy" || status === "degraded" || status === "read_only")
    && [voters_up, voters, nodes_up, nodes].every(count => typeof count === "number"
      && Number.isSafeInteger(count) && count >= 0)
    && (leader === undefined || leader === null || (object(leader) && validId(leader.id)
      && typeof leader.name === "string"))
    && (nephos_version === undefined || typeof nephos_version === "string")
    && (term === undefined || (typeof term === "number" && Number.isSafeInteger(term)));
}

function isProjectSummary(value: unknown): value is ProjectSummary {
  if (!object(value) || !object(value.project) || !object(value.quotas) || !object(value.counts)) return false;
  const project = value.project as Record<string, unknown>;
  const quotas = value.quotas as Record<string, unknown>;
  if (!validId(project.id) || typeof project.name !== "string" || !timestamp(project.created_at)) return false;
  if (!validId(quotas.project_id) || !Array.isArray(quotas.lines)) return false;
  if (project.my_role != null && !["owner", "member", "viewer"].includes(String(project.my_role))) return false;
  return Object.values(value.counts).every(group => {
    if (!object(group)) return false;
    const total = (group as Record<string, unknown>).total;
    return typeof total === "number" && Number.isSafeInteger(total) && total >= 0;
  });
}

function isEventEnvelope(value: unknown): value is EventEnvelope {
  return object(value) && typeof value.type === "string" && timestamp(value.at) && object(value.data);
}

export function startOidcUrl({ return_to }: StartOidcInput) {
  const { url } = operations.startOidc;
  return return_to === undefined ? url : `${url}?${new URLSearchParams({ return_to })}`;
}

function safeRequestId(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value) ? value : undefined;
}

function readViolations(problem: Record<string, unknown>) {
  if (!Array.isArray(problem.violations)) return [];
  return problem.violations.flatMap((value: unknown): FieldViolation[] => {
    if (!object(value) || typeof value.code !== "string" || typeof value.message !== "string"
      || !value.message.trim()) return [];
    return [typeof value.field === "string"
      ? { field: value.field, message: value.message }
      : { message: value.message }];
  });
}

// The session's CSRF token seeds the double-submit header on unsafe requests. Login and the
// session read refresh it; the dashboard never stores it anywhere else.
let csrfToken: string | undefined;

export function setCsrfToken(token?: string) {
  csrfToken = token;
}

export function createClient(send: typeof fetch = globalThis.fetch.bind(globalThis)) {
  async function checked(url: string, options: RequestInit) {
    const method = (options.method ?? "GET").toUpperCase();
    const headers: Record<string, string> = { ...(options.headers as Record<string, string> | undefined) };
    // Double submit: the API requires the token on cookie-authenticated unsafe methods.
    if (csrfToken !== undefined && method !== "GET" && method !== "HEAD") {
      headers["X-CSRF-Token"] = csrfToken;
    }
    const response = await send(url, {
      ...options, headers, credentials: "same-origin", mode: "same-origin", cache: "no-store", redirect: "error",
    });
    const headerId = safeRequestId(response.headers.get("X-Request-Id"));
    if (!response.ok) {
      const problem: unknown = await response.json().catch(() => undefined);
      const problemId = object(problem) ? safeRequestId(problem.request_id) : undefined;
      const isProblem = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase()
        === "application/problem+json";
      const violations = isProblem && object(problem) ? readViolations(problem) : [];
      const code = isProblem && object(problem) && typeof problem.code === "string" ? problem.code : undefined;
      const detail = isProblem && object(problem) && typeof problem.detail === "string" ? problem.detail : undefined;
      throw new ApiError(response.status, headerId ?? problemId, violations, code, detail);
    }
    return { response, headerId };
  }

  async function request(url: string, options: RequestInit) {
    const { response, headerId } = await checked(url, options);
    try {
      // Conditional reads and optimistic concurrency carry their tag on the header.
      return { body: await response.json(), requestId: headerId, etag: response.headers.get("ETag") ?? undefined };
    } catch (error) {
      if (error instanceof SyntaxError) throw new ApiError(0, headerId);
      throw error;
    }
  }

  async function networkList<T>(operation: { url: string; method: "GET" },
    input: ListReservedRangesInput, guard: (item: unknown) => item is T, signal?: AbortSignal) {
    const { url, method } = operation;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
    if (!isPageOf(body, guard) || (body.next_page_token != null && typeof body.next_page_token !== "string")) {
      throw new ApiError(0, requestId);
    }
    return body;
  }

  return {
    async getAuthConfig(signal?: AbortSignal): Promise<GetAuthConfigOutput> {
      const { url, method } = operations.getAuthConfig;
      const { body, requestId } = await request(url, { method, signal });
      if (!isAuthConfig(body)) throw new ApiError(0, requestId);
      return body;
    },
    async getSession(signal?: AbortSignal): Promise<GetSessionOutput> {
      const { url, method } = operations.getSession;
      const { body, requestId } = await request(url, { method, signal });
      if (!isSession(body)) throw new ApiError(0, requestId);
      if (body.csrf_token !== undefined) csrfToken = body.csrf_token;
      return body;
    },
    // The Me concurrency tag lives only in the ETag header; updateMe sends it back as If-Match.
    async getMe(signal?: AbortSignal): Promise<GetMeOutput & { etag?: string }> {
      const { url, method } = operations.getMe;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isMe(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async updateMe(input: UpdateMeInput, signal?: AbortSignal): Promise<UpdateMeOutput & { etag?: string }> {
      const { url, method } = operations.updateMe;
      // The merge patch carries the changed fields; the etag rides along as If-Match for 412 handling.
      const body = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "etag"));
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const { body: saved, requestId, etag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isMe(saved)) throw new ApiError(0, requestId);
      return etag === undefined ? saved : { ...saved, etag };
    },
    async changeMyPassword(input: ChangeMyPasswordInput, signal?: AbortSignal): Promise<ChangeMyPasswordOutput> {
      const { url, method } = operations.changeMyPassword;
      // The 204 reply carries no body; only the settled status confirms the change.
      await checked(url, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
    },
    async login(input: LoginInput, signal?: AbortSignal): Promise<LoginOutput> {
      const { url, method } = operations.login;
      const { body, requestId } = await request(url, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      if (!isSession(body)) throw new ApiError(0, requestId);
      if (body.csrf_token !== undefined) csrfToken = body.csrf_token;
      return body;
    },
    async logout(signal?: AbortSignal): Promise<LogoutOutput> {
      const { url, method } = operations.logout;
      // The 204 reply carries no body; only the settled status confirms the sign-out.
      await checked(url, { method, signal });
    },
    async getSsoConfig(signal?: AbortSignal): Promise<GetSsoConfigOutput> {
      const { url, method } = operations.getSsoConfig;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isSsoConfig(body)) throw new ApiError(0, requestId);
      return body.etag === undefined && etag !== undefined ? { ...body, etag } : body;
    },
    async setSsoConfig(input: SetSsoConfigInput, signal?: AbortSignal): Promise<GetSsoConfigOutput> {
      const { url, method } = operations.setSsoConfig;
      // Read-only fields never travel in the request body; the etag returns as If-Match.
      const body = Object.fromEntries(Object.entries(input)
        .filter(([key]) => key !== "etag" && key !== "client_secret_set"));
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const { body: saved, requestId, etag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isSsoConfig(saved)) throw new ApiError(0, requestId);
      return saved.etag === undefined && etag !== undefined ? { ...saved, etag } : saved;
    },
    async listProjects(input: ListProjectsInput = {}, signal?: AbortSignal): Promise<ListProjectsOutput> {
      const { url, method } = operations.listProjects;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isPage(body)) throw new ApiError(0, requestId);
      return body;
    },
    async listUsers(input: ListUsersInput = {}, signal?: AbortSignal): Promise<ListUsersOutput> {
      const { url, method } = operations.listUsers;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isUserList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async createUser(input: CreateUserInput, signal?: AbortSignal): Promise<CreateUserOutput> {
      const { url, method } = operations.createUser;
      const { idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      // Retried creates reuse one key so a duplicate POST cannot mint two accounts.
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: saved, requestId } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isAdminUser(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    async updateUser(input: UpdateUserInput, signal?: AbortSignal): Promise<UpdateUserOutput> {
      const { url, method } = operations.updateUser;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const body = Object.fromEntries(Object.entries(input)
        .filter(([key]) => key !== "user" && key !== "etag"));
      const { body: saved, requestId } = await request(url.replace("{user}", encodeURIComponent(input.user)), {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isAdminUser(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    async deleteUser(input: DeleteUserInput, signal?: AbortSignal): Promise<DeleteUserOutput> {
      const { url, method } = operations.deleteUser;
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      await checked(url.replace("{user}", encodeURIComponent(input.user)), { method, signal, headers });
    },
    async resetUserPassword(input: ResetUserPasswordInput, signal?: AbortSignal): Promise<ResetUserPasswordOutput> {
      const { url, method } = operations.resetUserPassword;
      // The 204 reply carries no body; only the settled status confirms the reset.
      const body = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "user"));
      await checked(url.replace("{user}", encodeURIComponent(input.user)), {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
    },
    async listSshKeys(input: ListSshKeysInput = {}, signal?: AbortSignal): Promise<ListSshKeysOutput> {
      const { url, method } = operations.listSshKeys;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isSshKeyList(body)) throw new ApiError(0, requestId);
      return body;
    },
    // The G20 drawer reads one key; its ETag header supports the conditional delete review.
    async getSshKey(input: GetSshKeyInput, signal?: AbortSignal): Promise<GetSshKeyOutput & { etag?: string }> {
      const { url, method } = operations.getSshKey;
      const { body, requestId, etag } = await request(
        url.replace("{key}", encodeURIComponent(input.key)), { method, signal },
      );
      if (!isSshKey(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async deleteSshKey(input: DeleteSshKeyInput, signal?: AbortSignal): Promise<DeleteSshKeyOutput> {
      const { url, method } = operations.deleteSshKey;
      // The bodyless delete carries its concurrency tag as If-Match; 412 means review first.
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      await checked(url.replace("{key}", encodeURIComponent(input.key)), { method, signal, headers });
    },
    async getSettings(signal?: AbortSignal): Promise<GetSettingsOutput> {
      const { url, method } = operations.getSettings;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isSettings(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async updateSettings(input: UpdateSettingsInput, signal?: AbortSignal): Promise<UpdateSettingsOutput> {
      const { url, method } = operations.updateSettings;
      // The readOnly etag never travels in the merge patch; it returns as If-Match.
      const { etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isSettings(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async listNodes(input: ListNodesInput = {}, signal?: AbortSignal): Promise<ListNodesOutput> {
      const { url, method } = operations.listNodes;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!object(body) || !Array.isArray((body as Record<string, unknown>).items)
        || !(body as { items: unknown[] }).items.every(isNode)) throw new ApiError(0, requestId);
      return body as ListNodesOutput;
    },
    async createJoinToken(input: CreateJoinTokenInput, signal?: AbortSignal): Promise<CreateJoinTokenOutput> {
      const { url, method } = operations.createJoinToken;
      const { idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: created, requestId } = await request(url, { method, signal, headers, body: JSON.stringify(body) });
      if (!isJoinToken(created)) throw new ApiError(0, requestId);
      return created;
    },
    async listSizes(input: ListSizesInput = {}, signal?: AbortSignal): Promise<ListSizesOutput> {
      const { url, method } = operations.listSizes;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!object(body) || !Array.isArray((body as Record<string, unknown>).items)
        || !(body as { items: unknown[] }).items.every(isSize)) throw new ApiError(0, requestId);
      return body as ListSizesOutput;
    },
    async createSize(input: CreateSizeInput, signal?: AbortSignal): Promise<CreateSizeOutput> {
      const { url, method } = operations.createSize;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (input.idempotency_key !== undefined) headers["Idempotency-Key"] = input.idempotency_key;
      const body = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "idempotency_key"));
      const { body: created, requestId } = await request(url, { method, signal, headers, body: JSON.stringify(body) });
      if (!isSize(created)) throw new ApiError(0, requestId);
      return created;
    },
    // sizes carry their tag on the ETag header; the merge patch never sends it in the body.
    async updateSize(input: UpdateSizeInput, signal?: AbortSignal): Promise<UpdateSizeOutput & { etag?: string }> {
      const { url, method } = operations.updateSize;
      const { size, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{size}", encodeURIComponent(size)), { method, signal, headers, body: JSON.stringify(body) });
      if (!isSize(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async deleteSize(input: DeleteSizeInput, signal?: AbortSignal): Promise<DeleteSizeOutput> {
      const { url, method } = operations.deleteSize;
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const { headerId } = await checked(url.replace("{size}", encodeURIComponent(input.size)),
        { method, signal, headers });
      void headerId;
      return undefined;
    },
    async listRecipes(input: ListRecipesInput = {}, signal?: AbortSignal): Promise<ListRecipesOutput> {
      const { url, method } = operations.listRecipes;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!isPageOf(body, isRecipe)) throw new ApiError(0, requestId);
      return body as ListRecipesOutput;
    },
    async createRecipe(input: CreateRecipeInput, signal?: AbortSignal): Promise<CreateRecipeOutput> {
      const { url, method } = operations.createRecipe;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (input.idempotency_key !== undefined) headers["Idempotency-Key"] = input.idempotency_key;
      const body = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "idempotency_key"));
      const { body: created, requestId } = await request(url, { method, signal, headers, body: JSON.stringify(body) });
      if (!isRecipe(created)) throw new ApiError(0, requestId);
      return created;
    },
    // The recipe file's tag rides the ETag header; the body is just { file }.
    async getRecipeFile(input: GetRecipeFileInput, signal?: AbortSignal): Promise<GetRecipeFileOutput & { etag?: string }> {
      const { url, method } = operations.getRecipeFile;
      const { body, requestId, etag } = await request(url.replace("{recipe}", encodeURIComponent(input.recipe)),
        { method, signal });
      if (!object(body) || typeof (body as { file?: unknown }).file !== "string") throw new ApiError(0, requestId);
      return etag === undefined ? body as GetRecipeFileOutput : { ...(body as GetRecipeFileOutput), etag };
    },
    async setRecipeFile(input: SetRecipeFileInput, signal?: AbortSignal): Promise<SetRecipeFileOutput & { etag?: string }> {
      const { url, method } = operations.setRecipeFile;
      const { recipe, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{recipe}", encodeURIComponent(recipe)), { method, signal, headers, body: JSON.stringify(body) });
      if (!isRecipe(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async deleteRecipe(input: DeleteRecipeInput, signal?: AbortSignal): Promise<DeleteRecipeOutput> {
      const { url, method } = operations.deleteRecipe;
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      await checked(url.replace("{recipe}", encodeURIComponent(input.recipe)), { method, signal, headers });
      return undefined;
    },
    async listDevices(input: ListDevicesInput = {}, signal?: AbortSignal): Promise<ListDevicesOutput> {
      const { url, method } = operations.listDevices;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!isPageOf(body, isDevice)) throw new ApiError(0, requestId);
      return body as ListDevicesOutput;
    },
    // The device tag rides If-Match; the merge patch carries only the assignment fields.
    async updateDevice(input: UpdateDeviceInput, signal?: AbortSignal): Promise<UpdateDeviceOutput & { etag?: string }> {
      const { url, method } = operations.updateDevice;
      const { device, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{device}", encodeURIComponent(device)), { method, signal, headers, body: JSON.stringify(body) });
      if (!isDevice(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async listStoragePools(input: ListStoragePoolsInput = {}, signal?: AbortSignal): Promise<ListStoragePoolsOutput> {
      const { url, method } = operations.listStoragePools;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!isPageOf(body, isStoragePool) || !Number.isSafeInteger(body.total_size) || body.total_size < body.items.length
        || (body.next_page_token != null && typeof body.next_page_token !== "string")) {
        throw new ApiError(0, requestId);
      }
      return body;
    },
    async updateStoragePool({ pool, etag, ...patch }: UpdateStoragePoolInput, signal?: AbortSignal): Promise<UpdateStoragePoolOutput> {
      const { url, method } = operations.updateStoragePool;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body, requestId, etag: savedEtag } = await request(url.replace("{pool}", encodeURIComponent(pool)), {
        method, signal, headers,
        body: JSON.stringify(patch),
      });
      if (!isStoragePool(body) || body.id !== pool) throw new ApiError(0, requestId);
      return savedEtag === undefined ? body : { ...body, etag: savedEtag };
    },
    listReservedRanges(input: ListReservedRangesInput = {}, signal?: AbortSignal): Promise<ListReservedRangesOutput> {
      return networkList(operations.listReservedRanges, input, isReservedRange, signal);
    },
    async getReservedRange({ range }: GetReservedRangeInput, signal?: AbortSignal): Promise<GetReservedRangeOutput & { etag?: string }> {
      const { url, method } = operations.getReservedRange;
      const { body, requestId, etag } = await request(url.replace("{range}", encodeURIComponent(range)), { method, signal });
      if (!isReservedRange(body) || body.id !== range) throw new ApiError(0, requestId);
      return { ...body, etag };
    },
    listAdminIpPools(input: ListAdminIpPoolsInput = {}, signal?: AbortSignal): Promise<ListAdminIpPoolsOutput> {
      return networkList(operations.listAdminIpPools, input, isAdminIpPool, signal);
    },
    listNodeInterfaces({ node, ...query }: ListNodeInterfacesInput, signal?: AbortSignal): Promise<ListNodeInterfacesOutput> {
      const { url, method } = operations.listNodeInterfaces;
      return networkList({ method, url: url.replace("{node}", encodeURIComponent(node)) }, query, isHostInterface, signal);
    },
    async createIpPool({ idempotency_key, ...body }: CreateIpPoolInput, signal?: AbortSignal): Promise<CreateIpPoolOutput> {
      const { url, method } = operations.createIpPool;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: created, requestId, etag } = await request(url, { method, signal, headers, body: JSON.stringify(body) });
      if (!isAdminIpPool(created)) throw new ApiError(0, requestId);
      return etag === undefined ? created : { ...created, etag };
    },
    async getIpPool({ ip_pool }: GetIpPoolInput, signal?: AbortSignal): Promise<GetIpPoolOutput> {
      const { url, method } = operations.getIpPool;
      const { body, requestId, etag } = await request(url.replace("{ip_pool}", encodeURIComponent(ip_pool)), { method, signal });
      if (!isAdminIpPool(body) || body.id !== ip_pool) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async createReservedRange({ idempotency_key, ...body }: CreateReservedRangeInput, signal?: AbortSignal):
      Promise<CreateReservedRangeOutput & { etag?: string }> {
      const { url, method } = operations.createReservedRange;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: created, requestId, etag } = await request(url, { method, signal, headers, body: JSON.stringify(body) });
      if (!isReservedRange(created)) throw new ApiError(0, requestId);
      return { ...created, etag };
    },
    async deleteReservedRange({ range, etag }: DeleteReservedRangeInput, signal?: AbortSignal): Promise<DeleteReservedRangeOutput> {
      const { url, method } = operations.deleteReservedRange;
      const headers = etag === undefined ? undefined : { "If-Match": etag };
      await checked(url.replace("{range}", encodeURIComponent(range)), { method, signal, headers });
    },
    async updateIpPool({ ip_pool, etag, ...body }: UpdateIpPoolInput, signal?: AbortSignal): Promise<UpdateIpPoolOutput> {
      const { url, method } = operations.updateIpPool;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{ip_pool}", encodeURIComponent(ip_pool)), { method, signal, headers, body: JSON.stringify(body) });
      if (!isAdminIpPool(saved) || saved.id !== ip_pool) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async deleteIpPool({ ip_pool, etag }: DeleteIpPoolInput, signal?: AbortSignal): Promise<DeleteIpPoolOutput> {
      const { url, method } = operations.deleteIpPool;
      const headers = etag === undefined ? undefined : { "If-Match": etag };
      await checked(url.replace("{ip_pool}", encodeURIComponent(ip_pool)), { method, signal, headers });
    },
    async listCatalogReleases(input: ListCatalogReleasesInput = {}, signal?: AbortSignal): Promise<ListCatalogReleasesOutput> {
      const { url, method } = operations.listCatalogReleases;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!isPageOf(body, (item): item is CatalogRelease => object(item)
        && typeof item.id === "string" && typeof item.version === "string"
        && (item.default_user == null || typeof item.default_user === "string"))) {
        throw new ApiError(0, requestId);
      }
      return body as ListCatalogReleasesOutput;
    },
    async refreshImageCatalog(input: RefreshImageCatalogInput = {}, signal?: AbortSignal): Promise<RefreshImageCatalogOutput> {
      const { url, method } = operations.refreshImageCatalog;
      const headers: Record<string, string> = {};
      if (input.idempotency_key !== undefined) headers["Idempotency-Key"] = input.idempotency_key;
      await checked(url, { method, signal, headers });
      return undefined;
    },
    // The enable write answers 202 with the Operation to follow via getOperation.
    async enableImageRelease(input: EnableImageReleaseInput, signal?: AbortSignal): Promise<EnableImageReleaseOutput> {
      const { url, method } = operations.enableImageRelease;
      const { release, idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: accepted, requestId } = await request(url.replace("{release}", encodeURIComponent(release)),
        { method, signal, headers, body: JSON.stringify(body) });
      if (!object(accepted) || typeof (accepted as { id?: unknown }).id !== "string") throw new ApiError(0, requestId);
      return accepted as EnableImageReleaseOutput;
    },
    async listImageDestinations(input: ListImageDestinationsInput = {},
      signal?: AbortSignal): Promise<ListImageDestinationsOutput> {
      const { url, method } = operations.listImageDestinations;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!isPageOf(body, (item): item is ImageDestination => object(item)
        && ((item as { location?: unknown }).location === "nas" || (item as { location?: unknown }).location === "node"))) {
        throw new ApiError(0, requestId);
      }
      return body as ListImageDestinationsOutput;
    },
    async createImage(input: CreateImageInput,
      signal?: AbortSignal): Promise<CreateImageOutput & { resource: { id: string } }> {
      const { url, method } = operations.createImage;
      const { idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: accepted, requestId } = await request(url, { method, signal, headers, body: JSON.stringify(body) });
      if (!object(accepted) || !isOperation(accepted.operation) || !object(accepted.resource)
        || Array.isArray(accepted.resource) || !validId(accepted.resource.id)
        || (accepted.generated_private_key != null && typeof accepted.generated_private_key !== "string")) {
        throw new ApiError(0, requestId);
      }
      return { operation: accepted.operation, resource: { ...accepted.resource, id: accepted.resource.id },
        generated_private_key: accepted.generated_private_key };
    },
    async uploadImageFile(input: UploadImageFileInput, file: Blob, signal?: AbortSignal): Promise<UploadImageFileOutput> {
      const { url, method } = operations.uploadImageFile;
      const headers = { "Content-Type": "application/octet-stream" };
      const { body: accepted, requestId } = await request(url.replace("{image}", encodeURIComponent(input.image)),
        { method, signal, headers, body: file });
      if (!isOperation(accepted)) throw new ApiError(0, requestId);
      return accepted;
    },
    async listAdminImages(input: ListAdminImagesInput = {}, signal?: AbortSignal): Promise<ListAdminImagesOutput> {
      const { url, method } = operations.listAdminImages;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? `${url}?${params}` : url, { method, signal });
      if (!isPageOf(body, isImage)) throw new ApiError(0, requestId);
      return body as ListAdminImagesOutput;
    },
    // The image tag rides If-Match; the readOnly members never travel in the body.
    async updateImage(input: UpdateImageInput, signal?: AbortSignal): Promise<UpdateImageOutput & { etag?: string }> {
      const { url, method } = operations.updateImage;
      const { image, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{image}", encodeURIComponent(image)), { method, signal, headers, body: JSON.stringify(body) });
      if (!isImage(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async deleteImage(input: DeleteImageInput, signal?: AbortSignal): Promise<DeleteImageOutput> {
      const { url, method } = operations.deleteImage;
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      await checked(url.replace("{image}", encodeURIComponent(input.image)), { method, signal, headers });
      return undefined;
    },
    // A3 reads one node with its tag; the tag only rides the ETag header.
    async getNode(input: GetNodeInput, signal?: AbortSignal): Promise<GetNodeOutput & { etag?: string }> {
      const { url, method } = operations.getNode;
      const { body, requestId, etag } = await request(url.replace("{node}", encodeURIComponent(input.node)),
        { method, signal });
      if (!isNode(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    // A3 edits control preference and rank; the readOnly tag rides If-Match, never the body.
    async updateNode(input: UpdateNodeInput,
      signal?: AbortSignal): Promise<UpdateNodeOutput & { etag?: string }> {
      const { url, method } = operations.updateNode;
      const { node, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{node}", encodeURIComponent(node)),
        { method, signal, headers, body: JSON.stringify(body) });
      if (!isNode(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async removeNode(input: RemoveNodeInput & { etag: string }, signal?: AbortSignal): Promise<RemoveNodeOutput> {
      const { url, method } = operations.removeNode;
      const { body, requestId } = await request(url.replace("{node}", encodeURIComponent(input.node)),
        { method, signal, headers: { "If-Match": input.etag } });
      if (!isOperation(body) || body.kind !== "node.remove" || body.target.type !== "node"
        || body.target.id !== input.node || body.project_id != null) throw new ApiError(0, requestId);
      return body;
    },
    // A9 reads the cluster configuration with its tag; the tag only rides the ETag header.
    async getClusterConfig(signal?: AbortSignal): Promise<GetClusterConfigOutput & { etag?: string }> {
      const { url, method } = operations.getClusterConfig;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isClusterConfig(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    // A9 patches the cluster configuration; the read-only addresses and the tag never travel in the body.
    async updateClusterConfig(input: UpdateClusterConfigInput,
      signal?: AbortSignal): Promise<UpdateClusterConfigOutput & { etag?: string }> {
      const { url, method } = operations.updateClusterConfig;
      const { etag, vip_address: _vip, nephos_vip: _nephosVip, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isClusterConfig(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    async listAllProjects(input: ListAllProjectsInput = {}, signal?: AbortSignal): Promise<ListAllProjectsOutput> {
      const { url, method } = operations.listAllProjects;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isAdminProjectList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async getQuotaDefaults(signal?: AbortSignal): Promise<GetQuotaDefaultsOutput> {
      const { url, method } = operations.getQuotaDefaults;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isQuotaDefaults(body)) throw new ApiError(0, requestId);
      return body.etag === undefined && etag !== undefined ? { ...body, etag } : body;
    },
    async setQuotaDefaults(input: SetQuotaDefaultsInput, signal?: AbortSignal): Promise<SetQuotaDefaultsOutput> {
      const { url, method } = operations.setQuotaDefaults;
      const { etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isQuotaDefaults(saved)) throw new ApiError(0, requestId);
      return saved.etag === undefined && savedEtag !== undefined ? { ...saved, etag: savedEtag } : saved;
    },
    async getProjectSummary(input: GetProjectSummaryInput,
      signal?: AbortSignal): Promise<GetProjectSummaryOutput> {
      const { url, method } = operations.getProjectSummary;
      const { body, requestId } = await request(
        url.replace("{project}", encodeURIComponent(input.project)), { method, signal },
      );
      if (!isProjectSummary(body)) throw new ApiError(0, requestId);
      return body;
    },
    // O10 reads one page of the project member list; the role filter rides the query.
    async listMembers(input: ListMembersInput, signal?: AbortSignal): Promise<ListMembersOutput> {
      const { url, method } = operations.listMembers;
      const { project, ...params } = input;
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) query.set(key, String(value));
      }
      const path = url.replace("{project}", encodeURIComponent(project));
      const { body, requestId } = await request(query.size ? path + "?" + query : path, { method, signal });
      if (!isMemberList(body)) throw new ApiError(0, requestId);
      return body;
    },
    // G16 creates one key; a retried create reuses its idempotency key.
    async createSshKey(input: CreateSshKeyInput, signal?: AbortSignal): Promise<CreateSshKeyOutput> {
      const { url, method } = operations.createSshKey;
      const { idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: saved, requestId } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isSshKey(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    // A12 reads one admin user; its concurrency tag travels as the ETag header.
    async getUser(input: GetUserInput, signal?: AbortSignal): Promise<GetUserOutput & { etag?: string }> {
      const { url, method } = operations.getUser;
      const { body, requestId, etag } = await request(
        url.replace("{user}", encodeURIComponent(input.user)), { method, signal },
      );
      if (!isAdminUser(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async createProject(input: CreateProjectInput, signal?: AbortSignal): Promise<CreateProjectOutput> {
      const { url, method } = operations.createProject;
      const { idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: saved, requestId } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isProject(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    // O15 reads one project with its concurrency tag; the tag lives only in the ETag header.
    async getProject(input: GetProjectInput, signal?: AbortSignal): Promise<GetProjectOutput & { etag?: string }> {
      const { url, method } = operations.getProject;
      const { body, requestId, etag } = await request(url.replace("{project}", encodeURIComponent(input.project)),
        { method, signal });
      if (!isProject(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    // O15 renames or describes a project. The ETag rides along as If-Match for 412 handling.
    async updateProject(input: UpdateProjectInput, signal?: AbortSignal): Promise<UpdateProjectOutput & { etag?: string }> {
      const { url, method } = operations.updateProject;
      const { project, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{project}", encodeURIComponent(project)),
        { method, signal, headers, body: JSON.stringify(body) },
      );
      if (!isProject(saved)) throw new ApiError(0, requestId);
      return savedEtag === undefined ? saved : { ...saved, etag: savedEtag };
    },
    // O15 deletes an empty project; the API refuses with 409 while it still holds resources.
    async deleteProject(input: DeleteProjectInput, signal?: AbortSignal): Promise<DeleteProjectOutput> {
      const { url, method } = operations.deleteProject;
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      await checked(url.replace("{project}", encodeURIComponent(input.project)), { method, signal, headers });
    },
    // O11 picks a member from the account directory; the query carries paging and the term.
    async searchAccounts(input: SearchAccountsInput = {},
      signal?: AbortSignal): Promise<SearchAccountsOutput> {
      const { url, method } = operations.searchAccounts;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isAccountSummaryList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async addMember(input: AddMemberInput, signal?: AbortSignal): Promise<AddMemberOutput> {
      const { url, method } = operations.addMember;
      const { project, idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: saved, requestId } = await request(
        url.replace("{project}", encodeURIComponent(project)),
        { method, signal, headers, body: JSON.stringify(body) },
      );
      if (!isMember(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    async changeMemberRole(input: ChangeMemberRoleInput & { etag: string },
      signal?: AbortSignal): Promise<ChangeMemberRoleOutput> {
      const { url, method } = operations.changeMemberRole;
      const { project, account, etag, role } = input;
      const headers = { "Content-Type": "application/merge-patch+json", "If-Match": etag };
      const path = url.replace("{project}", encodeURIComponent(project)).replace("{account}", encodeURIComponent(account));
      const { body: saved, requestId, etag: savedEtag } = await request(path, {
        method, signal, headers, body: JSON.stringify({ role }),
      });
      if (!isMember(saved) || saved.account.id !== account) throw new ApiError(0, requestId);
      return saved.etag === undefined && savedEtag !== undefined ? { ...saved, etag: savedEtag } : saved;
    },
    async removeMember(input: RemoveMemberInput, signal?: AbortSignal): Promise<RemoveMemberOutput> {
      const { url, method } = operations.removeMember;
      const { project, account } = input;
      const path = url.replace("{project}", encodeURIComponent(project)).replace("{account}", encodeURIComponent(account));
      await checked(path, { method, signal });
    },
    async getQuotas(input: GetQuotasInput, signal?: AbortSignal): Promise<GetQuotasOutput & { etag?: string }> {
      const { url, method } = operations.getQuotas;
      const { body, requestId, etag } = await request(
        url.replace("{project}", encodeURIComponent(input.project)), { method, signal },
      );
      if (!isQuotas(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async setQuotas(input: SetQuotasInput, signal?: AbortSignal): Promise<SetQuotasOutput> {
      const { url, method } = operations.setQuotas;
      const { project, etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(
        url.replace("{project}", encodeURIComponent(project)),
        { method, signal, headers, body: JSON.stringify(body) },
      );
      if (!isQuotas(saved)) throw new ApiError(0, requestId);
      return saved.etag === undefined && savedEtag !== undefined ? { ...saved, etag: savedEtag } : saved;
    },
    // G23 lists one project's operations with the state and target filters.
    async listOperations(input: ListOperationsInput, signal?: AbortSignal): Promise<ListOperationsOutput> {
      const { url, method } = operations.listOperations;
      const { project, ...params } = input;
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) query.set(key, String(value));
      }
      const path = url.replace("{project}", encodeURIComponent(project));
      const { body, requestId } = await request(query.size ? path + "?" + query : path, { method, signal });
      if (!isOperationList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async getOperation(input: GetOperationInput, signal?: AbortSignal): Promise<GetOperationOutput> {
      const { url, method } = operations.getOperation;
      const { body, requestId } = await request(
        url.replace("{operation}", encodeURIComponent(input.operation)), { method, signal },
      );
      if (!isOperation(body)) throw new ApiError(0, requestId);
      return body;
    },
    async cancelOperation(input: CancelOperationInput, signal?: AbortSignal): Promise<CancelOperationOutput> {
      const { url, method } = operations.cancelOperation;
      const { body, requestId } = await request(
        url.replace("{operation}", encodeURIComponent(input.operation)), { method, signal },
      );
      if (!isOperation(body)) throw new ApiError(0, requestId);
      return body;
    },
    // G11 reads the notification page; unread and after_id narrow it.
    async listNotifications(input: ListNotificationsInput = {},
      signal?: AbortSignal): Promise<ListNotificationsOutput> {
      const { url, method } = operations.listNotifications;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isNotificationList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async markNotificationsRead(input: MarkNotificationsReadInput,
      signal?: AbortSignal): Promise<MarkNotificationsReadOutput> {
      const { url, method } = operations.markNotificationsRead;
      await checked(url, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
    },
    async getClusterOverview(signal?: AbortSignal): Promise<GetClusterOverviewOutput> {
      const { url, method } = operations.getClusterOverview;
      const { body, requestId } = await request(url, { method, signal });
      if (!isClusterOverview(body)) throw new ApiError(0, requestId);
      return body;
    },
    async getClusterStatus(signal?: AbortSignal): Promise<GetClusterStatusOutput> {
      const { url, method } = operations.getClusterStatus;
      const { body, requestId } = await request(url, { method, signal });
      if (!isClusterStatus(body)) throw new ApiError(0, requestId);
      return body;
    },
    // The stream stays open until the server ends it or the caller aborts; each frame's
    // data: line carries one EventEnvelope. Comments (": ping") and id-only frames skip.
    async streamEvents(input: StreamEventsInput, onEvent: (event: EventEnvelope) => void,
      signal?: AbortSignal): Promise<void> {
      const { url, method } = operations.streamEvents;
      const params = new URLSearchParams();
      if (input.project !== undefined) params.set("project", input.project);
      const headers: Record<string, string> = { Accept: "text/event-stream" };
      // A reconnect replays notifications missed since the last id (D-73).
      if (input.last_event_id !== undefined) headers["Last-Event-ID"] = input.last_event_id;
      const { response } = await checked(params.size ? url + "?" + params : url, { method, signal, headers });
      const reader = response.body?.getReader();
      if (!reader) throw new ApiError(0);
      const decoder = new TextDecoder();
      let buffer = "";
      const takeFrame = () => {
        const index = buffer.indexOf("\n\n");
        if (index === -1) return false;
        const frame = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const data = frame.split("\n").filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).replace(/^ /, "")).join("\n");
        if (!data.trim()) return true;
        try {
          const parsed: unknown = JSON.parse(data);
          // A malformed frame does not stop the stream; the next frame still parses.
          if (isEventEnvelope(parsed)) onEvent(parsed);
        } catch {
          // Keep reading; one bad frame is not a reason to drop the live view.
        }
        return true;
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          while (takeFrame());
        }
      } finally {
        reader.cancel().catch(() => undefined);
      }
    },
  };
}
