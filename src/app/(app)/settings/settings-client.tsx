"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Coffee,
  Copy,
  DoorOpen,
  LogOut,
  Lock,
  Package,
  Pencil,
  Percent,
  Plus,
  RotateCcw,
  ShieldCheck,
  Star,
  Tags,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge, RoomStatusBadge } from "@/components/ui/badge";
import { EmptyState, Field } from "@/components/ui/primitives";
import { cardClass, inputClass, labelClass, secondaryButton, smallButton } from "@/components/styles";
import { ALL_PERMISSIONS, can } from "@/lib/permissions";
import { planLabel, subscriptionOf } from "@/lib/billing";
import { formatDate, formatIDR } from "@/lib/format";
import { DEFAULT_HOUSE_RULES, resolveHouseRules } from "@/lib/house-rules";
import { resolveMarketSegments, segmentLabel } from "@/lib/segments";
import {
  NIGHT_AUDIT_MODE_OPTIONS,
  TIMEZONE_OPTIONS,
  isIndonesianTimezone,
  nightAuditModeOf,
} from "@/lib/timezones";
import type { ManageableProperty } from "@/lib/properties";
import type { TeamMember } from "@/lib/team";
import type { AddonItem, MarketSegment, MealPlan, RatePlan, Role, SettingsData } from "@/lib/types";
import { signOut } from "@/app/actions/auth";
import {
  createAddonItem,
  createMarketSegment,
  createMealPlan,
  createRatePlan,
  createRole,
  createRoom,
  createRoomType,
  createStaffMember,
  deleteAddonItem,
  deleteMarketSegment,
  deleteRoom,
  deleteRole,
  regenerateCmApiKey,
  saveStaffBranches,
  setDefaultMealPlan,
  setStaffActive,
  toggleAddonItem,
  toggleMealPlan,
  toggleRatePlan,
  updateAddonItem,
  updateHouseRules,
  updateMarketSegment,
  updateMealPlan,
  updateRatePlan,
  updatePropertyProfile,
  updateRole,
  updateRoom,
  updateStaffRole,
  updateTaxConfig,
} from "@/app/actions/settings";

type Tab = "profile" | "segments" | "meal" | "tax" | "roles" | "rooms" | "addons";

const TABS: { key: Tab; label: string; icon: typeof Building2 }[] = [
  { key: "profile", label: "Profil & Channel Manager", icon: Building2 },
  { key: "segments", label: "Segmen Pasar", icon: Tags },
  { key: "meal", label: "Set Meal Plan", icon: Coffee },
  { key: "tax", label: "Pajak (PB1) & Service", icon: Percent },
  { key: "roles", label: "Peran & Hak Akses", icon: ShieldCheck },
  { key: "rooms", label: "Kamar & Kategori", icon: DoorOpen },
  { key: "addons", label: "Katalog Add-On", icon: Package },
];

const ADDON_CATEGORY_LABEL: Record<string, string> = {
  EXTRA_BED: "Extra Bed",
  FNB: "F&B",
  LAUNDRY: "Laundry",
  OTHER: "Lainnya",
};

const ADDON_TAX_LABEL: Record<string, string> = {
  NETT: "Harga Pas (NETT)",
  FOLLOW_PROPERTY: "Ikuti PB1 & Service",
};

type RoomRow = SettingsData["rooms"][number];

export function SettingsClient({
  data,
  team,
  manageableProperties,
  permissions,
  isDemo,
}: {
  data: SettingsData;
  team: TeamMember[];
  manageableProperties: ManageableProperty[];
  permissions: string[];
  isDemo: boolean;
}) {
  const [tab, setTab] = useState<Tab>("profile");
  const [sheet, setSheet] = useState<null | "roomType" | "room" | "ratePlan" | "mealPlan" | "role" | "addonItem" | "staff">(null);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [editingMealPlan, setEditingMealPlan] = useState<MealPlan | null>(null);
  const [editingRatePlan, setEditingRatePlan] = useState<RatePlan | null>(null);
  const [editingAddonItem, setEditingAddonItem] = useState<AddonItem | null>(null);
  const [editingRoom, setEditingRoom] = useState<RoomRow | null>(null);
  const [deletingRoom, setDeletingRoom] = useState<RoomRow | null>(null);
  const [editingStaff, setEditingStaff] = useState<TeamMember | null>(null);

  const canManage = can(permissions, "settings.manage");
  const multiBranch = manageableProperties.length >= 2;
  const editingStaffRoleName = editingStaff
    ? data.roles.find((role) => role.id === editingStaff.roleId)?.name ?? ""
    : "";

  const tabContent = (
    <div className="flex flex-col gap-space-md">
      {tab === "profile" ? (
        <>
          <PropertyProfileSection data={data} canManage={canManage} />
          <HouseRulesSection
            key={data.property.id}
            data={data}
            canManage={canManage}
            isDemo={isDemo}
          />
          <ChannelManagerSection data={data} canManage={canManage} isDemo={isDemo} />
        </>
      ) : null}
      {tab === "segments" ? <SegmentSection data={data} canManage={canManage} /> : null}
      {tab === "meal" ? (
        <MealPlanSection
          data={data}
          canManage={canManage}
          onAdd={() => setSheet("mealPlan")}
          onEdit={(plan) => setEditingMealPlan(plan)}
        />
      ) : null}
      {tab === "tax" ? <TaxSection data={data} canManage={canManage} /> : null}
      {tab === "roles" ? (
        <>
          <RoleSection
            data={data}
            canManage={canManage}
            onCreate={() => setSheet("role")}
            onEdit={(role) => setEditingRole(role)}
          />
          <TeamSection
            data={data}
            team={team}
            canManage={canManage}
            multiBranch={multiBranch}
            onAdd={() => setSheet("staff")}
            onEditBranches={(member) => setEditingStaff(member)}
          />
        </>
      ) : null}
      {tab === "rooms" ? (
        <>
          <RoomTypeSection data={data} canManage={canManage} onAdd={() => setSheet("roomType")} />
          <RoomSection
            data={data}
            canManage={canManage}
            onAdd={() => setSheet("room")}
            onEdit={(room) => setEditingRoom(room)}
            onDelete={(room) => setDeletingRoom(room)}
          />
          <RatePlanSection
            data={data}
            canManage={canManage}
            onAdd={() => setSheet("ratePlan")}
            onEdit={(plan) => setEditingRatePlan(plan)}
          />
        </>
      ) : null}
      {tab === "addons" ? (
        <AddonCatalogSection
          data={data}
          canManage={canManage}
          onAdd={() => setSheet("addonItem")}
          onEdit={(item) => setEditingAddonItem(item)}
        />
      ) : null}
    </div>
  );

  return (
    <div className="pb-space-md">
      {/* ===================== DESKTOP (>= lg) ===================== */}
      <div className="hidden lg:block">
        <div className="flex flex-wrap items-end justify-between gap-space-md pt-space-md">
          <div className="min-w-0">
            <span className="text-label-sm uppercase tracking-wider text-outline">Konfigurasi Properti</span>
            <h1 className="truncate text-headline-lg tracking-tight text-on-surface">{data.property.name}</h1>
            <p className="truncate text-body-md text-on-surface-variant">
              {data.staff.length} staf • {data.roomTypes.length} tipe kamar • {data.rooms.length} kamar
            </p>
          </div>
          <Badge tone="indigo">{data.roles.length} roles</Badge>
        </div>

        <div className="mt-space-md grid grid-cols-1 items-start gap-space-lg lg:grid-cols-[240px_1fr]">
          <aside className="flex flex-col gap-1 rounded-xl bg-surface-container-lowest p-2 shadow-sm lg:sticky lg:top-20">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-pressed={tab === item.key}
                className={`flex items-center gap-2 rounded-lg px-space-sm py-2.5 text-left text-label-md transition ${
                  tab === item.key
                    ? "bg-primary-container font-semibold text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                }`}
              >
                <item.icon className="h-4 w-4" strokeWidth={1.9} />
                {item.label}
              </button>
            ))}
            <form action={signOut} className="mt-2 border-t border-surface-container pt-2">
              <button
                type="submit"
                className="flex w-full items-center gap-2 rounded-lg px-space-sm py-2.5 text-left text-label-md text-error transition hover:bg-error-container/40"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.9} /> {isDemo ? "Back to sign in" : "Sign out"}
              </button>
            </form>
          </aside>

          <div className="flex min-w-0 flex-col gap-space-md">
            {!canManage ? (
              <p className="flex items-start gap-2 rounded-xl bg-surface-container-high px-3 py-2 text-body-sm text-on-surface-variant">
                <Lock className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" strokeWidth={1.9} />
                Role Anda dapat melihat konfigurasi tetapi tidak mengubahnya. Minta Owner memberikan akses
                “Manage property &amp; master data”.
              </p>
            ) : null}

            {tabContent}
          </div>
        </div>
      </div>

      {/* ===================== MOBILE (< lg) — unchanged ===================== */}
      <div className="space-y-4 lg:hidden">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="min-w-0">
          <span className="text-label-sm uppercase tracking-wider text-outline">Konfigurasi Properti</span>
          <h2 className="truncate text-headline-md text-on-surface">{data.property.name}</h2>
          <p className="truncate text-body-sm text-on-surface-variant">
            {data.staff.length} staf • {data.roomTypes.length} tipe kamar • {data.rooms.length} kamar
          </p>
        </div>
        <Badge tone="indigo">{data.roles.length} roles</Badge>
      </div>

      <div className="no-scrollbar -mx-margin-mobile flex gap-1.5 overflow-x-auto px-margin-mobile">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            aria-pressed={tab === item.key}
            className={`inline-flex h-9 flex-shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-label-sm transition ${
              tab === item.key
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-lowest text-on-surface-variant shadow-sm"
            }`}
          >
            <item.icon className="h-4 w-4" strokeWidth={1.9} />
            {item.label}
          </button>
        ))}
      </div>

      {!canManage ? (
        <p className="flex items-start gap-2 rounded-xl bg-surface-container-high px-3 py-2 text-body-sm text-on-surface-variant">
          <Lock className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" strokeWidth={1.9} />
          Role Anda dapat melihat konfigurasi tetapi tidak mengubahnya. Minta Owner memberikan akses “Manage
          property &amp; master data”.
        </p>
      ) : null}

      {tabContent}

      <form action={signOut}>
        <button type="submit" className={`${secondaryButton} w-full text-xs text-error`}>
          <LogOut className="h-3.5 w-3.5" /> {isDemo ? "Back to sign in" : "Sign out"}
        </button>
      </form>
      </div>

      <BottomSheet open={sheet === "roomType"} onClose={() => setSheet(null)} title="New room type">
        <ActionForm action={createRoomType} submitLabel="Create room type" onSuccess={() => setSheet(null)}>
          <Field label="Name">
            <input className={inputClass} name="name" placeholder="Superior" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code">
              <input className={inputClass} name="code" placeholder="SUP" required />
            </Field>
            <Field label="Capacity">
              <input className={inputClass} type="number" name="capacity" min={1} defaultValue={2} />
            </Field>
          </div>
          <Field label="Base rate / night">
            <input className={inputClass} name="baseRate" inputMode="numeric" placeholder="450000" required />
          </Field>
        </ActionForm>
      </BottomSheet>

      <BottomSheet open={sheet === "room"} onClose={() => setSheet(null)} title="New physical room">
        <ActionForm action={createRoom} submitLabel="Add room" onSuccess={() => setSheet(null)}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Room number">
              <input className={inputClass} name="roomNumber" placeholder="208" required />
            </Field>
            <Field label="Floor">
              <input className={inputClass} type="number" name="floor" min={1} defaultValue={2} />
            </Field>
          </div>
          <Field label="Room type">
            <select className={inputClass} name="roomTypeId" required>
              {data.roomTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </Field>
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editingRoom !== null}
        onClose={() => setEditingRoom(null)}
        title={editingRoom ? `Edit Kamar ${editingRoom.room_number}` : "Edit kamar"}
        subtitle="Nomor, lantai, dan kategori kamar dapat diubah kapan saja. Riwayat transaksi tetap tersimpan."
      >
        {editingRoom ? (
          <ActionForm
            action={updateRoom}
            submitLabel="Simpan Perubahan"
            pendingLabel="Menyimpan…"
            onSuccess={() => setEditingRoom(null)}
          >
            <input type="hidden" name="roomId" value={editingRoom.id} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nomor Kamar">
                <input
                  className={inputClass}
                  name="roomNumber"
                  defaultValue={editingRoom.room_number}
                  required
                />
              </Field>
              <Field label="Lantai">
                <input
                  className={inputClass}
                  type="number"
                  name="floor"
                  min={1}
                  defaultValue={editingRoom.floor}
                />
              </Field>
            </div>
            <Field label="Kategori / Tipe Kamar" hint="Hanya kategori milik properti ini yang dapat dipilih.">
              <select className={inputClass} name="roomTypeId" defaultValue={editingRoom.room_type_id} required>
                {data.roomTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </Field>
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={deletingRoom !== null}
        onClose={() => setDeletingRoom(null)}
        title={deletingRoom ? `Hapus Kamar ${deletingRoom.room_number}?` : "Hapus kamar"}
        subtitle="Tindakan ini tidak dapat dibatalkan."
      >
        {deletingRoom ? (
          <div className="space-y-3">
            <p className="rounded-xl bg-error-container px-3 py-2.5 text-body-sm text-on-error-container">
              Kamar tanpa reservasi akan dihapus permanen dan kuota kamar paket Anda langsung bertambah 1.
              Kamar yang sudah punya reservasi aktif atau riwayat transaksi akan ditolak — ubah nomor/tipe
              atau set <span className="font-semibold">Out of Order</span> bila sedang renovasi.
            </p>
            <ActionForm
              action={deleteRoom}
              submitLabel="Hapus Kamar Permanen"
              pendingLabel="Menghapus…"
              submitClassName="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-error text-on-error px-4 text-label-lg shadow-sm transition hover:opacity-90 active:scale-[0.99] disabled:opacity-60"
              confirmMessage={`Hapus kamar ${deletingRoom.room_number} secara permanen?`}
              onSuccess={() => setDeletingRoom(null)}
            >
              <input type="hidden" name="roomId" value={deletingRoom.id} />
            </ActionForm>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={sheet === "ratePlan"}
        onClose={() => setSheet(null)}
        title="Rate Plan Baru"
        subtitle="Kode, nama, dan modifier tarif untuk paket komersial."
      >
        <ActionForm action={createRatePlan} submitLabel="Simpan Rate Plan" onSuccess={() => setSheet(null)}>
          <RatePlanFields data={data} />
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editingRatePlan !== null}
        onClose={() => setEditingRatePlan(null)}
        title={editingRatePlan ? `Edit ${editingRatePlan.code}` : "Edit rate plan"}
        subtitle="Perubahan tidak mengubah snapshot reservasi yang sudah dibuat."
      >
        {editingRatePlan ? (
          <ActionForm
            action={updateRatePlan}
            submitLabel="Simpan Perubahan"
            onSuccess={() => setEditingRatePlan(null)}
          >
            <input type="hidden" name="ratePlanId" value={editingRatePlan.id} />
            <RatePlanFields data={data} plan={editingRatePlan} />
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet open={sheet === "mealPlan"} onClose={() => setSheet(null)} title="New meal plan">
        <ActionForm action={createMealPlan} submitLabel="Create meal plan" onSuccess={() => setSheet(null)}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code">
              <input className={inputClass} name="code" placeholder="RB" required />
            </Field>
            <Field label="Name">
              <input className={inputClass} name="name" placeholder="Room Breakfast" required />
            </Field>
          </div>
          <Field
            label="Alokasi Breakfast / Pax / Malam (Rp)"
            hint="Nett (sudah termasuk PB1 & Service). Dipakai hanya untuk split laporan, bukan menambah total tamu."
          >
            <input
              className={inputClass}
              name="breakfastRatePerPax"
              inputMode="numeric"
              placeholder="35000"
            />
          </Field>
          <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
            <input
              type="checkbox"
              name="includesBreakfast"
              className="h-4 w-4 rounded border-outline-variant text-primary"
            />
            Termasuk sarapan (includes breakfast)
          </label>
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editingMealPlan !== null}
        onClose={() => setEditingMealPlan(null)}
        title={editingMealPlan ? `Edit ${editingMealPlan.code}` : "Edit meal plan"}
        subtitle="Perubahan harga tidak mengubah snapshot reservasi lama."
      >
        {editingMealPlan ? (
          <ActionForm
            action={updateMealPlan}
            submitLabel="Save meal plan"
            onSuccess={() => setEditingMealPlan(null)}
          >
            <input type="hidden" name="mealPlanId" value={editingMealPlan.id} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Code">
                <input className={inputClass} name="code" defaultValue={editingMealPlan.code} required />
              </Field>
              <Field label="Name">
                <input className={inputClass} name="name" defaultValue={editingMealPlan.name} required />
              </Field>
            </div>
            <Field
              label="Alokasi Breakfast / Pax / Malam (Rp)"
              hint="Nett (sudah termasuk PB1 & Service)."
            >
              <input
                className={inputClass}
                name="breakfastRatePerPax"
                inputMode="numeric"
                defaultValue={String(editingMealPlan.breakfast_rate_per_pax)}
              />
            </Field>
            <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
              <input
                type="checkbox"
                name="includesBreakfast"
                defaultChecked={editingMealPlan.includes_breakfast}
                className="h-4 w-4 rounded border-outline-variant text-primary"
              />
              Termasuk sarapan (includes breakfast)
            </label>
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={sheet === "addonItem"}
        onClose={() => setSheet(null)}
        title="Item Add-On Baru"
        subtitle="Harga dan aturan pajak disalin ke folio saat item dipilih."
      >
        <ActionForm action={createAddonItem} submitLabel="Tambah ke Katalog" onSuccess={() => setSheet(null)}>
          <AddonItemFields />
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editingAddonItem !== null}
        onClose={() => setEditingAddonItem(null)}
        title={editingAddonItem ? `Edit ${editingAddonItem.name}` : "Edit item add-on"}
        subtitle="Perubahan katalog tidak mengubah tagihan yang sudah terposting."
      >
        {editingAddonItem ? (
          <ActionForm
            action={updateAddonItem}
            submitLabel="Simpan Perubahan"
            onSuccess={() => setEditingAddonItem(null)}
          >
            <input type="hidden" name="addonItemId" value={editingAddonItem.id} />
            <AddonItemFields item={editingAddonItem} />
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={sheet === "staff"}
        onClose={() => setSheet(null)}
        title="Tambah Staf"
        subtitle={
          multiBranch
            ? `Akun baru + pilih cabang tempat staf ini bekerja (${manageableProperties.length} cabang dikelola).`
            : `Akun baru untuk ${data.property.name}`
        }
      >
        <ActionForm
          action={createStaffMember}
          submitLabel="Buat Akun Staf"
          pendingLabel="Menyiapkan akun…"
          resetOnSuccess
          onSuccess={() => setSheet(null)}
        >
          <AddStaffFields data={data} branches={manageableProperties} />
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editingStaff !== null}
        onClose={() => setEditingStaff(null)}
        title={editingStaff ? `Edit Staf — ${editingStaff.fullName}` : "Edit staf"}
        subtitle="Ubah peran di cabang ini dan tugaskan staf yang sama ke cabang lain yang Anda kelola."
      >
        {editingStaff ? (
          <ActionForm
            action={saveStaffBranches}
            submitLabel="Simpan Perubahan"
            pendingLabel="Menyimpan…"
            onSuccess={() => setEditingStaff(null)}
          >
            <input type="hidden" name="userId" value={editingStaff.userId} />
            <Field label="Nama Lengkap">
              <input className={inputClass} name="fullName" defaultValue={editingStaff.fullName} required />
            </Field>
            <p className="rounded-xl bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
              Email login <span className="font-semibold text-on-surface">{editingStaff.email}</span> tidak
              berubah. Menghapus centang tidak mencabut akses — gunakan tombol Nonaktifkan di cabang tersebut.
            </p>
            <BranchAssignmentFields
              branches={manageableProperties}
              primaryPropertyId={data.property.id}
              roleName={editingStaffRoleName}
              defaultChecked={[data.property.id]}
              primaryRoleId={editingStaff.roleId}
              showPrimaryRoleSelect
            />
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet open={sheet === "role"} onClose={() => setSheet(null)} title="New custom role">
        <ActionForm action={createRole} submitLabel="Create role" onSuccess={() => setSheet(null)}>
          <Field label="Role name">
            <input className={inputClass} name="name" placeholder="Night Auditor" required />
          </Field>
          <Field label="Description">
            <input className={inputClass} name="description" placeholder="Overnight front desk" />
          </Field>
          <PermissionChecklist />
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editingRole !== null}
        onClose={() => setEditingRole(null)}
        title={editingRole ? `Edit ${editingRole.name}` : "Edit role"}
        subtitle={editingRole?.is_system_owner ? "System role — locked to prevent lock-out" : undefined}
      >
        {editingRole ? (
          editingRole.is_system_owner ? (
            <div className="space-y-3">
              <p className="rounded-lg bg-surface-container-high px-3 py-2 text-body-sm text-on-surface-variant">
                Role Owner selalu menyimpan seluruh izin dan tidak dapat dihapus atau diturunkan.
              </p>
              <PermissionChecklist role={editingRole} disabled />
            </div>
          ) : (
            <ActionForm
              action={updateRole}
              submitLabel="Save role"
              onSuccess={() => setEditingRole(null)}
            >
              <input type="hidden" name="roleId" value={editingRole.id} />
              <Field label="Role name">
                <input className={inputClass} name="name" defaultValue={editingRole.name} required />
              </Field>
              <Field label="Description">
                <input className={inputClass} name="description" defaultValue={editingRole.description ?? ""} />
              </Field>
              <PermissionChecklist role={editingRole} />
            </ActionForm>
          )
        ) : null}
      </BottomSheet>
    </div>
  );
}

function ChannelManagerSection({
  data,
  canManage,
  isDemo,
}: {
  data: SettingsData;
  canManage: boolean;
  isDemo: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const apiKey = data.property.cm_api_key;

  async function copyKey() {
    if (!apiKey) return;
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className={`${cardClass} p-3.5`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Channel Manager</h2>
        <Badge tone="indigo">API key</Badge>
      </div>
      <p className="mt-1 text-[11px] text-on-surface-variant">
        Send this key in the <code className="rounded bg-surface-container-low px-1">x-cm-api-key</code> header when calling{" "}
        <code className="rounded bg-surface-container-low px-1">/api/v1/cm/ari</code> and{" "}
        <code className="rounded bg-surface-container-low px-1">/api/v1/cm/webhook</code>. Each property has its own key.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-surface-container-low px-3 py-2 font-mono text-[11px] text-on-surface">
          {apiKey}
        </code>
        <button
          type="button"
          onClick={copyKey}
          aria-label="Copy channel manager API key"
          className="inline-flex h-9 flex-shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low px-3 text-label-sm text-on-surface transition hover:bg-surface-container"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-tertiary" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {canManage && !isDemo ? (
        <ActionForm
          action={regenerateCmApiKey}
          className="mt-2 space-y-2"
          submitLabel="Regenerate Key"
          pendingLabel="Regenerating…"
          submitClassName="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low px-3 text-label-sm text-error transition hover:bg-surface-container"
          confirmMessage="Regenerate the channel manager API key? The current key stops working immediately."
        />
      ) : (
        <p className="mt-2 text-[10px] text-on-surface-variant">
          {isDemo
            ? "Regenerate the key once Supabase credentials are configured."
            : "Only roles with “Manage property & master data” can regenerate the key."}
        </p>
      )}
    </section>
  );
}

function PermissionChecklist({ role, disabled = false }: { role?: Role; disabled?: boolean }) {
  const groups = [...new Set(ALL_PERMISSIONS.map((item) => item.group))];
  return (
    <div className="space-y-3">
      <span className={labelClass}>Permissions</span>
      {groups.map((group) => (
        <fieldset key={group} className="rounded-xl bg-surface-container-low p-3">
          <legend className="px-1 text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">{group}</legend>
          <div className="mt-1 space-y-1.5">
            {ALL_PERMISSIONS.filter((item) => item.group === group).map((item) => (
              <label key={item.key} className="flex items-start gap-2 text-[11px] text-on-surface">
                <input
                  type="checkbox"
                  name="permissions"
                  value={item.key}
                  defaultChecked={role ? role.permissions.includes(item.key) : false}
                  disabled={disabled}
                  className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary"
                />
                <span>
                  {item.label}
                  <span className="block text-[10px] text-on-surface-variant">{item.key}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

// A legacy timezone outside WIB/WITA/WIT stays selectable, so saving an
// unrelated field never silently rewrites the hotel's clock.
function timezoneOptionsFor(current: string) {
  if (isIndonesianTimezone(current)) return TIMEZONE_OPTIONS;
  return [...TIMEZONE_OPTIONS, { value: current, label: `${current} (tidak didukung)`, shortLabel: current }];
}

function PropertyProfileSection({
  data,
  canManage,
}: {
  data: SettingsData;
  canManage: boolean;
}) {
  return (
    <section className={`${cardClass} p-3.5 lg:p-space-lg`}>
      <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Profil properti</h2>
      <p className="mt-1 text-[11px] text-on-surface-variant">
        Nama, kontak, dan alamat yang tampil di folio, invoice, serta struk WhatsApp.
      </p>
      <ActionForm action={updatePropertyProfile} submitLabel="Simpan profil" className="mt-3 space-y-3">
        <fieldset disabled={!canManage} className="space-y-3 disabled:opacity-70">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nama properti">
              <input className={inputClass} name="propertyName" defaultValue={data.property.name} required />
            </Field>
            <Field label="Nama badan hukum">
              <input className={inputClass} name="legalName" defaultValue={data.property.legal_name ?? ""} />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Telepon">
              <input className={inputClass} name="phone" defaultValue={data.property.phone ?? ""} />
            </Field>
            <Field label="Email">
              <input className={inputClass} name="email" type="email" defaultValue={data.property.email ?? ""} />
            </Field>
          </div>
          <Field label="Alamat">
            <input className={inputClass} name="address" defaultValue={data.property.address ?? ""} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Zona waktu" hint="WIB, WITA atau WIT — dasar jam 00:00 properti.">
              <select
                className={inputClass}
                name="timezone"
                defaultValue={data.property.timezone}
              >
                {timezoneOptionsFor(data.property.timezone).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Mode Night Audit"
              hint="Otomatis: tanggal buku maju setelah 00:00 lokal; shift kasir terbuka dan tamu belum check-in tetap dibiarkan untuk staf pagi."
            >
              <select
                className={inputClass}
                name="nightAuditMode"
                defaultValue={nightAuditModeOf(data.property.night_audit_mode)}
              >
                {NIGHT_AUDIT_MODE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="rounded-xl bg-surface-container-low px-3 py-2">
            <span className="text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">
              Business date (read-only)
            </span>
            <p className="mt-0.5 text-label-md text-on-surface">
              {formatDate(data.property.current_business_date)}
            </p>
          </div>
        </fieldset>
      </ActionForm>
      <p className="mt-2 text-[10px] text-on-surface-variant">
        Business date hanya berubah lewat Night Audit. Mode <b>Otomatis</b> memajukan tanggal buku
        begitu jam 00:00 lokal properti lewat, tanpa menutup shift kasir yang masih terbuka dan tanpa
        menandai tamu yang belum check-in sebagai no-show — keduanya menunggu staf pagi.
      </p>
    </section>
  );
}

const HOUSE_RULES_LIMIT = 20;

function RuleActionButton({
  label,
  onClick,
  disabled = false,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-7 w-7 items-center justify-center rounded-md bg-surface-container text-on-surface-variant transition hover:bg-surface-container-high disabled:opacity-30 ${
        danger ? "hover:text-error" : ""
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Ketentuan Menginap editor: the same list feeds the Registration Card, the
 * check-in signature modal, the public QR page and (opt-in) the confirmation
 * PDF. A property that never saved rules keeps `house_rules = null` and shows
 * the six built-in hospitality defaults.
 */
function HouseRulesSection({
  data,
  canManage,
  isDemo,
}: {
  data: SettingsData;
  canManage: boolean;
  isDemo: boolean;
}) {
  const [rules, setRules] = useState<string[]>(() => resolveHouseRules(data.property.house_rules));
  const [showOnConfirmation, setShowOnConfirmation] = useState(
    Boolean(data.property.show_house_rules_on_confirmation),
  );

  const replaceRule = (index: number, value: string) =>
    setRules((current) => current.map((rule, position) => (position === index ? value : rule)));

  const moveRule = (index: number, offset: -1 | 1) =>
    setRules((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const addRule = () =>
    setRules((current) => (current.length >= HOUSE_RULES_LIMIT ? current : [...current, ""]));

  const removeRule = (index: number) =>
    setRules((current) =>
      current.length <= 1 ? current : current.filter((_, position) => position !== index),
    );

  return (
    <section className={`${cardClass} p-3.5 lg:p-space-lg`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">
            Ketentuan Menginap (House Rules)
          </h2>
          <p className="mt-1 text-[11px] text-on-surface-variant">
            Dipakai di Registration Card, modal Tanda Tangan Check-In, halaman QR tamu, dan
            Konfirmasi Reservasi bila diaktifkan di bawah.
          </p>
        </div>
        <Badge tone="slate">{rules.length} poin</Badge>
      </div>

      <ActionForm
        action={updateHouseRules}
        submitLabel="Simpan ketentuan menginap"
        pendingLabel="Menyimpan…"
        className="mt-3 space-y-2"
      >
        <fieldset disabled={!canManage} className="space-y-2 disabled:opacity-70">
          {rules.map((rule, index) => (
            <div key={index} className="rounded-xl bg-surface-container-low p-2">
              <div className="flex items-start gap-2">
                <span className="mt-2 w-4 flex-shrink-0 text-right text-label-sm text-on-surface-variant">
                  {index + 1}.
                </span>
                <textarea
                  name="rule"
                  rows={2}
                  value={rule}
                  onChange={(event) => replaceRule(index, event.target.value)}
                  aria-label={`Ketentuan menginap ${index + 1}`}
                  className={`${inputClass} min-h-[64px] flex-1 bg-surface-container-lowest py-2 text-body-sm`}
                />
              </div>
              <div className="mt-1 flex items-center justify-end gap-1">
                <RuleActionButton
                  label={`Naikkan ketentuan ${index + 1}`}
                  onClick={() => moveRule(index, -1)}
                  disabled={index === 0}
                >
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
                </RuleActionButton>
                <RuleActionButton
                  label={`Turunkan ketentuan ${index + 1}`}
                  onClick={() => moveRule(index, 1)}
                  disabled={index === rules.length - 1}
                >
                  <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />
                </RuleActionButton>
                <RuleActionButton
                  label={`Hapus ketentuan ${index + 1}`}
                  onClick={() => removeRule(index)}
                  disabled={rules.length <= 1}
                  danger
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                </RuleActionButton>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={addRule}
              disabled={rules.length >= HOUSE_RULES_LIMIT}
              className={smallButton}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Tambah Poin
            </button>
            <button
              type="button"
              onClick={() => setRules([...DEFAULT_HOUSE_RULES])}
              className={smallButton}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} /> Reset ke Default
            </button>
          </div>

          <label className="flex items-start gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
            <input
              type="checkbox"
              name="showOnConfirmation"
              checked={showOnConfirmation}
              onChange={(event) => setShowOnConfirmation(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary"
            />
            <span>
              Tampilkan juga di Konfirmasi Reservasi (PDF)
              <span className="mt-0.5 block text-[10px] font-normal text-on-surface-variant">
                Bila mati, surat konfirmasi tetap ringkas tanpa blok ketentuan.
              </span>
            </span>
          </label>
        </fieldset>
      </ActionForm>

      <p className="mt-2 text-[10px] text-on-surface-variant">
        {isDemo
          ? "Demo Mode bersifat read-only: perubahan di sini tidak disimpan."
          : "Perubahan langsung dipakai semua dokumen tamu setelah disimpan."}
      </p>
    </section>
  );
}

function TaxSection({ data, canManage }: { data: SettingsData; canManage: boolean }) {
  return (
    <section className={`${cardClass} p-3.5 lg:p-space-lg`}>
      <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Pajak (PB1) &amp; Service</h2>
      <p className="mt-1 text-[11px] text-on-surface-variant">
        Disalin ke setiap booking baru: PB1 {data.property.pb1_rate}% · service charge{" "}
        {data.property.service_charge_enabled ? `${data.property.service_charge_rate}%` : "off"} ·{" "}
        {data.property.tax_mode.toLowerCase()}.
      </p>
      <ActionForm action={updateTaxConfig} submitLabel="Simpan konfigurasi pajak" className="mt-3 space-y-3">
        <fieldset disabled={!canManage} className="space-y-3 disabled:opacity-70">
          <div className="grid grid-cols-2 gap-3">
            <Field label="PB1 %">
              <input
                className={inputClass}
                name="pb1Rate"
                inputMode="decimal"
                defaultValue={String(data.property.pb1_rate)}
              />
            </Field>
            <Field label="Service charge %">
              <input
                className={inputClass}
                name="serviceChargeRate"
                inputMode="decimal"
                defaultValue={String(data.property.service_charge_rate)}
              />
            </Field>
          </div>
          <Field label="Mode pajak" hint="Exclusive menambahkan pajak di atas tarif; inclusive sudah termasuk.">
            <select className={inputClass} name="taxMode" defaultValue={data.property.tax_mode}>
              <option value="EXCLUSIVE">Exclusive</option>
              <option value="INCLUSIVE">Inclusive</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
            <input
              type="checkbox"
              name="serviceChargeEnabled"
              defaultChecked={data.property.service_charge_enabled}
              className="h-4 w-4 rounded border-outline-variant text-primary"
            />
            Terapkan service charge pada kamar dan add-on
          </label>
        </fieldset>
      </ActionForm>
    </section>
  );
}

function SegmentSection({ data, canManage }: { data: SettingsData; canManage: boolean }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MarketSegment | null>(null);
  const segments = resolveMarketSegments(data.property, data.marketSegments);
  const activeCount = segments.filter((segment) => segment.is_active).length;

  return (
    <section className={`${cardClass} p-3.5 lg:p-space-lg`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Segmen pasar</h2>
          <p className="mt-1 text-[11px] text-on-surface-variant">
            Owner dapat membuat, mengubah, dan menghapus semua segmen. Segmen aktif muncul di modal
            reservasi; segmen yang masih dipakai reservasi lama tidak dapat dihapus.
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <Badge tone="indigo">
            {activeCount}/{segments.length} aktif
          </Badge>
          {canManage ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {segments.map((segment) => (
          <article
            key={segment.id}
            className={`rounded-xl border px-3 py-2.5 ${
              segment.is_active
                ? "border-primary/40 bg-primary-soft/40"
                : "border-surface-container bg-surface-container-lowest"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-label-md font-semibold text-on-surface">
                  {segment.label}
                  <span className="font-mono text-[10px] font-normal text-on-surface-variant">
                    {segment.code}
                  </span>
                  {segment.is_default ? <Badge tone="indigo">Default</Badge> : null}
                  {segment.allow_zero_rate ? <Badge tone="amber">Rp 0</Badge> : null}
                  {segment.is_active ? null : <Badge tone="slate">Nonaktif</Badge>}
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  {segment.hint || "Tanpa keterangan."}
                </p>
              </div>
            </div>

            {canManage ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <ActionForm
                  action={updateMarketSegment}
                  className="flex-1"
                  submitLabel={segment.is_active ? "Nonaktifkan" : "Aktifkan"}
                  pendingLabel="Menyimpan…"
                  submitClassName={`inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold ${
                    segment.is_active
                      ? "bg-surface-container-low text-on-surface"
                      : "bg-tertiary-fixed text-on-tertiary-fixed"
                  }`}
                >
                  <input type="hidden" name="segmentId" value={segment.id} />
                  <input type="hidden" name="isActive" value={segment.is_active ? "off" : "on"} />
                </ActionForm>
                <ActionForm
                  action={updateMarketSegment}
                  className="flex-1"
                  submitLabel={segment.allow_zero_rate ? "Rp 0: ON" : "Rp 0: OFF"}
                  pendingLabel="Menyimpan…"
                  submitClassName={`inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold ${
                    segment.allow_zero_rate
                      ? "bg-tertiary-fixed text-on-tertiary-fixed"
                      : "bg-surface-container-low text-on-surface-variant"
                  }`}
                >
                  <input type="hidden" name="segmentId" value={segment.id} />
                  <input
                    type="hidden"
                    name="allowZeroRate"
                    value={segment.allow_zero_rate ? "off" : "on"}
                  />
                </ActionForm>
                <button
                  type="button"
                  onClick={() => setEditing(segment)}
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-surface-container-low px-2 text-[11px] font-semibold text-on-surface"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <ActionForm
                  action={deleteMarketSegment}
                  className="flex-1"
                  submitLabel="Hapus"
                  pendingLabel="Menghapus…"
                  submitIcon={<Trash2 className="h-3 w-3" />}
                  submitClassName="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-error-container px-2 text-[11px] font-semibold text-on-error-container"
                  confirmMessage={`Hapus segmen ${segment.label}? Segmen yang masih dipakai reservasi akan ditolak.`}
                >
                  <input type="hidden" name="segmentId" value={segment.id} />
                </ActionForm>
              </div>
            ) : null}
          </article>
        ))}
      </div>

      <p className="mt-2 text-[10px] text-on-surface-variant">
        Minimal satu segmen harus aktif. Toggle <strong>Rp 0</strong> mengizinkan tarif kamar
        Rp 0 (Complimentary / House Use) saat reservasi dibuat.
      </p>

      <BottomSheet
        open={creating}
        onClose={() => setCreating(false)}
        title="Segmen Pasar Baru"
        subtitle="Kode segmen dipakai di reservasi dan laporan."
      >
        <ActionForm
          action={createMarketSegment}
          submitLabel="Simpan Segmen"
          pendingLabel="Menyimpan…"
          onSuccess={() => setCreating(false)}
        >
          <Field label="Nama segmen">
            <input className={inputClass} name="label" placeholder="Corporate Travel" required />
          </Field>
          <Field label="Kode" hint="Huruf besar, angka, garis bawah. Kosongkan untuk dibuat dari nama.">
            <input className={inputClass} name="code" placeholder="CORPORATE_TRAVEL" />
          </Field>
          <Field label="Keterangan">
            <input className={inputClass} name="hint" placeholder="Rate korporat dengan invoice." />
          </Field>
          <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
            <input
              type="checkbox"
              name="allowZeroRate"
              className="h-4 w-4 rounded border-outline-variant text-primary"
            />
            Izinkan Tarif Rp 0 (Complimentary / House Use)
          </label>
        </ActionForm>
      </BottomSheet>

      <BottomSheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Edit ${editing.label}` : "Edit segmen"}
        subtitle="Ubah nama, keterangan, dan izin tarif Rp 0."
      >
        {editing ? (
          <ActionForm
            action={updateMarketSegment}
            submitLabel="Simpan Perubahan"
            pendingLabel="Menyimpan…"
            onSuccess={() => setEditing(null)}
          >
            <input type="hidden" name="segmentId" value={editing.id} />
            <Field label="Nama segmen">
              <input className={inputClass} name="label" defaultValue={editing.label} required />
            </Field>
            <Field label="Keterangan">
              <input className={inputClass} name="hint" defaultValue={editing.hint ?? ""} />
            </Field>
            <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
              <input
                type="checkbox"
                name="allowZeroRate"
                defaultChecked={editing.allow_zero_rate}
                className="h-4 w-4 rounded border-outline-variant text-primary"
              />
              Izinkan Tarif Rp 0 (Complimentary / House Use)
            </label>
            <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={editing.is_active}
                className="h-4 w-4 rounded border-outline-variant text-primary"
              />
              Aktif di modal reservasi
            </label>
            <label className="flex items-center gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-[11px] font-semibold text-on-surface">
              <input
                type="checkbox"
                name="makeDefault"
                defaultChecked={editing.is_default}
                className="h-4 w-4 rounded border-outline-variant text-primary"
              />
              Jadikan segmen default
            </label>
          </ActionForm>
        ) : null}
      </BottomSheet>
    </section>
  );
}

function RoomTypeSection({
  data,
  canManage,
  onAdd,
}: {
  data: SettingsData;
  canManage: boolean;
  onAdd: () => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Master room types</h2>
        {canManage ? (
          <button type="button" onClick={onAdd} className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        ) : null}
      </div>
      {data.roomTypes.length === 0 ? (
        <EmptyState title="No room types yet" hint="Add a type before creating physical rooms." />
      ) : (
        data.roomTypes.map((type) => (
          <article key={type.id} className={`${cardClass} flex items-center justify-between p-3`}>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-on-surface">
                {type.name} <span className="font-mono text-[10px] text-on-surface-variant">{type.code}</span>
              </p>
              <p className="truncate text-[10px] text-on-surface-variant">
                {type.capacity} guests · {type.description ?? "—"}
              </p>
            </div>
            <p className="tnum text-xs font-semibold text-on-surface">{formatIDR(type.base_rate)}</p>
          </article>
        ))
      )}
    </section>
  );
}

function RoomSection({
  data,
  canManage,
  onAdd,
  onEdit,
  onDelete,
}: {
  data: SettingsData;
  canManage: boolean;
  onAdd: () => void;
  onEdit: (room: RoomRow) => void;
  onDelete: (room: RoomRow) => void;
}) {
  const subscription = subscriptionOf(data.property);
  const used = data.rooms.length;
  const full = used >= subscription.maxRooms;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Physical rooms ({used})</h2>
        {canManage ? (
          <button type="button" onClick={onAdd} className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        ) : null}
      </div>

      <div
        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-label-md ${
          full ? "bg-error-container text-on-error-container" : "bg-surface-container-low text-on-surface"
        }`}
      >
        <span className="font-semibold">
          {used} / {subscription.maxRooms} kamar
        </span>
        <span className="truncate text-label-sm">
          Paket {planLabel(subscription.plan)}
          {subscription.extraRooms > 0 ? ` + ${subscription.extraRooms} kamar tambahan` : ""}
        </span>
      </div>
      {full ? (
        <p className="px-1 text-label-sm text-error">
          Kuota kamar paket Anda sudah penuh. Hubungi admin untuk tambah kamar (+Rp 15.000/kamar) atau upgrade paket.
        </p>
      ) : null}
      {canManage ? (
        <p className="px-1 text-[10px] text-on-surface-variant">
          Ikon pensil mengubah nomor, lantai, dan kategori. Ikon hapus hanya untuk kamar yang belum pernah
          dipakai reservasi — kamar dengan riwayat tetap disimpan agar laporan lama tidak rusak.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {data.rooms.map((room) => (
          <article key={room.id} className={`${cardClass} p-2.5`}>
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-on-surface">{room.room_number}</p>
                <p className="mt-0.5 truncate text-[10px] text-on-surface-variant">{room.roomTypeName}</p>
              </div>
              <span className="text-[9px] font-semibold uppercase tracking-wide text-on-surface-variant">F{room.floor}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <RoomStatusBadge status={room.status} />
              {canManage ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEdit(room)}
                    aria-label={`Edit kamar ${room.room_number}`}
                    title="Edit kamar"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-surface-container-low text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
                  >
                    <Pencil className="h-3 w-3" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(room)}
                    aria-label={`Hapus kamar ${room.room_number}`}
                    title="Hapus kamar"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-error-container text-on-error-container transition hover:opacity-80"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={2} />
                  </button>
                </div>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * "Assign Cabang" block. A branch is submitted only while its checkbox is
 * checked, and its role is the branch role with the same name as the primary
 * role — the Owner only sees a picker when that name does not exist there.
 */
function BranchAssignmentFields({
  branches,
  primaryPropertyId,
  roleName,
  defaultChecked,
  primaryRoleId,
  showPrimaryRoleSelect = false,
}: {
  branches: ManageableProperty[];
  primaryPropertyId: string;
  roleName: string;
  defaultChecked: string[];
  primaryRoleId?: string;
  showPrimaryRoleSelect?: boolean;
}) {
  const [checked, setChecked] = useState<string[]>(defaultChecked);

  function toggle(propertyId: string) {
    setChecked((previous) =>
      previous.includes(propertyId)
        ? previous.filter((item) => item !== propertyId)
        : [...previous, propertyId],
    );
  }

  return (
    <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">Assign Cabang</p>
      <p className="text-[10px] text-on-surface-variant">
        Pilih cabang tempat staf ini bekerja. Peran disamakan otomatis dengan peran
        {roleName ? ` “${roleName}”` : " utama"}; cabang yang tidak punya peran bernama sama menampilkan
        pilihan peran sendiri.
      </p>
      {branches.map((branch) => {
        const matched = branch.roles.find(
          (role) => role.name.toLowerCase() === roleName.trim().toLowerCase(),
        );
        const isChecked = checked.includes(branch.propertyId);
        const isPrimary = branch.propertyId === primaryPropertyId;
        const roleSelectValue = isPrimary ? primaryRoleId ?? matched?.id ?? branch.roles[0]?.id ?? "" : matched?.id ?? branch.roles[0]?.id ?? "";

        return (
          <div key={branch.propertyId} className="rounded-lg bg-surface-container-lowest p-2.5">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                name="branchIds"
                value={branch.propertyId}
                checked={isChecked}
                onChange={() => toggle(branch.propertyId)}
                className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-on-surface">
                  {branch.name}
                  {isPrimary ? (
                    <span className="ml-1.5 rounded bg-primary-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary">
                      Aktif
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-[10px] text-on-surface-variant">
                  {branch.city ?? "Tanpa kota"} • {branch.roles.length} peran
                </span>
              </span>
            </label>

            {isChecked ? (
              isPrimary && !showPrimaryRoleSelect ? (
                <p className="mt-1.5 pl-6 text-[10px] text-on-surface-variant">
                  Memakai peran utama{matched ? ` “${matched.name}”` : ""}.
                </p>
              ) : matched ? (
                <>
                  <input type="hidden" name={`branchRole_${branch.propertyId}`} value={roleSelectValue} />
                  <p className="mt-1.5 pl-6 text-[10px] text-on-surface-variant">Peran: {matched.name}</p>
                </>
              ) : (
                <label className="mt-1.5 block pl-6">
                  <span className="mb-1 block text-[10px] uppercase tracking-wide text-on-surface-variant">
                    Peran di cabang ini
                  </span>
                  <select
                    className={inputClass}
                    name={`branchRole_${branch.propertyId}`}
                    defaultValue={roleSelectValue}
                    required
                  >
                    {branch.roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </label>
              )
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function AddStaffFields({
  data,
  branches,
}: {
  data: SettingsData;
  branches: ManageableProperty[];
}) {
  const [roleId, setRoleId] = useState("");
  const roleName = data.roles.find((role) => role.id === roleId)?.name ?? "";
  const multiBranch = branches.length >= 2;

  return (
    <>
      <Field label="Nama Lengkap">
        <input className={inputClass} name="fullName" placeholder="Siti Rahma" required />
      </Field>
      <Field label="Email">
        <input
          className={inputClass}
          name="email"
          type="email"
          placeholder="siti@hotel.com"
          autoComplete="off"
          required
        />
      </Field>
      <Field
        label="Password Awal (opsional)"
        hint="Minimal 6 karakter. Kosongkan bila email ini sudah punya akun — password lama tetap berlaku."
      >
        <input
          className={inputClass}
          name="password"
          type="text"
          placeholder="••••••"
          autoComplete="new-password"
        />
      </Field>
      <Field
        label="Role"
        hint={
          multiBranch
            ? "Peran utama di cabang aktif. Cabang lain memakai peran dengan nama yang sama."
            : "Hanya peran milik properti ini yang dapat dipilih."
        }
      >
        <select
          className={inputClass}
          name="roleId"
          required
          defaultValue=""
          onChange={(event) => setRoleId(event.target.value)}
        >
          <option value="" disabled>
            Pilih peran…
          </option>
          {data.roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
      </Field>
      {multiBranch ? (
        <BranchAssignmentFields
          branches={branches}
          primaryPropertyId={data.property.id}
          roleName={roleName}
          defaultChecked={[data.property.id]}
        />
      ) : null}
    </>
  );
}

function RatePlanFields({ data, plan }: { data: SettingsData; plan?: RatePlan }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kode" hint="Contoh: BAR, CORP, PROMO.">
          <input
            className={inputClass}
            name="code"
            defaultValue={plan?.code ?? ""}
            placeholder="CORP"
            required
          />
        </Field>
        <Field label="Nama">
          <input
            className={inputClass}
            name="name"
            defaultValue={plan?.name ?? ""}
            placeholder="Corporate — Diskon 10%"
            required
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Modifier">
          <select className={inputClass} name="modifierType" defaultValue={plan?.modifier_type ?? "PERCENT"}>
            <option value="PERCENT">Persen (%)</option>
            <option value="AMOUNT">Nominal (Rp)</option>
          </select>
        </Field>
        <Field label="Nilai" hint="Negatif = diskon, positif = kenaikan.">
          <input
            className={inputClass}
            name="modifierValue"
            inputMode="numeric"
            defaultValue={plan ? String(plan.modifier_value) : ""}
            placeholder="-10"
          />
        </Field>
      </div>
      <Field label="Kategori Kamar (opsional)" hint="Kosongkan agar berlaku untuk semua kategori.">
        <select className={inputClass} name="roomTypeId" defaultValue={plan?.room_type_id ?? ""}>
          <option value="">Semua kategori kamar</option>
          {data.roomTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Segmen Pasar Default (opsional)"
        hint="Otomatis dipilih saat rate plan ini dipakai di reservasi baru."
      >
        <select className={inputClass} name="defaultSegment" defaultValue={plan?.default_segment ?? ""}>
          <option value="">Tanpa segmen default</option>
          {resolveMarketSegments(data.property, data.marketSegments)
            .filter(
              (segment) => segment.is_active || segment.code === plan?.default_segment,
            )
            .map((segment) => (
              <option key={segment.code} value={segment.code}>
                {segment.label}
                {segment.is_active ? "" : " (nonaktif)"}
              </option>
            ))}
        </select>
      </Field>
    </>
  );
}

function RatePlanSection({
  data,
  canManage,
  onAdd,
  onEdit,
}: {
  data: SettingsData;
  canManage: boolean;
  onAdd: () => void;
  onEdit: (plan: RatePlan) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-start justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Rate plans</h2>
          <p className="mt-0.5 text-[10px] text-on-surface-variant">
            Paket tarif komersial. Modifier dihitung dari base rate kategori kamar; segmen default
            membantu front desk memilih market segment.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        ) : null}
      </div>

      {data.ratePlans.length === 0 ? (
        <EmptyState title="Belum ada rate plan" hint="Tambahkan BAR, CORP, atau PROMO." />
      ) : (
        data.ratePlans.map((plan) => (
          <article key={plan.id} className={`${cardClass} p-3`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface">
                  {plan.name}
                  <span className="font-mono text-[10px] text-on-surface-variant">{plan.code}</span>
                  <Badge tone={plan.is_active ? "emerald" : "slate"}>
                    {plan.is_active ? "Active" : "Inactive"}
                  </Badge>
                </p>
                <p className="mt-0.5 truncate text-[10px] text-on-surface-variant">
                  {plan.room_type_id
                    ? data.roomTypes.find((type) => type.id === plan.room_type_id)?.name ?? "Room type"
                    : "Semua kategori kamar"}
                  {plan.default_segment
                    ? ` • Segmen ${segmentLabel(plan.default_segment, data.marketSegments)}`
                    : ""}
                </p>
              </div>
              <Badge tone={plan.is_active ? "indigo" : "slate"}>
                {plan.modifier_type === "PERCENT"
                  ? `${plan.modifier_value > 0 ? "+" : ""}${plan.modifier_value}%`
                  : formatIDR(plan.modifier_value)}
              </Badge>
            </div>

            {canManage ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(plan)}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-on-surface"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <ActionForm
                  action={toggleRatePlan}
                  className="flex-1"
                  submitLabel={plan.is_active ? "Nonaktifkan" : "Aktifkan"}
                  pendingLabel="Saving…"
                  submitClassName={`inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg px-2.5 text-label-sm ${
                    plan.is_active
                      ? "bg-error-container text-on-error-container"
                      : "bg-tertiary-fixed text-on-tertiary-fixed"
                  }`}
                >
                  <input type="hidden" name="ratePlanId" value={plan.id} />
                  <input type="hidden" name="active" value={plan.is_active ? "0" : "1"} />
                </ActionForm>
              </div>
            ) : null}
          </article>
        ))
      )}

      <p className="px-1 text-[10px] text-on-surface-variant">
        Rate plan dan meal plan berdiri sendiri: rate plan mengatur harga, meal plan mengatur sarapan.
      </p>
    </section>
  );
}

function MealPlanSection({
  data,
  canManage,
  onAdd,
  onEdit,
}: {
  data: SettingsData;
  canManage: boolean;
  onAdd: () => void;
  onEdit: (plan: MealPlan) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-start justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Set Meal Plan</h2>
          <p className="mt-0.5 text-[10px] text-on-surface-variant">
            Paket kamar &amp; sarapan untuk VHP inclusive split. Alokasi breakfast bersifat Nett, sudah
            termasuk PB1 &amp; Service.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        ) : null}
      </div>

      {data.mealPlans.length === 0 ? (
        <EmptyState title="Belum ada meal plan" hint="Tambahkan RO (Room Only) dan RB (Room Breakfast)." />
      ) : (
        data.mealPlans.map((plan) => (
          <article key={plan.id} className={`${cardClass} p-3`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface">
                  {plan.name}
                  <span className="font-mono text-[10px] text-on-surface-variant">{plan.code}</span>
                  {plan.is_default ? <Badge tone="indigo">Default</Badge> : null}
                  <Badge tone={plan.is_active ? "emerald" : "slate"}>
                    {plan.is_active ? "Active" : "Inactive"}
                  </Badge>
                </p>
                <p className="mt-0.5 truncate text-[10px] text-on-surface-variant">
                  {plan.includes_breakfast
                    ? `Termasuk sarapan • ${formatIDR(plan.breakfast_rate_per_pax)} / pax / malam (Nett)`
                    : "Room only • tanpa alokasi sarapan"}
                </p>
              </div>
              <p className="tnum flex-shrink-0 text-xs font-semibold text-on-surface">
                {plan.includes_breakfast ? formatIDR(plan.breakfast_rate_per_pax) : "—"}
              </p>
            </div>

            {canManage ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(plan)}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-on-surface"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                {!plan.is_default ? (
                  <ActionForm
                    action={setDefaultMealPlan}
                    className="flex-1"
                    submitLabel="Set default"
                    pendingLabel="Saving…"
                    submitIcon={<Star className="h-3 w-3" />}
                    submitClassName="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-primary"
                  >
                    <input type="hidden" name="mealPlanId" value={plan.id} />
                  </ActionForm>
                ) : null}
                <ActionForm
                  action={toggleMealPlan}
                  className="flex-1"
                  submitLabel={plan.is_active ? "Deactivate" : "Activate"}
                  pendingLabel="Saving…"
                  submitClassName={`inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg px-2.5 text-label-sm ${
                    plan.is_active
                      ? "bg-error-container text-on-error-container"
                      : "bg-tertiary-fixed text-on-tertiary-fixed"
                  }`}
                >
                  <input type="hidden" name="mealPlanId" value={plan.id} />
                  <input type="hidden" name="active" value={plan.is_active ? "0" : "1"} />
                </ActionForm>
              </div>
            ) : null}
          </article>
        ))
      )}

      <p className="px-1 text-[10px] text-on-surface-variant">
        Alokasi sarapan tidak menambah total tagihan tamu. Nilai disalin ke reservasi saat booking sehingga
        perubahan harga paket tidak mengubah laporan historis.
      </p>
    </section>
  );
}

function AddonItemFields({ item }: { item?: AddonItem }) {
  return (
    <>
      <Field label="Nama Item" hint="Contoh: Extra Bed, Late Check-Out, Laundry, Air Mineral.">
        <input
          className={inputClass}
          name="name"
          defaultValue={item?.name ?? ""}
          placeholder="Extra Bed"
          required
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kategori">
          <select className={inputClass} name="category" defaultValue={item?.category ?? "OTHER"}>
            <option value="EXTRA_BED">Extra Bed</option>
            <option value="FNB">F&amp;B</option>
            <option value="LAUNDRY">Laundry</option>
            <option value="OTHER">Lainnya</option>
          </select>
        </Field>
        <Field label="Harga Satuan (Rp)">
          <input
            className={inputClass}
            name="unitPrice"
            inputMode="numeric"
            defaultValue={item ? String(item.unit_price) : ""}
            placeholder="150000"
            required
          />
        </Field>
      </div>
      <Field
        label="Aturan Pajak"
        hint="NETT = harga pas, tanpa tambahan pajak. FOLLOW_PROPERTY = ikut PB1 & service properti."
      >
        <select
          className={inputClass}
          name="taxBehavior"
          defaultValue={item?.tax_behavior ?? "NETT"}
        >
          <option value="NETT">NETT — Harga Pas</option>
          <option value="FOLLOW_PROPERTY">FOLLOW_PROPERTY — Ikuti PB1 &amp; Service</option>
        </select>
      </Field>
    </>
  );
}

function AddonCatalogSection({
  data,
  canManage,
  onAdd,
  onEdit,
}: {
  data: SettingsData;
  canManage: boolean;
  onAdd: () => void;
  onEdit: (item: AddonItem) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-start justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Katalog Add-On</h2>
          <p className="mt-0.5 text-[10px] text-on-surface-variant">
            Item aktif muncul sebagai quick-pick saat kasir menekan <strong>+ Tambah Tagihan</strong> di
            folio. Input manual tetap tersedia untuk biaya insidental.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        ) : null}
      </div>

      {data.addonItems.length === 0 ? (
        <EmptyState
          title="Belum ada item add-on"
          hint="Tambahkan Extra Bed, Laundry, Air Mineral, atau item lain yang sering dijual."
        />
      ) : (
        data.addonItems.map((item) => (
          <article key={item.id} className={`${cardClass} p-3`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface">
                  {item.name}
                  <Badge tone={item.is_active ? "emerald" : "slate"}>
                    {item.is_active ? "Aktif" : "Nonaktif"}
                  </Badge>
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-on-surface-variant">
                  <span className="rounded bg-surface-container-low px-1.5 py-0.5 font-semibold">
                    {ADDON_CATEGORY_LABEL[item.category] ?? item.category}
                  </span>
                  <span>{ADDON_TAX_LABEL[item.tax_behavior] ?? item.tax_behavior}</span>
                </p>
              </div>
              <p className="tnum flex-shrink-0 text-xs font-semibold text-on-surface">
                {formatIDR(item.unit_price)}
              </p>
            </div>

            {canManage ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-on-surface"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <ActionForm
                  action={toggleAddonItem}
                  className="flex-1"
                  submitLabel={item.is_active ? "Nonaktifkan" : "Aktifkan"}
                  pendingLabel="Saving…"
                  submitClassName={`inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg px-2.5 text-label-sm ${
                    item.is_active
                      ? "bg-surface-container-low text-on-surface"
                      : "bg-tertiary-fixed text-on-tertiary-fixed"
                  }`}
                >
                  <input type="hidden" name="addonItemId" value={item.id} />
                  <input type="hidden" name="active" value={item.is_active ? "0" : "1"} />
                </ActionForm>
                <ActionForm
                  action={deleteAddonItem}
                  className="flex-1"
                  submitLabel="Hapus"
                  pendingLabel="Menghapus…"
                  submitIcon={<Trash2 className="h-3 w-3" />}
                  submitClassName="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-error-container px-2.5 text-label-sm text-on-error-container"
                  confirmMessage={`Hapus ${item.name} dari katalog add-on?`}
                >
                  <input type="hidden" name="addonItemId" value={item.id} />
                </ActionForm>
              </div>
            ) : null}
          </article>
        ))
      )}

      <p className="px-1 text-[10px] text-on-surface-variant">
        Nonaktifkan item yang sedang tidak dijual tanpa menghapus riwayatnya. Hapus hanya memengaruhi
        katalog; tagihan yang sudah terposting di folio tidak berubah.
      </p>
    </section>
  );
}

function RoleSection({
  data,
  canManage,
  onCreate,
  onEdit,
}: {
  data: SettingsData;
  canManage: boolean;
  onCreate: () => void;
  onEdit: (role: Role) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">Custom roles</h2>
        {canManage ? (
          <button type="button" onClick={onCreate} className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm">
            <Plus className="h-3.5 w-3.5" /> New role
          </button>
        ) : null}
      </div>
      {data.roles.map((role) => {
        const modules = role.permissions.filter((permission) =>
          ["today", "rooms", "finance", "reports", "settings"].includes(permission),
        );
        return (
          <article key={role.id} className={`${cardClass} p-3`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                  {role.name}
                  {role.is_system_owner ? <Badge tone="indigo">System owner</Badge> : null}
                </p>
                <p className="truncate text-[10px] text-on-surface-variant">{role.description ?? "No description"}</p>
              </div>
              <Badge tone="slate">{role.staffCount} staff</Badge>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {modules.map((module) => (
                <span key={module} className="rounded bg-primary-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary">
                  {module}
                </span>
              ))}
              {role.permissions.length - modules.length > 0 ? (
                <span className="rounded bg-surface-container-low px-1.5 py-0.5 text-[9px] font-semibold text-on-surface-variant">
                  +{role.permissions.length - modules.length} actions
                </span>
              ) : null}
            </div>
            {canManage ? (
              <div className="mt-2.5 flex gap-2">
                <button type="button" onClick={() => onEdit(role)} className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-surface-container-low text-label-sm text-on-surface">
                  {role.is_system_owner ? <Lock className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                  {role.is_system_owner ? "View" : "Edit"}
                </button>
                {!role.is_system_owner ? (
                  <ActionForm
                    action={deleteRole}
                    className="flex-1"
                    submitLabel="Delete"
                    pendingLabel="Deleting…"
                    submitClassName="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-error-container text-label-sm text-on-error-container"
                    confirmMessage={`Delete the ${role.name} role? Staff members must be reassigned first.`}
                  >
                    <input type="hidden" name="roleId" value={role.id} />
                  </ActionForm>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
      <p className="px-1 text-[10px] text-on-surface-variant">
        The Owner role is protected: it always keeps every permission, cannot be deleted, and cannot be
        reassigned away from lock-out.
      </p>
    </section>
  );
}

function TeamSection({
  data,
  team,
  canManage,
  multiBranch,
  onAdd,
  onEditBranches,
}: {
  data: SettingsData;
  team: TeamMember[];
  canManage: boolean;
  multiBranch: boolean;
  onAdd: () => void;
  onEditBranches: (member: TeamMember) => void;
}) {
  const roleName = (roleId: string) => data.roles.find((role) => role.id === roleId)?.name ?? "—";
  const activeCount = team.filter((member) => member.isActive).length;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-on-surface-variant">
          <Users className="h-3.5 w-3.5" strokeWidth={2} /> Tim / Staf ({team.length})
        </h2>
        {canManage ? (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
          >
            <UserPlus className="h-3.5 w-3.5" /> Tambah Staf
          </button>
        ) : null}
      </div>

      <p className="px-1 text-[10px] text-on-surface-variant">
        {activeCount} aktif • {team.length - activeCount} nonaktif di properti{" "}
        <span className="font-semibold text-on-surface">{data.property.name}</span>.{" "}
        {multiBranch
          ? "Akun yang sama dapat ditugaskan ke beberapa cabang yang Anda kelola lewat tombol Edit Staf & Cabang."
          : "Akun staf hanya berlaku untuk properti ini; cabang lain dikelola dari propertinya masing-masing."}
      </p>

      {team.length === 0 ? (
        <EmptyState
          title="Belum ada staf"
          hint="Tambahkan akun staf pertama agar front office bisa mulai bekerja."
          icon={<Users className="h-5 w-5" />}
        />
      ) : null}

      {team.map((member) => (
        <article key={member.membershipId} className={`${cardClass} p-3`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-on-surface">
                {member.fullName}
                {member.isSelf ? (
                  <span className="ml-1.5 rounded bg-primary-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary">
                    Anda
                  </span>
                ) : null}
              </p>
              <p className="truncate text-[10px] text-on-surface-variant">{member.email}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Badge tone={member.isActive ? "blue" : "slate"}>{roleName(member.roleId)}</Badge>
              <span
                className={`text-[9px] font-semibold uppercase tracking-wide ${
                  member.isActive ? "text-tertiary" : "text-error"
                }`}
              >
                {member.isActive ? "Aktif" : "Nonaktif"}
              </span>
            </div>
          </div>

          {canManage ? (
            <div className="mt-2.5 space-y-2 border-t border-surface-container pt-2.5">
              {member.isSelf ? (
                <p className="text-[10px] text-on-surface-variant">
                  Ini akun Anda sendiri. Peran dan statusnya tidak dapat diubah dari sini agar Owner
                  tidak bisa terkunci dari propertinya.
                </p>
              ) : (
                <>
                  {multiBranch ? (
                    <button
                      type="button"
                      onClick={() => onEditBranches(member)}
                      className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-primary-soft text-label-sm font-semibold text-primary transition hover:opacity-80"
                    >
                      <Building2 className="h-3.5 w-3.5" strokeWidth={2} /> Edit Staf &amp; Cabang
                    </button>
                  ) : null}
                  <ActionForm
                    action={updateStaffRole}
                    submitLabel="Ubah Role"
                    pendingLabel="Menyimpan…"
                    submitClassName="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-surface-container-low text-label-sm text-on-surface"
                    className="space-y-2"
                    confirmMessage={`Ubah peran ${member.fullName}?`}
                  >
                    <input type="hidden" name="userId" value={member.userId} />
                    <label className="block">
                      <span className="mb-1 block text-[10px] uppercase tracking-wide text-on-surface-variant">
                        Role di properti ini
                      </span>
                      <select className={inputClass} name="roleId" defaultValue={member.roleId}>
                        {data.roles.map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </ActionForm>

                  <ActionForm
                    action={setStaffActive}
                    submitLabel={member.isActive ? "Nonaktifkan" : "Aktifkan"}
                    pendingLabel="Memproses…"
                    submitIcon={
                      member.isActive ? (
                        <UserMinus className="h-3.5 w-3.5" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" />
                      )
                    }
                    submitClassName={`inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg text-label-sm ${
                      member.isActive
                        ? "bg-error-container text-on-error-container"
                        : "bg-tertiary-fixed text-on-tertiary-fixed"
                    }`}
                    confirmMessage={
                      member.isActive
                        ? `Nonaktifkan ${member.fullName}? Akses ke properti ini dicabut, data tetap tersimpan.`
                        : undefined
                    }
                  >
                    <input type="hidden" name="userId" value={member.userId} />
                    <input type="hidden" name="active" value={member.isActive ? "0" : "1"} />
                  </ActionForm>
                </>
              )}
            </div>
          ) : null}
        </article>
      ))}

      <p className="px-1 text-[10px] text-on-surface-variant">
        Password staf dibuat oleh Owner saat menambah akun (otomatis terkonfirmasi, tanpa email
        verifikasi). Email yang sudah punya akun akan dipakai ulang dengan password lama.
      </p>
    </section>
  );
}
