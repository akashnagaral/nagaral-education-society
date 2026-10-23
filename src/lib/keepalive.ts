import { getSupabaseAdmin } from "@/lib/supabase";

const SOURCE = "keepalive";

/** One insert and an immediate delete. Nothing is left in the table. */
export async function pingSupabase(): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured" };

  await supabase.from("admission_leads").delete().eq("source", SOURCE);

  const { data, error } = await supabase
    .from("admission_leads")
    .insert({
      phone: "0000000000",
      note: "",
      source: SOURCE,
      status: "new",
    })
    .select("id")
    .single();

  if (error || !data?.id) {
    return { ok: false, error: error?.message || "Insert failed" };
  }

  const { error: deleteError } = await supabase
    .from("admission_leads")
    .delete()
    .eq("id", data.id);

  await supabase.from("admission_leads").delete().eq("source", SOURCE);

  if (deleteError) return { ok: false, error: deleteError.message };
  return { ok: true };
}
