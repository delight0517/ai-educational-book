create table public.aieb_passages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  body text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create table public.aieb_card_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  passage_id uuid not null,
  deck text not null check (char_length(deck) between 1 and 100),
  cards jsonb not null check (jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) between 1 and 100),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  foreign key (passage_id, user_id) references public.aieb_passages(id, user_id) on delete cascade
);
alter table public.aieb_passages enable row level security;
alter table public.aieb_card_proposals enable row level security;
create policy own_passages on public.aieb_passages for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_proposals on public.aieb_card_proposals for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.aieb_passages, public.aieb_card_proposals from anon;
grant select, insert, update, delete on public.aieb_passages, public.aieb_card_proposals to authenticated;
create index on public.aieb_passages(user_id, created_at desc);
create index on public.aieb_card_proposals(user_id, status, created_at desc);
