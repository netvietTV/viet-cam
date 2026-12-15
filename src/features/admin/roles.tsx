// Phân hệ Hệ thống — Vai trò & phân quyền. Vai trò và bộ quyền lưu trong database (bảng roles,
// role_permissions); server/routes/admin/roles.js kiểm tra mọi thay đổi. Giao diện chỉ hiện nút
// sửa cho tài khoản quản trị — server vẫn chặn nếu người khác gọi API trực tiếp.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createRole, deleteRole, fetchRoles, updateRole } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { getSession } from '../../features/auth/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { PERMISSION_LABELS } from '../../admin/perms.ts';
import { Chip, Modal, ModuleHead, confirmDialog } from './ui.tsx';
import type { RoleDef, RolesResponse } from '../../types/admin.ts';

type Level = '' | 'r' | 'w';

function canManageRoles(): boolean {
  const session = getSession();
  const roles = (session.user && session.user.roles) || [session.role || ''];
  return roles.includes('super_admin') || roles.includes('admin');
}

function RoleEditor({ role, modules, onClose, onSaved }: {
  role: RoleDef | null;
  modules: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = React.useState(role ? role.label : '');
  const [description, setDescription] = React.useState(role ? role.description : '');
  const [perms, setPerms] = React.useState<Record<string, 'r' | 'w'>>(role ? { ...role.permissions } : {});
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const locked = !!role && role.permissionsLocked;

  const setLevel = (key: string, level: Level) =>
    setPerms((current) => {
      const next = { ...current };
      if (level) next[key] = level;
      else delete next[key];
      return next;
    });

  const setAll = (level: Level) => {
    const next: Record<string, 'r' | 'w'> = {};
    if (level) for (const key of modules) next[key] = level;
    setPerms(next);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (role) {
        await updateRole(role.key, locked ? { label, description } : { label, description, permissions: perms });
        toast('Đã lưu vai trò ' + label, 'ok');
      } else {
        await createRole({ label, description, permissions: perms });
        toast('Đã tạo vai trò ' + label, 'ok');
      }
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={role ? 'Sửa vai trò: ' + role.label : 'Tạo vai trò mới'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="role-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : role ? 'Lưu thay đổi' : 'Tạo vai trò'}
          </button>
        </>
      }
    >
      <div className="grid-2">
        <div className="field">
          <label htmlFor="role-label">Tên vai trò</label>
          <input className="input" id="role-label" value={label} maxLength={60} onChange={(e: any) => setLabel(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="role-desc">Mô tả ngắn</label>
          <input className="input" id="role-desc" value={description} maxLength={200} onChange={(e: any) => setDescription(e.target.value)} />
        </div>
      </div>
      {role && role.kind === 'customer' ? (
        <p className="tiny muted">Vai trò phía khách hàng không vào được khu quản trị nên không có bảng quyền.</p>
      ) : (
        <>
          <div className="role-perm-head">
            <b>Quyền theo phân hệ</b>
            {!locked ? (
              <span className="tiny">
                Đặt nhanh:{' '}
                <button className="link-btn" type="button" onClick={() => setAll('')}>Không có</button> ·{' '}
                <button className="link-btn" type="button" onClick={() => setAll('r')}>Chỉ xem tất cả</button> ·{' '}
                <button className="link-btn" type="button" onClick={() => setAll('w')}>Toàn quyền</button>
              </span>
            ) : (
              <span className="tiny muted">Bộ quyền của vai trò này được khoá để không ai tự mất quyền quản lý hệ thống.</span>
            )}
          </div>
          <div className="role-perm-list" id="role-perm-list">
            {modules.map((key) => {
              const level: Level = perms[key] || '';
              return (
                <div className="role-perm-row" key={key}>
                  <span>{PERMISSION_LABELS[key] || key}</span>
                  <div className="seg" role="radiogroup" aria-label={'Quyền ' + (PERMISSION_LABELS[key] || key)}>
                    {([['', 'Không'], ['r', 'Xem'], ['w', 'Sửa']] as Array<[Level, string]>).map(([value, text]) => (
                      <button
                        key={value || 'none'}
                        type="button"
                        role="radio"
                        aria-checked={level === value}
                        className={'seg-btn' + (level === value ? ' on' : '')}
                        disabled={locked}
                        data-perm={key + ':' + (value || 'none')}
                        onClick={() => setLevel(key, value)}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

function RoleCard({ role, modules, editable, onEdit, onDelete }: {
  role: RoleDef;
  modules: string[];
  editable: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const writes = modules.filter((key) => role.permissions[key] === 'w').length;
  const reads = modules.filter((key) => role.permissions[key] === 'r').length;
  return (
    <article className="role-card" data-role={role.key}>
      <header>
        <div>
          <h3>{role.label}</h3>
          {role.description ? <p className="tiny muted">{role.description}</p> : null}
        </div>
        <Chip tone={role.members ? 'green' : 'grey'}>{role.members} tài khoản</Chip>
      </header>
      {role.kind === 'staff' ? (
        <p className="tiny">
          {role.key === 'super_admin' ? 'Toàn quyền mọi phân hệ' : writes + ' phân hệ được sửa · ' + reads + ' phân hệ chỉ xem'}
        </p>
      ) : (
        <p className="tiny muted">Vai trò khách hàng — không vào khu quản trị.</p>
      )}
      <footer>
        {!role.isSystem ? <span className="tiny muted">Vai trò tự tạo</span> : <span className="tiny muted">Vai trò hệ thống</span>}
        {editable && role.key !== 'super_admin' ? (
          <span>
            <button className="btn btn-ghost btn-sm" type="button" onClick={onEdit}>Sửa</button>
            {!role.isSystem ? (
              <button className="btn btn-ghost btn-sm" type="button" onClick={onDelete} disabled={role.members > 0} title={role.members ? 'Gỡ vai trò khỏi các tài khoản trước khi xoá' : ''}>
                Xoá
              </button>
            ) : null}
          </span>
        ) : null}
      </footer>
    </article>
  );
}

function Matrix({ roles, modules }: { roles: RoleDef[]; modules: string[] }) {
  return (
    <section className="adm-panel" style={{ marginTop: 16 }}>
      <div className="adm-panel-head" style={{ padding: '12px 14px' }}>
        <b>Bảng quyền tổng hợp</b>
        <div className="tiny muted">● Xem và thao tác · ○ Chỉ xem · trống = không thấy mục này</div>
      </div>
      <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
        <table className="tbl tbl-keep" id="perm-matrix">
          <thead>
            <tr>
              <th>Phân hệ</th>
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

export function RolesModule() {
  const { data, error, loading, reload } = useLoad<RolesResponse>(() => fetchRoles(), []);
  const [editing, setEditing] = React.useState<RoleDef | 'new' | null>(null);

  if (loading && !data) return <LoadingRow text="Đang tải vai trò…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const editable = canManageRoles();
  const staffRoles = data.roles.filter((role) => role.kind === 'staff');
  const customerRoles = data.roles.filter((role) => role.kind === 'customer');

  const remove = async (role: RoleDef) => {
    if (!(await confirmDialog({ title: 'Xoá vai trò ' + role.label + '?', message: 'Thao tác này không hoàn tác được.', confirmLabel: 'Xoá vai trò', tone: 'danger' }))) return;
    try {
      await deleteRole(role.key);
      toast('Đã xoá vai trò ' + role.label, 'ok');
      reload();
    } catch (deleteError) {
      toast(errorMessage(deleteError), 'err');
    }
  };

  return (
    <>
      <ModuleHead title="Vai trò & phân quyền" sub="Quyền được kiểm tra ở máy chủ cho từng thao tác — ẩn menu chỉ để giao diện gọn hơn.">
        {editable ? (
          <button className="btn btn-sm" type="button" id="add-role" onClick={() => setEditing('new')}>
            <Icon name="plus" size={14} /> Tạo vai trò
          </button>
        ) : null}
      </ModuleHead>

      <h2 className="adm-subhead">Vai trò nhân viên</h2>
      <div className="role-grid">
        {staffRoles.map((role) => (
          <RoleCard key={role.key} role={role} modules={data.modules} editable={editable} onEdit={() => setEditing(role)} onDelete={() => remove(role)} />
        ))}
      </div>

      <h2 className="adm-subhead">Vai trò khách hàng</h2>
      <p className="tiny muted" style={{ marginTop: -4 }}>
        Khách mua sỉ, Đại lý, Nhà phân phối chỉ được cấp sau khi hồ sơ được duyệt — không tự động khi đăng ký.
      </p>
      <div className="role-grid">
        {customerRoles.map((role) => (
          <RoleCard key={role.key} role={role} modules={data.modules} editable={editable} onEdit={() => setEditing(role)} onDelete={() => remove(role)} />
        ))}
      </div>

      <Matrix roles={staffRoles} modules={data.modules} />

      {editing ? (
        <RoleEditor
          role={editing === 'new' ? null : editing}
          modules={data.modules}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      ) : null}
    </>
  );
}
