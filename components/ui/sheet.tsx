"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {X} from "lucide-react";
export function Sheet({title,description,children,onClose,wide=false,modal=false}:{title:string;description:string;children:React.ReactNode;onClose:()=>void;wide?:boolean;modal?:boolean}) {
 return <Dialog.Root open onOpenChange={open=>{if(!open)onClose();}}>
  <Dialog.Portal>
   <Dialog.Overlay className="overlay"/>
   <Dialog.Content className={modal?"dialog":wide?"sheet expanded":"sheet"}>
    <div className="sheet-header"><div><Dialog.Title>{title}</Dialog.Title><Dialog.Description className="muted">{description}</Dialog.Description></div>
     <Dialog.Close className="icon-button" aria-label="Close"><X size={19}/></Dialog.Close>
    </div>
    {children}
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
