-- Large File Transfer: private storage + transfer metadata.
create table if not exists public.transfers (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'uploading' check (status in ('uploading', 'ready', 'expired')),
  total_files integer not null default 0,
  total_bytes bigint not null default 0
);

create table if not exists public.transfer_files (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.transfers(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  relative_path text not null,
  size_bytes bigint not null default 0,
  content_type text not null default 'application/octet-stream',
  created_at timestamptz not null default now()
);

create index if not exists transfers_expiry_idx on public.transfers(expires_at);
create index if not exists transfer_files_transfer_id_idx on public.transfer_files(transfer_id);

alter table public.transfers enable row level security;
alter table public.transfer_files enable row level security;
revoke all on public.transfers from anon, authenticated;
revoke all on public.transfer_files from anon, authenticated;
grant all on public.transfers to service_role;
grant all on public.transfer_files to service_role;

insert into storage.buckets (id, name, public)
values ('transfers', 'transfers', false)
on conflict (id) do update set public = false;
