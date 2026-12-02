import {Sunrise,Activity,ClipboardCheck,Sunset} from "lucide-react";
const sections=[
 {title:"Start of shift",Icon:Sunrise,items:["Check your assigned tasks.","Review priorities and upcoming deadlines.","Raise questions or blockers before starting work."]},
 {title:"During the shift",Icon:Activity,items:["Keep task statuses updated throughout the day.","Use task comments for questions and clarifications.","Tag the relevant person when a response is required.","Document blockers directly inside the task.","Use WhatsApp for urgent concerns only."]},
 {title:"Submitting work",Icon:ClipboardCheck,items:["Add the final deliverable link or attachment.","Complete the quality assurance checklist.","Move completed work to For Review when approval is required.","Address feedback and revision requests within the same task."]},
 {title:"End of shift",Icon:Sunset,items:["Update all active task statuses.","Document unfinished work and blockers.","Only mark tasks as Completed once approved or when no approval is required."]}
];
export default function Guidelines(){
 return <><section className="page-intro"><h1>Working Guidelines</h1><p>How the team tracks assignments, raises blockers, and submits work.</p></section><div className="guideline-grid">{sections.map(({title,Icon,items})=><section className="surface" key={title}><div className="row"><Icon size={20}/><h2>{title}</h2></div><ul>{items.map(item=><li key={item}>{item}</li>)}</ul></section>)}</div></>;
}
