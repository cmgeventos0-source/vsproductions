"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  getUsersAction,
  updateUserRoleAction,
  createUserAction,
  deleteUserAction,
  updateUserProfileAction,
  resetUserPasswordAction,
} from "../../actions";

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: string;
  created_at: string;
  tenant_id?: string | null;
};

type TenantRow = {
  id: string;
  name: string;
  slug: string;
};

export default function AdminUsuariosPage() {
  const router = useRouter();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [resetPassUser, setResetPassUser] = useState<UserRow | null>(null);

  // Create form
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("customer");
  const [newTenant, setNewTenant] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit form
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editTenant, setEditTenant] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset password
  const [newPass, setNewPass] = useState("");
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    loadUsers();
    loadTenants();
  }, []);

  async function loadUsers() {
    setLoading(true);
    const res = await getUsersAction();
    if (res.success) setUsers(res.users);
    setLoading(false);
  }

  async function loadTenants() {
    const { getAdminTenantsListAction } = await import("../../actions-admin-panel");
    const res = await getAdminTenantsListAction();
    if (res.success && res.tenants) setTenants(res.tenants);
  }

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  async function changeRole(userId: string, newRole: string) {
    const res = await updateUserRoleAction(userId, newRole);
    if (res.success) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
      showToast("Rol actualizado");
    } else {
      showToast("Error: " + res.error);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    const res = await createUserAction({
      email: newEmail,
      password: newPassword,
      name: newName,
      role: newRole,
      tenant_id: newTenant || null,
    });
    if (res.success) {
      showToast("Usuario creado exitosamente");
      setShowCreate(false);
      setNewEmail("");
      setNewPassword("");
      setNewName("");
      setNewRole("customer");
      setNewTenant("");
      loadUsers();
    } else {
      showToast("Error: " + res.error);
    }
    setCreating(false);
  }

  async function handleDelete(userId: string, email: string) {
    if (!confirm(`¿Eliminar permanentemente a ${email}?`)) return;
    const res = await deleteUserAction(userId);
    if (res.success) {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      showToast("Usuario eliminado");
    } else {
      showToast("Error: " + res.error);
    }
  }

  function openEdit(user: UserRow) {
    setEditingUser(user);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditRole(user.role);
    setEditTenant(user.tenant_id || "");
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    const res = await updateUserProfileAction(editingUser.id, {
      name: editName,
      email: editEmail,
      role: editRole,
      tenant_id: editTenant || null,
    });
    if (res.success) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editingUser.id
            ? { ...u, name: editName, email: editEmail, role: editRole, tenant_id: editTenant || null }
            : u
        )
      );
      showToast("Usuario actualizado");
      setEditingUser(null);
    } else {
      showToast("Error: " + res.error);
    }
    setSaving(false);
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetPassUser) return;
    setResetting(true);
    const res = await resetUserPasswordAction(resetPassUser.id, newPass);
    if (res.success) {
      showToast("Contraseña actualizada");
      setResetPassUser(null);
      setNewPass("");
    } else {
      showToast("Error: " + res.error);
    }
    setResetting(false);
  }

  const filtered = users.filter(
    (u) =>
      u.email?.toLowerCase().includes(search.toLowerCase()) ||
      u.name?.toLowerCase().includes(search.toLowerCase())
  );

  const roleColor = (role: string) => {
    switch (role) {
      case "admin":
        return "bg-purple-500/20 text-purple-300";
      case "organizer":
        return "bg-amber-500/20 text-amber-300";
      case "super_admin":
        return "bg-red-500/20 text-red-300";
      default:
        return "bg-surface-2 text-muted";
    }
  };

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center gap-4 mb-8">
          <button onClick={() => router.push("/admin")} className="btn-outline text-xs">
            ← Volver
          </button>
          <h1 className="text-2xl font-black">Gestión de Usuarios</h1>
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="ml-auto btn-primary text-xs"
          >
            {showCreate ? "Cerrar" : "+ Nuevo Usuario"}
          </button>
        </div>

        {/* Formulario de creación */}
        {showCreate && (
          <div className="card p-6 mb-6 space-y-4">
            <h2 className="text-lg font-bold">Crear Nuevo Usuario</h2>
            <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                className="input text-sm"
                placeholder="Nombre completo"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
              <input
                className="input text-sm"
                type="email"
                placeholder="Email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
              />
              <input
                className="input text-sm"
                type="password"
                placeholder="Contraseña (mín. 6 caracteres)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
              />
              <select
                className="input text-sm"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
              >
                <option value="customer">customer</option>
                <option value="organizer">organizer</option>
                <option value="admin">admin</option>
                <option value="super_admin">super_admin</option>
              </select>
              <select
                className="input text-sm"
                value={newTenant}
                onChange={(e) => setNewTenant(e.target.value)}
              >
                <option value="">Sin tenant (super admin)</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={creating}
                className="btn-primary text-sm col-span-1 sm:col-span-2"
              >
                {creating ? "Creando..." : "Crear Usuario"}
              </button>
            </form>
          </div>
        )}

        {/* Búsqueda */}
        <div className="card p-6 space-y-4">
          <input
            className="input"
            placeholder="Buscar por email o nombre..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {loading ? (
            <p className="text-center text-muted py-8">Cargando...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-muted uppercase">
                  <tr>
                    <th className="p-3">Email</th>
                    <th className="p-3">Nombre</th>
                    <th className="p-3">Rol</th>
                    <th className="p-3">Tenant</th>
                    <th className="p-3">Registro</th>
                    <th className="p-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((u) => (
                    <tr key={u.id} className="hover:bg-surface-2/50">
                      <td className="p-3 font-mono text-white">{u.email}</td>
                      <td className="p-3 text-muted">{u.name || "—"}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${roleColor(u.role)}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="p-3 text-muted text-[10px]">
                        {tenants.find((t) => t.id === u.tenant_id)?.slug || "—"}
                      </td>
                      <td className="p-3 text-muted">
                        {new Date(u.created_at).toLocaleDateString("es-CO")}
                      </td>
                      <td className="p-3 text-right space-x-2">
                        <button
                          onClick={() => openEdit(u)}
                          className="btn-outline text-[10px] !px-2 !py-1"
                        >
                          ✏️ Editar
                        </button>
                        <button
                          onClick={() => setResetPassUser(u)}
                          className="btn-outline text-[10px] !px-2 !py-1"
                        >
                          🔑 Password
                        </button>
                        <button
                          onClick={() => handleDelete(u.id, u.email)}
                          className="btn-outline text-[10px] !px-2 !py-1 text-red-400 border-red-500/30 hover:bg-red-500/10"
                        >
                          🗑️ Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal de edición */}
        {editingUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="card p-6 w-full max-w-md space-y-4">
              <h2 className="text-lg font-bold">Editar Usuario: {editingUser.email}</h2>
              <form onSubmit={handleEdit} className="space-y-3">
                <input
                  className="input text-sm"
                  placeholder="Nombre"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
                <input
                  className="input text-sm"
                  type="email"
                  placeholder="Email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
                <select
                  className="input text-sm"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                >
                  <option value="customer">customer</option>
                  <option value="organizer">organizer</option>
                  <option value="admin">admin</option>
                  <option value="super_admin">super_admin</option>
                </select>
                <select
                  className="input text-sm"
                  value={editTenant}
                  onChange={(e) => setEditTenant(e.target.value)}
                >
                  <option value="">Sin tenant (super admin)</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.slug})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button type="submit" disabled={saving} className="btn-primary text-sm flex-1">
                    {saving ? "Guardando..." : "Guardar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="btn-outline text-sm flex-1"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal de reset password */}
        {resetPassUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="card p-6 w-full max-w-md space-y-4">
              <h2 className="text-lg font-bold">Resetear Contraseña: {resetPassUser.email}</h2>
              <form onSubmit={handleResetPassword} className="space-y-3">
                <input
                  className="input text-sm"
                  type="password"
                  placeholder="Nueva contraseña (mín. 6 caracteres)"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  required
                  minLength={6}
                />
                <div className="flex gap-2">
                  <button type="submit" disabled={resetting} className="btn-primary text-sm flex-1">
                    {resetting ? "Actualizando..." : "Actualizar Contraseña"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetPassUser(null);
                      setNewPass("");
                    }}
                    className="btn-outline text-sm flex-1"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl bg-surface border border-white/10 px-6 py-3 text-sm font-semibold shadow-2xl text-white animate-pulse">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
