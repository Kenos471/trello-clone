import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BoardView, { type List } from "./board-view";

export default async function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: board } = await supabase
    .from("boards")
    .select("id, title")
    .eq("id", id)
    .single();

  if (!board) redirect("/");

  const { data: lists } = await supabase
    .from("lists")
    .select("id, title, position")
    .eq("board_id", id)
    .order("position");

  const { data: cards } = await supabase
    .from("cards")
    .select("id, list_id, title, description, position")
    .in("list_id", (lists ?? []).map((l) => l.id))
    .order("position");

  const listsWithCards: List[] = (lists ?? []).map((list) => ({
    ...list,
    cards: (cards ?? []).filter((c) => c.list_id === list.id),
  }));

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="flex items-center gap-4 border-b border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <a
          href="/"
          className="text-sm text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          &larr; Boards
        </a>
        <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
          {board.title}
        </h1>
      </header>
      <BoardView boardId={id} initialLists={listsWithCards} />
    </div>
  );
}
