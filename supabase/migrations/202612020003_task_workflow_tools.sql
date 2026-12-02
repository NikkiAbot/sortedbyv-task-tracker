begin;

alter table public.tasks add column submitted_at timestamptz;
update public.tasks t set submitted_at = (
 select max(a.created_at) from public.task_activity a
 where a.task_id=t.id and a.action='Submitted for review'
) where t.status='For Review';

create function public.stamp_review_submission() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.status='For Review' then new.submitted_at=now(); end if;
 elsif new.status is distinct from old.status then
  new.submitted_at=case when new.status='For Review' then now() else null end;
 end if;
 return new;
end $$;
-- Execute after the member update guard, which compares user-editable values.
create trigger stamp_review_submission before insert or update on public.tasks
 for each row execute function public.stamp_review_submission();

create table public.task_templates (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 200),
 brief jsonb not null,
 checklist text[] not null,
 unique(workspace_id,name)
);
alter table public.task_templates enable row level security;
revoke all on public.task_templates from anon, authenticated;
grant select,delete on public.task_templates to authenticated;
create policy read_templates on public.task_templates for select to authenticated using(public.workspace_role(workspace_id)='admin');
create policy delete_templates on public.task_templates for delete to authenticated using(public.workspace_role(workspace_id)='admin');

create function public.save_task_template(source_id uuid, template_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare source public.tasks; template_id uuid;
begin
 select * into source from public.tasks where id=source_id;
 if not found or public.workspace_role(source.workspace_id) is distinct from 'admin' then raise exception 'Admin access required'; end if;
 insert into public.task_templates(workspace_id,name,brief,checklist)
 values(source.workspace_id,trim(template_name),
  jsonb_build_object('name',source.name,'client_id',source.client_id,'category_id',source.category_id,'priority',source.priority,
    'approval_required',source.approval_required,'objective',source.objective,'instructions',source.instructions,
    'expected_deliverable',source.expected_deliverable,'resources',source.resources),
  array(select label from public.task_checklist_items where task_id=source.id order by position,id))
 returning id into template_id;
 return template_id;
end $$;

create function public.copy_task(w uuid, source_id uuid, from_template boolean, task_name text,
 assignee uuid, deadline date, client uuid, category uuid, task_priority public.task_priority,
 task_status public.task_status, requires_approval boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare brief jsonb; labels text[]; new_id uuid;
begin
 if public.workspace_role(w) is distinct from 'admin' then raise exception 'Admin access required'; end if;
 if from_template then
  select t.brief,t.checklist into brief,labels from public.task_templates t where t.id=source_id and t.workspace_id=w;
 else
  select to_jsonb(t),array(select label from public.task_checklist_items c where c.task_id=t.id order by position,id)
   into brief,labels from public.tasks t where t.id=source_id and t.workspace_id=w;
 end if;
 if not found then raise exception 'Task or template unavailable'; end if;

 insert into public.tasks(workspace_id,name,assigned_to,due_date,client_id,category_id,priority,status,approval_required,
  objective,instructions,expected_deliverable,resources)
 values(w,task_name,assignee,deadline,client,category,task_priority,task_status,requires_approval,
  coalesce(brief->>'objective',''),coalesce(brief->>'instructions',''),coalesce(brief->>'expected_deliverable',''),coalesce(brief->>'resources',''))
 returning id into new_id;
 delete from public.task_checklist_items where task_id=new_id;
 insert into public.task_checklist_items(task_id,label,position)
 select new_id,label,ord-1 from unnest(labels) with ordinality as items(label,ord);
 return new_id;
end $$;

create function public.report_task_blocker(t uuid, reason text) returns void
language plpgsql security definer set search_path='' as $$
declare task public.tasks; message text := trim(coalesce(reason,''));
begin
 select * into task from public.tasks where id=t for update;
 if not found or public.workspace_role(task.workspace_id) is distinct from 'member'
   or task.assigned_to is distinct from auth.uid() or task.status='Completed' then
  raise exception 'Only the assigned member can report a blocker on this task';
 end if;
 if length(message) not between 1 and 4000 then raise exception 'Enter a blocker description of up to 4,000 characters'; end if;
 insert into public.task_comments(task_id,body) values(t,'**Blocker reported**' || chr(10) || chr(10) || message);
 insert into public.task_activity(task_id,actor_id,action) values(t,auth.uid(),'Reported blocker');
 insert into public.notifications(user_id,task_id,message)
 select user_id,t,'Reported a blocker' from public.workspace_members where workspace_id=task.workspace_id and active and role='admin';
end $$;

revoke execute on function public.save_task_template(uuid,text), public.copy_task(uuid,uuid,boolean,text,uuid,date,uuid,uuid,public.task_priority,public.task_status,boolean), public.report_task_blocker(uuid,text) from public;
grant execute on function public.save_task_template(uuid,text), public.copy_task(uuid,uuid,boolean,text,uuid,date,uuid,uuid,public.task_priority,public.task_status,boolean), public.report_task_blocker(uuid,text) to authenticated;

commit;
