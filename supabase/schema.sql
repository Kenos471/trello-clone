-- Trello-clone database schema
-- Run this in the Supabase SQL Editor (Dashboard → SQL Editor → New Query)

-- Boards
create table boards (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade not null,
  title text not null,
  created_at timestamptz default now() not null
);

alter table boards enable row level security;

create policy "Users can view their own boards"
  on boards for select
  using (auth.uid() = owner_id);

create policy "Users can create boards"
  on boards for insert
  with check (auth.uid() = owner_id);

create policy "Users can update their own boards"
  on boards for update
  using (auth.uid() = owner_id);

create policy "Users can delete their own boards"
  on boards for delete
  using (auth.uid() = owner_id);

-- Lists
create table lists (
  id uuid default gen_random_uuid() primary key,
  board_id uuid references boards(id) on delete cascade not null,
  title text not null,
  position float8 not null default 0
);

alter table lists enable row level security;

create policy "Users can view lists on their boards"
  on lists for select
  using (
    exists (
      select 1 from boards where boards.id = lists.board_id and boards.owner_id = auth.uid()
    )
  );

create policy "Users can create lists on their boards"
  on lists for insert
  with check (
    exists (
      select 1 from boards where boards.id = lists.board_id and boards.owner_id = auth.uid()
    )
  );

create policy "Users can update lists on their boards"
  on lists for update
  using (
    exists (
      select 1 from boards where boards.id = lists.board_id and boards.owner_id = auth.uid()
    )
  );

create policy "Users can delete lists on their boards"
  on lists for delete
  using (
    exists (
      select 1 from boards where boards.id = lists.board_id and boards.owner_id = auth.uid()
    )
  );

-- Cards
create table cards (
  id uuid default gen_random_uuid() primary key,
  list_id uuid references lists(id) on delete cascade not null,
  title text not null,
  description text default '',
  position float8 not null default 0,
  created_at timestamptz default now() not null
);

alter table cards enable row level security;

create policy "Users can view cards on their boards"
  on cards for select
  using (
    exists (
      select 1 from lists
        join boards on boards.id = lists.board_id
      where lists.id = cards.list_id and boards.owner_id = auth.uid()
    )
  );

create policy "Users can create cards on their boards"
  on cards for insert
  with check (
    exists (
      select 1 from lists
        join boards on boards.id = lists.board_id
      where lists.id = cards.list_id and boards.owner_id = auth.uid()
    )
  );

create policy "Users can update cards on their boards"
  on cards for update
  using (
    exists (
      select 1 from lists
        join boards on boards.id = lists.board_id
      where lists.id = cards.list_id and boards.owner_id = auth.uid()
    )
  );

create policy "Users can delete cards on their boards"
  on cards for delete
  using (
    exists (
      select 1 from lists
        join boards on boards.id = lists.board_id
      where lists.id = cards.list_id and boards.owner_id = auth.uid()
    )
  );
