p = r'e:\BOLETAS\src\app\actions.ts'
s = open(p, encoding='utf-8').read()

old_delete = """export async function deleteUserAction(userId: string) {
  await requireAdmin();
  const admin = createAdminClient();

  // Eliminar perfil primero
  await admin.from("profiles").delete().eq("id", userId);

  // Eliminar usuario de auth
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}"""

new_delete = """export async function deleteUserAction(userId: string) {
  await requireAdmin();
  const admin = createAdminClient();

  // Desvincular ordenes del usuario antes de eliminar
  await admin.from("orders").update({ user_id: null }).eq("user_id", userId);

  // Eliminar perfil primero
  const { error: profileError } = await admin.from("profiles").delete().eq("id", userId);
  if (profileError) {
    return { success: false, error: "Error al eliminar perfil: " + profileError.message };
  }

  // Eliminar usuario de auth
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}"""

assert old_delete in s, 'delete not found'
s = s.replace(old_delete, new_delete, 1)

open(p, 'w', encoding='utf-8').write(s)
print('done')
