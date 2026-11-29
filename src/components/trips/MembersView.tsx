import React, { useEffect, useState } from 'react';
import {
  Users,
  Phone,
  CheckCircle2,
  Heart,
  Plus,
  Edit3,
  Trash2,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Lock,
  Unlock,
  Link2,
  UserPlus,
  LogOut,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { TripMember } from '../../types/travel';
import {
  buildGuestInviteUrl,
  DEFAULT_JOIN_CODE_TTL_MINUTES,
  formatJoinCodeRemaining,
  getMemberInitials,
  isJoinCodeExpired,
  isStaffRole,
  JOIN_CODE_EXPIRY_PRESETS,
  MAX_GUEST_COMPANIONS_PER_PASSENGER,
  MEMBER_ROLES,
} from '../../utils/trip/tripJoinHelpers';
import { Modal, ModalFooter } from '../common/Modal';
import { Field, SelectInput, TextInput } from '../common/Field';

interface MembersViewProps {
  tripId?: string;
  members: TripMember[];
  onToggleStatus: (id: string, nextStatus?: TripMember['attendanceStatus']) => Promise<void>;
  onUpdateMembers?: (updatedMembers: TripMember[]) => Promise<void>;
  searchQuery?: string;
  onClearSearch?: () => void;
  joinCode?: string;
  joinCodeEnabled?: boolean;
  joinCodeExpiresAt?: string | null;
  isRealtimeSyncActive?: boolean;
  isTripOwner?: boolean;
  currentUserUid?: string;
  onManageJoinCode?: (
    action: 'generate' | 'rotate' | 'toggle' | 'set_expiry',
    options?: { enabled?: boolean; expiresInMinutes?: number | null; silent?: boolean },
  ) => Promise<void>;
  onAddGuestCompanion?: (payload: { name: string; phone?: string; specialPreference?: string }) => Promise<void>;
  onRemoveGuestCompanion?: (memberId: string) => Promise<void>;
  onOpenGuestModeWithCode?: (joinCode: string, guestName?: string) => Promise<void>;
  onLeaveTrip?: () => Promise<void>;
  isAdmin?: boolean;
}

export const MembersView: React.FC<MembersViewProps> = ({
  tripId,
  members,
  onToggleStatus,
  onUpdateMembers,
  searchQuery = '',
  onClearSearch,
  joinCode,
  joinCodeEnabled = true,
  joinCodeExpiresAt,
  isRealtimeSyncActive = false,
  isTripOwner = true,
  currentUserUid,
  onManageJoinCode,
  onAddGuestCompanion,
  onRemoveGuestCompanion,
  onOpenGuestModeWithCode,
  onLeaveTrip,
}) => {
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [isManagingCode, setIsManagingCode] = useState(false);
  const [selectedExpiryMinutes, setSelectedExpiryMinutes] = useState<number | null>(
    joinCodeExpiresAt === null ? null : DEFAULT_JOIN_CODE_TTL_MINUTES,
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const autoLockAttemptedKeyRef = React.useRef<string>('');

  // Add relative / guest companion without account
  const [isCompanionModalOpen, setIsCompanionModalOpen] = useState(false);
  const [companionName, setCompanionName] = useState('');
  const [companionPhone, setCompanionPhone] = useState('');
  const [companionPreference, setCompanionPreference] = useState('');
  const [isSavingCompanion, setIsSavingCompanion] = useState(false);

  // Quick helper: enter/open guest mode for a relative on this device
  const [guestPreviewName, setGuestPreviewName] = useState('');
  const [isOpeningGuestPreview, setIsOpeningGuestPreview] = useState(false);

  // Filter tabs & collapsible invite controls
  const [memberFilter, setMemberFilter] = useState<'all' | 'passenger' | 'staff' | 'guest'>('all');
  const [showInviteDetails, setShowInviteDetails] = useState(false);

  // Leave confirmation
  const [isLeaveConfirmOpen, setIsLeaveConfirmOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  // Modal Add Member state (Owner/Admin)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<string>('Khách du lịch');
  const [newPhone, setNewPhone] = useState('');
  const [newPreference, setNewPreference] = useState('');
  const [newAttendance, setNewAttendance] = useState<'Có mặt' | 'Vắng mặt' | 'Chưa điểm danh'>('Chưa điểm danh');

  // Modal Edit Member state (Owner/Admin)
  const [editingMember, setEditingMember] = useState<TripMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<string>('Khách du lịch');
  const [editPhone, setEditPhone] = useState('');
  const [editPreference, setEditPreference] = useState('');

  // Delete confirm state (Owner/Admin)
  const [deletingMemberId, setDeletingMemberId] = useState<string | null>(null);
  const [isSavingMember, setIsSavingMember] = useState(false);
  const [isDeletingMember, setIsDeletingMember] = useState(false);

  useEffect(() => {
    setErrorMessage(null);
    setMemberFilter('all');
    setIsCompanionModalOpen(false);
    setCompanionName('');
    setCompanionPhone('');
    setCompanionPreference('');
    setGuestPreviewName('');
    setIsAddModalOpen(false);
    setEditingMember(null);
    setDeletingMemberId(null);
    setIsLeaveConfirmOpen(false);
    setIsSavingMember(false);
    setIsDeletingMember(false);
  }, [tripId]);

  useEffect(() => {
    if (joinCodeExpiresAt === null) {
      setSelectedExpiryMinutes(null);
    } else if (typeof joinCodeExpiresAt === 'string' && joinCodeExpiresAt.trim()) {
      setSelectedExpiryMinutes((prev) => (prev === null ? DEFAULT_JOIN_CODE_TTL_MINUTES : prev));
    }
  }, [joinCodeExpiresAt]);

  useEffect(() => {
    if (!joinCode || !joinCodeExpiresAt) return;
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [joinCode, joinCodeExpiresAt]);

  const codeExpired = Boolean(joinCode && joinCodeExpiresAt && isJoinCodeExpired(joinCodeExpiresAt, nowMs));
  const effectiveCodeEnabled = Boolean(joinCode && joinCodeEnabled && !codeExpired);

  useEffect(() => {
    if (!isTripOwner || !onManageJoinCode || !joinCode || !joinCodeEnabled || !codeExpired) {
      return;
    }
    const lockKey = `${tripId || ''}:${joinCode}:${joinCodeExpiresAt || ''}`;
    if (autoLockAttemptedKeyRef.current === lockKey) return;
    autoLockAttemptedKeyRef.current = lockKey;
    void onManageJoinCode('toggle', { enabled: false, silent: true });
  }, [isTripOwner, onManageJoinCode, joinCode, joinCodeEnabled, codeExpired, tripId, joinCodeExpiresAt]);

  const passengerCount = members.filter((m) => !isStaffRole(m.role) && m.memberType !== 'guest').length;
  const staffCount = members.filter((m) => isStaffRole(m.role)).length;
  const guestCount = members.filter((m) => m.memberType === 'guest').length;

  const normalizedQuery = (searchQuery || '').trim().toLowerCase();
  const filteredMembers = members.filter((member) => {
    if (memberFilter === 'passenger' && (isStaffRole(member.role) || member.memberType === 'guest')) {
      return false;
    }
    if (memberFilter === 'staff' && !isStaffRole(member.role)) {
      return false;
    }
    if (memberFilter === 'guest' && member.memberType !== 'guest') {
      return false;
    }
    if (!normalizedQuery) return true;
    return (
      member.name.toLowerCase().includes(normalizedQuery) ||
      member.role.toLowerCase().includes(normalizedQuery) ||
      member.phone.toLowerCase().includes(normalizedQuery) ||
      (member.invitedByName && member.invitedByName.toLowerCase().includes(normalizedQuery)) ||
      (member.specialPreference && member.specialPreference.toLowerCase().includes(normalizedQuery))
    );
  });

  const presentCount = members.filter((member) => member.attendanceStatus === 'Có mặt').length;
  const onlineCount = members.filter((member) => member.status === 'online').length;
  const myCompanionCount = currentUserUid
    ? members.filter((m) => m.memberType === 'guest' && m.invitedByUid === currentUserUid).length
    : 0;
  const companionLimitReached = !isTripOwner && myCompanionCount >= MAX_GUEST_COMPANIONS_PER_PASSENGER;

  const deletingTarget = deletingMemberId ? members.find((m) => m.id === deletingMemberId) || null : null;
  const cascadeCompanionsCount =
    deletingTarget?.uid && deletingTarget.memberType !== 'guest'
      ? members.filter((m) => m.memberType === 'guest' && m.invitedByUid === deletingTarget.uid).length
      : 0;

  const handleCopy = async (type: 'code' | 'link') => {
    if (!joinCode) return;
    const text = type === 'code' ? joinCode : buildGuestInviteUrl(joinCode);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType((prev) => (prev === type ? null : prev)), 2500);
    } catch {
      // Clipboard unsupported fallback
    }
  };

  const handleCodeAction = async (
    action: 'generate' | 'rotate' | 'toggle' | 'set_expiry',
    overrideOptions?: { enabled?: boolean; expiresInMinutes?: number | null },
  ) => {
    if (!onManageJoinCode) return;
    setIsManagingCode(true);
    setErrorMessage(null);
    try {
      const needsExpiryPayload =
        action === 'generate' ||
        action === 'rotate' ||
        action === 'set_expiry' ||
        (action === 'toggle' && (!joinCodeEnabled || codeExpired));
      await onManageJoinCode(action, {
        ...(action === 'toggle'
          ? { enabled: overrideOptions?.enabled ?? (!joinCodeEnabled || codeExpired) }
          : {}),
        ...(needsExpiryPayload
          ? { expiresInMinutes: overrideOptions?.expiresInMinutes ?? selectedExpiryMinutes }
          : {}),
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể cập nhật mã mời');
    } finally {
      setIsManagingCode(false);
    }
  };

  const setAttendance = async (memberId: string, nextStatus: TripMember['attendanceStatus']) => {
    setUpdatingMemberId(memberId);
    setErrorMessage(null);
    try {
      await onToggleStatus(memberId, nextStatus);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật điểm danh');
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleCreateCompanion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddGuestCompanion || !companionName.trim()) return;
    setIsSavingCompanion(true);
    setErrorMessage(null);
    try {
      await onAddGuestCompanion({
        name: companionName.trim(),
        phone: companionPhone.trim() || undefined,
        specialPreference: companionPreference.trim() || undefined,
      });
      setGuestPreviewName(companionName.trim());
      setCompanionName('');
      setCompanionPhone('');
      setCompanionPreference('');
      setIsCompanionModalOpen(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể thêm người thân vào đoàn');
    } finally {
      setIsSavingCompanion(false);
    }
  };

  const handleOpenGuestForRelative = async (relativeName?: string) => {
    if (!joinCode || !onOpenGuestModeWithCode) return;
    setIsOpeningGuestPreview(true);
    setErrorMessage(null);
    try {
      await onOpenGuestModeWithCode(joinCode, (relativeName || guestPreviewName).trim() || undefined);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể mở giao diện hành khách');
    } finally {
      setIsOpeningGuestPreview(false);
    }
  };

  const handleOpenAddModal = () => {
    setNewName('');
    setNewRole('Khách du lịch');
    setNewPhone('');
    setNewPreference('');
    setNewAttendance('Chưa điểm danh');
    setIsAddModalOpen(true);
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || isSavingMember) return;

    setIsSavingMember(true);
    setErrorMessage(null);
    const newMember: TripMember = {
      id: `member-${Date.now()}`,
      name: newName.trim(),
      avatar: getMemberInitials(newName),
      role: newRole.trim() || 'Khách du lịch',
      phone: newPhone.trim(),
      status: 'offline',
      attendanceStatus: newAttendance,
      specialPreference: newPreference.trim() || undefined,
      memberType: 'manual',
    };

    try {
      const updated = [...members, newMember];
      if (onUpdateMembers) {
        await onUpdateMembers(updated);
      }
      setIsAddModalOpen(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể thêm thành viên mới');
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleOpenEditModal = (member: TripMember) => {
    setEditingMember(member);
    setEditName(member.name);
    setEditRole(member.role);
    setEditPhone(member.phone || '');
    setEditPreference(member.specialPreference || '');
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !editName.trim() || isSavingMember) return;

    setIsSavingMember(true);
    setErrorMessage(null);
    const updated = members.map((m) => {
      if (m.id === editingMember.id) {
        return {
          ...m,
          name: editName.trim(),
          avatar: getMemberInitials(editName),
          role: editRole.trim() || m.role,
          phone: editPhone.trim(),
          specialPreference: editPreference.trim() || undefined,
        };
      }
      return m;
    });

    try {
      if (onUpdateMembers) {
        await onUpdateMembers(updated);
      }
      setEditingMember(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể cập nhật thông tin thành viên');
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleDeleteMember = async (id: string) => {
    if (isDeletingMember) return;
    setIsDeletingMember(true);
    setErrorMessage(null);
    try {
      const target = members.find((m) => m.id === id);
      if (!isTripOwner && target?.invitedByUid === currentUserUid && onRemoveGuestCompanion) {
        await onRemoveGuestCompanion(id);
        setDeletingMemberId(null);
        return;
      }
      const removedOwnerUid =
        target?.uid && target.memberType !== 'guest' ? target.uid : null;
      const updated = members.filter(
        (m) =>
          m.id !== id &&
          !(removedOwnerUid && m.memberType === 'guest' && m.invitedByUid === removedOwnerUid),
      );
      if (onUpdateMembers) {
        await onUpdateMembers(updated);
      }
      setDeletingMemberId(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể xóa thành viên');
    } finally {
      setIsDeletingMember(false);
    }
  };

  return (
    <section className="space-y-4 w-full min-w-0">
      {/* Editorial Section Heading */}
      <div className="pb-3 border-b border-[#E6E4DF] flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1F6E58] tracking-tight">
            3. Thành viên đoàn
          </h2>
          <p className="text-xs text-[#9C6653] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span>↓ {members.length} thành viên · {presentCount} có mặt · {onlineCount} trực tuyến</span>
            {isRealtimeSyncActive && (
              <span className="font-semibold text-[#1F6E58]">· Đồng bộ trực tiếp</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {onAddGuestCompanion && (
            <button
              type="button"
              onClick={() => setIsCompanionModalOpen(true)}
              title={
                companionLimitReached
                  ? `Mỗi hành khách chỉ có thể thêm tối đa ${MAX_GUEST_COMPANIONS_PER_PASSENGER} người thân đi cùng`
                  : 'Đăng ký người thân không có tài khoản'
              }
              className={`h-8 flex items-center gap-1.5 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                companionLimitReached
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437]'
              }`}
            >
              <UserPlus className={`w-3.5 h-3.5 ${companionLimitReached ? 'text-rose-600' : 'text-[#1F6E58]'}`} />
              <span>
                Thêm người thân{!isTripOwner ? ` (${myCompanionCount}/${MAX_GUEST_COMPANIONS_PER_PASSENGER})` : ''}
              </span>
            </button>
          )}

          {isTripOwner && onUpdateMembers && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="h-8 flex items-center gap-1.5 px-3 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm thành viên</span>
            </button>
          )}

          {!isTripOwner && onLeaveTrip && (
            <button
              type="button"
              onClick={() => setIsLeaveConfirmOpen(true)}
              className="h-8 flex items-center gap-1.5 px-3 rounded-md border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Rời chuyến</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Collapsible Join Code & Guest Bar */}
      {(joinCode || (isTripOwner && onManageJoinCode)) && (
        <div className="rounded-xl bg-[#F7F6F3] text-[#2F3437] border border-[#E6E4DF] overflow-hidden">
          <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
              <KeyRound className="w-4 h-4 text-[#1F6E58] shrink-0" />
              <span className="font-semibold text-[#2F3437]">Mã mời tham gia:</span>
              {joinCode ? (
                <>
                  <span className="font-mono font-bold tracking-wider text-sm text-[#1F6E58] select-all">
                    {joinCode}
                  </span>
                  <span className={`font-semibold ${effectiveCodeEnabled ? 'text-[#1F6E58]' : 'text-rose-600'}`}>
                    · {codeExpired ? 'Đã hết hạn' : joinCodeEnabled ? 'Đang mở' : 'Tạm khóa'}
                  </span>
                  <span className={`tabular-nums flex items-center gap-1 ${codeExpired ? 'text-rose-600' : 'text-zinc-500'}`}>
                    <Clock className="w-3 h-3" />
                    <span>{formatJoinCodeRemaining(joinCodeExpiresAt, nowMs)}</span>
                  </span>
                </>
              ) : (
                <span className="text-zinc-500">Chưa tạo mã mời cho chuyến này</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {joinCode ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopy('code')}
                    className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#FAF9F7] text-[#2F3437] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    {copiedType === 'code' ? <Check className="w-3.5 h-3.5 text-[#1F6E58]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'code' ? 'Đã chép' : 'Chép mã'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy('link')}
                    className="h-8 px-2.5 rounded-md border border-[#CBE4DA] bg-[#EBF5F1] hover:bg-[#DFF0E9] text-[#1F6E58] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    {copiedType === 'link' ? <Check className="w-3.5 h-3.5 text-[#1F6E58]" /> : <Link2 className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'link' ? 'Đã chép link' : 'Chép link'}</span>
                  </button>
                  {(isTripOwner || (effectiveCodeEnabled && onOpenGuestModeWithCode)) && (
                    <button
                      type="button"
                      onClick={() => setShowInviteDetails((prev) => !prev)}
                      className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#EFECE6] text-[#2F3437] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      {showInviteDetails ? 'Thu gọn' : 'Tùy chỉnh & Cổng khách'}
                    </button>
                  )}
                </>
              ) : (
                isTripOwner &&
                onManageJoinCode && (
                  <button
                    type="button"
                    disabled={isManagingCode}
                    onClick={() => void handleCodeAction('generate')}
                    className="h-8 px-3 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isManagingCode ? 'Đang tạo...' : 'Tạo mã mời'}</span>
                  </button>
                )
              )}
            </div>
          </div>

          {showInviteDetails && joinCode && (
            <div className="px-4 py-3.5 border-t border-[#E6E4DF] bg-white grid grid-cols-1 lg:grid-cols-12 gap-4 items-start text-xs">
              {isTripOwner && onManageJoinCode && (
                <div className="lg:col-span-7 space-y-2.5">
                  <p className="text-zinc-600">
                    Chia sẻ mã này để bạn bè tự tham gia bằng tài khoản hoặc xem lịch trình không cần tài khoản.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isManagingCode}
                      onClick={() => void handleCodeAction('rotate')}
                      className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isManagingCode ? 'animate-spin' : ''}`} />
                      <span>Đổi mã mới</span>
                    </button>
                    <button
                      type="button"
                      disabled={isManagingCode}
                      onClick={() => void handleCodeAction('toggle')}
                      className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {effectiveCodeEnabled ? <Lock className="w-3.5 h-3.5 text-rose-600" /> : <Unlock className="w-3.5 h-3.5 text-[#1F6E58]" />}
                      <span>{effectiveCodeEnabled ? 'Khóa mã' : codeExpired ? 'Gia hạn & Mở lại' : 'Mở lại mã'}</span>
                    </button>
                    <select
                      aria-label="Thời hạn mã mời"
                      value={selectedExpiryMinutes === null ? 'unlimited' : String(selectedExpiryMinutes)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setSelectedExpiryMinutes(raw === 'unlimited' ? null : Number(raw));
                      }}
                      disabled={isManagingCode}
                      className="h-8 rounded-md border border-[#E6E4DF] bg-white px-2.5 font-semibold text-[#2F3437] outline-none focus:border-[#1F6E58] cursor-pointer"
                    >
                      {JOIN_CODE_EXPIRY_PRESETS.map((preset) => (
                        <option
                          key={preset.label}
                          value={preset.minutes === null ? 'unlimited' : String(preset.minutes)}
                        >
                          Thời hạn: {preset.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isManagingCode}
                      onClick={() => void handleCodeAction('set_expiry')}
                      className="h-8 px-3 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white font-semibold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      Áp dụng
                    </button>
                  </div>
                </div>
              )}

              {effectiveCodeEnabled && onOpenGuestModeWithCode && (
                <div className={`${isTripOwner && onManageJoinCode ? 'lg:col-span-5 lg:border-l lg:border-[#E6E4DF] lg:pl-4' : 'lg:col-span-12'} space-y-2`}>
                  <div className="font-semibold text-[#2F3437]">Mở nhanh giao diện Hành khách</div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={guestPreviewName}
                      onChange={(e) => setGuestPreviewName(e.target.value)}
                      placeholder="Tên người thân (tùy chọn)"
                      className="flex-1 h-8 rounded-md border border-[#E6E4DF] bg-[#F7F6F3] px-3 text-xs text-[#2F3437] outline-none focus:bg-white focus:border-[#1F6E58]"
                    />
                    <button
                      type="button"
                      disabled={isOpeningGuestPreview}
                      onClick={() => void handleOpenGuestForRelative()}
                      className="h-8 px-3 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isOpeningGuestPreview ? 'Đang mở...' : 'Mở giao diện'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
          {errorMessage}
        </p>
      )}

      {/* Search active notice */}
      {normalizedQuery && (
        <div className="px-4 py-2.5 bg-[#EBF5F1] border border-[#CBE4DA] rounded-lg flex items-center justify-between text-xs text-[#1F6E58]">
          <span>Tìm kiếm thành viên theo: <strong>&quot;{searchQuery}&quot;</strong> ({filteredMembers.length} kết quả)</span>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="font-semibold text-[#1F6E58] hover:underline cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {/* Clean Member Ledger Table */}
      <div className="rounded-xl bg-white border border-[#E6E4DF] overflow-hidden">
        {members.length > 0 && (
          <div className="px-4 sm:px-5 bg-[#F7F6F3] border-b border-[#E6E4DF] flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Tất cả', count: members.length },
                { id: 'passenger', label: 'Hành khách', count: passengerCount },
                { id: 'staff', label: 'Điều hành / Xe', count: staffCount },
                { id: 'guest', label: 'Người thân không TK', count: guestCount },
              ] as const
            ).map((tab) => {
              const active = memberFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMemberFilter(tab.id)}
                  className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#1F6E58] text-[#1F6E58]'
                      : 'border-transparent text-zinc-500 hover:text-[#2F3437]'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>
        )}

        {filteredMembers.length > 0 && (
          <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4 px-5 py-2 bg-[#F7F6F3]/60 border-b border-[#E6E4DF] text-[11px] font-semibold text-zinc-500">
            <div className="col-span-4">Thành viên &amp; Vai trò</div>
            <div className="col-span-4">Liên hệ &amp; Lưu ý</div>
            <div className="col-span-3">Điểm danh</div>
            <div className="col-span-1 text-right">Thao tác</div>
          </div>
        )}

        {filteredMembers.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            {normalizedQuery ? (
              <>
                Không tìm thấy thành viên nào khớp với từ khóa &quot;{searchQuery}&quot;.
                {onClearSearch && (
                  <button
                    type="button"
                    onClick={onClearSearch}
                    className="block mx-auto mt-2 text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                  >
                    Xem tất cả thành viên
                  </button>
                )}
              </>
            ) : memberFilter !== 'all' ? (
              <>
                Không có thành viên nào trong nhóm lọc này.
                <button
                  type="button"
                  onClick={() => setMemberFilter('all')}
                  className="block mx-auto mt-2 text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                >
                  Xem tất cả thành viên
                </button>
              </>
            ) : (
              <>
                Chưa có thành viên nào trong đoàn.
                {isTripOwner && onUpdateMembers && (
                  <button
                    type="button"
                    onClick={handleOpenAddModal}
                    className="block mx-auto mt-2 text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                  >
                    + Thêm thành viên đầu tiên
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#F0EFEA]">
            {filteredMembers.map((member) => {
              const isOwnMember = Boolean(currentUserUid && member.uid === currentUserUid);
              const isInvitedByMe = Boolean(currentUserUid && member.invitedByUid === currentUserUid);
              const canToggleAttendance = isTripOwner || isOwnMember || isInvitedByMe;
              const canDeleteThisMember =
                (isTripOwner && Boolean(onUpdateMembers)) ||
                (!isTripOwner && isInvitedByMe && Boolean(onRemoveGuestCompanion));

              const accountLabel =
                member.memberType === 'account'
                  ? 'Có tài khoản'
                  : member.memberType === 'guest'
                    ? 'Không tài khoản'
                    : 'Thủ công';

              const roleColor =
                member.role === 'Trưởng đoàn'
                  ? 'text-[#2F3437]'
                  : member.role === 'Hướng dẫn viên' || member.role === 'Tài xế'
                    ? 'text-[#1F6E58]'
                    : member.role === 'Khách VIP'
                      ? 'text-amber-700'
                      : 'text-zinc-600';

              const normalizedStatus =
                member.attendanceStatus === 'Có mặt' || member.attendanceStatus === 'Vắng mặt'
                  ? member.attendanceStatus
                  : 'Chưa điểm danh';

              return (
                <div
                  key={member.id}
                  className="px-4 sm:px-5 py-3 grid grid-cols-1 lg:grid-cols-12 lg:items-center gap-2.5 lg:gap-4 hover:bg-[#FAF9F7] transition text-xs"
                >
                  {/* Column 1: Avatar, Name, Role */}
                  <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#EBF5F1] border border-[#CBE4DA] text-[#1F6E58] font-bold text-[11px] flex items-center justify-center shrink-0">
                      {member.avatar || getMemberInitials(member.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-[13px] font-semibold text-[#2F3437] truncate">
                          {member.name}
                        </h4>
                        {isOwnMember && (
                          <span className="text-[11px] font-semibold text-[#1F6E58] shrink-0">(Bạn)</span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 truncate">
                        <span className={`font-semibold ${roleColor}`}>{member.role}</span>
                        <span aria-hidden="true" className="mx-1.5 text-zinc-300">·</span>
                        <span>{accountLabel}</span>
                      </div>
                    </div>
                  </div>

                  {/* Column 2: Contact & Notes */}
                  <div className="lg:col-span-4 pl-11 lg:pl-0 min-w-0 space-y-0.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-zinc-600">
                      {member.phone ? (
                        <a
                          href={`tel:${member.phone}`}
                          className="inline-flex items-center gap-1 font-mono text-[#2F3437] hover:text-[#1F6E58] hover:underline tabular-nums"
                        >
                          <Phone className="w-3 h-3 text-zinc-400 shrink-0" />
                          <span>{member.phone}</span>
                        </a>
                      ) : (
                        <span className="text-zinc-400">Chưa có SĐT</span>
                      )}
                      {member.invitedByName && (
                        <span className="text-[#1F6E58] font-medium">
                          · Đi cùng {member.invitedByName}
                        </span>
                      )}
                    </div>
                    {member.specialPreference && (
                      <div className="flex items-center gap-1 text-amber-800 truncate">
                        <Heart className="w-3 h-3 text-amber-600 shrink-0" />
                        <span className="truncate">{member.specialPreference}</span>
                      </div>
                    )}
                  </div>

                  {/* Column 3: Attendance */}
                  <div className="lg:col-span-3 pl-11 lg:pl-0 flex items-center justify-between lg:justify-start">
                    {canToggleAttendance ? (
                      <div className="inline-flex items-center rounded-lg border border-[#E6E4DF] bg-[#F7F6F3] p-0.5 gap-0.5">
                        {(
                          [
                            { value: 'Chưa điểm danh', label: 'Chưa ĐD', activeCls: 'bg-[#2F3437] text-white' },
                            { value: 'Có mặt', label: 'Có mặt', activeCls: 'bg-[#1F6E58] text-white' },
                            { value: 'Vắng mặt', label: 'Vắng mặt', activeCls: 'bg-rose-600 text-white' },
                          ] as const
                        ).map((opt) => {
                          const isActive = normalizedStatus === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={updatingMemberId === member.id}
                              title={`Đặt trạng thái: ${opt.value}`}
                              aria-pressed={isActive}
                              onClick={() => void setAttendance(member.id, opt.value)}
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                                isActive
                                  ? opt.activeCls
                                  : 'text-zinc-600 hover:text-[#2F3437] hover:bg-white'
                              }`}
                            >
                              {updatingMemberId === member.id && isActive ? '...' : opt.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span
                        className={`font-semibold inline-flex items-center gap-1 ${
                          member.attendanceStatus === 'Có mặt'
                            ? 'text-[#1F6E58]'
                            : member.attendanceStatus === 'Vắng mặt'
                              ? 'text-rose-700'
                              : 'text-zinc-500'
                        }`}
                      >
                        <CheckCircle2 className={`w-3.5 h-3.5 ${member.attendanceStatus === 'Có mặt' ? 'text-[#1F6E58]' : 'text-zinc-400'}`} />
                        <span>{member.attendanceStatus || 'Chưa điểm danh'}</span>
                      </span>
                    )}
                  </div>

                  {/* Column 4: Row Actions */}
                  <div className="lg:col-span-1 flex items-center justify-end gap-1 pl-11 lg:pl-0">
                    {isTripOwner && onUpdateMembers && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(member)}
                        className="p-1.5 rounded-md hover:bg-[#F7F6F3] text-zinc-400 hover:text-[#2F3437] transition cursor-pointer"
                        title="Chỉnh sửa thông tin"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDeleteThisMember && (
                      <button
                        type="button"
                        onClick={() => setDeletingMemberId(member.id)}
                        className="p-1.5 rounded-md hover:bg-rose-50 text-zinc-400 hover:text-rose-600 transition cursor-pointer"
                        title="Xóa thành viên"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Đăng ký người thân không có tài khoản */}
      <Modal
        isOpen={isCompanionModalOpen}
        onClose={() => setIsCompanionModalOpen(false)}
        title="Thêm người thân đi cùng (không cần tài khoản)"
        subtitle="Đăng ký tên người thân vào danh sách đoàn và dùng chung mã mời để xem giao diện Hành khách"
        icon={<UserPlus className="w-4 h-4" />}
      >
        <form onSubmit={handleCreateCompanion} className="p-6 space-y-4 text-xs">
          {!isTripOwner && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                companionLimitReached
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-600'
              }`}
            >
              {companionLimitReached
                ? `Bạn đã thêm đủ tối đa ${MAX_GUEST_COMPANIONS_PER_PASSENGER} người thân đi cùng cho chuyến đi này.`
                : `Số người thân bạn đã thêm: ${myCompanionCount}/${MAX_GUEST_COMPANIONS_PER_PASSENGER}.`}
            </div>
          )}

          <Field label="Họ và tên người thân *">
            <TextInput
              type="text"
              required
              autoFocus
              disabled={companionLimitReached}
              value={companionName}
              onChange={(e) => setCompanionName(e.target.value)}
              placeholder="Ví dụ: Cô Lan / Bé Minh"
            />
          </Field>

          <Field label="Số điện thoại (tùy chọn)">
            <TextInput
              type="tel"
              disabled={companionLimitReached}
              value={companionPhone}
              onChange={(e) => setCompanionPhone(e.target.value)}
              placeholder="Nếu chưa có điện thoại có thể bỏ trống"
              className="font-mono"
            />
          </Field>

          <Field label="Lưu ý ăn uống / sức khỏe (tùy chọn)">
            <TextInput
              type="text"
              disabled={companionLimitReached}
              value={companionPreference}
              onChange={(e) => setCompanionPreference(e.target.value)}
              placeholder="Ví dụ: Say xe, ăn chay, người lớn tuổi..."
            />
          </Field>

          <ModalFooter
            onCancel={() => setIsCompanionModalOpen(false)}
            submitLabel={isSavingCompanion ? 'Đang lưu...' : 'Thêm vào đoàn'}
            disabled={isSavingCompanion || companionLimitReached}
          />
        </form>
      </Modal>

      {/* Modal: Thêm thành viên mới (Chủ chuyến) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Thêm thành viên mới vào đoàn"
        icon={<Users className="w-4 h-4" />}
      >
        <form onSubmit={handleCreateMember} className="p-6 space-y-4 text-xs">
          <Field label="Họ và tên *">
            <TextInput
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ví dụ: Nguyễn Văn Bảo"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Vai trò trong đoàn">
              <SelectInput value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                {MEMBER_ROLES.map((role) => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </SelectInput>
            </Field>

            <Field label="Điểm danh ban đầu">
              <SelectInput
                value={newAttendance}
                onChange={(e) => setNewAttendance(e.target.value as 'Có mặt' | 'Vắng mặt' | 'Chưa điểm danh')}
              >
                <option value="Chưa điểm danh">Chưa điểm danh</option>
                <option value="Có mặt">Có mặt</option>
                <option value="Vắng mặt">Vắng mặt</option>
              </SelectInput>
            </Field>
          </div>

          <Field label="Số điện thoại liên hệ (tùy chọn)">
            <TextInput
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Ví dụ: 0912 345 678 (có thể bỏ trống)"
              className="font-mono"
            />
          </Field>

          <Field label="Sở thích cá nhân / Ghi chú dị ứng thực phẩm">
            <TextInput
              type="text"
              value={newPreference}
              onChange={(e) => setNewPreference(e.target.value)}
              placeholder="Ví dụ: Ăn chay trường, Say xe, Dị ứng tôm cua..."
            />
          </Field>

          <ModalFooter
            onCancel={() => setIsAddModalOpen(false)}
            cancelDisabled={isSavingMember}
            disabled={isSavingMember}
            submitLabel={isSavingMember ? 'Đang lưu...' : 'Thêm thành viên mới'}
          />
        </form>
      </Modal>

      {/* Modal: Chỉnh sửa thông tin thành viên (Chủ chuyến) */}
      <Modal
        isOpen={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="Chỉnh sửa thông tin thành viên"
        icon={<Edit3 className="w-4 h-4" />}
      >
        <form onSubmit={handleSaveEditMember} className="p-6 space-y-4 text-xs">
          <Field label="Họ và tên *">
            <TextInput
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Vai trò trong đoàn">
              <SelectInput value={editRole} onChange={(e) => setEditRole(e.target.value)}>
                {MEMBER_ROLES.map((role) => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </SelectInput>
            </Field>

            <Field label="Số điện thoại (tùy chọn)">
              <TextInput
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="Bỏ trống nếu chưa có"
                className="font-mono"
              />
            </Field>
          </div>

          <Field label="Sở thích cá nhân / Ghi chú">
            <TextInput
              type="text"
              value={editPreference}
              onChange={(e) => setEditPreference(e.target.value)}
              placeholder="Ví dụ: Ăn chay trường, Say xe..."
            />
          </Field>

          <ModalFooter
            onCancel={() => setEditingMember(null)}
            cancelDisabled={isSavingMember}
            disabled={isSavingMember}
            submitLabel={isSavingMember ? 'Đang lưu...' : 'Lưu thay đổi'}
          />
        </form>
      </Modal>

      {/* Modal: Xác nhận xóa thành viên */}
      <Modal
        isOpen={Boolean(deletingMemberId)}
        onClose={() => !isDeletingMember && setDeletingMemberId(null)}
        maxWidth="sm"
        hideHeader
      >
        <div className="p-6 text-xs text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-950">Xóa thành viên khỏi đoàn?</h3>
            <p className="text-zinc-500 mt-1 leading-relaxed">
              Hành động này sẽ xóa {deletingTarget?.name ? <strong>&quot;{deletingTarget.name}&quot;</strong> : 'thành viên này'} khỏi danh sách đoàn.
              {cascadeCompanionsCount > 0 && (
                <span className="block mt-1.5 text-rose-700 font-semibold">
                  Đồng thời sẽ xóa {cascadeCompanionsCount} người thân đi cùng do thành viên này đăng ký.
                </span>
              )}
            </p>
          </div>
          <ModalFooter
            cancelLabel="Hủy bỏ"
            onCancel={() => setDeletingMemberId(null)}
            cancelDisabled={isDeletingMember}
            disabled={isDeletingMember}
            submitLabel={isDeletingMember ? 'Đang xóa...' : 'Xác nhận xóa'}
            submitType="button"
            onSubmitClick={() => deletingMemberId && void handleDeleteMember(deletingMemberId)}
            submitVariant="rose"
            bordered={false}
            align="center"
          />
        </div>
      </Modal>

      {/* Modal: Xác nhận rời chuyến */}
      <Modal
        isOpen={isLeaveConfirmOpen}
        onClose={() => setIsLeaveConfirmOpen(false)}
        maxWidth="sm"
        hideHeader
      >
        <div className="p-6 text-xs text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <LogOut className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-950">Rời khỏi chuyến đi này?</h3>
            <p className="text-zinc-500 mt-1">
              Chuyến đi sẽ biến mất khỏi danh sách của bạn. Bạn có thể dùng mã mời để tham gia lại bất cứ lúc nào.
            </p>
          </div>
          <ModalFooter
            cancelLabel="Ở lại"
            onCancel={() => setIsLeaveConfirmOpen(false)}
            submitLabel={isLeaving ? 'Đang rời...' : 'Xác nhận rời chuyến'}
            submitType="button"
            disabled={isLeaving}
            onSubmitClick={() => {
              if (!onLeaveTrip) return;
              setIsLeaving(true);
              void onLeaveTrip().finally(() => {
                setIsLeaving(false);
                setIsLeaveConfirmOpen(false);
              });
            }}
            submitVariant="rose"
            bordered={false}
            align="center"
          />
        </div>
      </Modal>
    </section>
  );
};

