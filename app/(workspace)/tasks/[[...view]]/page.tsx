import {notFound} from "next/navigation";
import {TaskView} from "@/components/task-view";
import {views} from "@/lib/model";
export default async function Tasks({params}:{params:Promise<{view?:string[]}>}) {
 const segments=(await params).view??[];
 if(segments.length>1)notFound();
 const value=segments[0]??"all";
 const view=views.find(([key])=>key===value)?.[0];
 if(view)return <TaskView view={view}/>;
 if(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value))return <TaskView view="all" directId={value}/>;
 notFound();
}
