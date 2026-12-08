import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Users,
  UserPlus,
  Shield,
  ShieldAlert,
  Crown,
  UserCheck,
  HardHat,
  Search,
  KeyRound,
  Edit2,
  Trash2,
  X,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  Lock,
  Unlock,
  Building2,
  Ticket,
  Copy,
  Check,
  Ban,
  Eye,
  EyeOff,
  UserX,
  Hash,
  RotateCcw,
} from 'lucide-react';
import {
  apiGetUsers,
  apiCreateUser,
  apiUpdateUser,
  apiResetUserPin,
  apiUnlockUser,
  apiLockUser,
  apiDeleteUser,
  apiListBusinessInvites,
  apiCreateBusinessInvite,
  apiRevokeBusinessInvite,
  apiCheckEmployeeIdAvailability,
  type EmployeeIdAvailabilityResult,
} from '../services/palletTrackApi';
import {
  BusinessInvite,
  BusinessMemberRole,
  UserAccount,
  UserRole,
} from '../types/delivery';

interface UserManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount;
  initialTab?: 'employees' | 'invites';
  onOpenBusinessDetails?: () => void;
}

function getLockoutRemainingMinutes(lockedUntil?: string | null): number {
  if (!lockedUntil) return 0;
  const ms = Date.parse(lockedUntil) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.max(1, Math.ceil(ms / 60_000));
}

function formatLockoutBadge(lockedUntil?: string | null): string {
  const mins = getLockoutRemainingMinutes(lockedUntil);
  if (mins <= 0) return '';
  if (mins >= 60 * 48) return 'Locked (manual)';
  if (mins >= 60) {
    const hrs = Math.ceil(mins / 60);
    return `Locked (${hrs}h left)`;
  }
  return `Locked (${mins}m left)`;
}

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialTab = 'employees',
  onOpenBusinessDetails,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'employees' | 'invites'>(initialTab);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<BusinessInvite[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [unlockingUserId, setUnlockingUserId] = useState<string | null>(null);
  const [togglingActiveUserId, setTogglingActiveUserId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [lastCreatedCode, setLastCreatedCode] = useState<string | null>(null);

  // Sub-modal states
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [resetPinUser, setResetPinUser] = useState<UserAccount | null>(null);
  const [lockingUser, setLockingUser] = useState<UserAccount | null>(null);
  const [lockDurationMinutes, setLockDurationMinutes] = useState<number>(15);
  const [deletingUser, setDeletingUser] = useState<UserAccount | null>(null);

  // Form states for Add / Edit
  const [formName, setFormName] = useState('');
  const [employeeIdMode, setEmployeeIdMode] = useState<'auto' | 'manual'>('auto');
  const [formEmployeeCode, setFormEmployeeCode] = useState('');
  const [idCheckStatus, setIdCheckStatus] = useState<
    'idle' | 'checking' | 'available' | 'conflict' | 'invalid'
  >('idle');
  const [idCheckResult, setIdCheckResult] = useState<EmployeeIdAvailabilityResult | null>(null);
  const [formModalError, setFormModalError] = useState<string | null>(null);
  const idCheckSeqRef = useRef(0);
  const [formRole, setFormRole] = useState<UserRole>('employee');
  const [formPin, setFormPin] = useState('');
  const [showFormPin, setShowFormPin] = useState(false);
  const [formActive, setFormActive] = useState(true);
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Form state for Reset PIN
  const [newPin, setNewPin] = useState('');
  const [showResetPin, setShowResetPin] = useState(false);

  // Invite form state
  const [inviteRole, setInviteRole] = useState<BusinessMemberRole>('employee');
  const [inviteNameHint, setInviteNameHint] = useState('');
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);

  const isCurrentUserSuperAdmin =
    currentUser.role === 'super_admin' || currentUser.globalRole === 'super_admin';
  const isCurrentUserOwner = currentUser.role === 'business_owner';
  const isCurrentUserAdmin = currentUser.role === 'admin';
  const isCurrentUserSupervisorOnly =
    currentUser.role === 'supervisor' && !isCurrentUserSuperAdmin;
  const canManageAccounts =
    isCurrentUserSuperAdmin || isCurrentUserOwner || isCurrentUserAdmin;
  const canUnlockAccounts = canManageAccounts || isCurrentUserSupervisorOnly;

  const activeBusinessLabel = currentUser.activeBusinessName || 'Active Business';

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [userList, inviteList] = await Promise.all([
        apiGetUsers(),
        canManageAccounts ? apiListBusinessInvites().catch(() => []) : Promise.resolve([]),
      ]);
      setUsers(userList);
      setInvites(inviteList);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load staff accounts.');
    } finally {
      setIsLoading(false);
    }
  }, [canManageAccounts]);

  useEffect(() => {
    if (isOpen) {
      setActiveSubTab(canManageAccounts ? initialTab : 'employees');
      loadData();
    }
  }, [isOpen, initialTab, canManageAccounts, loadData]);

  const lockedUsers = useMemo(
    () => users.filter((u) => getLockoutRemainingMinutes(u.lockedUntil) > 0),
    [users]
  );

  if (!isOpen) return null;

  const filteredUsers = users.filter((u) => {
    const matchesQuery =
      u.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.employeeCode.toLowerCase().includes(searchQuery.toLowerCase());
    const normalizedRole = u.role === 'operator' ? 'employee' : u.role;
    const matchesRole = roleFilter === 'all' || normalizedRole === roleFilter;
    return matchesQuery && matchesRole;
  });

  const canModifyTargetUser = (target: UserAccount): boolean => {
    if (!canManageAccounts) return false;
    const targetIsSuper =
      target.role === 'super_admin' || target.globalRole === 'super_admin';
    if (targetIsSuper) return isCurrentUserSuperAdmin;
    if (target.role === 'business_owner') {
      return isCurrentUserSuperAdmin || isCurrentUserOwner;
    }
    return true;
  };

  const canUnlockTargetUser = (target: UserAccount): boolean => {
    if (!canUnlockAccounts) return false;
    const targetIsSuper =
      target.role === 'super_admin' || target.globalRole === 'super_admin';
    if (targetIsSuper && !isCurrentUserSuperAdmin) return false;
    return true;
  };

  useEffect(() => {
    const isManualCreate = isAddUserOpen && employeeIdMode === 'manual';
    const isEditingEditableId =
      Boolean(editingUser) &&
      editingUser?.role !== 'super_admin' &&
      formEmployeeCode.trim().toUpperCase() !==
        (editingUser?.employeeCode || '').trim().toUpperCase();

    if (!isManualCreate && !isEditingEditableId) {
      idCheckSeqRef.current += 1;
      setIdCheckStatus('idle');
      setIdCheckResult(null);
      return;
    }

    const trimmed = formEmployeeCode.trim().toUpperCase();
    if (!trimmed) {
      idCheckSeqRef.current += 1;
      setIdCheckStatus('idle');
      setIdCheckResult(null);
      return;
    }

    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(trimmed)) {
      idCheckSeqRef.current += 1;
      setIdCheckStatus('invalid');
      setIdCheckResult({
        available: false,
        normalizedCode: trimmed,
        conflictScope: 'invalid_format',
        message:
          'Employee ID must be 2–32 characters using letters, numbers, hyphens (-), or underscores (_), with no spaces.',
      });
      return;
    }

    const reqId = ++idCheckSeqRef.current;
    setIdCheckStatus('checking');
    const excludeId = editingUser?.id;

    const timer = window.setTimeout(async () => {
      try {
        const result = await apiCheckEmployeeIdAvailability(trimmed, excludeId);
        if (idCheckSeqRef.current !== reqId) return;
        setIdCheckResult(result);
        if (result.available) {
          setIdCheckStatus('available');
        } else if (result.conflictScope === 'invalid_format' || result.conflictScope === 'empty') {
          setIdCheckStatus('invalid');
        } else {
          setIdCheckStatus('conflict');
        }
      } catch (err: any) {
        if (idCheckSeqRef.current !== reqId) return;
        setIdCheckStatus('conflict');
        setIdCheckResult({
          available: false,
          normalizedCode: trimmed,
          message: err?.message || 'Unable to verify Employee ID availability.',
        });
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isAddUserOpen, employeeIdMode, editingUser, formEmployeeCode]);

  const handleOpenAdd = () => {
    setFormName('');
    setEmployeeIdMode('auto');
    setFormEmployeeCode('');
    setIdCheckStatus('idle');
    setIdCheckResult(null);
    setFormModalError(null);
    setFormRole('employee');
    setFormPin('');
    setShowFormPin(false);
    setFormActive(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    setLastCreatedCode(null);
    setIsAddUserOpen(true);
  };

  const handleOpenEdit = (user: UserAccount) => {
    setEditingUser(user);
    setFormName(user.employeeName);
    setFormEmployeeCode(user.employeeCode);
    setIdCheckStatus('idle');
    setIdCheckResult(null);
    setFormModalError(null);
    setFormRole(user.role === 'operator' ? 'employee' : user.role);
    setFormPin('');
    setShowFormPin(false);
    setFormActive(user.active);
    setErrorMessage(null);
    setSuccessMessage(null);
    setLastCreatedCode(null);
  };

  const handleOpenResetPin = (user: UserAccount) => {
    setResetPinUser(user);
    setNewPin('');
    setShowResetPin(false);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleOpenLockModal = (user: UserAccount) => {
    setLockingUser(user);
    setLockDurationMinutes(15);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleUnlockAccount = async (user: UserAccount) => {
    setUnlockingUserId(user.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await apiUnlockUser(user.id);
      setSuccessMessage(
        `Removed PIN lockout for ${user.employeeName} (${user.employeeCode}). They can sign in immediately.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to unlock employee account.');
    } finally {
      setUnlockingUserId(null);
    }
  };

  const handleLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockingUser) return;
    setFormSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await apiLockUser(lockingUser.id, lockDurationMinutes);
      setSuccessMessage(
        res.message || `${lockingUser.employeeName} has been locked out and signed out.`
      );
      setLockingUser(null);
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to lock employee account.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleActiveStatus = async (user: UserAccount) => {
    setTogglingActiveUserId(user.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const nextActive = !user.active;
      await apiUpdateUser(user.id, { active: nextActive });
      setSuccessMessage(
        nextActive
          ? `Re-enabled ${user.employeeName} (${user.employeeCode}) in ${activeBusinessLabel}.`
          : `Disabled ${user.employeeName} (${user.employeeCode}) and revoked active sessions.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update employee status.');
    } finally {
      setTogglingActiveUserId(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSubmitting(true);
    setErrorMessage(null);
    setFormModalError(null);
    setLastCreatedCode(null);

    try {
      if (!/^\d{4}$/.test(formPin.trim())) {
        throw new Error('PIN must be exactly 4 numeric digits');
      }

      let manualCodeToSend: string | undefined;
      if (employeeIdMode === 'manual') {
        const trimmedCode = formEmployeeCode.trim().toUpperCase();
        if (!trimmedCode) {
          throw new Error('Enter an Employee ID or switch back to Auto-Assign.');
        }
        if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(trimmedCode)) {
          throw new Error(
            'Employee ID must be 2–32 characters using letters, numbers, hyphens (-), or underscores (_), with no spaces.'
          );
        }
        const availability = await apiCheckEmployeeIdAvailability(trimmedCode);
        setIdCheckResult(availability);
        if (!availability.available) {
          setIdCheckStatus(
            availability.conflictScope === 'invalid_format' || availability.conflictScope === 'empty'
              ? 'invalid'
              : 'conflict'
          );
          throw new Error(
            availability.message ||
              `Flagged: Employee ID "${trimmedCode}" already exists in another business and is not allowed.`
          );
        }
        setIdCheckStatus('available');
        manualCodeToSend = availability.normalizedCode;
      }

      const created = await apiCreateUser({
        employeeName: formName.trim(),
        employeeCode: manualCodeToSend,
        role: formRole,
        pin: formPin.trim(),
      });

      setLastCreatedCode(created.employeeCode);
      setSuccessMessage(
        manualCodeToSend
          ? `Account ${created.employeeName} created with manually assigned Employee ID ${created.employeeCode} (${created.role.replace('_', ' ').toUpperCase()}).`
          : `Account ${created.employeeName} created with auto-assigned Employee ID ${created.employeeCode} (${created.role.replace('_', ' ').toUpperCase()}).`
      );
      setIsAddUserOpen(false);
      await loadData();
    } catch (err: any) {
      const msg = err?.message || 'Failed to create account.';
      setFormModalError(msg);
      if (err?.status === 409 || String(err?.code || '').startsWith('EMPLOYEE_ID')) {
        setIdCheckStatus('conflict');
        setIdCheckResult({
          available: false,
          normalizedCode: formEmployeeCode.trim().toUpperCase(),
          conflictScope:
            err?.code === 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS'
              ? 'other_business'
              : err?.code === 'EMPLOYEE_ID_ALREADY_EXISTS'
              ? 'current_business'
              : 'reserved',
          message: msg,
        });
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setFormSubmitting(true);
    setErrorMessage(null);
    setFormModalError(null);
    setLastCreatedCode(null);

    try {
      const optionalPin = formPin.trim();
      if (optionalPin && !/^\d{4}$/.test(optionalPin)) {
        throw new Error('New PIN must be exactly 4 numeric digits (or leave blank to keep current PIN).');
      }

      let updatedEmployeeCode: string | undefined;
      if (editingUser.role !== 'super_admin') {
        const trimmedCode = formEmployeeCode.trim().toUpperCase();
        const originalCode = (editingUser.employeeCode || '').trim().toUpperCase();
        if (!trimmedCode) {
          throw new Error('Employee ID cannot be empty.');
        }
        if (trimmedCode !== originalCode) {
          if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(trimmedCode)) {
            throw new Error(
              'Employee ID must be 2–32 characters using letters, numbers, hyphens (-), or underscores (_), with no spaces.'
            );
          }
          const availability = await apiCheckEmployeeIdAvailability(trimmedCode, editingUser.id);
          setIdCheckResult(availability);
          if (!availability.available) {
            setIdCheckStatus(
              availability.conflictScope === 'invalid_format' || availability.conflictScope === 'empty'
                ? 'invalid'
                : 'conflict'
            );
            throw new Error(
              availability.message ||
                `Flagged: Employee ID "${trimmedCode}" already exists in another business and is not allowed.`
            );
          }
          setIdCheckStatus('available');
          updatedEmployeeCode = availability.normalizedCode;
        }
      }

      const updated = await apiUpdateUser(editingUser.id, {
        employeeName: formName.trim(),
        employeeCode: updatedEmployeeCode,
        role: formRole,
        active: formActive,
      });

      if (optionalPin) {
        await apiResetUserPin(editingUser.id, optionalPin);
      }

      const finalCode = updated?.employeeCode || updatedEmployeeCode || editingUser.employeeCode;
      setSuccessMessage(
        optionalPin
          ? `Updated ${formName.trim()} (${finalCode}) and set a new 4-digit PIN (lockouts cleared).`
          : `Updated account ${formName.trim()} (${finalCode}).`
      );
      setEditingUser(null);
      await loadData();
    } catch (err: any) {
      const msg = err?.message || 'Failed to update account.';
      setFormModalError(msg);
      if (err?.status === 409 || String(err?.code || '').startsWith('EMPLOYEE_ID')) {
        setIdCheckStatus('conflict');
        setIdCheckResult({
          available: false,
          normalizedCode: formEmployeeCode.trim().toUpperCase(),
          conflictScope:
            err?.code === 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS'
              ? 'other_business'
              : err?.code === 'EMPLOYEE_ID_ALREADY_EXISTS'
              ? 'current_business'
              : 'reserved',
          message: msg,
        });
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleResetPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPinUser) return;

    setFormSubmitting(true);
    setErrorMessage(null);

    try {
      if (!/^\d{4}$/.test(newPin.trim())) {
        throw new Error('PIN must be exactly 4 numeric digits');
      }

      await apiResetUserPin(resetPinUser.id, newPin.trim());
      setSuccessMessage(
        `PIN reset successfully for ${resetPinUser.employeeName}. Lockouts cleared and active sessions revoked.`
      );
      setResetPinUser(null);
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to reset PIN.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteSubmit = async () => {
    if (!deletingUser) return;
    setFormSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await apiDeleteUser(deletingUser.id);
      setSuccessMessage(
        res.message || 'Employee removed from this business while preserving all historical scan records.'
      );
      setDeletingUser(null);
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to remove employee.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingInvite(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    setLastCreatedCode(null);
    try {
      const created = await apiCreateBusinessInvite({
        role: inviteRole,
        employeeNameHint: inviteNameHint.trim() || undefined,
      });
      setInviteNameHint('');
      setSuccessMessage(
        `Invite code ${created.inviteCode} created for ${created.role.replace('_', ' ').toUpperCase()}.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to create invite code.');
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setErrorMessage(null);
    try {
      await apiRevokeBusinessInvite(inviteId);
      setSuccessMessage('Invite revoked.');
      await loadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to revoke invite.');
    }
  };

  const handleCopyInviteCode = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'super_admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold uppercase bg-amber-950/80 border border-amber-500/40 text-amber-300">
            <ShieldAlert className="w-3 h-3 text-amber-400" />
            SUPER ADMIN
          </span>
        );
      case 'business_owner':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold uppercase bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
            <Crown className="w-3 h-3 text-emerald-400" />
            OWNER
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold uppercase bg-[rgba(var(--pt-accent-rgb),0.16)] border border-[var(--pt-accent)] text-[var(--pt-accent-bright)]">
            <Shield className="w-3 h-3 text-[var(--pt-accent-bright)]" />
            ADMIN
          </span>
        );
      case 'supervisor':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold uppercase bg-[#078BFF]/15 border border-[#078BFF]/40 text-[#38BDF8]">
            <UserCheck className="w-3 h-3 text-[#38BDF8]" />
            SUPERVISOR
          </span>
        );
      case 'employee':
      case 'operator':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold uppercase bg-[#00D979]/15 border border-[#00D979]/40 text-[#00D979]">
            <HardHat className="w-3 h-3 text-[#00D979]" />
            EMPLOYEE
          </span>
        );
    }
  };

  const availableRolesForAssignment: Array<{ role: UserRole; label: string; desc: string }> = [
    { role: 'employee', label: 'Employee', desc: 'Scanning & workshop' },
    { role: 'supervisor', label: 'Supervisor', desc: 'Orders, ops & unlock' },
    { role: 'admin', label: 'Admin', desc: 'Staff, dockets & settings' },
    ...(isCurrentUserSuperAdmin || isCurrentUserOwner
      ? [{ role: 'business_owner' as UserRole, label: 'Business Owner', desc: 'Full business control' }]
      : []),
    ...(isCurrentUserSuperAdmin
      ? [{ role: 'super_admin' as UserRole, label: 'Super Admin', desc: 'Global platform access' }]
      : []),
  ];

  const availableInviteRoles: Array<{ role: BusinessMemberRole; label: string }> = [
    { role: 'employee', label: 'Employee' },
    { role: 'supervisor', label: 'Supervisor' },
    { role: 'admin', label: 'Admin' },
    ...(isCurrentUserSuperAdmin || isCurrentUserOwner
      ? [{ role: 'business_owner' as BusinessMemberRole, label: 'Business Owner' }]
      : []),
  ];

  const pendingInvitesCount = invites.filter((i) => i.status === 'pending').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-4xl max-h-[90vh] bg-[var(--pt-surface)] border border-[var(--pt-border)] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[var(--pt-bg)] border-b border-[var(--pt-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[rgba(var(--pt-accent-rgb),0.14)] border border-[var(--pt-accent)] flex items-center justify-center text-[var(--pt-accent-bright)] shadow-[0_0_16px_rgba(var(--pt-accent-rgb),0.25)] shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-extrabold text-white font-mono uppercase tracking-wide">
                  {isCurrentUserSupervisorOnly
                    ? 'Staff Directory & PIN Lockouts'
                    : 'Staff & Role Management'}
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[#00D979]/15 border border-[#00D979]/40 text-[#00D979] font-mono font-bold truncate max-w-[180px]">
                  {activeBusinessLabel}
                </span>
              </div>
              <p className="text-xs text-[#9E97B8] font-sans">
                {isCurrentUserSupervisorOnly
                  ? 'Monitor staff activity and immediately remove active 15-minute PIN lockouts.'
                  : 'Manage employees, invites, PINs, lockouts, and 5-tier RBAC roles for this business.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-[#9E97B8] hover:text-white hover:bg-white/5 flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active PIN Lockout Alert Banner (Visible to Supervisors & All Admins) */}
        {lockedUsers.length > 0 && (
          <div className="mx-4 sm:mx-5 mt-3 p-3 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-[#F59E0B]" />
              <span>
                <strong>
                  {lockedUsers.length} {lockedUsers.length === 1 ? 'account is' : 'accounts are'}
                </strong>{' '}
                currently in a 15-minute PIN lockout. Click <strong>Unlock</strong> below to restore access immediately.
              </span>
            </div>
          </div>
        )}

        {/* Global Notifications */}
        {errorMessage && (
          <div className="mx-4 sm:mx-5 mt-3 p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
            <span>{errorMessage}</span>
          </div>
        )}
        {successMessage && (
          <div className="mx-4 sm:mx-5 mt-3 p-3 rounded-xl bg-[#00D979]/15 border border-[#00D979]/40 text-emerald-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00D979]" />
              <span>{successMessage}</span>
            </div>
            {lastCreatedCode && (
              <button
                type="button"
                onClick={() => handleCopyInviteCode(lastCreatedCode)}
                className="px-2.5 py-1 rounded-lg bg-[#00D979]/20 hover:bg-[#00D979]/30 border border-[#00D979]/50 text-[#00D979] font-mono font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedCode === lastCreatedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied {lastCreatedCode}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy ID ({lastCreatedCode})</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Sub-Tabs for Managers (Employees vs Invites + Business & Login Details shortcut) */}
        {canManageAccounts && (
          <div className="px-4 sm:px-5 pt-3 border-b border-[var(--pt-border)] flex items-center justify-between gap-2 bg-[var(--pt-card)]/40 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('employees')}
                className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                  activeSubTab === 'employees'
                    ? 'border-[var(--pt-accent-bright)] text-white'
                    : 'border-transparent text-[#9E97B8] hover:text-white'
                }`}
              >
                Employees ({users.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('invites')}
                className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeSubTab === 'invites'
                    ? 'border-[#00D979] text-white'
                    : 'border-transparent text-[#9E97B8] hover:text-white'
                }`}
              >
                <Ticket className="w-3.5 h-3.5" />
                <span>Invites ({pendingInvitesCount})</span>
              </button>
            </div>
            {onOpenBusinessDetails && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBusinessDetails();
                }}
                className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-[var(--pt-border)] text-[#38BDF8] hover:text-white text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Business &amp; Login Details</span>
                <span className="sm:hidden">Login Info</span>
              </button>
            )}
          </div>
        )}

        {activeSubTab === 'employees' ? (
          <>
            {/* Toolbar: Search, Filters, Add Button */}
            <div className="p-4 sm:px-5 border-b border-[var(--pt-border)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0 bg-[var(--pt-card)]/60">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[180px] max-w-sm">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#6B6485]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name or identifier..."
                    className="w-full pl-9 pr-3 py-1.5 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl text-white font-sans text-xs focus:outline-none focus:border-[var(--pt-accent)] placeholder:text-[#6B6485]"
                  />
                </div>

                {/* Role Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1 bg-[var(--pt-bg)] p-1 rounded-xl border border-[var(--pt-border)]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'business_owner', label: 'Owner' },
                      { id: 'admin', label: 'Admin' },
                      { id: 'supervisor', label: 'Supervisor' },
                      { id: 'employee', label: 'Employee' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRoleFilter(r.id as 'all' | UserRole)}
                      className={`px-2 py-1 text-[10px] font-mono font-bold uppercase rounded-lg cursor-pointer transition-colors ${
                        roleFilter === r.id
                          ? 'bg-[rgba(var(--pt-accent-rgb),0.2)] text-[var(--pt-accent-bright)] border border-[var(--pt-accent)]'
                          : 'text-[#9E97B8] hover:text-white'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              {canManageAccounts && (
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="px-4 py-2 rounded-xl pt-btn-primary font-bold font-mono text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add Employee</span>
                </button>
              )}
            </div>

            {/* Employee Accounts Table */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {isLoading ? (
                <div className="py-12 flex flex-col items-center justify-center text-[#9E97B8] gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--pt-accent-bright)]" />
                  <span className="text-xs font-mono">Loading accounts...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="py-12 text-center text-[#6B6485] font-mono text-xs">
                  No accounts found matching "{searchQuery}".
                </div>
              ) : (
                <div className="border border-[var(--pt-border)] rounded-2xl overflow-x-auto bg-[var(--pt-bg)]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[var(--pt-card)] border-b border-[var(--pt-border)] text-[10px] font-mono uppercase text-[#9E97B8] tracking-wider">
                        <th className="py-3 px-3.5">Account / Identifier</th>
                        <th className="py-3 px-3">Role</th>
                        <th className="py-3 px-3 hidden lg:table-cell">Business</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3 hidden md:table-cell">Activity</th>
                        <th className="py-3 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--pt-border)]/60">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === currentUser.id;
                        const lockoutMins = getLockoutRemainingMinutes(u.lockedUntil);
                        const isUserLocked = lockoutMins > 0;
                        const canModify = canModifyTargetUser(u);
                        const canUnlock = isUserLocked && canUnlockTargetUser(u);

                        return (
                          <tr
                            key={u.id}
                            className={`transition-colors ${
                              isUserLocked
                                ? 'bg-[#F59E0B]/[0.06] hover:bg-[#F59E0B]/[0.1]'
                                : 'hover:bg-white/[0.02]'
                            }`}
                          >
                            <td className="py-3 px-3.5">
                              <div className="font-bold text-white flex items-center gap-2">
                                <span>{u.employeeName}</span>
                                {isSelf && (
                                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[rgba(var(--pt-accent-rgb),0.2)] text-[var(--pt-accent-bright)] border border-[var(--pt-accent)]">
                                    YOU
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-[var(--pt-accent-bright)] tracking-wider">
                                {u.employeeCode}
                              </div>
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">{getRoleBadge(u.role)}</td>

                            <td className="py-3 px-3 hidden lg:table-cell whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#9E97B8] font-mono">
                                <Building2 className="w-3.5 h-3.5 text-[#00D979]" />
                                <span className="truncate max-w-[160px]">{activeBusinessLabel}</span>
                              </div>
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="flex flex-col gap-1">
                                {u.active ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#00D979] font-mono font-bold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#00D979]" />
                                    Active
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#EF4444] font-mono font-bold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                                    Disabled
                                  </span>
                                )}
                                {isUserLocked && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F59E0B]/20 border border-[#F59E0B]/50 text-[#F59E0B] font-mono text-[10px] font-bold w-fit">
                                    <Lock className="w-2.5 h-2.5" />
                                    {formatLockoutBadge(u.lockedUntil)}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 hidden md:table-cell text-[#9E97B8] font-mono text-[11px]">
                              <div>
                                <span className="text-white font-bold">{u.totalScans || 0}</span> scans
                              </div>
                              <div className="text-[10px] text-[#6B6485] truncate max-w-[180px]">
                                {u.lastLoginAt
                                  ? `Last login: ${new Date(u.lastLoginAt).toLocaleDateString()}`
                                  : 'Never logged in'}
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {/* Remove Lockout Button (Supervisors & All Admins) */}
                                {canUnlock && (
                                  <button
                                    type="button"
                                    disabled={unlockingUserId === u.id}
                                    onClick={() => handleUnlockAccount(u)}
                                    title="Remove PIN lockout immediately"
                                    className="px-2.5 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-amber-400 text-black font-mono font-extrabold text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                                  >
                                    {unlockingUserId === u.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Unlock className="w-3 h-3" />
                                    )}
                                    <span>Unlock</span>
                                  </button>
                                )}

                                {canModify ? (
                                  <>
                                    {!isUserLocked && !isSelf && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenLockModal(u)}
                                        title="Manually lock account & sign out"
                                        className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-[#F59E0B]/20 hover:text-[#F59E0B] text-[#9E97B8] font-mono font-bold text-[10px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer"
                                      >
                                        <Lock className="w-3 h-3" />
                                        <span className="hidden sm:inline">Lock</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleOpenResetPin(u)}
                                      title="Reset 4-digit PIN / Password"
                                      className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-[rgba(var(--pt-accent-rgb),0.2)] hover:text-[var(--pt-accent-bright)] text-[#9E97B8] font-mono font-bold text-[10px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      <span className="hidden sm:inline">PIN</span>
                                    </button>

                                    {!isSelf && (
                                      <button
                                        type="button"
                                        disabled={togglingActiveUserId === u.id}
                                        onClick={() => handleToggleActiveStatus(u)}
                                        title={u.active ? 'Disable account access' : 'Re-enable account access'}
                                        className={`px-2 py-1.5 rounded-lg font-mono font-bold text-[10px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                                          u.active
                                            ? 'bg-white/5 hover:bg-[#EF4444]/20 hover:text-[#EF4444] text-[#9E97B8]'
                                            : 'bg-[#00D979]/15 hover:bg-[#00D979]/25 text-[#00D979]'
                                        }`}
                                      >
                                        {togglingActiveUserId === u.id ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : u.active ? (
                                          <UserX className="w-3 h-3" />
                                        ) : (
                                          <UserCheck className="w-3 h-3" />
                                        )}
                                        <span className="hidden md:inline">
                                          {u.active ? 'Disable' : 'Enable'}
                                        </span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEdit(u)}
                                      title="Edit name, role & PIN"
                                      className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 hover:text-white text-[#9E97B8] font-mono font-bold text-[10px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                      <span className="hidden sm:inline">Edit</span>
                                    </button>

                                    {!isSelf && (
                                      <button
                                        type="button"
                                        onClick={() => setDeletingUser(u)}
                                        title="Remove from business"
                                        className="p-1.5 rounded-lg bg-white/5 hover:bg-[#EF4444]/20 hover:text-[#EF4444] text-[#9E97B8] transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                ) : !canUnlock ? (
                                  <span className="text-[10px] font-mono text-[#6B6485]">
                                    {isCurrentUserSupervisorOnly ? 'No lockout' : 'Protected'}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Invites Tab (Business Owners, Admins, Super Admins) */
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            <form
              onSubmit={handleCreateInvite}
              className="p-4 rounded-2xl bg-[var(--pt-bg)] border border-[var(--pt-border)] space-y-3"
            >
              <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#00D979] flex items-center gap-1.5">
                <Ticket className="w-4 h-4" />
                <span>Generate Employee Invite Code</span>
              </div>
              <p className="text-[11px] text-[#9E97B8]">
                Share an invite code so a new or existing PalletTick user can join{' '}
                <strong className="text-white">{activeBusinessLabel}</strong>. New accounts
                automatically receive the next sequential Employee ID; existing accounts retain
                their current Employee ID.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#9E97B8] mb-1">
                    Assigned Role
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as BusinessMemberRole)}
                    className="w-full h-9 px-3 rounded-xl bg-[var(--pt-card)] border border-[var(--pt-border)] text-white font-mono text-xs focus:outline-none focus:border-[var(--pt-accent)]"
                  >
                    {availableInviteRoles.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#9E97B8] mb-1">
                    Employee Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={inviteNameHint}
                    onChange={(e) => setInviteNameHint(e.target.value)}
                    placeholder="e.g. Sam Lee"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--pt-card)] border border-[var(--pt-border)] text-white text-xs focus:outline-none focus:border-[var(--pt-accent)]"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isCreatingInvite}
                  className="h-9 px-4 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {isCreatingInvite ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Ticket className="w-3.5 h-3.5" />
                  )}
                  <span>Create Invite Code</span>
                </button>
              </div>
            </form>

            {/* Invites List */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase text-[#9E97B8]">
                Issued Invites ({invites.length})
              </div>
              {invites.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[var(--pt-bg)] border border-[var(--pt-border)] text-center text-xs font-mono text-[#6B6485]">
                  No invite codes generated for this business yet.
                </div>
              ) : (
                <div className="border border-[var(--pt-border)] rounded-2xl overflow-hidden bg-[var(--pt-bg)] divide-y divide-[var(--pt-border)]/60">
                  {invites.map((inv) => {
                    const isPending = inv.status === 'pending';
                    return (
                      <div
                        key={inv.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-sm text-white tracking-wider">
                              {inv.inviteCode}
                            </span>
                            {getRoleBadge(inv.role)}
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                inv.status === 'pending'
                                  ? 'bg-[#00D979]/15 text-[#00D979]'
                                  : inv.status === 'accepted'
                                  ? 'bg-sky-950/80 text-sky-300'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#9E97B8] font-mono">
                            {inv.employeeNameHint ? `For: ${inv.employeeNameHint} · ` : ''}
                            {inv.expiresAt ? `Expires ${new Date(inv.expiresAt).toLocaleDateString()}` : 'No expiry'}
                          </div>
                        </div>

                        {isPending && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyInviteCode(inv.inviteCode)}
                              className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-white font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {copiedCode === inv.inviteCode ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#00D979]" />
                                  <span className="text-[#00D979]">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy Code</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="h-8 px-2.5 rounded-lg bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#EF4444] font-mono text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-4 bg-[var(--pt-bg)] border-t border-[var(--pt-border)] flex items-center justify-between text-xs font-mono text-[#9E97B8] shrink-0">
          <div>
            Staff: <span className="text-white font-bold">{users.length}</span> · Locked:{' '}
            <span
              className={`font-bold ${
                lockedUsers.length > 0 ? 'text-[#F59E0B]' : 'text-[#00D979]'
              }`}
            >
              {lockedUsers.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[var(--pt-card)] hover:bg-white/10 border border-[var(--pt-border)] text-white cursor-pointer font-mono text-xs uppercase font-bold"
          >
            Close
          </button>
        </div>

        {/* SUB-MODAL: Add Account Form */}
        {isAddUserOpen && canManageAccounts && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[var(--pt-surface)] border border-[var(--pt-border)] rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--pt-border)]">
                <h3 className="text-sm font-bold text-white font-mono uppercase flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[var(--pt-accent-bright)]" />
                  Add Staff to {activeBusinessLabel}
                </h3>
                <button
                  onClick={() => setIsAddUserOpen(false)}
                  className="text-[#9E97B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-4">
                {formModalError && (
                  <div className="p-3 rounded-xl bg-red-950/70 border border-red-500/60 text-red-200 text-xs flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{formModalError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Michael Harris"
                    className="w-full px-3 py-2 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl text-white font-sans text-xs focus:outline-none focus:border-[var(--pt-accent)]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-[11px] font-mono uppercase text-[#9E97B8]">
                      Employee ID Assignment
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl mb-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEmployeeIdMode('auto');
                        setFormModalError(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        employeeIdMode === 'auto'
                          ? 'bg-[rgba(var(--pt-accent-rgb),0.22)] text-white border border-[var(--pt-accent)]'
                          : 'text-[#9E97B8] hover:text-white border border-transparent'
                      }`}
                    >
                      Auto-Assign
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmployeeIdMode('manual');
                        setFormModalError(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        employeeIdMode === 'manual'
                          ? 'bg-[rgba(var(--pt-accent-rgb),0.22)] text-white border border-[var(--pt-accent)]'
                          : 'text-[#9E97B8] hover:text-white border border-transparent'
                      }`}
                    >
                      Manual ID
                    </button>
                  </div>

                  {employeeIdMode === 'auto' ? (
                    <div className="px-3 py-2.5 bg-[var(--pt-bg)]/70 border border-[var(--pt-border)] rounded-xl flex items-start gap-2.5">
                      <Hash className="w-4 h-4 text-[#00D979] shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="text-xs font-mono font-semibold text-white">
                          Auto-assigned sequentially (EMP-001, EMP-002, ...)
                        </div>
                        <div className="text-[10px] text-[#9E97B8]">
                          Globally unique across all businesses · Permanently allocated &amp; never reused
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="relative">
                        <input
                          type="text"
                          required
                          maxLength={32}
                          value={formEmployeeCode}
                          onChange={(e) => {
                            setFormEmployeeCode(e.target.value.toUpperCase());
                            setFormModalError(null);
                          }}
                          placeholder="e.g. EMP-105 or WH-04"
                          aria-label="Manual Employee ID"
                          className={`w-full pl-9 pr-8 py-2 bg-[var(--pt-bg)] border rounded-xl text-white font-mono text-xs tracking-wider uppercase focus:outline-none ${
                            idCheckStatus === 'conflict'
                              ? 'border-red-500 focus:border-red-400'
                              : idCheckStatus === 'invalid'
                              ? 'border-[#F59E0B] focus:border-[#F59E0B]'
                              : idCheckStatus === 'available'
                              ? 'border-[#00D979] focus:border-[#00D979]'
                              : 'border-[var(--pt-border)] focus:border-[var(--pt-accent)]'
                          }`}
                        />
                        <Hash className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[#9E97B8] pointer-events-none" />
                        {formEmployeeCode && (
                          <button
                            type="button"
                            onClick={() => setFormEmployeeCode('')}
                            className="absolute right-2.5 top-2 p-0.5 text-[#9E97B8] hover:text-white cursor-pointer"
                            aria-label="Clear Employee ID"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {idCheckStatus === 'checking' && (
                        <div className="px-3 py-2 rounded-xl bg-[var(--pt-bg)] border border-[var(--pt-border)] text-[11px] text-[#9E97B8] flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--pt-accent-bright)] shrink-0" />
                          <span>Checking availability across all businesses...</span>
                        </div>
                      )}

                      {idCheckStatus === 'available' && idCheckResult && (
                        <div className="px-3 py-2 rounded-xl bg-[#00D979]/10 border border-[#00D979]/40 text-[11px] text-emerald-200 flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00D979] shrink-0 mt-0.5" />
                          <span>
                            Available · <strong className="font-mono">{idCheckResult.normalizedCode}</strong> is unique across all businesses.
                          </span>
                        </div>
                      )}

                      {idCheckStatus === 'conflict' && idCheckResult && (
                        <div
                          role="alert"
                          className="px-3 py-2.5 rounded-xl bg-red-950/75 border border-red-500/60 text-xs text-red-100 flex items-start gap-2.5"
                        >
                          <Ban className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <div className="font-mono font-bold text-[11px] uppercase text-red-300">
                              Flagged · Not Allowed
                            </div>
                            <div className="text-[11px] leading-snug">
                              {idCheckResult.message}
                            </div>
                          </div>
                        </div>
                      )}

                      {idCheckStatus === 'invalid' && idCheckResult && (
                        <div className="px-3 py-2 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[11px] text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                          <span>{idCheckResult.message}</span>
                        </div>
                      )}

                      {idCheckStatus === 'idle' && (
                        <p className="text-[10px] text-[#9E97B8]">
                          Checked globally across every business. IDs used by any other business are flagged and blocked.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    Role &amp; Permissions
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {availableRolesForAssignment.map((r) => (
                      <button
                        key={r.role}
                        type="button"
                        onClick={() => setFormRole(r.role)}
                        className={`p-2 rounded-xl text-left border cursor-pointer transition-all ${
                          formRole === r.role
                            ? 'bg-[rgba(var(--pt-accent-rgb),0.16)] border-[var(--pt-accent)] text-white'
                            : 'bg-[var(--pt-bg)] border-[var(--pt-border)] text-[#9E97B8] hover:text-white'
                        }`}
                      >
                        <div className="text-[11px] font-mono font-bold uppercase">{r.label}</div>
                        <div className="text-[9px] text-[#6B6485] mt-0.5">{r.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    4-Digit Security PIN / Password
                  </label>
                  <div className="relative">
                    <input
                      type={showFormPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={formPin}
                      onChange={(e) => setFormPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-9 py-2 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl text-white font-mono text-center tracking-[0.4em] text-sm focus:outline-none focus:border-[var(--pt-accent)]"
                    />
                    <Lock className="absolute left-3 top-2.5 w-4 h-4 text-[#6B6485] pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setShowFormPin((prev) => !prev)}
                      className="absolute right-2.5 top-2 p-0.5 text-[#9E97B8] hover:text-white cursor-pointer"
                      aria-label={showFormPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showFormPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddUserOpen(false)}
                    className="px-3.5 py-1.5 rounded-xl border border-[var(--pt-border)] text-[#9E97B8] hover:text-white font-mono text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      formSubmitting ||
                      formPin.length !== 4 ||
                      (employeeIdMode === 'manual' &&
                        (!formEmployeeCode.trim() ||
                          idCheckStatus === 'checking' ||
                          idCheckStatus === 'conflict' ||
                          idCheckStatus === 'invalid'))
                    }
                    className="px-4 py-1.5 rounded-xl pt-btn-primary font-bold font-mono text-xs uppercase cursor-pointer disabled:opacity-40"
                  >
                    {formSubmitting ? 'Creating...' : 'Create Account'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SUB-MODAL: Edit Account */}
        {editingUser && canManageAccounts && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[var(--pt-surface)] border border-[var(--pt-border)] rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--pt-border)]">
                <h3 className="text-sm font-bold text-white font-mono uppercase flex items-center gap-2">
                  <Edit2 className="w-4 h-4 text-[var(--pt-accent-bright)]" />
                  Edit Account: {editingUser.employeeName}
                </h3>
                <button
                  onClick={() => setEditingUser(null)}
                  className="text-[#9E97B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleEditSubmit} className="space-y-4">
                {formModalError && (
                  <div className="p-3 rounded-xl bg-red-950/70 border border-red-500/60 text-red-200 text-xs flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{formModalError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full px-3 py-2 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl text-white font-sans text-xs focus:outline-none focus:border-[var(--pt-accent)]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-mono uppercase text-[#9E97B8]">
                      {editingUser.role === 'super_admin'
                        ? 'Employee ID (System Reserved)'
                        : 'Employee ID'}
                    </label>
                    <div className="flex items-center gap-2">
                      {editingUser.role !== 'super_admin' &&
                        formEmployeeCode.trim().toUpperCase() !==
                          editingUser.employeeCode.trim().toUpperCase() && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormEmployeeCode(editingUser.employeeCode);
                              setFormModalError(null);
                            }}
                            className="text-[10px] font-mono text-[#9E97B8] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Revert</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => handleCopyInviteCode(editingUser.employeeCode)}
                        className="text-[10px] font-mono text-[#9E97B8] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedCode === editingUser.employeeCode ? (
                          <>
                            <Check className="w-3 h-3 text-[#00D979]" />
                            <span className="text-[#00D979]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {editingUser.role === 'super_admin' ? (
                    <div className="px-3 py-2 bg-[var(--pt-bg)]/70 border border-[var(--pt-border)] rounded-xl flex items-center gap-2">
                      <Hash className="w-3.5 h-3.5 text-[#00D979]" />
                      <span className="font-mono font-bold text-xs text-white tracking-wider">
                        {editingUser.employeeCode}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="relative">
                        <input
                          type="text"
                          required
                          maxLength={32}
                          value={formEmployeeCode}
                          onChange={(e) => {
                            setFormEmployeeCode(e.target.value.toUpperCase());
                            setFormModalError(null);
                          }}
                          aria-label="Employee ID"
                          className={`w-full pl-9 pr-3 py-2 bg-[var(--pt-bg)] border rounded-xl text-white font-mono font-bold text-xs tracking-wider uppercase focus:outline-none ${
                            idCheckStatus === 'conflict'
                              ? 'border-red-500 focus:border-red-400'
                              : idCheckStatus === 'invalid'
                              ? 'border-[#F59E0B] focus:border-[#F59E0B]'
                              : idCheckStatus === 'available'
                              ? 'border-[#00D979] focus:border-[#00D979]'
                              : 'border-[var(--pt-border)] focus:border-[var(--pt-accent)]'
                          }`}
                        />
                        <Hash className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[#00D979] pointer-events-none" />
                      </div>

                      {idCheckStatus === 'checking' && (
                        <div className="px-3 py-2 rounded-xl bg-[var(--pt-bg)] border border-[var(--pt-border)] text-[11px] text-[#9E97B8] flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--pt-accent-bright)] shrink-0" />
                          <span>Checking availability across all businesses...</span>
                        </div>
                      )}

                      {idCheckStatus === 'available' && idCheckResult && (
                        <div className="px-3 py-2 rounded-xl bg-[#00D979]/10 border border-[#00D979]/40 text-[11px] text-emerald-200 flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00D979] shrink-0 mt-0.5" />
                          <span>
                            Available · <strong className="font-mono">{idCheckResult.normalizedCode}</strong> is unique across all businesses.
                          </span>
                        </div>
                      )}

                      {idCheckStatus === 'conflict' && idCheckResult && (
                        <div
                          role="alert"
                          className="px-3 py-2.5 rounded-xl bg-red-950/75 border border-red-500/60 text-xs text-red-100 flex items-start gap-2.5"
                        >
                          <Ban className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <div className="font-mono font-bold text-[11px] uppercase text-red-300">
                              Flagged · Not Allowed
                            </div>
                            <div className="text-[11px] leading-snug">
                              {idCheckResult.message}
                            </div>
                          </div>
                        </div>
                      )}

                      {idCheckStatus === 'invalid' && idCheckResult && (
                        <div className="px-3 py-2 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[11px] text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                          <span>{idCheckResult.message}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    Role in {activeBusinessLabel}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {availableRolesForAssignment.map((r) => (
                      <button
                        key={r.role}
                        type="button"
                        onClick={() => setFormRole(r.role)}
                        className={`p-2 rounded-xl text-left border cursor-pointer transition-all ${
                          formRole === r.role
                            ? 'bg-[rgba(var(--pt-accent-rgb),0.16)] border-[var(--pt-accent)] text-white'
                            : 'bg-[var(--pt-bg)] border-[var(--pt-border)] text-[#9E97B8] hover:text-white'
                        }`}
                      >
                        <div className="text-[11px] font-mono font-bold uppercase">{r.label}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    New 4-Digit PIN (Optional — leave blank to keep existing)
                  </label>
                  <div className="relative">
                    <input
                      type={showFormPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      value={formPin}
                      onChange={(e) => setFormPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Leave blank"
                      className="w-full px-9 py-2 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl text-white font-mono text-center tracking-[0.25em] text-xs focus:outline-none focus:border-[var(--pt-accent)]"
                    />
                    <KeyRound className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[#6B6485] pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setShowFormPin((prev) => !prev)}
                      className="absolute right-2.5 top-2 p-0.5 text-[#9E97B8] hover:text-white cursor-pointer"
                      aria-label={showFormPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showFormPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="pt-1">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formActive}
                      onChange={(e) => setFormActive(e.target.checked)}
                      className="w-4 h-4 rounded accent-[var(--pt-accent)] bg-[var(--pt-bg)] border-[var(--pt-border)]"
                    />
                    <span className="text-xs font-mono text-white">
                      Active in this business (uncheck to disable access)
                    </span>
                  </label>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-3.5 py-1.5 rounded-xl border border-[var(--pt-border)] text-[#9E97B8] hover:text-white font-mono text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      formSubmitting ||
                      (formPin.length > 0 && formPin.length !== 4) ||
                      (editingUser.role !== 'super_admin' &&
                        (!formEmployeeCode.trim() ||
                          idCheckStatus === 'checking' ||
                          idCheckStatus === 'conflict' ||
                          idCheckStatus === 'invalid'))
                    }
                    className="px-4 py-1.5 rounded-xl pt-btn-primary font-bold font-mono text-xs uppercase cursor-pointer disabled:opacity-40"
                  >
                    {formSubmitting ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SUB-MODAL: Reset 4-digit PIN */}
        {resetPinUser && canManageAccounts && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-sm bg-[var(--pt-surface)] border border-[var(--pt-border)] rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--pt-border)]">
                <h3 className="text-sm font-bold text-white font-mono uppercase flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[var(--pt-accent-bright)]" />
                  Reset PIN / Password
                </h3>
                <button
                  onClick={() => setResetPinUser(null)}
                  className="text-[#9E97B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleResetPinSubmit} className="space-y-4">
                <p className="text-xs text-[#9E97B8]">
                  Enter a new 4-digit PIN for{' '}
                  <strong className="text-[var(--pt-accent-bright)]">{resetPinUser.employeeName}</strong> (
                  {resetPinUser.employeeCode}). Any current lockouts will be lifted and active sessions revoked.
                </p>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#9E97B8] mb-1">
                    New 4-Digit Security PIN
                  </label>
                  <div className="relative">
                    <input
                      type={showResetPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-9 py-2 bg-[var(--pt-bg)] border border-[var(--pt-border)] rounded-xl text-white font-mono text-center tracking-[0.4em] text-sm focus:outline-none focus:border-[var(--pt-accent)]"
                    />
                    <Lock className="absolute left-3 top-2.5 w-4 h-4 text-[#6B6485] pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setShowResetPin((prev) => !prev)}
                      className="absolute right-2.5 top-2 p-0.5 text-[#9E97B8] hover:text-white cursor-pointer"
                      aria-label={showResetPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showResetPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetPinUser(null)}
                    className="px-3.5 py-1.5 rounded-xl border border-[var(--pt-border)] text-[#9E97B8] hover:text-white font-mono text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={formSubmitting || newPin.length !== 4}
                    className="px-4 py-1.5 rounded-xl pt-btn-primary font-bold font-mono text-xs uppercase cursor-pointer disabled:opacity-40"
                  >
                    {formSubmitting ? 'Resetting...' : 'Update PIN'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SUB-MODAL: Manual Account Lockout */}
        {lockingUser && canManageAccounts && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-sm bg-[var(--pt-surface)] border border-[#F59E0B]/40 rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--pt-border)]">
                <h3 className="text-sm font-bold text-[#F59E0B] font-mono uppercase flex items-center gap-2">
                  <Lock className="w-4 h-4" />
                  Lock Out Account
                </h3>
                <button
                  onClick={() => setLockingUser(null)}
                  className="text-[#9E97B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleLockSubmit} className="space-y-4">
                <p className="text-xs text-[#9E97B8] leading-relaxed">
                  Lock <strong className="text-white">{lockingUser.employeeName}</strong> (
                  {lockingUser.employeeCode}) out of <strong className="text-white">{activeBusinessLabel}</strong>.
                  Their active sessions will be ended immediately. You can unlock them at any time.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { mins: 15, label: '15 Minutes' },
                    { mins: 60, label: '1 Hour' },
                    { mins: 1440, label: '24 Hours' },
                    { mins: 525600, label: 'Until Unlocked' },
                  ].map((opt) => (
                    <button
                      key={opt.mins}
                      type="button"
                      onClick={() => setLockDurationMinutes(opt.mins)}
                      className={`p-2.5 rounded-xl border font-mono text-xs font-bold cursor-pointer transition-all ${
                        lockDurationMinutes === opt.mins
                          ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#F59E0B]'
                          : 'bg-[var(--pt-bg)] border-[var(--pt-border)] text-[#9E97B8] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setLockingUser(null)}
                    className="px-3.5 py-1.5 rounded-xl border border-[var(--pt-border)] text-[#9E97B8] hover:text-white font-mono text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={formSubmitting}
                    className="px-4 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-black font-bold font-mono text-xs uppercase cursor-pointer disabled:opacity-40"
                  >
                    {formSubmitting ? 'Locking...' : 'Confirm Lockout'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SUB-MODAL: Remove Employee Confirmation */}
        {deletingUser && canManageAccounts && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-sm bg-[var(--pt-surface)] border border-[#EF4444]/40 rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center gap-2.5 text-[#EF4444] text-sm font-bold font-mono uppercase mb-3">
                <AlertTriangle className="w-5 h-5" />
                Remove Employee?
              </div>

              <p className="text-xs text-[#9E97B8] leading-relaxed mb-4">
                Are you sure you want to remove{' '}
                <strong className="text-white">{deletingUser.employeeName}</strong> (
                {deletingUser.employeeCode}) from <strong className="text-white">{activeBusinessLabel}</strong>?
              </p>

              <div className="p-3 rounded-xl bg-[rgba(var(--pt-accent-rgb),0.12)] border border-[var(--pt-accent)]/40 text-white text-[11px] mb-4">
                <strong>Audit preservation notice:</strong> Historical scan events and timestamps remain preserved intact.
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingUser(null)}
                  className="px-3.5 py-1.5 rounded-xl border border-[var(--pt-border)] text-[#9E97B8] hover:text-white font-mono text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSubmit}
                  disabled={formSubmitting}
                  className="px-4 py-1.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white font-bold font-mono text-xs uppercase cursor-pointer disabled:opacity-40"
                >
                  {formSubmitting ? 'Removing...' : 'Confirm Remove'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
