// Phân hệ Hệ thống — Nhân viên & phân quyền: tài khoản riêng cho từng bộ phận, khoá / mở khoá,
// đặt lại mật khẩu, và bảng quyền của từng chức vụ. Quy tắc an toàn nằm ở server/routes/admin/staff.js.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createStaff, fetchStaff, resetStaffPassword, updateStaff } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { getSession } from '../../features/auth/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { canWrite, PERMISSION_LABELS } from '../../admin/perms.ts';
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

function AddStaffModal({ roles, onClose, onCreated }: {
  roles: StaffRole[];
  onClose: () => void;
  onCreated: (email: string, password?: string, promoted?: boolean) => void;
}) {
  const isAdmin = getSession().role === 'admin';
  const choices = roles.filter((role) => isAdmin || role.key !== 'admin');
  const [form, setForm] = React.useState({ email: '', name: '', phone: '', role: choices[0] ? choices[0].key : '' });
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
      const result = await createStaff(form);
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
      <div className="grid-2">
        <div className="field">
          <label htmlFor="st-email">Email đăng nhập</label>
          <input className="input" id="st-email" type="email" {...field('email')} />
        </div>
        <div className="field">
          <label htmlFor="st-role">Bộ phận / chức vụ</label>
          <select className="select" id="st-role" {...field('role')}>
            {choices.map((role) => (
              <option key={role.key} value={role.key}>{role.label}</option>
            ))}
          </select>
        </div>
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

function PermissionMatrix({ roles, modules }: { roles: StaffRole[]; modules: string[] }) {
  return (
    <section className="adm-panel" style={{ marginTop: 16 }}>
      <div className="adm-panel-head" style={{ padding: '12px 14px' }}>
        <b>Bảng quyền theo chức vụ</b>
        <div className="tiny muted">● Xem và thao tác · ○ Chỉ xem · trống = không thấy mục này</div>
      </div>
      <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
        <table className="tbl" id="perm-matrix">
          <thead>
            <tr>
              <th>Quyền</th>
              {roles.map((role) => (
                <th key={role.key} style={{ textAlign: 'center' }}>{role.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modules.map((key) => (
              <tr key={key}>
                <td>{PERMISSION_LABELS[key] || key}</td>
                {roles.map((role) => {
                  const perm = role.permissions[key];
                  return (
                    <td key={role.key} style={{ textAlign: 'center', color: perm === 'w' ? 'var(--green-600)' : 'var(--muted, #667069)' }}>
                      {perm === 'w' ? '●' : perm === 'r' ? '○' : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StaffModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [notice, setNotice] = React.useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = React.useState('');
  const { data, error, loading, reload } = useLoad<StaffResponse>(() => fetchStaff(applied), [applied]);

  if (loading && !data) return <LoadingRow text="Đang tải danh sách nhân viên…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const editable = canWrite('nhan-vien');
  const me = getSession().user;
  const iAmAdmin = getSession().role === 'admin';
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

  const changeRole = (member: StaffMember, role: string) =>
    run(member, async () => {
      await updateStaff(member.id, { role });
      toast('Đã đổi chức vụ của ' + member.name, 'ok');
    });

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
      await updateStaff(member.id, { role: 'customer' });
      toast('Đã gỡ quyền nhân viên của ' + member.email, 'ok');
    });
  };

  return (
    <>
      <ModuleHead title="Nhân viên & phân quyền" sub="Mỗi nhân viên một tài khoản riêng, quyền theo bộ phận / chức vụ.">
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
        <Kpi label="Chức vụ" value={data.roles.length} icon="badge-check" />
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="staff-table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th>Chức vụ</th>
                <th>Trạng thái</th>
                <th>Hoạt động gần nhất</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.staff.map((member) => {
                const self = !!me && me.id === member.id;
                const lockedOut = !editable || self || (member.role === 'admin' && !iAmAdmin);
                return (
                  <tr key={member.id} data-staff={member.email}>
                    <td>
                      <div className="bold" style={{ fontSize: 12.5 }}>
                        {member.name} {self ? <span className="tiny muted">(bạn)</span> : null}
                      </div>
                      <div className="tiny muted">{member.email}{member.phone ? ' · ' + member.phone : ''}</div>
                    </td>
                    <td>
                      {lockedOut ? (
                        member.roleLabel
                      ) : (
                        <select
                          className="select"
                          value={member.role}
                          disabled={busy === member.id}
                          onChange={(event: any) => changeRole(member, event.target.value)}
                          style={{ padding: '6px 8px', fontSize: 12.5, width: 'auto' }}
                          aria-label={'Chức vụ của ' + member.email}
                        >
                          {data.roles
                            .filter((role) => iAmAdmin || role.key !== 'admin')
                            .map((role) => (
                              <option key={role.key} value={role.key}>{role.label}</option>
                            ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <Chip tone={member.status === 'active' ? 'green' : 'red'}>
                        {member.status === 'active' ? 'Hoạt động' : 'Đã khoá'}
                      </Chip>
                    </td>
                    <td className="tiny muted">{member.lastActiveAt ? formatDate(member.lastActiveAt, true) : '—'}</td>
                    <td className="adm-nowrap">
                      {!lockedOut ? (
                        <>
                          <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => toggleLock(member)}>
                            {member.status === 'active' ? 'Khoá' : 'Mở khoá'}
                          </button>{' '}
                          <button className="btn btn-ghost btn-sm" type="button" disabled={busy === member.id} onClick={() => resetPassword(member)}>
                            Đặt lại mật khẩu
                          </button>{' '}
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

      <PermissionMatrix roles={data.roles} modules={data.modules} />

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
