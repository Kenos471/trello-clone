"use server";

import Groq from "groq-sdk";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

type Operation =
  | { type: "create_card"; list_title: string; title: string; description?: string }
  | { type: "move_card"; card_title: string; to_list_title: string }
  | { type: "delete_card"; card_title: string }
  | { type: "create_list"; title: string };

export async function processAICommand(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const boardId = formData.get("boardId") as string;
  const prompt = formData.get("prompt") as string;
  if (!prompt?.trim()) return;

  const { data: lists } = await supabase
    .from("lists")
    .select("id, title, position")
    .eq("board_id", boardId)
    .order("position");

  const { data: cards } = await supabase
    .from("cards")
    .select("id, list_id, title, position")
    .in("list_id", (lists ?? []).map((l) => l.id))
    .order("position");

  const boardContext = (lists ?? []).map((list) => ({
    title: list.title,
    cards: (cards ?? []).filter((c) => c.list_id === list.id).map((c) => c.title),
  }));

  const completion = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [
      {
        role: "system",
        content: `You manage a kanban board. Here is the current board state:
${JSON.stringify(boardContext, null, 2)}

The user will describe tasks, updates, or changes in natural language. Interpret what they mean and return JSON operations. Respond with JSON only, no markdown.

Schema:
{"operations": [
  {"type": "create_card", "list_title": "existing or new list", "title": "card title", "description": "optional details"},
  {"type": "move_card", "card_title": "matches existing card", "to_list_title": "destination list"},
  {"type": "delete_card", "card_title": "matches existing card"},
  {"type": "create_list", "title": "new list name"}
]}

Rules:
- Card titles should be short and concise — just the main action/task (e.g. "Attend meeting", "Study for exam", "Buy groceries").
- ALL specific details (dates, times, locations, people, things to bring, notes) go in the description field. For example: title "Attend exam" with description "Thursday 3pm, Room 201. Bring calculator."
- The description field is required whenever the user provides any details beyond the task name.
- Match card titles loosely (the user won't type exact titles).
- If a user says they finished/completed something, move it to "Done" (create the list if it doesn't exist).
- If a user says to remove/cancel something, delete it.
- Place new tasks in the most logical existing list, or "To Do" by default.
- You can return multiple operations in one response.
- Always return at least one operation if the user's message implies any board change.`,
      },
      { role: "user", content: prompt.trim() },
    ],
    response_format: { type: "json_object" },
    temperature: 0.3,
  });

  const result = JSON.parse(
    completion.choices[0]?.message?.content ?? '{"operations":[]}'
  );

  const ops: Operation[] = result.operations ?? [];
  if (!ops.length) return;

  const listMap = new Map((lists ?? []).map((l) => [l.title.toLowerCase(), l]));
  const cardMap = new Map((cards ?? []).map((c) => [c.title.toLowerCase(), c]));

  function findList(title: string) {
    const exact = listMap.get(title.toLowerCase());
    if (exact) return exact;
    for (const [key, list] of listMap) {
      if (key.includes(title.toLowerCase()) || title.toLowerCase().includes(key)) return list;
    }
    return null;
  }

  function findCard(title: string) {
    const exact = cardMap.get(title.toLowerCase());
    if (exact) return exact;
    for (const [key, card] of cardMap) {
      if (key.includes(title.toLowerCase()) || title.toLowerCase().includes(key)) return card;
    }
    return null;
  }

  async function ensureList(title: string) {
    const existing = findList(title);
    if (existing) return existing;

    const lastPos = (lists ?? []).reduce((max, l) => Math.max(max, l.position), 0);
    const { data } = await supabase
      .from("lists")
      .insert({ board_id: boardId, title, position: lastPos + 1024 })
      .select()
      .single();
    if (data) listMap.set(title.toLowerCase(), data);
    return data;
  }

  for (const op of ops) {
    switch (op.type) {
      case "create_list": {
        await ensureList(op.title);
        break;
      }
      case "create_card": {
        const list = await ensureList(op.list_title);
        if (!list) break;

        const { data: lastCard } = await supabase
          .from("cards")
          .select("position")
          .eq("list_id", list.id)
          .order("position", { ascending: false })
          .limit(1)
          .single();

        await supabase.from("cards").insert({
          list_id: list.id,
          title: op.title,
          description: op.description ?? "",
          position: (lastCard?.position ?? 0) + 1024,
        });
        break;
      }
      case "move_card": {
        const card = findCard(op.card_title);
        if (!card) break;
        const destList = await ensureList(op.to_list_title);
        if (!destList) break;

        const { data: lastCard } = await supabase
          .from("cards")
          .select("position")
          .eq("list_id", destList.id)
          .order("position", { ascending: false })
          .limit(1)
          .single();

        await supabase
          .from("cards")
          .update({ list_id: destList.id, position: (lastCard?.position ?? 0) + 1024 })
          .eq("id", card.id);
        break;
      }
      case "delete_card": {
        const card = findCard(op.card_title);
        if (!card) break;
        await supabase.from("cards").delete().eq("id", card.id);
        break;
      }
    }
  }

  revalidatePath(`/board/${boardId}`);
}
