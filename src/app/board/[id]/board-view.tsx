"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createList } from "@/app/actions/lists";
import { updateCardPositions, deleteCardById } from "@/app/actions/cards";
import { updateListPositions } from "@/app/actions/lists";
import { processAICommand } from "@/app/actions/ai-cards";

export type Card = {
  id: string;
  list_id: string;
  title: string;
  description?: string;
  position: number;
};

export type List = {
  id: string;
  title: string;
  position: number;
  cards: Card[];
};

function SortableCard({ card }: { card: Card }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, data: { type: "card", card } });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="cursor-grab rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-sm active:cursor-grabbing dark:border-zinc-700 dark:bg-zinc-800"
    >
      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">{card.title}</p>
      {card.description && (
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{card.description}</p>
      )}
    </div>
  );
}

function CardOverlay({ card }: { card: Card }) {
  return (
    <div className="rounded-lg border border-blue-300 bg-white px-3 py-2 shadow-lg dark:border-blue-600 dark:bg-zinc-800">
      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">{card.title}</p>
      {card.description && (
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{card.description}</p>
      )}
    </div>
  );
}

function TrashZone({ active }: { active: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: "trash" });

  if (!active) return null;

  return (
    <div
      ref={setNodeRef}
      className={`mx-6 mb-4 flex h-20 items-center justify-center rounded-xl border-2 border-dashed transition-colors ${
        isOver
          ? "border-red-500 bg-red-500/10"
          : "border-zinc-400 bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800/50"
      }`}
    >
      <span className="text-3xl">{isOver ? "💥" : "🗑️"}</span>
    </div>
  );
}

function SortableList({
  list,
  boardId,
}: {
  list: List;
  boardId: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: list.id, data: { type: "list", list } });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex h-fit max-h-[calc(100vh-8rem)] w-72 shrink-0 flex-col rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900"
    >
      <div
        {...attributes}
        {...listeners}
        className="flex cursor-grab items-center justify-between px-3 py-2 active:cursor-grabbing"
      >
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          {list.title}
        </h3>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-2">
        <SortableContext
          items={list.cards.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          {list.cards.map((card) => (
            <SortableCard key={card.id} card={card} />
          ))}
        </SortableContext>
      </div>

    </div>
  );
}

export default function BoardView({
  boardId,
  initialLists,
}: {
  boardId: string;
  initialLists: List[];
}) {
  const [lists, setLists] = useState<List[]>(initialLists);
  useEffect(() => { setLists(initialLists); }, [initialLists]);
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeList, setActiveList] = useState<List | null>(null);
  const listFormRef = useRef<HTMLFormElement>(null);
  const aiFormRef = useRef<HTMLFormElement>(null);
  const [aiPending, startAITransition] = useTransition();
  const [, startTransition] = useTransition();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  function handleDragStart(event: DragStartEvent) {
    const { active } = event;
    const data = active.data.current;
    if (data?.type === "card") {
      setActiveCard(data.card);
    } else if (data?.type === "list") {
      setActiveList(data.list);
    }
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || over.id === "trash") return;

    const activeData = active.data.current;
    const overData = over.data.current;

    if (activeData?.type !== "card") return;

    const activeCardId = active.id as string;
    const activeListId = activeData.card.list_id;

    let overListId: string;
    if (overData?.type === "card") {
      overListId = overData.card.list_id;
    } else if (overData?.type === "list") {
      overListId = over.id as string;
    } else {
      return;
    }

    if (activeListId === overListId) return;

    setLists((prev) => {
      const sourceList = prev.find((l) => l.id === activeListId);
      const destList = prev.find((l) => l.id === overListId);
      if (!sourceList || !destList) return prev;

      const card = sourceList.cards.find((c) => c.id === activeCardId);
      if (!card) return prev;

      return prev.map((list) => {
        if (list.id === activeListId) {
          return {
            ...list,
            cards: list.cards.filter((c) => c.id !== activeCardId),
          };
        }
        if (list.id === overListId) {
          const updatedCard = { ...card, list_id: overListId };
          if (overData?.type === "card") {
            const overIndex = list.cards.findIndex(
              (c) => c.id === (over.id as string)
            );
            const newCards = [...list.cards];
            newCards.splice(overIndex, 0, updatedCard);
            return { ...list, cards: newCards };
          }
          return { ...list, cards: [...list.cards, updatedCard] };
        }
        return list;
      });
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveCard(null);
    setActiveList(null);

    if (!over) return;

    const activeData = active.data.current;

    if (over.id === "trash" && activeData?.type === "card") {
      const cardId = active.id as string;
      setLists((prev) =>
        prev.map((l) => ({
          ...l,
          cards: l.cards.filter((c) => c.id !== cardId),
        }))
      );
      deleteCardById(cardId, boardId);
      return;
    }

    if (activeData?.type === "list") {
      if (active.id !== over.id) {
        setLists((prev) => {
          const oldIndex = prev.findIndex((l) => l.id === active.id);
          const newIndex = prev.findIndex((l) => l.id === over.id);
          const newLists = arrayMove(prev, oldIndex, newIndex);
          const updates = newLists.map((l, i) => ({
            id: l.id,
            position: (i + 1) * 1024,
          }));
          updateListPositions(updates);
          return newLists;
        });
      }
      return;
    }

    if (activeData?.type === "card") {
      setLists((prev) => {
        const activeCardId = active.id as string;
        const overData = over.data.current;

        let targetListId: string;
        if (overData?.type === "card") {
          targetListId = overData.card.list_id;
        } else if (overData?.type === "list") {
          targetListId = over.id as string;
        } else {
          return prev;
        }

        const targetList = prev.find((l) => l.id === targetListId);
        if (!targetList) return prev;

        if (overData?.type === "card" && active.id !== over.id) {
          const oldIndex = targetList.cards.findIndex(
            (c) => c.id === activeCardId
          );
          const newIndex = targetList.cards.findIndex(
            (c) => c.id === (over.id as string)
          );
          if (oldIndex !== -1 && newIndex !== -1) {
            const newCards = arrayMove(targetList.cards, oldIndex, newIndex);
            const newLists = prev.map((l) =>
              l.id === targetListId ? { ...l, cards: newCards } : l
            );
            const updates = newCards.map((c, i) => ({
              id: c.id,
              list_id: targetListId,
              position: (i + 1) * 1024,
            }));
            updateCardPositions(updates);
            return newLists;
          }
        }

        const updates = targetList.cards.map((c, i) => ({
          id: c.id,
          list_id: targetListId,
          position: (i + 1) * 1024,
        }));
        updateCardPositions(updates);
        return prev;
      });
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <form
        ref={aiFormRef}
        action={(formData) => {
          startAITransition(async () => {
            await processAICommand(formData);
            aiFormRef.current?.reset();
          });
        }}
        className="mx-6 mt-4 flex gap-3"
      >
        <input type="hidden" name="boardId" value={boardId} />
        <input
          name="prompt"
          placeholder='Tell me what to do... e.g. "Add a task to study for the math exam on Thursday" or "I finished setting up Supabase"'
          disabled={aiPending}
          className="flex-1 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm shadow-sm placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50 dark:placeholder:text-zinc-500"
        />
        <button
          type="submit"
          disabled={aiPending}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {aiPending ? "Thinking..." : "Go"}
        </button>
      </form>

      <div className="flex flex-1 gap-4 overflow-x-auto p-6">
        <SortableContext
          items={lists.map((l) => l.id)}
          strategy={horizontalListSortingStrategy}
        >
          {lists.map((list) => (
            <SortableList key={list.id} list={list} boardId={boardId} />
          ))}
        </SortableContext>

        <form
          ref={listFormRef}
          action={(formData) => {
            startTransition(async () => {
              await createList(formData);
              listFormRef.current?.reset();
            });
          }}
          className="flex h-fit w-72 shrink-0 flex-col rounded-xl border-2 border-dashed border-zinc-300 p-3 dark:border-zinc-700"
        >
          <input type="hidden" name="boardId" value={boardId} />
          <input
            name="title"
            placeholder="+ Add list"
            className="w-full rounded bg-transparent px-1 py-1 text-sm text-zinc-600 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-300 dark:placeholder:text-zinc-500"
          />
        </form>
      </div>

      <TrashZone active={activeCard !== null} />

      <DragOverlay>
        {activeCard ? <CardOverlay card={activeCard} /> : null}
      </DragOverlay>
    </DndContext>
  );
}
