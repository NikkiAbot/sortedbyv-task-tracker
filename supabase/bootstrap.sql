-- Run once in the Supabase SQL editor after creating the first confirmed Auth user.
-- Replace the email literal before running. The account must already exist.
do $$
declare admin_id uuid; workspace_id uuid;
begin
 select id into admin_id from auth.users where lower(email)=lower('replace-with-admin-email@example.com') and email_confirmed_at is not null;
 if admin_id is null then raise exception 'Create and confirm the initial Auth user first'; end if;
 if exists(select 1 from public.workspace_members where user_id=admin_id) then raise exception 'This user already belongs to a workspace'; end if;
 insert into public.workspaces(name) values('SortedbyV') returning id into workspace_id;
 insert into public.workspace_members(workspace_id,user_id,role) values(workspace_id,admin_id,'admin');
end $$;
