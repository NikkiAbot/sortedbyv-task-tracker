-- Run in a dedicated demo Supabase project. Create two confirmed users with
-- the addresses below in Authentication > Users, then run this script once.
do $$
declare demo uuid; lead uuid; teammate uuid; created uuid; sample record; base_date date;
begin
 select id into lead from auth.users where email='mara.demo@example.com';
 select id into teammate from auth.users where email='jules.demo@example.com';
 if lead is null or teammate is null then raise exception 'Create both demo accounts first'; end if;
 if exists(select 1 from public.workspace_members where user_id in (lead,teammate)) then raise exception 'Demo accounts must have no existing workspace'; end if;
 update public.profiles set display_name='Mara Reyes' where id=lead;
 update public.profiles set display_name='Jules Navarro' where id=teammate;
 insert into public.workspaces(name) values('SortedbyV Demo') returning id into demo;
 insert into public.workspace_members(workspace_id,user_id,role) values(demo,lead,'admin'),(demo,teammate,'member');
 base_date:=(now() at time zone 'Asia/Manila')::date;
 for sample in select * from (values
  ('Design LinkedIn leadership carousel','Wildbrush Collective','Social Media','High','In Progress',0,true,'Build a six-slide carousel on first-time manager check-ins.'),
  ('Prepare shampoo bar email campaign','Botanie Soap','Email Marketing','Urgent','For Review',0,true,'Draft the subject, preview text, and three email variants.'),
  ('Research qualified prospects','Acquisition Assist','Lead Generation','Medium','To Do',3,true,'Find eight qualified prospects and capture a reason for fit.'),
  ('Update social media content calendar','redC Advocacy','Social Media','Medium','Blocked',-1,true,'Confirm dates and flag content that needs approval.'),
  ('Organize weekly team assignments','SortedbyV','Administration','Low','Completed',-3,false,'Review active assignments and prepare the handoff.'),
  ('Update landing page copy','Wildbrush Collective','Website','High','Needs Revision',1,true,'Clarify the offer and align the call to action with the brief.'),
  ('Review product showcase graphics','Botanie Soap','Graphic Design','High','For Review',2,true,'Compare the new graphics with the current brand kit.'),
  ('Draft lead follow-up sequence','Acquisition Assist','Email Marketing','Medium','To Do',4,true,'Write two useful follow-ups and a clear reply prompt.'),
  ('Cut webinar recap video','Wildbrush Collective','Video Editing','Low','In Progress',5,false,'Pull a short quote and cut a captioned vertical recap.'),
  ('Check campaign tagging','redC Advocacy','CRM','Urgent','Blocked',-2,false,'Verify each campaign tag against the tracking sheet.'),
  ('Build December research brief','SortedbyV','Research','Medium','In Progress',2,true,'Summarize the findings and include links to primary sources.'),
  ('Archive approved campaign exports','Botanie Soap','Administration','Low','Completed',-5,false,'Group the approved creative by format and date.')
 ) as s(name,client,category,priority,status,deadline,approval,objective)
 loop
  insert into public.tasks(workspace_id,name,client_id,category_id,assigned_to,created_by,priority,status,due_date,objective,instructions,expected_deliverable,approval_required)
  select demo,sample.name,c.id,k.id,case when sample.client='SortedbyV' then lead else teammate end,lead,sample.priority::public.task_priority,
   case when sample.status in ('Completed','Needs Revision') then 'In Progress'::public.task_status else sample.status::public.task_status end,
   base_date+sample.deadline,sample.objective,E'1. Review the brief and examples.\n2. Attach the finished draft and add a handoff note.','A shareable file or link with a short handoff note.',sample.approval
  from public.clients c cross join public.task_categories k
  where c.workspace_id=demo and c.name=sample.client and k.workspace_id=demo and k.name=sample.category
  returning id into created;
  if sample.status='Completed' then update public.tasks set status='Completed' where id=created; end if;
  if sample.status='Needs Revision' then
   perform set_config('request.jwt.claim.sub',lead::text,true);
   update public.tasks set status='For Review' where id=created;
   perform public.request_revision(created,'Please make the licensing call to action more specific and move the module preview above the FAQ.');
   perform set_config('request.jwt.claim.sub','',true);
  end if;
  if sample.status in ('For Review','Completed') then
   update public.task_checklist_items set done=true where task_id=created and position<=2;
   insert into public.task_comments(task_id,author_id,body) values(created,teammate,'Draft is ready for review. I checked the wording against the current product brief.');
  end if;
  if sample.status='Blocked' then update public.tasks set blockers='Waiting for access to the shared client files.' where id=created; end if;
 end loop;
end $$;
-- Remove demo data by discarding the dedicated demo project. Never run this in a production project.
