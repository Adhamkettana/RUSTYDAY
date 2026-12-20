-- Reference schema for review only. PostgreSQL 15+ syntax, isolated schema.
-- Assumes Supabase auth.users and auth.uid(). No grants, RPCs, storage policies,
-- publication configuration, client credentials or deployment steps included.
-- Route writes through validated operations. Server tables are owner-readable only.
-- Keep raw device observations, binaries, biometrics and CLI secrets outside this schema.
begin;
create schema planner;
create function planner.increment_version() returns trigger language plpgsql as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

create table planner.profiles (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  zone text not null, languages jsonb not null default '{}', settings jsonb not null default '{}',
  unique nulls not distinct (owner_id)
);
alter table planner.profiles enable row level security;
create policy owned on planner.profiles for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.profiles
  for each row execute function planner.increment_version();

create table planner.devices (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  label text not null, platform text not null, last_seen timestamptz, revoked_at timestamptz, capabilities jsonb not null default '{}'
);
alter table planner.devices enable row level security;
create policy owned on planner.devices for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.devices
  for each row execute function planner.increment_version();

create table planner.switches (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  device_id uuid,
  foreign key(owner_id,device_id) references planner.devices(owner_id,id),
  flag_key text not null, enabled boolean not null,
  unique nulls not distinct (owner_id, flag_key, device_id)
);
alter table planner.switches enable row level security;
create policy owned on planner.switches for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.switches
  for each row execute function planner.increment_version();

create table planner.access_rules (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  device_id uuid,
  foreign key(owner_id,device_id) references planner.devices(owner_id,id),
  subject text not null, action_key text not null, mode text not null check(mode in ('deny','ask','allow')), expires_at timestamptz,
  unique nulls not distinct (owner_id, subject, action_key, device_id)
);
alter table planner.access_rules enable row level security;
create policy owned on planner.access_rules for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.access_rules
  for each row execute function planner.increment_version();

create table planner.data_rules (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  category text not null, location text not null check(location in ('local','cloud','temporary','selected')), retention_days integer check(retention_days >= 0), permitted_providers text[] not null default '{}',
  unique nulls not distinct (owner_id, category)
);
alter table planner.data_rules enable row level security;
create policy owned on planner.data_rules for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.data_rules
  for each row execute function planner.increment_version();

create table planner.module_records (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  module_key text not null, kind text not null, occurred_at timestamptz, payload_version integer not null default 1, fields jsonb not null default '{}'
);
alter table planner.module_records enable row level security;
create policy owned on planner.module_records for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.module_records
  for each row execute function planner.increment_version();

create table planner.goals (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  title text not null, target_at timestamptz, zone text, priority integer, unit text, daily_minimum jsonb, forecast jsonb, status text not null default 'draft'
);
alter table planner.goals enable row level security;
create policy owned on planner.goals for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.goals
  for each row execute function planner.increment_version();

create table planner.criteria (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  goal_id uuid not null,
  foreign key(owner_id,goal_id) references planner.goals(owner_id,id),
  title text not null, unit text not null, target numeric not null check(target>0), actual numeric not null default 0 check(actual>=0), required boolean not null default true
);
alter table planner.criteria enable row level security;
create policy owned on planner.criteria for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.criteria
  for each row execute function planner.increment_version();

create table planner.dependencies (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  goal_id uuid not null,
  foreign key(owner_id,goal_id) references planner.goals(owner_id,id),
  prerequisite_id uuid not null,
  foreign key(owner_id,prerequisite_id) references planner.goals(owner_id,id),
  unlock_fraction numeric not null default 1 check(unlock_fraction between 0 and 1), check(goal_id <> prerequisite_id),
  unique nulls not distinct (owner_id, goal_id, prerequisite_id)
);
alter table planner.dependencies enable row level security;
create policy owned on planner.dependencies for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.dependencies
  for each row execute function planner.increment_version();

create table planner.tasks (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  parent_id uuid,
  foreign key(owner_id,parent_id) references planner.tasks(owner_id,id),
  title text not null, module_key text not null, due_at timestamptz, estimate_min integer check(estimate_min>0), status text not null default 'open', recurrence jsonb, finished_at timestamptz
);
alter table planner.tasks enable row level security;
create policy owned on planner.tasks for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.tasks
  for each row execute function planner.increment_version();

create table planner.task_credits (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  task_id uuid not null,
  foreign key(owner_id,task_id) references planner.tasks(owner_id,id),
  criterion_id uuid not null,
  foreign key(owner_id,criterion_id) references planner.criteria(owner_id,id),
  units numeric not null check(units>=0),
  unique nulls not distinct (owner_id, task_id, criterion_id)
);
alter table planner.task_credits enable row level security;
create policy owned on planner.task_credits for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.task_credits
  for each row execute function planner.increment_version();

create table planner.days (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  wake_at timestamptz not null, prep_min integer not null default 60 check(prep_min>=0), end_at timestamptz, zone text not null, status text not null, check(end_at is null or end_at>wake_at)
);
alter table planner.days enable row level security;
create policy owned on planner.days for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.days
  for each row execute function planner.increment_version();

create table planner.intervals (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  day_id uuid not null,
  foreign key(owner_id,day_id) references planner.days(owner_id,id),
  task_id uuid,
  foreign key(owner_id,task_id) references planner.tasks(owner_id,id),
  kind text not null, start_at timestamptz not null, end_at timestamptz, confidence numeric check(confidence between 0 and 1), corrected boolean not null default false, check(end_at is null or end_at>start_at)
);
alter table planner.intervals enable row level security;
create policy owned on planner.intervals for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.intervals
  for each row execute function planner.increment_version();

create table planner.commitments (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  title text not null, start_at timestamptz not null, end_at timestamptz not null, zone text not null, buffers jsonb, recurrence jsonb, check(end_at>start_at)
);
alter table planner.commitments enable row level security;
create policy owned on planner.commitments for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.commitments
  for each row execute function planner.increment_version();

create table planner.plans (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  day_id uuid not null,
  foreign key(owner_id,day_id) references planner.days(owner_id,id),
  previous_id uuid,
  foreign key(owner_id,previous_id) references planner.plans(owner_id,id),
  status text not null check(status in ('draft','active','superseded','rejected')), reason text not null, operation_id uuid not null, created_at timestamptz not null default now(),
  unique nulls not distinct (owner_id, operation_id)
);
alter table planner.plans enable row level security;
create policy owned on planner.plans for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.plans
  for each row execute function planner.increment_version();

create table planner.blocks (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  plan_id uuid not null,
  foreign key(owner_id,plan_id) references planner.plans(owner_id,id),
  task_id uuid,
  foreign key(owner_id,task_id) references planner.tasks(owner_id,id),
  event_id uuid,
  foreign key(owner_id,event_id) references planner.commitments(owner_id,id),
  kind text not null, start_at timestamptz not null, end_at timestamptz not null, locked boolean not null default false, check(end_at>start_at)
);
alter table planner.blocks enable row level security;
create policy owned on planner.blocks for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.blocks
  for each row execute function planner.increment_version();

create table planner.topics (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  goal_id uuid,
  foreign key(owner_id,goal_id) references planner.goals(owner_id,id),
  label text not null, mastery numeric check(mastery between 0 and 1), next_review timestamptz
);
alter table planner.topics enable row level security;
create policy owned on planner.topics for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.topics
  for each row execute function planner.increment_version();

create table planner.reviews (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  topic_id uuid not null,
  foreign key(owner_id,topic_id) references planner.topics(owner_id,id),
  observed_at timestamptz not null, rating numeric, evidence_type text not null
);
alter table planner.reviews enable row level security;
create policy owned on planner.reviews for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.reviews
  for each row execute function planner.increment_version();

create table planner.resources (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  safe_label text not null, kind text not null, storage_ref text, selected_for_sync boolean not null default false, check(storage_ref is null or selected_for_sync)
);
alter table planner.resources enable row level security;
create policy owned on planner.resources for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.resources
  for each row execute function planner.increment_version();

create table planner.resource_links (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  resource_id uuid not null,
  foreign key(owner_id,resource_id) references planner.resources(owner_id,id),
  task_id uuid not null,
  foreign key(owner_id,task_id) references planner.tasks(owner_id,id),
  purpose text,
  unique nulls not distinct (owner_id, resource_id, task_id)
);
alter table planner.resource_links enable row level security;
create policy owned on planner.resource_links for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.resource_links
  for each row execute function planner.increment_version();

create table planner.messages (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  thread_id uuid not null, speaker text not null, body text not null, created_at timestamptz not null default now(), expires_at timestamptz
);
alter table planner.messages enable row level security;
create policy owned on planner.messages for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.messages
  for each row execute function planner.increment_version();

create table planner.memories (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  kind text not null, summary text not null, provenance jsonb not null, confidence numeric check(confidence between 0 and 1), pinned boolean not null default false, review_at timestamptz, expires_at timestamptz, allowed_providers text[] not null default '{}'
);
alter table planner.memories enable row level security;
create policy owned on planner.memories for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.memories
  for each row execute function planner.increment_version();

create table planner.requests (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  origin_id uuid not null,
  foreign key(owner_id,origin_id) references planner.devices(owner_id,id),
  worker_id uuid,
  foreign key(owner_id,worker_id) references planner.devices(owner_id,id),
  plan_id uuid,
  foreign key(owner_id,plan_id) references planner.plans(owner_id,id),
  operation_id uuid not null, intent jsonb not null, base_version bigint, status text not null default 'queued', expires_at timestamptz not null, lease_until timestamptz, result_summary text,
  unique nulls not distinct (owner_id, operation_id)
);
alter table planner.requests enable row level security;
create policy owned on planner.requests for select using (owner_id = (select auth.uid()));
create trigger bump before update on planner.requests
  for each row execute function planner.increment_version();

create table planner.action_history (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  device_id uuid,
  foreign key(owner_id,device_id) references planner.devices(owner_id,id),
  request_id uuid,
  foreign key(owner_id,request_id) references planner.requests(owner_id,id),
  action_key text not null, decision text not null, outcome text, recorded_at timestamptz not null default now()
);
alter table planner.action_history enable row level security;
create policy owned on planner.action_history for select using (owner_id = (select auth.uid()));
create trigger bump before update on planner.action_history
  for each row execute function planner.increment_version();

create table planner.notifications (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  destination_id uuid,
  foreign key(owner_id,destination_id) references planner.devices(owner_id,id),
  task_id uuid,
  foreign key(owner_id,task_id) references planner.tasks(owner_id,id),
  occurrence_key text not null, due_at timestamptz not null, priority integer, state text not null, acknowledged_at timestamptz,
  unique nulls not distinct (owner_id, occurrence_key)
);
alter table planner.notifications enable row level security;
create policy owned on planner.notifications for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger bump before update on planner.notifications
  for each row execute function planner.increment_version();

create table planner.operations (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id),
  device_id uuid not null,
  foreign key(owner_id,device_id) references planner.devices(owner_id,id),
  operation_id uuid not null, kind text not null, base_version bigint, applied_at timestamptz not null default now(), result_ref uuid,
  unique nulls not distinct (owner_id, operation_id)
);
alter table planner.operations enable row level security;
create policy owned on planner.operations for select using (owner_id = (select auth.uid()));
create trigger bump before update on planner.operations
  for each row execute function planner.increment_version();

create unique index one_active_plan on planner.plans(owner_id,day_id) where status='active';
create index task_queue on planner.tasks(owner_id,status,due_at);
create index work_queue on planner.requests(owner_id,status,expires_at);
create index plan_timeline on planner.blocks(owner_id,plan_id,start_at);
create index review_queue on planner.topics(owner_id,next_review);
commit;
