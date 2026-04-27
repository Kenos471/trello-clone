"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createList(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const boardId = formData.get("boardId") as string;
  const title = formData.get("title") as string;
  if (!title?.trim()) return;

  const { data: lastList } = await supabase
    .from("lists")
    .select("position")
    .eq("board_id", boardId)
    .order("position", { ascending: false })
    .limit(1)
    .single();

  const position = (lastList?.position ?? 0) + 1024;

  await supabase.from("lists").insert({
    board_id: boardId,
    title: title.trim(),
    position,
  });

  revalidatePath(`/board/${boardId}`);
}

export async function deleteList(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const listId = formData.get("listId") as string;
  const boardId = formData.get("boardId") as string;

  await supabase.from("lists").delete().eq("id", listId);

  revalidatePath(`/board/${boardId}`);
}

export async function updateListPositions(
  updates: { id: string; position: number }[]
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await Promise.all(
    updates.map(({ id, position }) =>
      supabase.from("lists").update({ position }).eq("id", id)
    )
  );
}
