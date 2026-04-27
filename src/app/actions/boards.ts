"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createBoard(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const title = formData.get("title") as string;
  if (!title?.trim()) return;

  const { data, error } = await supabase
    .from("boards")
    .insert({ title: title.trim(), owner_id: user.id })
    .select()
    .single();

  if (error) throw new Error(error.message);

  revalidatePath("/");
  redirect(`/board/${data.id}`);
}

export async function deleteBoard(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const boardId = formData.get("boardId") as string;

  await supabase.from("boards").delete().eq("id", boardId);

  revalidatePath("/");
}
