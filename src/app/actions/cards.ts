"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createCard(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const listId = formData.get("listId") as string;
  const boardId = formData.get("boardId") as string;
  const title = formData.get("title") as string;
  if (!title?.trim()) return;

  const { data: lastCard } = await supabase
    .from("cards")
    .select("position")
    .eq("list_id", listId)
    .order("position", { ascending: false })
    .limit(1)
    .single();

  const position = (lastCard?.position ?? 0) + 1024;

  await supabase.from("cards").insert({
    list_id: listId,
    title: title.trim(),
    position,
  });

  revalidatePath(`/board/${boardId}`);
}

export async function deleteCard(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const cardId = formData.get("cardId") as string;
  const boardId = formData.get("boardId") as string;

  await supabase.from("cards").delete().eq("id", cardId);

  revalidatePath(`/board/${boardId}`);
}

export async function deleteCardById(cardId: string, boardId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("cards").delete().eq("id", cardId);
  revalidatePath(`/board/${boardId}`);
}

export async function moveCard(
  cardId: string,
  newListId: string,
  newPosition: number
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("cards")
    .update({ list_id: newListId, position: newPosition })
    .eq("id", cardId);
}

export async function updateCardPositions(
  updates: { id: string; list_id: string; position: number }[]
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await Promise.all(
    updates.map(({ id, list_id, position }) =>
      supabase.from("cards").update({ list_id, position }).eq("id", id)
    )
  );
}
