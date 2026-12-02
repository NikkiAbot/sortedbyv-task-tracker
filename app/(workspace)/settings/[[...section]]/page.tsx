import {notFound} from "next/navigation";
import {SettingsPage,type SettingsSection} from "@/components/settings";
export default async function SettingsRoute({params}:{params:Promise<{section?:string[]}>}){
 const route=(await params).section??[];
 const section=route[0]??"general";
 if(route.length>1||!["general","team","clients","categories","profile"].includes(section))notFound();
 return <SettingsPage key={section} section={section as SettingsSection}/>;
}
