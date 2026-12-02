create type public.task_status as enum ('To Do','In Progress','Blocked','For Review','Needs Revision','Completed');
create type public.task_priority as enum ('Urgent','High','Medium','Low');
create type public.team_role as enum ('admin','member');
create table public.workspaces (
 id uuid primary key default gen_random_uuid(), name text not null default 'SortedbyV',
 timezone text not null default 'Asia/Manila', logo_url text, accent text not null default '#F96D6F' check(accent ~ '^#[0-9a-fA-F]{6}$')
);
create table public.profiles (
 id uuid primary key references auth.users, display_name text not null, avatar_url text, compact boolean not null default false
);
create table public.workspace_members (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces,
 user_id uuid not null references public.profiles, role public.team_role not null default 'member',
 active boolean not null default true, unique(workspace_id,user_id)
);
create table public.clients (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces,
 name text not null check(length(trim(name))>0), color text not null default '#3A2C4F' check(color ~ '^#[0-9a-fA-F]{6}$'),
 archived boolean not null default false, unique(workspace_id,id), unique(workspace_id,name)
);
create table public.task_categories (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces,
 name text not null check(length(trim(name))>0), archived boolean not null default false, unique(workspace_id,id), unique(workspace_id,name)
);
create table public.tasks (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces,
 name text not null check(length(trim(name)) between 1 and 200),
 client_id uuid, category_id uuid, assigned_to uuid, created_by uuid not null default auth.uid() references public.profiles,
 status public.task_status not null default 'To Do', priority public.task_priority not null default 'Medium',
 due_date date, objective text not null default '', instructions text not null default '',
 expected_deliverable text not null default '', resources text not null default '', blockers text not null default '',
 output_link text check(output_link ~* '^https?://'), final_deliverable text not null default '',
 approval_required boolean not null default true, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), completed_at timestamptz, reviewed_at timestamptz,
 reviewed_by uuid references public.profiles,
 foreign key(workspace_id,client_id) references public.clients(workspace_id,id),
 foreign key(workspace_id,category_id) references public.task_categories(workspace_id,id),
 foreign key(workspace_id,assigned_to) references public.workspace_members(workspace_id,user_id)
);
create table public.task_checklist_items (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks on delete cascade,
 label text not null check(length(trim(label))>0), done boolean not null default false, position integer not null default 0
);
create table public.task_comments (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks on delete cascade,
 author_id uuid not null default auth.uid() references public.profiles, body text not null check(length(trim(body)) between 1 and 16000),
 kind text not null default 'comment' check(kind in ('comment','revision')),
 mentions uuid[] not null default '{}', created_at timestamptz not null default now(), edited_at timestamptz,
 unique(task_id,id)
);
create table public.task_attachments (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks on delete cascade,
 comment_id uuid, uploaded_by uuid not null default auth.uid() references public.profiles,
 path text not null unique, name text not null, mime text not null, bytes integer not null check(bytes between 1 and 20971520),
 created_at timestamptz not null default now(),
 foreign key(task_id,comment_id) references public.task_comments(task_id,id) on delete cascade
);
create table public.task_activity (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks on delete cascade,
 actor_id uuid references public.profiles, action text not null, created_at timestamptz not null default now()
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles,
 task_id uuid not null references public.tasks on delete cascade, message text not null,
 read boolean not null default false, created_at timestamptz not null default now()
);
create table public.workspace_invitations (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces,
 email text not null, role public.team_role not null default 'member', created_at timestamptz not null default now(),
 unique(workspace_id,email)
);
create index tasks_workspace_sort on public.tasks(workspace_id,priority,due_date);
create index tasks_workspace_assignee on public.tasks(workspace_id,assigned_to);
create index tasks_workspace_status on public.tasks(workspace_id,status);
create index tasks_workspace_due on public.tasks(workspace_id,due_date);
create index checklist_task on public.task_checklist_items(task_id,position);
create index comments_task on public.task_comments(task_id,created_at);
create index attachments_task on public.task_attachments(task_id);
create index activity_task on public.task_activity(task_id,created_at);
create index notifications_user on public.notifications(user_id,created_at desc);

create function public.workspace_role(w uuid) returns public.team_role language sql stable security definer set search_path='' as $$
 select role from public.workspace_members where workspace_id=w and user_id=auth.uid() and active;
$$;
create function public.task_access(t uuid, write_access boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.tasks where id=t and public.workspace_role(workspace_id) is not null
 and (not write_access or public.workspace_role(workspace_id)='admin' or assigned_to=auth.uid() and status<>'Completed'));
$$;
create function public.shared_profile(p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.workspace_members where user_id=p and public.workspace_role(workspace_id) is not null);
$$;
do $$
declare t text;
begin
 foreach t in array array['workspaces','profiles','workspace_members','clients','task_categories','tasks','task_checklist_items','task_comments','task_attachments','task_activity','notifications','workspace_invitations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create policy workspace_read on public.workspaces for select to authenticated using(public.workspace_role(id) is not null);
create policy workspace_edit on public.workspaces for update to authenticated using(public.workspace_role(id)='admin') with check(public.workspace_role(id)='admin');
grant update(name,timezone,logo_url,accent) on public.workspaces to authenticated;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or public.shared_profile(id));
create policy profile_edit on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
grant update(display_name,avatar_url,compact) on public.profiles to authenticated;
create policy member_read on public.workspace_members for select to authenticated using(public.workspace_role(workspace_id) is not null);
create policy invite_read on public.workspace_invitations for select to authenticated using(public.workspace_role(workspace_id)='admin');

do $$
declare t text;
begin
 foreach t in array array['clients','task_categories'] loop
  execute format('create policy lookup_read on public.%I for select to authenticated using(public.workspace_role(workspace_id) is not null)',t);
  execute format('create policy lookup_edit on public.%I for all to authenticated using(public.workspace_role(workspace_id)=''admin'') with check(public.workspace_role(workspace_id)=''admin'')',t);
  execute format('grant insert on public.%I to authenticated',t);
 end loop;
end $$;
grant update(name,color,archived) on public.clients to authenticated;
grant update(name,archived) on public.task_categories to authenticated;

create policy task_read on public.tasks for select to authenticated using(public.workspace_role(workspace_id) is not null);
create policy task_create on public.tasks for insert to authenticated with check(created_by=auth.uid() and (public.workspace_role(workspace_id)='admin' or public.workspace_role(workspace_id)='member' and assigned_to=auth.uid()));
create policy task_edit on public.tasks for update to authenticated using(public.task_access(id,true)) with check(public.workspace_role(workspace_id) is not null);
create policy task_delete on public.tasks for delete to authenticated using(public.workspace_role(workspace_id)='admin');
grant insert(workspace_id,name,client_id,category_id,assigned_to,status,priority,due_date,objective,instructions,expected_deliverable,resources,blockers,output_link,final_deliverable,approval_required) on public.tasks to authenticated;
grant update(name,client_id,category_id,assigned_to,status,priority,due_date,objective,instructions,expected_deliverable,resources,blockers,output_link,final_deliverable,approval_required) on public.tasks to authenticated;
grant delete on public.tasks to authenticated;

create policy checklist_read on public.task_checklist_items for select to authenticated using(public.task_access(task_id));
create policy checklist_write on public.task_checklist_items for all to authenticated using(public.task_access(task_id,true)) with check(public.task_access(task_id,true));
grant insert(task_id,label,done,position), update(label,done,position), delete on public.task_checklist_items to authenticated;
create policy comment_read on public.task_comments for select to authenticated using(public.task_access(task_id));
create policy comment_create on public.task_comments for insert to authenticated with check(public.task_access(task_id) and author_id=auth.uid() and kind='comment');
create policy comment_edit on public.task_comments for update to authenticated using(public.task_access(task_id) and author_id=auth.uid() and kind='comment');
create policy comment_delete on public.task_comments for delete to authenticated using(public.task_access(task_id) and author_id=auth.uid() and kind='comment');
grant insert(task_id,body,mentions), update(body,mentions), delete on public.task_comments to authenticated;
create policy attachment_read on public.task_attachments for select to authenticated using(public.task_access(task_id));
create policy attachment_create on public.task_attachments for insert to authenticated with check(
 uploaded_by=auth.uid() and split_part(path,'/',1)=task_id::text and split_part(path,'/',2)=auth.uid()::text
 and (comment_id is null and public.task_access(task_id,true) or exists(select 1 from public.task_comments c where c.id=comment_id and c.task_id=task_attachments.task_id and c.author_id=auth.uid()))
 and exists(select 1 from storage.objects o where o.bucket_id='task-files' and o.name=path)
);
grant insert(task_id,comment_id,path,name,mime,bytes) on public.task_attachments to authenticated;
create policy activity_read on public.task_activity for select to authenticated using(public.task_access(task_id));
create policy notification_read on public.notifications for select to authenticated using(user_id=auth.uid() and public.task_access(task_id));
create policy notification_update on public.notifications for update to authenticated using(user_id=auth.uid() and public.task_access(task_id));
grant update(read) on public.notifications to authenticated;

create function public.validate_workspace_timezone() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then raise exception 'Invalid workspace timezone'; end if;
 return new;
end $$;
create trigger workspace_timezone before insert or update of timezone on public.workspaces for each row execute function public.validate_workspace_timezone();

create function public.guard_task() returns trigger language plpgsql security definer set search_path='' as $$
declare admin boolean := coalesce(public.workspace_role(new.workspace_id)='admin',false);
begin
 if new.assigned_to is not null and (tg_op='INSERT' or new.assigned_to is distinct from old.assigned_to)
 and not exists(select 1 from public.workspace_members where workspace_id=new.workspace_id and user_id=new.assigned_to and active) then
  raise exception 'Select an active team member';
 end if;
 if tg_op='INSERT' then
  if new.status in ('Completed','Needs Revision') then raise exception 'Choose an initial workflow status'; end if;
  if auth.uid() is not null and not admin and not new.approval_required then raise exception 'An admin must change the approval requirement'; end if;
  return new;
 end if;
 if not admin and auth.uid() is not null and (new.assigned_to is distinct from old.assigned_to or new.approval_required is distinct from old.approval_required) then
  raise exception 'Only an admin can reassign tasks or change approval requirements';
 end if;
 if new.status is distinct from old.status then
  if new.status='Needs Revision' and (not admin or old.status<>'For Review' or current_setting('sortedbyv.revision_task',true) is distinct from new.id::text) then
   raise exception 'Use Request Revision and include feedback';
  end if;
  if new.status='Completed' then
   if (old.approval_required or new.approval_required) and (not admin or old.status<>'For Review') then
    raise exception 'An admin must approve this task from For Review';
   end if;
   new.completed_at=now();
   if old.approval_required or new.approval_required then new.reviewed_at=now(); new.reviewed_by=auth.uid(); end if;
  elsif old.status='Completed' then
   if not admin then raise exception 'Only an admin can reopen tasks'; end if;
   new.completed_at=null; new.reviewed_at=null; new.reviewed_by=null;
  end if;
 end if;
 new.updated_at=now();
 return new;
end $$;
create trigger guard_task before insert or update on public.tasks for each row execute function public.guard_task();

create function public.request_revision(t uuid, feedback text) returns void language plpgsql security definer set search_path='' as $$
declare task public.tasks;
begin
 select * into task from public.tasks where id=t for update;
 if not found or public.workspace_role(task.workspace_id) is distinct from 'admin' or task.status<>'For Review' then raise exception 'Review access required'; end if;
 if length(trim(coalesce(feedback,'')))=0 then raise exception 'Enter revision feedback'; end if;
 insert into public.task_comments(task_id,body,kind) values(t,feedback,'revision');
 perform set_config('sortedbyv.revision_task',t::text,true);
 update public.tasks set status='Needs Revision' where id=t;
end $$;
revoke execute on function public.request_revision(uuid,text) from public;
grant execute on function public.request_revision(uuid,text) to authenticated;

create function public.log_task() returns trigger language plpgsql security definer set search_path='' as $$
declare event text;
begin
 if tg_op='INSERT' then
  insert into public.task_checklist_items(task_id,label,position)
  select new.id,label,ord from unnest(array['Followed task instructions','Checked accuracy and quality','Added final deliverable link','Updated task status']) with ordinality as items(label,ord);
  insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),'Created task');
 end if;
 if tg_op='INSERT' or new.assigned_to is distinct from old.assigned_to then
  if tg_op='UPDATE' then insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),'Changed assignee'); end if;
  if new.assigned_to is not null and new.assigned_to is distinct from auth.uid() then
   insert into public.notifications(user_id,task_id,message) values(new.assigned_to,new.id,'Assigned you a task');
  end if;
 end if;
 if tg_op='INSERT' and new.status='For Review' then
  insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),'Submitted for review');
  insert into public.notifications(user_id,task_id,message)
  select user_id,new.id,'Submitted for review' from public.workspace_members where workspace_id=new.workspace_id and active and role='admin' and user_id is distinct from auth.uid();
 end if;
 if tg_op='UPDATE' then
  if new.output_link is distinct from old.output_link and new.output_link is not null then
   insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),'Updated deliverable link');
  end if;
  if new.priority<>old.priority then insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),'Priority changed to '||new.priority); end if;
  if new.due_date is distinct from old.due_date then insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),'Due date changed to '||coalesce(new.due_date::text,'no deadline')); end if;
  if new.status<>old.status then
   event := case when old.status='Completed' then 'Reopened task' when new.status='For Review' then 'Submitted for review' when new.status='Needs Revision' then 'Requested revision' when new.reviewed_at is not null and new.status='Completed' then 'Approved task' else 'Moved to '||new.status end;
   insert into public.task_activity(task_id,actor_id,action) values(new.id,auth.uid(),event);
   if new.status='For Review' then
    insert into public.notifications(user_id,task_id,message)
    select user_id,new.id,event from public.workspace_members where workspace_id=new.workspace_id and active and role='admin' and user_id is distinct from auth.uid();
   elsif new.status in ('Needs Revision','Completed') and new.assigned_to is not null and new.assigned_to is distinct from auth.uid() then
    insert into public.notifications(user_id,task_id,message) values(new.assigned_to,new.id,event);
   end if;
  end if;
 end if;
 return new;
end $$;
create trigger log_task after insert or update on public.tasks for each row execute function public.log_task();

create function public.notify_mentions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(user_id,task_id,message)
 select m.user_id,new.task_id,'Mentioned you in a comment' from public.tasks t join public.workspace_members m on m.workspace_id=t.workspace_id
 where t.id=new.task_id and m.active and m.user_id=any(new.mentions) and m.user_id<>new.author_id
 and (tg_op='INSERT' or not m.user_id=any(old.mentions));
 return new;
end $$;
create function public.stamp_comment() returns trigger language plpgsql set search_path='' as $$
begin new.edited_at=now(); return new; end $$;
create trigger stamp_comment before update on public.task_comments for each row execute function public.stamp_comment();
create trigger notify_mentions after insert or update on public.task_comments for each row execute function public.notify_mentions();

create function public.make_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,display_name) values(new.id,coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),split_part(new.email,'@',1),'Teammate'));
 return new;
end $$;
create trigger make_profile after insert on auth.users for each row execute function public.make_profile();
insert into public.profiles(id,display_name)
select id,coalesce(split_part(email,'@',1),'Teammate') from auth.users on conflict do nothing;

create function public.accept_workspace_invites() returns void language plpgsql security definer set search_path='' as $$
declare address text;
begin
 select lower(email) into address from auth.users where id=auth.uid() and email_confirmed_at is not null;
 with accepted as (delete from public.workspace_invitations where email=address returning workspace_id,role)
 insert into public.workspace_members(workspace_id,user_id,role) select workspace_id,auth.uid(),role from accepted
 on conflict(workspace_id,user_id) do nothing;
end $$;
revoke execute on function public.accept_workspace_invites() from public;
grant execute on function public.accept_workspace_invites() to authenticated;

create function public.update_member(w uuid, u uuid, new_role public.team_role, enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.workspaces where id=w for update;
 if public.workspace_role(w) is distinct from 'admin' then raise exception 'Admin access required'; end if;
 if u=auth.uid() then raise exception 'Ask another administrator to change your membership'; end if;
 update public.workspace_members set role=new_role,active=enabled where workspace_id=w and user_id=u;
end $$;
revoke execute on function public.update_member(uuid,uuid,public.team_role,boolean) from public;
grant execute on function public.update_member(uuid,uuid,public.team_role,boolean) to authenticated;
grant select,insert,update,delete on public.workspace_invitations to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values(
 'task-files','task-files',false,20971520,array[
 'image/png','image/jpeg','image/webp','image/gif','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv',
 'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/zip','application/x-zip-compressed']);
create function public.storage_task(path text) returns uuid language sql immutable set search_path='' as $$
 select case when split_part(path,'/',1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then split_part(path,'/',1)::uuid end;
$$;
create policy task_files_select on storage.objects for select to authenticated using(bucket_id='task-files' and public.task_access(public.storage_task(name))
 and (split_part(name,'/',2)=auth.uid()::text or exists(select 1 from public.task_attachments a where a.path=storage.objects.name)));
create policy task_files_insert on storage.objects for insert to authenticated with check(bucket_id='task-files' and public.task_access(public.storage_task(name)) and split_part(name,'/',2)=auth.uid()::text);
create policy task_files_cleanup on storage.objects for delete to authenticated using(bucket_id='task-files' and public.task_access(public.storage_task(name)) and split_part(name,'/',2)=auth.uid()::text and not exists(select 1 from public.task_attachments where path=storage.objects.name));
alter publication supabase_realtime add table public.tasks, public.task_checklist_items, public.task_comments, public.task_attachments, public.task_activity, public.notifications, public.clients, public.task_categories, public.workspace_members, public.workspaces, public.profiles;

create function public.seed_workspace_lookups() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.clients(workspace_id,name,color)
 select new.id,* from (values ('Wildbrush Collective','#346553'),('Acquisition Assist','#4B5F91'),('Botanie Soap','#94601F'),('redC Advocacy','#992F52'),('SortedbyV','#654785'),('Others','#555C68')) x(name,color);
 insert into public.task_categories(workspace_id,name)
 select new.id,unnest(array['Social Media','Lead Generation','Email Marketing','Graphic Design','Video Editing','Research','Administration','CRM','Website','Others']);
 return new;
end $$;
create trigger seed_workspace_lookups after insert on public.workspaces for each row execute function public.seed_workspace_lookups();

create function public.swap_checklist(first_id uuid, second_id uuid) returns void language plpgsql set search_path='' as $$
declare first_row public.task_checklist_items; second_row public.task_checklist_items;
begin
 perform 1 from public.task_checklist_items where id in(first_id,second_id) order by id for update;
 select * into first_row from public.task_checklist_items where id=first_id;
 select * into second_row from public.task_checklist_items where id=second_id;
 if first_row.task_id is null or second_row.task_id is distinct from first_row.task_id or not public.task_access(first_row.task_id,true) then
  raise exception 'Checklist edit access required';
 end if;
 update public.task_checklist_items set position=case when id=first_id then second_row.position else first_row.position end where id in(first_id,second_id);
end $$;
revoke execute on function public.swap_checklist(uuid,uuid) from public;
grant execute on function public.swap_checklist(uuid,uuid) to authenticated;
