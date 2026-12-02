alter policy task_create on public.tasks
 with check(created_by=auth.uid() and public.workspace_role(workspace_id)='admin');

create function public.enforce_member_task_updates() returns trigger
language plpgsql set search_path='' as $$
begin
 if public.workspace_role(old.workspace_id)='member' then
  if (to_jsonb(new) - array['status','output_link']) is distinct from
     (to_jsonb(old) - array['status','output_link']) then
   raise exception 'Only an admin can edit task details';
  end if;
  if new.status is distinct from old.status and new.status not in ('To Do','In Progress','For Review') then
   raise exception 'Members can set status to To Do, In Progress, or For Review';
  end if;
 end if;
 return new;
end $$;
-- Run before guard_task, which maintains the update timestamp and review fields.
create trigger enforce_member_task_updates before update on public.tasks
 for each row execute function public.enforce_member_task_updates();

drop policy checklist_write on public.task_checklist_items;
create policy checklist_insert on public.task_checklist_items for insert to authenticated
 with check(exists(select 1 from public.tasks t where t.id=task_id and public.workspace_role(t.workspace_id)='admin'));
create policy checklist_delete on public.task_checklist_items for delete to authenticated
 using(exists(select 1 from public.tasks t where t.id=task_id and public.workspace_role(t.workspace_id)='admin'));
create policy checklist_update on public.task_checklist_items for update to authenticated
 using(public.task_access(task_id,true)) with check(public.task_access(task_id,true));

create function public.enforce_member_checklist_updates() returns trigger
language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.tasks t where t.id=old.task_id and public.workspace_role(t.workspace_id)='member')
    and (to_jsonb(new) - 'done') is distinct from (to_jsonb(old) - 'done') then
  raise exception 'Only an admin can edit checklist items';
 end if;
 return new;
end $$;
create trigger enforce_member_checklist_updates before update on public.task_checklist_items
 for each row execute function public.enforce_member_checklist_updates();

-- Existing files remain viewable. The tracker accepts links for new work.
revoke insert on public.task_attachments from authenticated;
revoke insert(task_id,comment_id,path,name,mime,bytes) on public.task_attachments from authenticated;
drop policy task_files_insert on storage.objects;
