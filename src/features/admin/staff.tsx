// Phân hệ Hệ thống — Nhân viên & phân quyền: tài khoản riêng cho từng bộ phận, khoá / mở khoá,
// đặt lại mật khẩu, và bảng quyền của từng chức vụ. Quy tắc an toàn nằm ở server/routes/admin/staff.js.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createStaff, fetchStaff, resetStaffPassword, revokeStaffSessions, updateStaff } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { getSession } from '../../features/auth/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, SearchBox, confirmDialog } from './ui.tsx';
import type { StaffMember, StaffResponse, StaffRole } from '../../types/admin.ts';

function PasswordNotice({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      toast('Đã chép mật khẩu', 'ok');
    } catch (_) {
      toast('Không chép được — hãy bôi đen và chép tay', 'err');
    }
  };
  return (
    <Modal
      title="Mật khẩu đăng nhập"
      onClose={onClose}
      footer={<button className="btn" type="button" onClick={onClose}>Tôi đã lưu mật khẩu</button>}
    >
      <p style={{ marginTop: 0 }}>
        Tài khoản <b>{email}</b> đăng nhập tại <b>/admin</b> với mật khẩu:
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <code id="staff-password" style={{ fontSize: 18, padding: '8px 12px', background: 'var(--grey-100, #f3f4f2)', borderRadius: 8, userSelect: 'all' }}>
          {password}
        </code>
        <button className="btn btn-ghost btn-sm" type="button" onClick={copy}>
          <Icon name="copy" size={14} /> Chép
        </button>
      </div>
      <p className="tiny muted">
        Mật khẩu chỉ hiển thị MỘT lần này. Gửi cho nhân viên qua kênh riêng (không gửi trong nhóm chat chung).
      </p>
    </Modal>
  );
}

/** Người đang đăng nhập có được gán / gỡ vai trò quản trị hay không (server kiểm tra lại). */
function myPrivilege() {
  const session = getSession();
  const roles = (session.user && session.user.roles) || [session.role || ''];
  const isSuper = roles.includes('super_admin');
  return { isSuper, isAdmin: isSuper || roles.includes('admin') };
}

/** Vai trò người đang đăng nhập được phép gán cho người khác. */
function assignable(roles: StaffRole[]) {
  const me = myPrivilege();
  return roles.filter((role) => (role.key === 'super_admin' ? me.isSuper : role.key === 'admin' ? me.isAdmin : true));
}

function RolePicker({ roles, value, onChange, idPrefix }: {
  roles: StaffRole[];
  value: string[];
  onChange: (next: string[]) => void;
  idPrefix: string;
}) {
  const toggle = (key: string) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  return (
    <div className="role-picker" role="group" aria-label="Vai trò">
      {roles.map((role) => (
        <label key={role.key} className={'role-pick' + (value.includes(role.key) ? ' on' : '')} htmlFor={idPrefix + role.key}>
          <input id={idPrefix + role.key} type="checkbox" checked={value.includes(role.key)} onChange={() => toggle(role.key)} />
          <span>{role.label}</span>
        </label>
      ))}
    </div>
  );
}

function EditRolesModal({ member, roles, onClose, onSaved }: {
  member: StaffMember;
  roles: StaffRole[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const choices = assignable(roles);
  // Vai trò hiện có mà người sửa không được đụng tới (vd quản trị cấp cao) vẫn được giữ nguyên.
  const fixed = member.roles.filter((key) => !choices.some((role) => role.key === key));
  const [picked, setPicked] = React.useState<string[]>(member.roles.filter((key) => !fixed.includes(key)));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const save = async () => {
    const next = [...fixed, ...picked];
    if (!next.length) { setError('Chọn ít nhất một vai trò. Muốn bỏ hẳn quyền nhân viên, dùng nút "Gỡ quyền".'); return; }
    setSaving(true);
    setError('');
    try {
      await updateStaff(member.id, { roles: next });
      toast('Đã cập nhật vai trò của ' + member.name, 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };
  return (
    <Modal
      title={'Vai trò của ' + member.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="staff-roles-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : 'Lưu vai trò'}
          </button>
        </>
      }
    >
      <p className="tiny muted" style={{ marginTop: 0 }}>
        Một nhân viên có thể kiêm nhiều bộ phận — quyền là tổng hợp các vai trò được chọn. Đổi vai trò có hiệu lực từ lần tải trang kế tiếp của nhân viên.
      </p>
      <RolePicker roles={choices} value={picked} onChange={setPicked} idPrefix="er-" />
      {fixed.length ? (
        <p className="tiny muted">Giữ nguyên (bạn không có quyền thay đổi): {fixed.map((key) => (roles.find((r) => r.key === key) || { label: key }).label).join(', ')}</p>
      ) : null}
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

function AddStaffModal({ roles, onClose, onCreated }: {
  roles: StaffRole[];
  onClose: () => void;
  onCreated: (email: string, password?: string, promoted?: boolean) => void;
}) {
  const choices = assignable(roles).filter((role) => role.key !== 'super_admin');
  const [form, setForm] = React.useState({ email: '', name: '', phone: '' });
  const [picked, setPicked] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (!picked.length) throw new Error('Vui lòng chọn ít nhất một vai trò');
      const result = await createStaff({ ...form, roles: picked });
      onCreated(form.email.trim().toLowerCase(), result.password, result.promoted);
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Thêm tài khoản nhân viên"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="staff-save" disabled={saving} onClick={save}>
            {saving ? 'Đang tạo…' : 'Tạo tài khoản'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="st-email">Email đăng nhập</label>
        <input className="input" id="st-email" type="email" {...field('email')} />
      </div>
      <div className="field">
        <span className="label">Vai trò (chọn một hoặc nhiều)</span>
        <RolePicker roles={choices} value={picked} onChange={setPicked} idPrefix="st-role-" />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="st-name">Họ tên</label>
          <input className="input" id="st-name" {...field('name')} />
        </div>
        <div className="field">
          <label htmlFor="st-phone">Điện thoại</label>
          <input className="input" id="st-phone" {...field('phone')} />
        </div>
      </div>
      <p className="tiny muted">
        Hệ thống tự tạo mật khẩu ngẫu nhiên và hiển thị một lần sau khi tạo. Nếu email đã có tài khoản khách hàng,
        tài khoản đó được chuyển thành nhân viên và giữ nguyên mật khẩu cũ.
      </p>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function StaffModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [notice, setNotice] = React.useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = React.useState('');
  const [editing, setEditing] = React.useState<StaffMember | null>(null);
  const { data, error, loading, reload } = useLoad<StaffResponse>(() => fetchStaff(applied), [applied]);

  if (loading && !data) return <LoadingRow text="Đang tải danh sách nhân viên…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const editable = canWrite('nhan-vien');
  const me = getSession().user;
  const priv = myPrivilege();
  const active = data.staff.filter((member) => member.status === 'active').length;

  const run = async (member: StaffMember, task: () => Promise<void>) => {
    setBusy(member.id);
    try {
      await task();
      reload();
    } catch (taskError) {
      toast(errorMessage(taskError), 'err');
    } finally {
      setBusy('');
    }
  };

  const revokeSessions = async (member: StaffMember) => {
    if (!(await confirmDialog({
      title: 'Đăng xuất ' + member.email + ' khỏi mọi thiết bị?',
      message: 'Dùng khi nghi lộ mật khẩu hoặc mất máy. Nhân viên vẫn đăng nhập lại được bằng mật khẩu hiện tại.',
      confirmLabel: 'Đăng xuất mọi thiết bị',
      tone: 'danger',
    }))) return;
    run(member, async () => {
      const result = await revokeStaffSessions(member.id);
      toast('Đã thu hồi ' + result.revoked + ' phiên đăng nhập', 'ok');
    });
  };

  const toggleLock = async (member: StaffMember) => {
    const locking = member.status === 'active';
    if (
      locking &&
      !(await confirmDialog({
        title: 'Khoá tài khoản ' + member.email + '?',
        message: 'Nhân viên bị đăng xuất ngay và không đăng nhập được nữa. Lịch sử thao tác vẫn được giữ.',
        confirmLabel: 'Khoá tài khoản',
        tone: 'danger',
      }))
    ) return;
    run(member, async () => {
      await updateStaff(member.id, { status: locking ? 'locked' : 'active' });
      toast(locking ? 'Đã khoá ' + member.email : 'Đã mở khoá ' + member.email, 'ok');
    });
  };

  const resetPassword = async (member: StaffMember) => {
    if (!(await confirmDialog({ title: 'Tạo mật khẩu mới cho ' + member.email + '?', message: 'Mật khẩu cũ hết hiệu lực ngay.', confirmLabel: 'Tạo mật khẩu mới' }))) return;
    run(member, async () => {
      const result = await resetStaffPassword(member.id);
      setNotice({ email: member.email, password: result.password });
    });
  };

  const removeStaff = async (member: StaffMember) => {
    if (
      !(await confirmDialog({
        title: 'Gỡ quyền nhân viên của ' + member.email + '?',
        message: 'Tài khoản trở thành tài khoản khách hàng thường, không vào được trang quản trị.',
        confirmLabel: 'Gỡ quyền',
        tone: 'danger',
      }))
    ) return;
    run(member, async () => {
      await updateStaff(member.id, { roles: [] });
      toast('Đã gỡ quyền nhân viên của ' + member.email, 'ok');
    });
  };

  return (
    <>
      <ModuleHead title="Nhân viên" sub="Mỗi nhân viên một tài khoản riêng; quyền theo vai trò (cấu hình ở mục Vai trò & phân quyền).">
        <SearchBox id="adm-staff-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Tên / email / SĐT" />
        {editable ? (
          <button className="btn btn-sm" type="button" id="add-staff" onClick={() => setAdding(true)}>
            <Icon name="user-plus" size={14} /> Thêm nhân viên
          </button>
        ) : null}
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Đang hoạt động" value={active} tone="accent" icon="user-check" />
        <Kpi label="Đã khoá" value={data.staff.length - active} tone="dark" icon="user-x" />
        <Kpi label="Vai trò" value={data.roles.length} icon="badge-check" />
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="staff-table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th>Vai trò</th>
                <th>Trạng thái</th>
                <th>Đăng nhập gần nhất</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.staff.map((member) => {
                const self = !!me && me.id === member.id;
                const protectedRole = (member.roles.includes('super_admin') && !priv.isSuper) || (member.roles.includes('admin') && !priv.isAdmin);
                const lockedOut = !editable || self || protectedRole;
                return (
                  <tr key={member.id} data-staff={member.email}>
                    <td>
                      <div className="bold" style={{ fontSize: 12.5 }}>
                        {member.name} {self ? <span className="tiny muted">(bạn)</span> : null}
                      </div>
                      <div className="tiny muted">{member.email}{member.phone ? ' · ' + member.phone : ''}</div>
                    </td>
                    <td>
                      <div className="role-chips">
                        {(member.roleLabels.length ? member.roleLabels : [member.roleLabel]).map((label) => (
                          <Chip key={label} tone="grey">{label}</Chip>
                        ))}
                      </div>
                      {!lockedOut ? (
                        <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => setEditing(member)} style={{ marginTop: 4 }}>
                          Đổi vai trò
                        </button>
                      ) : null}
                    </td>
                    <td>
                      <Chip tone={member.status === 'active' ? 'green' : 'red'}>
                        {member.status === 'active' ? 'Hoạt động' : 'Đã khoá'}
                      </Chip>
                    </td>
                    <td className="tiny muted">
                      {member.lastLoginAt ? formatDate(member.lastLoginAt, true) : member.lastActiveAt ? formatDate(member.lastActiveAt, true) : '—'}
                      <div>{member.activeSessions ? member.activeSessions + ' phiên đang mở' : 'Không có phiên mở'}</div>
                    </td>
                    <td className="adm-nowrap">
                      {!lockedOut ? (
                        <>
                          <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => toggleLock(member)}>
                            {member.status === 'active' ? 'Khoá' : 'Mở khoá'}
                          </button>{' '}
                          <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => resetPassword(member)}>
                            Đặt lại mật khẩu
                          </button>{' '}
                          {member.activeSessions ? (
                            <>
                              <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => revokeSessions(member)}>
                                Đăng xuất mọi thiết bị
                              </button>{' '}
                            </>
                          ) : null}
                          <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => removeStaff(member)}>
                            Gỡ quyền
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {!data.staff.length ? <EmptyRow colSpan={5} text="Chưa có nhân viên nào." /> : null}
            </tbody>
          </table>
        </div>
      </section>

      {editing ? (
        <EditRolesModal
          member={editing}
          roles={data.roles}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      ) : null}

      {adding ? (
        <AddStaffModal
          roles={data.roles}
          onClose={() => setAdding(false)}
          onCreated={(email, password, promoted) => {
            setAdding(false);
            reload();
            if (password) setNotice({ email, password });
            else toast(promoted ? 'Đã chuyển ' + email + ' thành nhân viên (giữ mật khẩu cũ)' : 'Đã tạo tài khoản', 'ok');
          }}
        />
      ) : null}
      {notice ? <PasswordNotice email={notice.email} password={notice.password} onClose={() => setNotice(null)} /> : null}
    </>
  );
}
