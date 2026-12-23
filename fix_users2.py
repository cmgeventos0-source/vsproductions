p = r'e:\BOLETAS\src\app\actions.ts'
s = open(p, encoding='utf-8').read()

old_update = """  const admin = createAdminClient();

  const updates: any = {};
  if (data.name !== undefined) updates.full_name = data.name;
  if (data.role !== undefined) updates.role = data.role;
  if (data.tenant_id !== undefined) updates.tenant_id = data.tenant_id;

  if (Object.keys(updates).length > 0) {
    const { error } = await admin.from("profiles").update(updates).eq("id", userId);
    if (error) return { success: false, error: error.message };
  }"""

new_update = """  const admin = createAdminClient();

  // Verificar si existe el perfil, si no, crearlo
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  const updates: any = {};
  if (data.name !== undefined) updates.full_name = data.name;
  if (data.role !== undefined) updates.role = data.role;
  if (data.tenant_id !== undefined) updates.tenant_id = data.tenant_id;

  if (existingProfile) {
    if (Object.keys(updates).length > 0) {
      const { error } = await admin.from("profiles").update(updates).eq("id", userId);
      if (error) return { success: false, error: error.message };
    }
  } else {
    // Crear perfil si no existe
    const { error: insertError } = await admin.from("profiles").insert({
      id: userId,
      full_name: data.name ?? "",
      role: data.role ?? "customer",
      tenant_id: data.tenant_id ?? null,
    });
    if (insertError) return { success: false, error: insertError.message };
  }"""

assert old_update in s, 'update block not found'
s = s.replace(old_update, new_update, 1)

open(p, 'w', encoding='utf-8').write(s)
print('done')
